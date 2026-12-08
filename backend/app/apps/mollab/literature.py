from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

import requests

from ...core.database import get_connection
from ...core.llm import (
    CARBON_GEMINI_MODEL,
    DEEP_RESEARCH_AGENT,
    DEEP_RESEARCH_MAX_AGENT,
    _str_list,
    call_gemini_json,
    call_gemini_multimodal_json,
    extract_interaction_report,
    get_active_gemini_model,
    get_deep_research_status,
    require_gemini_key,
    start_deep_research,
)
from .admet import predict_admet
from .chem import compute_full_rdkit_profile, standardize_smiles
from .db import load_cache, save_cache
from .doc2mol import (
    build_validated_doc2mol_compound,
    normalize_patent_url,
    render_markush_svg,
    save_doc2mol_extraction,
)
from .external import resolve_compound_name

_HEADERS = {"User-Agent": "MolLab/1.0 (StockPicker Suite)"}
_ALLOWED_MIMES = {"application/pdf", "image/png", "image/jpeg", "image/webp"}
_MAX_UPLOAD_BYTES = 15 * 1024 * 1024


def extract_sar_from_document(
    conn: sqlite3.Connection,
    file_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    filename: Optional[str] = None,
    raw_text: str = "",
    source_url: str = "",
    patent_number: str = "",
    context_hint: str = "",
    use_deep_reasoning: bool = False,
) -> Dict[str, Any]:
    clean_text = (raw_text or "").strip()
    clean_url = (source_url or "").strip()
    clean_patent = (patent_number or "").strip()
    source_ref = clean_url or filename or ""
    if clean_patent and not clean_url:
        norm_id, clean_url = normalize_patent_url(clean_patent)
        source_ref = f"{norm_id} ({clean_url})"

    if not file_bytes and not clean_text and not clean_url:
        raise ValueError("Upload a paper/patent PDF or image, enter a patent number or URL, or paste raw SAR text.")

    if clean_url and not (clean_url.startswith("http://") or clean_url.startswith("https://")):
        raise ValueError("Source URL must start with http:// or https://.")

    if file_bytes:
        if len(file_bytes) > _MAX_UPLOAD_BYTES:
            raise ValueError("Uploaded file exceeds 15 MB limit.")
        clean_mime = (mime_type or "").strip().lower()
        if clean_mime not in _ALLOWED_MIMES:
            raise ValueError(f"Unsupported file type '{clean_mime}'. Allowed: PDF, PNG, JPEG, WEBP.")

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    active_model = CARBON_GEMINI_MODEL if use_deep_reasoning else get_active_gemini_model()
    extra_kw: Dict[str, Any] = (
        {"model": CARBON_GEMINI_MODEL, "thinking_level": "HIGH"}
        if use_deep_reasoning
        else {}
    )

    hint_line = f"\nUser Extraction Focus: {context_hint.strip()}" if context_hint.strip() else ""
    url_line = f"\nSource Paper/Patent URL to inspect: {clean_url}\n" if clean_url else ""
    prompt = (
        "You are an expert medicinal chemistry curator extracting chemical structures and bioassay SAR data from a scientific document.\n"
        "Carefully read the chemical structures, Markush core + R-group substituent tables, IUPAC/drug names, and potency measurements (IC50, Ki, Kd, EC50, solubility).\n"
        "Convert EVERY compound entry you can identify into an explicit full SMILES string (if a Markush core is shown, expand Core + R-group cleanly into full SMILES!).\n"
        f"{hint_line}{url_line}\n\n"
        "Return a valid JSON object:\n"
        "{\n"
        '  "document_title": "title or short summary of source",\n'
        '  "source_type": "Journal Paper | Patent | Slide / Table | Web Article | Text Snippet",\n'
        '  "target_name": "biological target if mentioned",\n'
        '  "assay_summary": "1-sentence description of assay format / endpoints",\n'
        '  "markush_core_smiles": "core SMILES with [*:1] if Markush series, else empty string",\n'
        '  "compounds": [\n'
        '    {"compound_id": "e.g. 12a", "name": "compound or analog name", "smiles": "FULL EXPANDED SMILES", "r_group_label": "e.g. R=4-F", "assay_type": "IC50", "assay_value": "42", "assay_units": "nM", "pchembl_est": 7.38, "notes": "selectivity or note"}\n'
        "  ]\n"
        "}"
    )

    if file_bytes:
        parsed = call_gemini_multimodal_json(
            api_key,
            prompt + (f"\nAdditional Text Notes:\n{clean_text}" if clean_text else ""),
            mime_type=(mime_type or "application/pdf"),
            file_bytes=file_bytes,
            temperature=0.1,
            timeout=240 if use_deep_reasoning else 120,
            **extra_kw,
        )
    elif clean_url:
        parsed = call_gemini_json(
            api_key,
            prompt + (f"\nAdditional Text Notes:\n{clean_text[:12000]}" if clean_text else ""),
            temperature=0.1,
            timeout=240 if use_deep_reasoning else 120,
            url_context=True,
            **extra_kw,
        )
    else:
        parsed = call_gemini_json(
            api_key,
            prompt + f"\nDocument Text:\n{clean_text[:28000]}",
            temperature=0.1,
            timeout=210 if use_deep_reasoning else 90,
            **extra_kw,
        )

    validated: List[Dict[str, Any]] = []
    unparsed: List[str] = []
    unparsed_items: List[Dict[str, Any]] = []
    seen_canon: set[str] = set()
    external_lookups_used = 0

    raw_compounds = parsed.get("compounds")
    if not isinstance(raw_compounds, list):
        raw_compounds = []
    for idx, item in enumerate(raw_compounds[:50], start=1):
        if not isinstance(item, dict):
            continue
        cid = str(item.get("compound_id") or f"Cmpd-{idx}").strip()
        cname = str(item.get("name") or cid).strip()
        raw_smi = str(item.get("smiles") or "").strip()
        r_label = str(item.get("r_group_label") or "").strip()
        a_type = str(item.get("assay_type") or "").strip()
        a_val = str(item.get("assay_value") or "").strip()
        a_units = str(item.get("assay_units") or "").strip()
        notes = str(item.get("notes") or "").strip()

        needs_fallback = False
        try:
            if not raw_smi:
                raise ValueError("empty")
            standardize_smiles(raw_smi)
        except ValueError:
            needs_fallback = True
        allow_ext = external_lookups_used < 6
        if needs_fallback and allow_ext:
            external_lookups_used += 1

        built, err_reason = build_validated_doc2mol_compound(
            conn,
            compound_id=cid,
            name=cname,
            smiles=raw_smi,
            r_group_label=r_label,
            assay_type=a_type,
            assay_value=a_val,
            assay_units=a_units,
            pchembl_est=item.get("pchembl_est"),
            notes=notes,
            allow_external_lookup=allow_ext,
        )
        if built is None:
            unparsed.append(f"{cid} ({cname}): invalid/missing SMILES '{raw_smi[:40]}'")
            unparsed_items.append(
                {
                    "compound_id": cid,
                    "name": cname,
                    "raw_smiles": raw_smi,
                    "r_group_label": r_label,
                    "assay_type": a_type,
                    "assay_value": a_val,
                    "assay_units": a_units,
                    "notes": notes,
                    "reason": err_reason or "Invalid/missing SMILES",
                }
            )
            continue

        canon = built["canonical_smiles"]
        if canon in seen_canon:
            continue
        seen_canon.add(canon)
        validated.append(built)

    core_smi = str(parsed.get("markush_core_smiles") or "").strip()
    default_src = "Uploaded File" if file_bytes else ("Patent" if clean_patent else ("Web URL" if clean_url else "Text Snippet"))
    result = {
        "document_title": str(parsed.get("document_title") or clean_patent or filename or clean_url or "Extracted Document").strip(),
        "source_type": str(parsed.get("source_type") or default_src).strip(),
        "source_ref": source_ref,
        "target_name": str(parsed.get("target_name") or "").strip(),
        "assay_summary": str(parsed.get("assay_summary") or "").strip(),
        "markush_core_smiles": core_smi,
        "markush_core_svg": render_markush_svg(core_smi),
        "validated_count": len(validated),
        "compounds": validated,
        "unparsed_entries": unparsed,
        "unparsed_items": unparsed_items,
        "model": active_model,
    }
    return save_doc2mol_extraction(conn, result, source_ref=source_ref)


def fetch_pubmed_articles(conn: sqlite3.Connection, query: str, limit: int = 6) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    clean_q = (query or "").strip()
    cache_key = f"pubmed:v1:{limit}:{clean_q.lower()}"
    cached = load_cache(conn, cache_key, ttl_seconds=604800)
    if isinstance(cached, list):
        return cached, None

    try:
        r_search = requests.get(
            "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi",
            params={"db": "pubmed", "term": clean_q, "retmax": limit, "sort": "relevance", "retmode": "json"},
            headers=_HEADERS,
            timeout=10,
        )
        if r_search.status_code != 200:
            return [], f"PubMed search HTTP {r_search.status_code}"
        pmids = ((r_search.json() or {}).get("esearchresult") or {}).get("idlist") or []
        if not pmids:
            return [], None

        r_sum = requests.get(
            "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi",
            params={"db": "pubmed", "id": ",".join(pmids), "retmode": "json"},
            headers=_HEADERS,
            timeout=10,
        )
        if r_sum.status_code != 200:
            return [], f"PubMed summary HTTP {r_sum.status_code}"
        result_map = (r_sum.json() or {}).get("result") or {}
        papers: List[Dict[str, Any]] = []
        for pmid in pmids:
            rec = result_map.get(str(pmid))
            if not isinstance(rec, dict):
                continue
            authors = [a.get("name") for a in (rec.get("authors") or [])[:2] if isinstance(a, dict) and a.get("name")]
            pubdate = str(rec.get("pubdate") or "")
            year = pubdate[:4] if pubdate[:4].isdigit() else pubdate
            papers.append(
                {
                    "source": "PubMed",
                    "paper_id": f"PMID:{pmid}",
                    "title": str(rec.get("title") or "").strip(),
                    "authors": ", ".join(authors) + (" et al." if len(rec.get("authors") or []) > 2 else ""),
                    "venue": str(rec.get("source") or "").strip(),
                    "year": year,
                    "cited_by_count": None,
                    "url": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
                    "oa_pdf_url": None,
                }
            )
        save_cache(conn, cache_key, papers)
        return papers, None
    except requests.RequestException as exc:
        return [], f"PubMed lookup failed: {exc}"


def fetch_openalex_works(conn: sqlite3.Connection, query: str, limit: int = 6) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    clean_q = (query or "").strip()
    cache_key = f"openalex:v1:{limit}:{clean_q.lower()}"
    cached = load_cache(conn, cache_key, ttl_seconds=604800)
    if isinstance(cached, list):
        return cached, None

    try:
        r = requests.get(
            "https://api.openalex.org/works",
            params={"search": clean_q, "per-page": limit, "sort": "cited_by_count:desc"},
            headers=_HEADERS,
            timeout=10,
        )
        if r.status_code != 200:
            return [], f"OpenAlex HTTP {r.status_code}"
        works = (r.json() or {}).get("results") or []
        papers: List[Dict[str, Any]] = []
        for w in works:
            doi = str(w.get("doi") or "").strip()
            wid = str(w.get("id") or "").strip()
            auths = [
                (a.get("author") or {}).get("display_name")
                for a in (w.get("authorships") or [])[:2]
                if isinstance(a, dict)
            ]
            auths_clean = [a for a in auths if a]
            src = ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
            oa_pdf = ((w.get("open_access") or {}).get("oa_url")) or None
            papers.append(
                {
                    "source": "OpenAlex",
                    "paper_id": doi.replace("https://doi.org/", "DOI:") if doi else wid.split("/")[-1],
                    "title": str(w.get("title") or "").strip(),
                    "authors": ", ".join(auths_clean) + (" et al." if len(w.get("authorships") or []) > 2 else ""),
                    "venue": str(src),
                    "year": str(w.get("publication_year") or ""),
                    "cited_by_count": int(w["cited_by_count"]) if w.get("cited_by_count") is not None else None,
                    "url": doi or wid,
                    "oa_pdf_url": oa_pdf,
                }
            )
        save_cache(conn, cache_key, papers)
        return papers, None
    except requests.RequestException as exc:
        return [], f"OpenAlex lookup failed: {exc}"


def build_literature_dossier(
    conn: sqlite3.Connection,
    query: str,
    smiles: Optional[str] = None,
    force: bool = False,
) -> Dict[str, Any]:
    clean_q = (query or "").strip()
    if not clean_q:
        raise ValueError("Enter a compound, drug, or target query (e.g., EGFR inhibitor, Ibuprofen).")

    canon_smiles = ""
    flagged_admet: List[str] = []
    if smiles and smiles.strip():
        prof = compute_full_rdkit_profile(smiles)
        prof.pop("mol", None)
        canon_smiles = prof["canonical_smiles"]
        admet_blk = predict_admet(conn, canon_smiles, prof, force=False)
        flagged_admet = [
            f"{ep['label']} ({ep['value']})"
            for ep in (admet_blk.get("endpoints") or [])
            if ep.get("status") in ("caution", "moderate")
        ][:8]

    cache_key = f"lit_dossier:v1:{clean_q.lower()}:{canon_smiles}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=604800)
        if isinstance(cached, dict) and cached.get("pubmed_papers") is not None:
            if canon_smiles:
                save_cache(conn, f"lit_dossier:v1:latest:{canon_smiles}", cached)
            return {**cached, "cached": True}

    warnings: List[str] = []
    # Resolve DB file up front so worker thread never touches caller's connection
    db_file = ""
    try:
        db_file = str(conn.execute("PRAGMA database_list").fetchone()[2] or "")
    except Exception:
        db_file = ""

    def _pm(target_db_path: str):
        c = get_connection(Path(target_db_path))
        try:
            return fetch_pubmed_articles(c, clean_q, limit=6)
        finally:
            c.close()

    if db_file:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_pm = pool.submit(_pm, db_file)
            oa_papers, w_oa = fetch_openalex_works(conn, clean_q, limit=6)
            pm_papers, w_pm = f_pm.result()
    else:
        pm_papers, w_pm = fetch_pubmed_articles(conn, clean_q, limit=6)
        oa_papers, w_oa = fetch_openalex_works(conn, clean_q, limit=6)

    if w_pm:
        warnings.append(w_pm)
    if w_oa:
        warnings.append(w_oa)

    bib_lines = [
        f"[{p['source']} | {p['paper_id']} | {p['year']}] {p['title']} ({p['venue']})"
        for p in (pm_papers + oa_papers)[:12]
    ]

    exec_brief = ""
    mech = ""
    liabilities: List[str] = []
    highlights: List[str] = []
    cross_check = ""
    model_used = ""

    core_conn = get_connection()
    try:
        try:
            api_key = require_gemini_key(core_conn)
        except ValueError:
            api_key = ""
    finally:
        core_conn.close()

    if api_key:
        prompt = (
            "You are a translational pharmacology & medicinal chemistry analyst.\n"
            f"Literature Query: {clean_q}\n"
            + (f"Active Candidate SMILES: {canon_smiles}\n" if canon_smiles else "")
            + (f"Active Candidate Flagged ADMET Predictions: {', '.join(flagged_admet)}\n" if flagged_admet else "")
            + "\nRetrieved Peer-Reviewed Literature (PubMed + OpenAlex):\n"
            + ("\n".join(bib_lines) if bib_lines else "No external hits returned; use general pharmacological context carefully.")
            + "\n\nReturn a valid JSON object:\n"
            "{\n"
            '  "executive_brief": "3-sentence translational synthesis citing relevant PMIDs/DOIs from above when applicable",\n'
            '  "mechanism_and_indications": "2-sentence pharmacology & approved/clinical indication overview",\n'
            '  "known_class_liabilities": ["2-4 class toxicity, DDI, resistance, or PK pitfalls"],\n'
            '  "clinical_precedent_highlights": ["2-4 concrete literature takeaways referencing above papers"],\n'
            '  "candidate_cross_check": "2-sentence comparison of the active candidate ADMET flags against published clinical/preclinical experience"\n'
            "}"
        )
        try:
            parsed = call_gemini_json(api_key, prompt, temperature=0.2, timeout=45)
            exec_brief = str(parsed.get("executive_brief") or "").strip()
            mech = str(parsed.get("mechanism_and_indications") or "").strip()
            liabilities = _str_list(parsed.get("known_class_liabilities"), 5)
            highlights = _str_list(parsed.get("clinical_precedent_highlights"), 5)
            cross_check = str(parsed.get("candidate_cross_check") or "").strip()
            model_used = get_active_gemini_model()
        except Exception as exc:
            warnings.append(f"Gemini literature synthesis skipped: {exc}")
    else:
        exec_brief = "Showing retrieved PubMed and OpenAlex records. Configure a Gemini API key in System Settings to add automated clinical synthesis."

    result = {
        "query": clean_q,
        "canonical_smiles": canon_smiles or None,
        "executive_brief": exec_brief,
        "mechanism_and_indications": mech,
        "known_class_liabilities": liabilities,
        "clinical_precedent_highlights": highlights,
        "candidate_cross_check": cross_check,
        "pubmed_papers": pm_papers,
        "openalex_works": oa_papers,
        "warnings": warnings,
        "model": model_used,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
    }
    if not warnings and model_used:
        save_cache(conn, cache_key, result)
        if canon_smiles:
            save_cache(conn, f"lit_dossier:v1:latest:{canon_smiles}", result)
    return result


def get_latest_literature_dossier(
    conn: sqlite3.Connection,
    smiles: str = "",
    query: str = "",
    ttl_seconds: int = 604800,
) -> Optional[Dict[str, Any]]:
    """Return the most recent cached literature dossier for a SMILES and/or query."""
    clean_smi = (smiles or "").strip()
    clean_q = (query or "").strip()
    if not clean_smi and not clean_q:
        return None

    cached: Optional[Any] = None
    if clean_smi:
        _, canon, _, _ = standardize_smiles(clean_smi)
        cached = load_cache(conn, f"lit_dossier:v1:latest:{canon}", ttl_seconds=ttl_seconds)
        if cached is None and clean_q:
            cached = load_cache(
                conn,
                f"lit_dossier:v1:{clean_q.lower()}:{canon}",
                ttl_seconds=ttl_seconds,
            )
        if cached is None:
            row = conn.execute(
                """
                SELECT payload_json, updated_at
                FROM mollab_cache
                WHERE cache_key LIKE ? AND cache_key NOT LIKE 'lit_dossier:v1:latest:%'
                ORDER BY updated_at DESC
                LIMIT 1
                """,
                (f"lit_dossier:v1:%:{canon}",),
            ).fetchone()
            if row:
                try:
                    updated = datetime.fromisoformat(str(row["updated_at"]).replace("Z", "+00:00"))
                    if updated.tzinfo is None:
                        updated = updated.replace(tzinfo=timezone.utc)
                    if ttl_seconds <= 0 or datetime.now(timezone.utc) - updated <= timedelta(seconds=ttl_seconds):
                        cached = json.loads(row["payload_json"])
                except Exception:
                    cached = None
    else:
        cached = load_cache(conn, f"lit_dossier:v1:{clean_q.lower()}:", ttl_seconds=ttl_seconds)

    if isinstance(cached, dict) and cached.get("pubmed_papers") is not None:
        return {**cached, "cached": True}
    return None


def _row_to_deep_research_job(row: sqlite3.Row) -> Dict[str, Any]:
    try:
        thoughts = json.loads(row["thinking_summaries_json"] or "[]")
    except Exception:
        thoughts = []
    try:
        citations = json.loads(row["citations_json"] or "[]")
    except Exception:
        citations = []
    return {
        "id": int(row["id"]),
        "interaction_id": str(row["interaction_id"]),
        "query": str(row["query"]),
        "canonical_smiles": str(row["canonical_smiles"] or ""),
        "agent": str(row["agent"]),
        "status": str(row["status"]),
        "report_markdown": str(row["report_markdown"] or ""),
        "thinking_summaries": thoughts if isinstance(thoughts, list) else [],
        "citations": citations if isinstance(citations, list) else [],
        "error": str(row["error"] or ""),
        "created_at": str(row["created_at"]),
        "updated_at": str(row["updated_at"]),
    }


def start_mollab_deep_research(
    conn: sqlite3.Connection,
    query: str,
    smiles: Optional[str] = None,
    mode: str = "standard",
) -> Dict[str, Any]:
    clean_q = (query or "").strip()
    if not clean_q:
        raise ValueError("Enter a medicinal chemistry or pharmacology research topic.")

    canon_smiles = ""
    flagged_admet: List[str] = []
    if smiles and smiles.strip():
        prof = compute_full_rdkit_profile(smiles)
        prof.pop("mol", None)
        canon_smiles = prof["canonical_smiles"]
        admet_blk = predict_admet(conn, canon_smiles, prof, force=False)
        flagged_admet = [
            f"{ep['label']}={ep['value']} ({ep['status']})"
            for ep in (admet_blk.get("endpoints") or [])
            if ep.get("status") in ("caution", "moderate")
        ][:10]

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    agent_id = DEEP_RESEARCH_MAX_AGENT if str(mode).strip().lower() == "max" else DEEP_RESEARCH_AGENT
    prompt = (
        "Conduct a thorough, well-cited medicinal chemistry & translational drug-discovery Deep Research dossier.\n"
        f"Research Topic: {clean_q}\n"
        + (f"Active Candidate Canonical SMILES: {canon_smiles}\n" if canon_smiles else "")
        + (f"Active Candidate ADMET-AI Flags: {', '.join(flagged_admet)}\n" if flagged_admet else "")
        + "\nStructure the Markdown report with:\n"
        "1. Executive Summary & Therapeutic Rationale\n"
        "2. Target Biology, Structure-Activity Relationships (SAR), & Key Clinical/Preclinical Scaffolds\n"
        "3. DMPK, ADMET, Off-Target Safety & Clinical Class Liabilities\n"
        "4. Patent / Competitive Landscape & Differentiation Opportunities\n"
        "5. Concrete Actionable MedChem Recommendations (citing literature/patents/trials inline)"
    )

    started = start_deep_research(api_key, prompt, agent=agent_id)
    interaction_id = str(started.get("id") or "")
    parsed = extract_interaction_report(started)
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO mollab_deep_research_jobs (
            interaction_id, query, canonical_smiles, agent, status,
            report_markdown, thinking_summaries_json, citations_json, error,
            created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            interaction_id,
            clean_q,
            canon_smiles,
            agent_id,
            parsed["status"] or "in_progress",
            parsed["report_markdown"],
            json.dumps(parsed["thinking_summaries"]),
            json.dumps(parsed["citations"]),
            parsed["error"],
            now,
            now,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM mollab_deep_research_jobs WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _row_to_deep_research_job(row)


def list_mollab_deep_research_jobs(conn: sqlite3.Connection, limit: int = 20) -> List[Dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM mollab_deep_research_jobs ORDER BY id DESC LIMIT ?",
        (max(1, min(50, int(limit))),),
    ).fetchall()
    return [_row_to_deep_research_job(r) for r in rows]


def poll_mollab_deep_research_job(conn: sqlite3.Connection, job_id: int) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM mollab_deep_research_jobs WHERE id = ?", (job_id,)).fetchone()
    if not row:
        raise ValueError("Deep Research job not found.")

    current = _row_to_deep_research_job(row)
    if current["status"] in ("completed", "failed", "cancelled"):
        return current

    core_conn = get_connection()
    try:
        api_key = require_gemini_key(core_conn)
    finally:
        core_conn.close()

    raw = get_deep_research_status(api_key, current["interaction_id"])
    parsed = extract_interaction_report(raw)
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        UPDATE mollab_deep_research_jobs
        SET status = ?, report_markdown = ?, thinking_summaries_json = ?, citations_json = ?, error = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            parsed["status"],
            parsed["report_markdown"],
            json.dumps(parsed["thinking_summaries"]),
            json.dumps(parsed["citations"]),
            parsed["error"],
            now,
            job_id,
        ),
    )
    conn.commit()
    updated = conn.execute("SELECT * FROM mollab_deep_research_jobs WHERE id = ?", (job_id,)).fetchone()
    return _row_to_deep_research_job(updated)
