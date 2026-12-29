"""Pure-Python IUCLID 6 (.i6z) OHT XML importer and unified experimental evidence aggregator."""

from __future__ import annotations

from datetime import datetime, timezone
import html
import io
import json
import math
import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple
import uuid
import xml.etree.ElementTree as ET
import zipfile

from rdkit import Chem

from .chem import compute_full_rdkit_profile, standardize_smiles
from .db import load_cache

MAX_IUCLID_ARCHIVE_BYTES = 50 * 1024 * 1024
MAX_IUCLID_XML_MEMBER_BYTES = 10 * 1024 * 1024
MAX_IUCLID_TOTAL_UNCOMPRESSED_BYTES = 150 * 1024 * 1024

OHT_TEMPLATE_META: Dict[str, Tuple[str, str]] = {
    # Physical Chemical Properties
    "WaterSolubility": ("Physical Chemical Properties", "Water solubility"),
    "Partition": ("Physical Chemical Properties", "Log Kow (Partition coefficient)"),
    "DissociationConstant": ("Physical Chemical Properties", "pKa (Dissociation constant)"),
    "Melting": ("Physical Chemical Properties", "Melting point"),
    "Vapour": ("Physical Chemical Properties", "Vapour pressure"),
    # Environmental Fate and Transport
    "BiodegradationInSoil": ("Environmental Fate and Transport", "Soil DT50 (Biodegradation in soil)"),
    "BiodegradationInWaterScreeningTests": ("Environmental Fate and Transport", "Ready biodegradability"),
    "AdsorptionDesorption": ("Environmental Fate and Transport", "Soil Koc (Adsorption/Desorption)"),
    "Hydrolysis": ("Environmental Fate and Transport", "Hydrolysis DT50"),
    "BioaccumulationAquaticSediment": ("Environmental Fate and Transport", "Aquatic BCF"),
    # Ecotoxicological Information
    "ShortTermToxicityToFish": ("Ecotoxicological Information", "Fish acute LC50"),
    "LongTermToxicityToFish": ("Ecotoxicological Information", "Fish chronic NOEC"),
    "ShortTermToxicityToAquaInv": ("Ecotoxicological Information", "Aquatic invertebrate EC50"),
    "LongTermToxicityToAquaInv": ("Ecotoxicological Information", "Aquatic invertebrate NOEC"),
    "ToxicityToAquaticAlgae": ("Ecotoxicological Information", "Algae ErC50"),
    "ToxicityToTerrestrialArthropods": ("Ecotoxicological Information", "Honeybee / Arthropod LD50"),
    "ToxicityToSoilMacroorganisms": ("Ecotoxicological Information", "Earthworm LC50"),
    # Human Health Hazards
    "AcuteToxicityOral": ("Human Health Hazards", "Acute oral LD50"),
    "AcuteToxicityDermal": ("Human Health Hazards", "Acute dermal LD50"),
    "GeneticToxicityVitro": ("Human Health Hazards", "In vitro genotoxicity (Ames/MN)"),
    "GeneticToxicityVivo": ("Human Health Hazards", "In vivo genotoxicity"),
    "RepeatedDoseToxicityOral": ("Human Health Hazards", "Repeated-dose oral NOAEL"),
    "ToxicityToReproduction": ("Human Health Hazards", "Reproductive toxicity NOAEL"),
    "DevelopmentalToxicityTeratogenicity": ("Human Health Hazards", "Developmental / Teratogenicity NOAEL"),
    "Carcinogenicity": ("Human Health Hazards", "Carcinogenicity"),
}

_KLIMISCH_MAP = {
    "16": (1, "1 (reliable without restriction)"),
    "17": (2, "2 (reliable with restrictions)"),
    "18": (3, "3 (not reliable)"),
    "19": (4, "4 (not assignable)"),
}

_UNIT_CODE_MAP = {
    "2091": "mg/L",
    "2092": "µg/L",
    "1952": "d",
    "1953": "h",
    "2088": "mg/kg bw",
    "2089": "mg/kg bw/day",
    "2136": "µg/bee",
    "2100": "mL/g",
    "2113": "%",
    "2283": "Pa",
    "2278": "°C",
}

_STUDY_RESULT_TYPE_CODES = {
    "1895": "experimental study",
    "1896": "experimental study planned",
    "1890": "(Q)SAR",
    "1885": "read-across from supporting substance",
    "1886": "read-across based on grouping of substances",
    "1880": "calculation (if not QSAR)",
    "1342": "other",
}

_GLP_CODES = {
    "2158": "yes (incl. certificate)",
    "2159": "yes",
    "2160": "no",
    "1342": "other",
}

_IN_SILICO_KEYWORDS = ("qsar", "calculation", "estimated", "read-across", "predicted", "in silico")


def _local(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[1]
    if ":" in tag:
        return tag.rsplit(":", 1)[1]
    return tag


def _norm_tag(tag: str) -> str:
    return re.sub(r"[^a-z0-9]", "", _local(tag).lower())


def _normalize_cas(raw: str) -> str:
    digits = re.sub(r"[^0-9]", "", raw or "")
    if len(digits) < 5:
        return (raw or "").strip()
    return f"{digits[:-3]}-{digits[-3:-1]}-{digits[-1]}"


def _find_first_text(root: ET.Element, *candidate_norms: str) -> str:
    wanted = {c.lower() for c in candidate_norms}
    for elem in root.iter():
        if _norm_tag(elem.tag) in wanted:
            txt = "".join(elem.itertext()).strip()
            if txt:
                return " ".join(txt.split())
    return ""


def _extract_picklist_or_text(elem: Optional[ET.Element], code_map: Optional[Dict[str, str]] = None) -> str:
    if elem is None:
        return ""
    other_val = ""
    code_val = ""
    for child in elem:
        cname = _norm_tag(child.tag)
        ctext = (child.text or "").strip()
        if cname in ("other", "othertext", "description", "remarks") and ctext:
            other_val = ctext
        elif cname in ("value", "code", "label") and ctext:
            code_val = ctext
    if other_val and code_val.lower() in ("", "1342", "other", "other:"):
        return other_val
    chosen = code_val or " ".join("".join(elem.itertext()).split())
    if code_map and chosen in code_map:
        return code_map[chosen]
    if other_val and chosen and other_val.lower() != chosen.lower():
        return f"{chosen}: {other_val}"
    return chosen


def _find_picklist(root: ET.Element, *candidate_norms: str, code_map: Optional[Dict[str, str]] = None) -> str:
    wanted = {c.lower() for c in candidate_norms}
    for elem in root.iter():
        if _norm_tag(elem.tag) in wanted:
            val = _extract_picklist_or_text(elem, code_map=code_map)
            if val:
                return val
    return ""


def _parse_klimisch(raw: str) -> Tuple[Optional[int], str]:
    clean = (raw or "").strip()
    if not clean:
        return None, ""
    if clean in _KLIMISCH_MAP:
        return _KLIMISCH_MAP[clean]
    m = re.match(r"^\s*([1-4])\b", clean)
    if m:
        score = int(m.group(1))
        return score, clean
    return None, clean


def _parse_numeric_measurement(root: ET.Element) -> Tuple[str, Optional[float], str, str]:
    """Extract qualifier, numeric_value, value_text, unit from an OHT ResultsAndDiscussion subtree."""
    result_container_names = {
        "effectlevel",
        "effectlevels",
        "keyvalue",
        "watersolubility",
        "partitioncoefficient",
        "logpow",
        "dissociationconstant",
        "pka",
        "halflifeofparentcompound",
        "dt50",
        "adsorptioncoefficient",
        "koc",
        "logkoc",
        "bcf",
        "bioconcentrationfactor",
        "noael",
        "lc50",
        "ec50",
        "ld50",
        "value",
        "resultvalue",
    }

    best_qual = ""
    best_num: Optional[float] = None
    best_text = ""
    best_unit = ""

    for elem in root.iter():
        if _norm_tag(elem.tag) not in result_container_names:
            continue
        qual = ""
        low_num_str = ""
        high_num_str = ""
        unit = ""
        for ch in elem.iter():
            cn = _norm_tag(ch.tag)
            ct = (ch.text or "").strip()
            if not ct:
                continue
            if cn in ("lowerqualifier", "qualifier", "operator"):
                if ct.lower() not in {"none", "no qualifier", "equal", "="}:
                    qual = ct
            elif cn in ("lowervalue", "meanvalue", "value", "numericvalue", "dose", "endpointvalue"):
                if not low_num_str and re.match(r"^[-+]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?$", ct.replace(",", "")):
                    low_num_str = ct.replace(",", "")
            elif cn in ("uppervalue", "maxvalue"):
                if not high_num_str and re.match(r"^[-+]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?$", ct.replace(",", "")):
                    high_num_str = ct.replace(",", "")
            elif cn in ("unit", "units", "unitcode"):
                unit = _UNIT_CODE_MAP.get(ct, ct)
        if low_num_str:
            try:
                num_val = float(low_num_str)
            except ValueError:
                num_val = None
            val_display = f"{qual} {low_num_str}".strip() if qual else low_num_str
            if high_num_str and high_num_str != low_num_str:
                val_display = f"{val_display} – {high_num_str}"
            best_qual = qual
            best_num = num_val
            best_text = val_display
            best_unit = unit
            break

    if not best_text:
        qual_res = _find_picklist(
            root,
            "genotoxicity",
            "interpretationofresults",
            "biodegradability",
            "overallremarks",
            "resultsummary",
        )
        if qual_res:
            best_text = qual_res[:160]

    return best_qual, best_num, best_text, best_unit


def _detect_oht_template(doc_root: ET.Element, member_name: str) -> str:
    root_name = _local(doc_root.tag)
    if root_name.startswith("ENDPOINT_STUDY_RECORD."):
        return root_name.split(".", 1)[1]
    for el in doc_root.iter():
        ln = _local(el.tag)
        if ln.startswith("ENDPOINT_STUDY_RECORD."):
            return ln.split(".", 1)[1]
    m = re.search(r"ENDPOINT_STUDY_RECORD\.([A-Za-z0-9_]+)", member_name)
    if m:
        return m.group(1)
    return ""


def _resolve_doc_root(xml_root: ET.Element) -> ET.Element:
    for el in xml_root.iter():
        if _local(el.tag).lower() == "content":
            for ch in el:
                return ch
    return xml_root


def parse_iuclid_i6z_bytes(
    file_bytes: bytes,
    filename: str = "dossier.i6z",
    *,
    smiles_override: str = "",
) -> Dict[str, Any]:
    """Parse an uploaded IUCLID 6 (.i6z) ZIP archive into normalized identity & OHT study records."""
    if not file_bytes:
        raise ValueError("Uploaded IUCLID archive is empty.")
    if len(file_bytes) > MAX_IUCLID_ARCHIVE_BYTES:
        raise ValueError("Uploaded IUCLID archive exceeds 50 MB limit.")

    try:
        zf_ctx = zipfile.ZipFile(io.BytesIO(file_bytes), "r")
    except zipfile.BadZipFile as exc:
        raise ValueError("Invalid .i6z archive: file is not a readable ZIP container.") from exc

    identity: Dict[str, str] = {
        "dossier_uuid": "",
        "substance_name": "",
        "cas": "",
        "ec_number": "",
        "iupac_name": "",
        "smiles": "",
        "inchi": "",
    }
    studies: List[Dict[str, Any]] = []
    skipped_attachments = 0
    xml_docs_parsed = 0
    total_uncompressed = 0

    with zf_ctx as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            low_name = info.filename.lower()
            if not (low_name.endswith(".i6d") or low_name.endswith(".xml")):
                skipped_attachments += 1
                continue
            if info.file_size > MAX_IUCLID_XML_MEMBER_BYTES:
                skipped_attachments += 1
                continue
            with zf.open(info, "r") as member_fp:
                raw_xml = member_fp.read(MAX_IUCLID_XML_MEMBER_BYTES + 1)
            if len(raw_xml) > MAX_IUCLID_XML_MEMBER_BYTES:
                skipped_attachments += 1
                continue
            total_uncompressed += len(raw_xml)
            if total_uncompressed > MAX_IUCLID_TOTAL_UNCOMPRESSED_BYTES:
                raise ValueError("IUCLID archive exceeds maximum safe uncompressed size (150 MB).")
            try:
                root = ET.fromstring(raw_xml)
            except ET.ParseError:
                continue

            xml_docs_parsed += 1
            if low_name.endswith("manifest.xml"):
                duuid = _find_first_text(root, "dossieruuid", "uuid", "rootdocumentuuid")
                if duuid and not identity["dossier_uuid"]:
                    identity["dossier_uuid"] = duuid
                dtitle = _find_first_text(root, "dossiername", "name", "title")
                if dtitle and not identity["substance_name"]:
                    identity["substance_name"] = dtitle
                continue

            doc_node = _resolve_doc_root(root)
            doc_tag_local = _local(doc_node.tag)
            doc_uuid = _find_first_text(root, "documentkey", "uuid", "documentuuid") or info.filename

            if doc_tag_local.startswith("REFERENCE_SUBSTANCE") or "reference_substance" in low_name:
                identity["substance_name"] = (
                    _find_first_text(doc_node, "referencesubstancename", "substancename", "name")
                    or identity["substance_name"]
                )
                cas_cand = _find_first_text(doc_node, "casnumber", "cas")
                if cas_cand:
                    identity["cas"] = _normalize_cas(cas_cand)
                identity["ec_number"] = _find_first_text(doc_node, "ecnumber", "inventorynumber") or identity["ec_number"]
                identity["iupac_name"] = _find_first_text(doc_node, "iupacname") or identity["iupac_name"]
                identity["smiles"] = _find_first_text(doc_node, "smilesnotation", "smiles", "canonicalsmiles") or identity["smiles"]
                identity["inchi"] = _find_first_text(doc_node, "inchi") or identity["inchi"]
                continue

            if doc_tag_local == "SUBSTANCE" or (
                not doc_tag_local.startswith("ENDPOINT_STUDY_RECORD") and "substance" in doc_tag_local.lower()
            ):
                identity["substance_name"] = (
                    _find_first_text(doc_node, "chemicalname", "publicname", "substancename", "name")
                    or identity["substance_name"]
                )
                if not identity["dossier_uuid"]:
                    identity["dossier_uuid"] = doc_uuid
                continue

            template_name = _detect_oht_template(doc_node, info.filename)
            if not template_name and "endpoint_study_record" not in low_name:
                continue

            sec, default_ep = OHT_TEMPLATE_META.get(
                template_name,
                ("Other", re.sub(r"([a-z])([A-Z])", r"\1 \2", template_name or "IUCLID Study Record")),
            )

            endpoint_txt = _find_picklist(doc_node, "endpoint") or default_ep
            if endpoint_txt.lower() in {"other", "other:", "unspecified"}:
                endpoint_txt = default_ep
            study_result_type = _find_picklist(
                doc_node,
                "studyresulttype",
                "type",
                code_map=_STUDY_RESULT_TYPE_CODES,
            ) or "experimental study"
            purpose_flag = _find_picklist(doc_node, "purposeflag") or "key study"
            rel_raw = _find_picklist(doc_node, "reliability", "klimischscore")
            k_score, k_label = _parse_klimisch(rel_raw)
            guideline = _find_picklist(doc_node, "guideline", "testguideline", "method")
            glp = _find_picklist(doc_node, "glpcompliancestatement", "glpcompliance", "glp", code_map=_GLP_CODES)
            species = _find_picklist(doc_node, "testorganisms", "species", "testorganismsspecies")
            duration = _find_first_text(doc_node, "duration", "exposureduration")
            ref_year = _find_first_text(doc_node, "studyyear", "referenceyear", "year")
            notes_txt = _find_first_text(doc_node, "executivesummary", "conclusions", "remarks")

            qual, num_val, val_text, unit_txt = _parse_numeric_measurement(doc_node)
            if not val_text and not notes_txt:
                continue
            if not val_text:
                val_text = notes_txt[:140]

            low_srt = study_result_type.lower()
            is_in_silico = any(tok in low_srt for tok in _IN_SILICO_KEYWORDS)
            data_origin = "in_silico_iuclid_qsar" if is_in_silico else "experimental_iuclid"

            studies.append(
                {
                    "oht_template": template_name or "CustomOHT",
                    "section": sec,
                    "endpoint": endpoint_txt[:140],
                    "qualifier": qual,
                    "numeric_value": num_val,
                    "value_text": val_text[:160],
                    "unit": unit_txt[:40],
                    "species": species[:120],
                    "duration": duration[:60],
                    "guideline": guideline[:120],
                    "klimisch_score": k_score,
                    "klimisch_label": k_label[:80],
                    "glp_compliant": glp[:60],
                    "purpose_flag": purpose_flag[:60],
                    "study_result_type": study_result_type[:80],
                    "data_origin": data_origin,
                    "reference_year": ref_year[:20],
                    "source_doc_uuid": doc_uuid[:120],
                    "notes": notes_txt[:500],
                }
            )

    canon_smiles = ""
    inchikey = ""
    raw_smi_cand = (smiles_override or "").strip() or identity["smiles"].strip()
    if raw_smi_cand:
        _, canon_smiles, inchikey, _ = standardize_smiles(raw_smi_cand)
    elif identity["inchi"]:
        try:
            mol_i = Chem.MolFromInchi(identity["inchi"])
            if mol_i is not None:
                _, canon_smiles, inchikey, _ = standardize_smiles(Chem.MolToSmiles(mol_i, canonical=True))
        except Exception:
            pass

    if not identity["substance_name"]:
        identity["substance_name"] = filename.rsplit(".", 1)[0]

    return {
        "filename": filename,
        "identity": identity,
        "canonical_smiles": canon_smiles,
        "inchikey": inchikey,
        "studies": studies,
        "xml_docs_parsed": xml_docs_parsed,
        "skipped_attachments": skipped_attachments,
    }


def _lookup_structure_by_cas(conn: sqlite3.Connection, cas: str) -> Tuple[str, str]:
    clean_cas = _normalize_cas(cas)
    if not clean_cas:
        return "", ""
    digits_cas = re.sub(r"[^0-9]", "", clean_cas)
    for sql, arg in (
        ("SELECT canonical_smiles, inchikey FROM mollab_efsa_hazards WHERE cas = ? AND canonical_smiles != '' LIMIT 1", clean_cas),
        ("SELECT canonical_smiles, inchikey FROM mollab_apistox WHERE cas = ? AND canonical_smiles != '' LIMIT 1", clean_cas),
        ("SELECT canonical_smiles, inchikey FROM mollab_ecotox WHERE (cas_formatted = ? OR cas_norm = ?) AND canonical_smiles != '' LIMIT 1", (clean_cas, digits_cas)),
    ):
        try:
            row = conn.execute(sql, arg if isinstance(arg, tuple) else (arg,)).fetchone()
            if row and row["canonical_smiles"]:
                return str(row["canonical_smiles"]), str(row["inchikey"] or "")
        except sqlite3.Error:
            continue
    return "", ""


def import_iuclid_i6z(
    conn: sqlite3.Connection,
    file_bytes: bytes,
    filename: str,
    *,
    smiles_override: str = "",
    is_sample: bool = False,
) -> Dict[str, Any]:
    parsed = parse_iuclid_i6z_bytes(file_bytes, filename=filename, smiles_override=smiles_override)
    ident = parsed["identity"]
    canon = parsed["canonical_smiles"]
    inchikey = parsed["inchikey"]
    cas = ident["cas"]

    if not canon and cas:
        canon, inchikey = _lookup_structure_by_cas(conn, cas)

    studies = parsed["studies"]
    if not studies:
        raise ValueError(
            "No IUCLID Endpoint Study Records (OHT XML .i6d files) were found in this .i6z archive."
        )

    now = datetime.now(timezone.utc).isoformat()
    meta_payload = {
        "xml_docs_parsed": parsed["xml_docs_parsed"],
        "skipped_attachments": parsed["skipped_attachments"],
        "experimental_count": sum(1 for s in studies if s["data_origin"] == "experimental_iuclid"),
        "in_silico_count": sum(1 for s in studies if s["data_origin"] != "experimental_iuclid"),
    }

    if is_sample:
        existing_sample_ids = [
            int(r["id"])
            for r in conn.execute("SELECT id FROM mollab_iuclid_dossiers WHERE is_sample = 1").fetchall()
        ]
        if existing_sample_ids:
            placeholders = ",".join("?" for _ in existing_sample_ids)
            conn.execute(
                f"DELETE FROM mollab_iuclid_studies WHERE dossier_id IN ({placeholders})",
                existing_sample_ids,
            )
            conn.execute(
                f"DELETE FROM mollab_iuclid_dossiers WHERE id IN ({placeholders})",
                existing_sample_ids,
            )

    cur = conn.execute(
        """
        INSERT INTO mollab_iuclid_dossiers (
            filename, dossier_uuid, substance_name, cas, ec_number, iupac_name,
            canonical_smiles, inchikey, study_count, is_sample, metadata_json, imported_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            filename,
            ident["dossier_uuid"],
            ident["substance_name"],
            cas,
            ident["ec_number"],
            ident["iupac_name"],
            canon,
            inchikey,
            len(studies),
            1 if is_sample else 0,
            json.dumps(meta_payload),
            now,
        ),
    )
    dossier_id = int(cur.lastrowid)

    for st in studies:
        conn.execute(
            """
            INSERT INTO mollab_iuclid_studies (
                dossier_id, substance_name, cas, canonical_smiles, inchikey,
                oht_template, section, endpoint, qualifier, numeric_value, value_text, unit,
                species, duration, guideline, klimisch_score, klimisch_label,
                glp_compliant, purpose_flag, study_result_type, data_origin,
                reference_year, source_doc_uuid, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                dossier_id,
                ident["substance_name"],
                cas,
                canon,
                inchikey,
                st["oht_template"],
                st["section"],
                st["endpoint"],
                st["qualifier"],
                st["numeric_value"],
                st["value_text"],
                st["unit"],
                st["species"],
                st["duration"],
                st["guideline"],
                st["klimisch_score"],
                st["klimisch_label"],
                st["glp_compliant"],
                st["purpose_flag"],
                st["study_result_type"],
                st["data_origin"],
                st["reference_year"],
                st["source_doc_uuid"],
                st["notes"],
                now,
            ),
        )
    conn.commit()

    stored_studies = list_iuclid_studies(conn, dossier_id=dossier_id, limit=500)
    dossier_summary = {
        "id": dossier_id,
        "filename": filename,
        "dossier_uuid": ident["dossier_uuid"],
        "substance_name": ident["substance_name"],
        "cas": cas,
        "ec_number": ident["ec_number"],
        "iupac_name": ident["iupac_name"],
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "study_count": len(stored_studies),
        "experimental_count": meta_payload["experimental_count"],
        "in_silico_count": meta_payload["in_silico_count"],
        "is_sample": bool(is_sample),
        "imported_at": now,
    }
    return {
        "dossier": dossier_summary,
        "studies": stored_studies,
        "notes": [
            f"Imported {len(stored_studies)} OHT study records ({meta_payload['experimental_count']} experimental, {meta_payload['in_silico_count']} QSAR/calculated) from {filename}.",
            "Structure linked cleanly via canonical SMILES & InChIKey." if canon else "No SMILES in archive — supply SMILES override or CAS match to link.",
        ],
    }


def _study_row_to_dict(r: sqlite3.Row, dossier_filename: str = "", is_sample: bool = False) -> Dict[str, Any]:
    return {
        "id": int(r["id"]),
        "dossier_id": int(r["dossier_id"]),
        "dossier_filename": dossier_filename,
        "is_sample": is_sample,
        "substance_name": r["substance_name"] or "",
        "cas": r["cas"] or "",
        "canonical_smiles": r["canonical_smiles"] or "",
        "inchikey": r["inchikey"] or "",
        "oht_template": r["oht_template"] or "",
        "section": r["section"] or "Other",
        "endpoint": r["endpoint"] or "",
        "qualifier": r["qualifier"] or "",
        "numeric_value": r["numeric_value"],
        "value_text": r["value_text"] or "",
        "unit": r["unit"] or "",
        "species": r["species"] or "",
        "duration": r["duration"] or "",
        "guideline": r["guideline"] or "",
        "klimisch_score": r["klimisch_score"],
        "klimisch_label": r["klimisch_label"] or "",
        "glp_compliant": r["glp_compliant"] or "",
        "purpose_flag": r["purpose_flag"] or "",
        "study_result_type": r["study_result_type"] or "",
        "data_origin": r["data_origin"] or "experimental_iuclid",
        "reference_year": r["reference_year"] or "",
        "notes": r["notes"] or "",
        "created_at": r["created_at"] or "",
    }


def list_iuclid_dossiers(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT d.*,
               COALESCE(SUM(CASE WHEN s.data_origin = 'experimental_iuclid' THEN 1 ELSE 0 END), 0) AS exp_cnt,
               COALESCE(SUM(CASE WHEN s.data_origin != 'experimental_iuclid' THEN 1 ELSE 0 END), 0) AS insilico_cnt
        FROM mollab_iuclid_dossiers d
        LEFT JOIN mollab_iuclid_studies s ON s.dossier_id = d.id
        GROUP BY d.id
        ORDER BY d.id DESC
        """
    ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        out.append(
            {
                "id": int(r["id"]),
                "filename": r["filename"],
                "dossier_uuid": r["dossier_uuid"] or "",
                "substance_name": r["substance_name"] or "",
                "cas": r["cas"] or "",
                "ec_number": r["ec_number"] or "",
                "iupac_name": r["iupac_name"] or "",
                "canonical_smiles": r["canonical_smiles"] or "",
                "inchikey": r["inchikey"] or "",
                "study_count": int(r["study_count"] or 0),
                "experimental_count": int(r["exp_cnt"] or 0),
                "in_silico_count": int(r["insilico_cnt"] or 0),
                "is_sample": bool(r["is_sample"]),
                "imported_at": r["imported_at"] or "",
            }
        )
    return out


def list_iuclid_studies(
    conn: sqlite3.Connection,
    *,
    dossier_id: Optional[int] = None,
    smiles: Optional[str] = None,
    inchikey: Optional[str] = None,
    cas: Optional[str] = None,
    section: Optional[str] = None,
    experimental_only: bool = False,
    limit: int = 200,
) -> List[Dict[str, Any]]:
    clauses: List[str] = []
    args: List[Any] = []
    if dossier_id is not None:
        clauses.append("s.dossier_id = ?")
        args.append(int(dossier_id))

    ident_clauses: List[str] = []
    if smiles and smiles.strip():
        try:
            _, canon, ik, _ = standardize_smiles(smiles.strip())
            ident_clauses.append("s.canonical_smiles = ?")
            args.append(canon)
            if ik:
                ident_clauses.append("s.inchikey = ?")
                args.append(ik)
        except Exception:
            ident_clauses.append("s.canonical_smiles = ?")
            args.append(smiles.strip())
    if inchikey and inchikey.strip():
        ident_clauses.append("s.inchikey = ?")
        args.append(inchikey.strip())
    if cas and cas.strip():
        ident_clauses.append("s.cas = ?")
        args.append(_normalize_cas(cas.strip()))
    if ident_clauses:
        clauses.append("(" + " OR ".join(ident_clauses) + ")")

    if section and section.strip():
        clauses.append("s.section = ?")
        args.append(section.strip())
    if experimental_only:
        clauses.append("s.data_origin = 'experimental_iuclid'")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    sql = f"""
        SELECT s.*, d.filename AS dossier_filename, d.is_sample AS dossier_is_sample
        FROM mollab_iuclid_studies s
        LEFT JOIN mollab_iuclid_dossiers d ON d.id = s.dossier_id
        {where_sql}
        ORDER BY COALESCE(s.klimisch_score, 9) ASC, s.section ASC, s.id ASC
        LIMIT ?
    """
    args.append(max(1, min(1000, int(limit))))
    rows = conn.execute(sql, args).fetchall()
    return [
        _study_row_to_dict(r, str(r["dossier_filename"] or ""), bool(r["dossier_is_sample"]))
        for r in rows
    ]


def delete_iuclid_dossier(conn: sqlite3.Connection, dossier_id: int) -> bool:
    conn.execute("DELETE FROM mollab_iuclid_studies WHERE dossier_id = ?", (int(dossier_id),))
    cur = conn.execute("DELETE FROM mollab_iuclid_dossiers WHERE id = ?", (int(dossier_id),))
    conn.commit()
    return cur.rowcount > 0


def build_sample_iuclid_i6z_bytes() -> Tuple[bytes, str]:
    """Generate a valid OHT-compliant sample IUCLID 6 (.i6z) archive for 2,4-D (educational demo)."""
    ref_uuid = str(uuid.uuid4())
    sub_uuid = str(uuid.uuid4())

    manifest_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<manifest>
  <dossierUuid>{sub_uuid}</dossierUuid>
  <dossierName>2,4-D Educational Sample IUCLID Dossier</dossierName>
  <title>2,4-D (CAS 94-75-7) OpenEFSA-style Representative OHT Pack</title>
</manifest>"""

    ref_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<i6:Document xmlns:i6="http://iuclid6.echa.europa.eu/namespaces/platform-container/v1">
  <i6:Header><i6:documentKey>{ref_uuid}</i6:documentKey></i6:Header>
  <i6:Content>
    <REFERENCE_SUBSTANCE>
      <ReferenceSubstanceName>2,4-dichlorophenoxyacetic acid (2,4-D)</ReferenceSubstanceName>
      <Inventory><CASNumber>94-75-7</CASNumber><ECNumber>202-361-1</ECNumber></Inventory>
      <IupacName>2-(2,4-dichlorophenoxy)acetic acid</IupacName>
      <MolecularStructuralInfo>
        <SMILES>O=C(O)COc1ccc(Cl)cc1Cl</SMILES>
        <MolecularFormula>C8H6Cl2O3</MolecularFormula>
      </MolecularStructuralInfo>
    </REFERENCE_SUBSTANCE>
  </i6:Content>
</i6:Document>"""

    def _oht_doc(
        template: str,
        *,
        endpoint: str,
        value: str,
        unit: str,
        qualifier: str = "",
        guideline: str = "",
        klimisch: str = "1 (reliable without restriction)",
        glp: str = "yes (incl. certificate)",
        species: str = "",
        duration: str = "",
        study_type: str = "experimental study",
        year: str = "2014",
        notes: str = "",
    ) -> str:
        doc_key = str(uuid.uuid4())
        x = lambda v: html.escape(str(v or ""), quote=False)
        return f"""<?xml version="1.0" encoding="UTF-8"?>
<i6:Document xmlns:i6="http://iuclid6.echa.europa.eu/namespaces/platform-container/v1">
  <i6:Header><i6:documentKey>{doc_key}</i6:documentKey></i6:Header>
  <i6:Content>
    <ENDPOINT_STUDY_RECORD.{template}>
      <AdministrativeData>
        <Endpoint><value>{x(endpoint)}</value></Endpoint>
        <StudyResultType><value>{x(study_type)}</value></StudyResultType>
        <PurposeFlag><value>key study</value></PurposeFlag>
        <Reliability><value>{x(klimisch)}</value></Reliability>
        <StudyYear>{x(year)}</StudyYear>
      </AdministrativeData>
      <MaterialsAndMethods>
        <Guideline><value>{x(guideline)}</value></Guideline>
        <GLPComplianceStatement><value>{x(glp)}</value></GLPComplianceStatement>
        <TestOrganisms><value>{x(species)}</value></TestOrganisms>
        <Duration>{x(duration)}</Duration>
      </MaterialsAndMethods>
      <ResultsAndDiscussion>
        <EffectLevel>
          <lowerQualifier>{x(qualifier)}</lowerQualifier>
          <lowerValue>{x(value)}</lowerValue>
          <unit>{x(unit)}</unit>
        </EffectLevel>
        <ExecutiveSummary>{x(notes)}</ExecutiveSummary>
      </ResultsAndDiscussion>
    </ENDPOINT_STUDY_RECORD.{template}>
  </i6:Content>
</i6:Document>"""

    sample_docs = [
        (
            "01_WaterSolubility.i6d",
            _oht_doc(
                "WaterSolubility",
                endpoint="Water solubility",
                value="23180",
                unit="mg/L",
                guideline="OECD Guideline 105 (Flask Method)",
                notes="pH 7 aqueous buffer at 20 °C (carboxylate anion predominates above pKa 2.73).",
            ),
        ),
        (
            "02_Partition.i6d",
            _oht_doc(
                "Partition",
                endpoint="Log Kow (Partition coefficient)",
                value="2.81",
                unit="log Pow",
                guideline="OECD Guideline 107 (Shake Flask)",
                notes="Neutral acid form log Kow measured at low pH (2.81).",
            ),
        ),
        (
            "03_DissociationConstant.i6d",
            _oht_doc(
                "DissociationConstant",
                endpoint="pKa (Dissociation constant)",
                value="2.73",
                unit="pKa",
                guideline="OECD Guideline 112",
                notes="Carboxylic acid dissociation constant at 20 °C.",
            ),
        ),
        (
            "04_BiodegradationInSoil.i6d",
            _oht_doc(
                "BiodegradationInSoil",
                endpoint="Soil DT50 (Biodegradation in soil)",
                value="10.0",
                unit="d",
                guideline="OECD Guideline 307 (Aerobic Soil Transformation)",
                duration="120 d",
                notes="Geometric mean aerobic soil degradation DT50 across temperate agricultural soils.",
            ),
        ),
        (
            "05_AdsorptionDesorption.i6d",
            _oht_doc(
                "AdsorptionDesorption",
                endpoint="Soil Koc (Adsorption/Desorption)",
                value="39.3",
                unit="mL/g",
                guideline="OECD Guideline 106 (Batch Equilibrium)",
                notes="Mean Kfoc indicating high soil mobility (weak acid anion sorption).",
            ),
        ),
        (
            "06_ShortTermToxicityToAquaInv.i6d",
            _oht_doc(
                "ShortTermToxicityToAquaInv",
                endpoint="Aquatic invertebrate EC50",
                value="134.2",
                unit="mg/L",
                guideline="OECD Guideline 202 (Daphnia sp. Acute Immobilisation)",
                species="Daphnia magna",
                duration="48 h",
                notes="48-hour static immobilization EC50 for 2,4-D acid.",
            ),
        ),
        (
            "07_ToxicityToTerrestrialArthropods.i6d",
            _oht_doc(
                "ToxicityToTerrestrialArthropods",
                endpoint="Honeybee oral LD50",
                qualifier=">",
                value="100",
                unit="µg/bee",
                guideline="OECD Guideline 213 (Honeybees, Acute Oral Toxicity)",
                species="Apis mellifera",
                duration="48 h",
                notes="Practically non-toxic to honeybees via acute oral exposure.",
            ),
        ),
        (
            "08_GeneticToxicityVitro.i6d",
            _oht_doc(
                "GeneticToxicityVitro",
                endpoint="In vitro bacterial reverse mutation (Ames)",
                value="Negative (with & without S9)",
                unit="",
                guideline="OECD Guideline 471 (Bacterial Reverse Mutation Test)",
                species="Salmonella typhimurium TA98, TA100, TA1535, TA1537",
                notes="No mutagenic activity observed with or without rat liver S9 activation.",
            ),
        ),
        (
            "09_BioaccumulationAquaticQSAR.i6d",
            _oht_doc(
                "BioaccumulationAquaticSediment",
                endpoint="Aquatic BCF (BCFBAF v3.01 estimate)",
                value="3.16",
                unit="L/kg",
                guideline="EPI Suite BCFBAF (estimated)",
                klimisch="2 (reliable with restrictions)",
                glp="no",
                study_type="(Q)SAR (estimated by calculation)",
                notes="Example in-silico QSAR calculation included inside IUCLID dossier to illustrate provenance tagging.",
            ),
        ),
    ]

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.xml", manifest_xml)
        zf.writestr(f"{ref_uuid}.i6d", ref_xml)
        for doc_name, xml_txt in sample_docs:
            zf.writestr(doc_name, xml_txt)

    return buf.getvalue(), "sample_2_4_D_iuclid6.i6z"


def get_compound_experimental_evidence(
    conn: sqlite3.Connection,
    smiles: str,
    *,
    cas: Optional[str] = None,
    include_live_oecd: bool = False,
) -> Dict[str, Any]:
    """Aggregate IUCLID .i6z studies, OECD Toolbox experimental hits, and Wet-Lab assays with clear provenance."""
    prof = compute_full_rdkit_profile(smiles, conn=conn)
    prof.pop("mol", None)
    canon = prof["canonical_smiles"]
    inchikey = prof["inchikey"]
    desc = prof.get("descriptors") or {}
    ion = prof.get("ionization") or {}

    if include_live_oecd:
        from .oecd_toolbox import assess_with_oecd_toolbox

        oecd_payload = assess_with_oecd_toolbox(
            conn,
            canon,
            name=prof.get("name"),
            include_metabolism=False,
            include_experimental_data=True,
            include_calculators=False,
            force=False,
        )
    else:
        oecd_payload = (
            load_cache(conn, f"oecd:v2:latest:{canon}", ttl_seconds=0)
            or load_cache(conn, f"oecd:v1:latest:{canon}", ttl_seconds=0)
        )

    eff_cas = _normalize_cas(cas or "") or (str(oecd_payload.get("cas") or "") if isinstance(oecd_payload, dict) else "")
    iuclid_rows = list_iuclid_studies(
        conn,
        smiles=canon,
        inchikey=inchikey,
        cas=eff_cas or None,
        limit=200,
    )

    records: List[Dict[str, Any]] = []
    iuclid_count = 0
    in_silico_dossier_count = 0

    for st in iuclid_rows:
        iuclid_count += 1
        is_exp = st["data_origin"] == "experimental_iuclid"
        if not is_exp:
            in_silico_dossier_count += 1
        badge = (
            "EXPERIMENTAL · IUCLID .i6z (Sample)"
            if (is_exp and st.get("is_sample"))
            else ("EXPERIMENTAL · IUCLID .i6z" if is_exp else "CALC / QSAR · IUCLID .i6z")
        )
        records.append(
            {
                "source_kind": "iuclid",
                "source_label": f"IUCLID: {st.get('dossier_filename') or 'Dossier'}",
                "is_experimental": is_exp,
                "evidence_badge": badge,
                "section": st["section"],
                "endpoint": st["endpoint"],
                "value": st["value_text"],
                "unit": st["unit"],
                "species": st["species"],
                "duration": st["duration"],
                "guideline": st["guideline"],
                "klimisch": st["klimisch_label"] or (f"Klimisch {st['klimisch_score']}" if st["klimisch_score"] else ""),
                "glp": st["glp_compliant"],
                "purpose_flag": st["purpose_flag"],
                "year": st["reference_year"],
                "reference": st["notes"][:140] if st["notes"] else "",
                "iuclid_id": "",
            }
        )

    oecd_exp_count = 0
    oecd_total_corpus = 0
    if isinstance(oecd_payload, dict) and oecd_payload.get("source") == "live_webapi":
        oecd_total_corpus = int(oecd_payload.get("experimental_total_count") or len(oecd_payload.get("experimental_data") or []))
        for rec in (oecd_payload.get("experimental_data") or []):
            if not isinstance(rec, dict):
                continue
            origin = str(rec.get("data_origin") or "experimental_measured")
            is_exp = origin != "in_silico_predicted"
            if is_exp:
                oecd_exp_count += 1
            else:
                in_silico_dossier_count += 1
            db_lbl = str(rec.get("database") or "OECD DB")
            records.append(
                {
                    "source_kind": "oecd",
                    "source_label": f"OECD DB: {db_lbl}",
                    "is_experimental": is_exp,
                    "evidence_badge": f"EXPERIMENTAL · OECD ({db_lbl})" if is_exp else f"IN SILICO · OECD ({db_lbl})",
                    "section": str(rec.get("section") or (str(rec.get("position") or "").split("#", 1)[0]) or "Other"),
                    "endpoint": str(rec.get("endpoint") or ""),
                    "value": str(rec.get("value") or ""),
                    "unit": str(rec.get("unit") or ""),
                    "species": str(rec.get("species") or ""),
                    "duration": str(rec.get("duration") or ""),
                    "guideline": str(rec.get("guideline") or ""),
                    "klimisch": str(rec.get("klimisch") or ""),
                    "glp": str(rec.get("glp") or ""),
                    "purpose_flag": str(rec.get("purpose_flag") or ""),
                    "year": str(rec.get("year") or ""),
                    "reference": str(rec.get("reference") or ""),
                    "iuclid_id": str(rec.get("iuclid_id") or ""),
                }
            )

    wetlab_count = 0
    comp_rows = conn.execute(
        """
        SELECT name, experimental_json, updated_at
        FROM mollab_compounds
        WHERE (canonical_smiles = ? OR (? != '' AND inchikey = ?))
          AND experimental_json IS NOT NULL
          AND experimental_json != '{}'
        ORDER BY updated_at DESC
        LIMIT 5
        """,
        (canon, inchikey, inchikey),
    ).fetchall()
    seen_wl: set[Tuple[str, str]] = set()
    wl_labels = {
        "ic50_nm": ("Human Health / Target Assay", "Target IC50", "nM"),
        "ki_nm": ("Human Health / Target Assay", "Inhibition Constant Ki", "nM"),
        "selectivity_index": ("Human Health / Target Assay", "Selectivity Index", "fold"),
        "resistance_factor": ("Resistance / TSR", "Resistance Factor (RF)", "fold"),
        "tm_shift_c": ("Biophysical Binding", "DSF Thermal Shift ΔTm", "°C"),
        "sol_um": ("Physical Chemical Properties", "Aqueous Solubility", "µM"),
        "clint": ("Human Health Hazards", "Microsomal CLint", "µL/min/mg"),
        "fup": ("ADME / PK", "Plasma Free Fraction (fup)", "fraction"),
        "papp_ab": ("ADME / PK", "Apparent Permeability Papp (A->B)", "1e-6 cm/s"),
        "efflux_ratio": ("ADME / PK", "Efflux Ratio (B->A / A->B)", "ratio"),
        "measured_logs": ("Physical Chemical Properties", "Measured LogS", "log mol/L"),
        "soil_dt50": ("Environmental Fate and Transport", "Measured Soil DT50", "d"),
        "log_koc": ("Environmental Fate and Transport", "Soil Koc", "log L/kg"),
        "soil_koc": ("Environmental Fate and Transport", "Soil Koc", "L/kg"),
        "hydrolysis_dt50_ph7": ("Environmental Fate and Transport", "Hydrolysis DT50 (pH 7)", "d"),
    }
    for cr in comp_rows:
        try:
            exp_obj = json.loads(cr["experimental_json"] or "{}")
        except Exception:
            exp_obj = {}
        if not isinstance(exp_obj, dict):
            continue
        for k, raw_v in exp_obj.items():
            if raw_v in (None, "", []):
                continue
            key_str = str(k)
            val_str = str(raw_v)
            if (key_str, val_str) in seen_wl:
                continue
            seen_wl.add((key_str, val_str))
            wetlab_count += 1
            sec_wl, ep_wl, unit_wl = wl_labels.get(
                key_str.lower(),
                ("Wet-Lab Assay", key_str.replace("_", " ").title(), ""),
            )
            records.append(
                {
                    "source_kind": "wetlab",
                    "source_label": f"MolLab Library ({cr['name']})",
                    "is_experimental": True,
                    "evidence_badge": "EXPERIMENTAL · Wet-Lab Assay",
                    "section": sec_wl,
                    "endpoint": ep_wl,
                    "value": val_str,
                    "unit": unit_wl,
                    "species": "",
                    "duration": "",
                    "guideline": "Internal Assay Plate",
                    "klimisch": "",
                    "glp": "",
                    "purpose_flag": "wet-lab measured",
                    "year": str(cr["updated_at"] or "")[:10],
                    "reference": f"Compound '{cr['name']}' experimental record",
                    "iuclid_id": "",
                }
            )

    # Build Predicted vs. Measured calibration pairs
    env_cached = load_cache(conn, f"env_fate:v1:latest:{canon}", ttl_seconds=0)
    predicted_vs_measured: List[Dict[str, Any]] = []
    seen_props: set[str] = set()

    def _find_exp(kw_tuple: Tuple[str, ...]) -> Optional[Dict[str, Any]]:
        for r in records:
            if not r["is_experimental"]:
                continue
            ep_l = (r["endpoint"] or "").lower()
            pos_l = (r["section"] or "").lower()
            if any(kw in ep_l or kw in pos_l for kw in kw_tuple) and r["value"]:
                return r
        return None

    m_logp = _find_exp(("log kow", "kow", "partition coefficient", "logp"))
    if m_logp and "logkow" not in seen_props:
        seen_props.add("logkow")
        predicted_vs_measured.append(
            {
                "property": "Lipophilicity (Log Kow / cLogP)",
                "predicted_value": f"{desc.get('clogp', '—')}",
                "predicted_source": "RDKit Wildman-Crippen (In Silico)",
                "measured_value": f"{m_logp['value']} {m_logp['unit']}".strip(),
                "measured_source": m_logp["source_label"],
                "evidence_badge": m_logp["evidence_badge"],
                "klimisch": m_logp["klimisch"],
            }
        )

    m_pka = _find_exp(("pka", "dissociation constant"))
    if m_pka and "pka" not in seen_props:
        seen_props.add("pka")
        pred_pka = ion.get("acidic_pka") if ion.get("acidic_pka") is not None else ion.get("basic_pka")
        predicted_vs_measured.append(
            {
                "property": "Acid/Base pKa",
                "predicted_value": f"{pred_pka}" if pred_pka is not None else "—",
                "predicted_source": "MolLab SMARTS pKa Estimator (In Silico)",
                "measured_value": f"{m_pka['value']} {m_pka['unit']}".strip(),
                "measured_source": m_pka["source_label"],
                "evidence_badge": m_pka["evidence_badge"],
                "klimisch": m_pka["klimisch"],
            }
        )

    m_sol = _find_exp(("water solubility",))
    if m_sol and "sol" not in seen_props:
        seen_props.add("sol")
        esol_mg_l = desc.get("esol_mg_l") or desc.get("esol_mg_ml")
        pred_sol = f"{round(float(desc['esol_mg_ml']) * 1000.0, 1)} mg/L" if desc.get("esol_mg_ml") is not None else f"LogS {desc.get('esol_logs', '—')}"
        predicted_vs_measured.append(
            {
                "property": "Water Solubility",
                "predicted_value": pred_sol if esol_mg_l is not None or desc.get("esol_logs") is not None else "—",
                "predicted_source": "ESOL Delaney (In Silico)",
                "measured_value": f"{m_sol['value']} {m_sol['unit']}".strip(),
                "measured_source": m_sol["source_label"],
                "evidence_badge": m_sol["evidence_badge"],
                "klimisch": m_sol["klimisch"],
            }
        )

    if isinstance(env_cached, dict):
        m_dt50 = _find_exp(("soil dt50", "biodegradation in soil"))
        if m_dt50 and "dt50" not in seen_props and env_cached.get("soil_dt50_days") is not None:
            seen_props.add("dt50")
            predicted_vs_measured.append(
                {
                    "property": "Soil Aerobic DT50",
                    "predicted_value": f"{env_cached['soil_dt50_days']} d",
                    "predicted_source": "MolLab Env Fate Model (In Silico)",
                    "measured_value": f"{m_dt50['value']} {m_dt50['unit']}".strip(),
                    "measured_source": m_dt50["source_label"],
                    "evidence_badge": m_dt50["evidence_badge"],
                    "klimisch": m_dt50["klimisch"],
                }
            )
        m_koc = _find_exp(("soil koc", "adsorption/desorption", "koc"))
        if m_koc and "koc" not in seen_props and env_cached.get("log_koc_ph75") is not None:
            seen_props.add("koc")
            pred_koc = round(10.0 ** float(env_cached["log_koc_ph75"]), 1)
            predicted_vs_measured.append(
                {
                    "property": "Soil Adsorption (Koc)",
                    "predicted_value": f"{pred_koc} mL/g (log Koc {env_cached['log_koc_ph75']})",
                    "predicted_source": "MolLab pH-Aware Koc Model (In Silico)",
                    "measured_value": f"{m_koc['value']} {m_koc['unit']}".strip(),
                    "measured_source": m_koc["source_label"],
                    "evidence_badge": m_koc["evidence_badge"],
                    "klimisch": m_koc["klimisch"],
                }
            )

    experimental_count = sum(1 for r in records if r["is_experimental"])
    return {
        "canonical_smiles": canon,
        "inchikey": inchikey,
        "cas": eff_cas or None,
        "experimental_count": experimental_count,
        "in_silico_dossier_count": in_silico_dossier_count,
        "iuclid_count": iuclid_count,
        "oecd_experimental_count": oecd_exp_count,
        "oecd_total_corpus_count": oecd_total_corpus,
        "wetlab_count": wetlab_count,
        "records": records,
        "predicted_vs_measured": predicted_vs_measured,
    }


def _parse_first_float(raw_val: Any) -> Optional[float]:
    if raw_val is None:
        return None
    s = str(raw_val).replace(",", "").strip()
    if not s:
        return None
    nums = re.findall(r"[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", s)
    if not nums:
        return None
    try:
        vals = [float(x) for x in nums[:2]]
    except ValueError:
        return None
    if len(vals) == 2 and ("–" in s or "-" in s or " to " in s.lower()):
        return round((vals[0] + vals[1]) / 2.0, 4)
    val = vals[0]
    return None if (math.isnan(val) or math.isinf(val)) else val


def _normalize_dt50_days(val: float, unit: str) -> Optional[float]:
    if val <= 0:
        return None
    u = (unit or "").strip().lower()
    if any(k in u for k in ("hr", "hour", " h")):
        return round(max(0.1, val / 24.0), 2)
    if u in {"h", "hr", "hrs"}:
        return round(max(0.1, val / 24.0), 2)
    if "min" in u:
        return round(max(0.1, val / 1440.0), 2)
    if "wk" in u or "week" in u:
        return round(min(1000.0, val * 7.0), 2)
    if "mo" in u:
        return round(min(1000.0, val * 30.0), 2)
    if "yr" in u or "year" in u:
        return round(min(1000.0, val * 365.0), 2)
    return round(min(1000.0, val), 2)


def _normalize_conc_mg_l(val: float, unit: str) -> Optional[float]:
    if val <= 0:
        return None
    u = (unit or "").strip().lower()
    if "µg/l" in u or "ug/l" in u or "ppb" in u:
        return round(val / 1000.0, 5)
    if "ng/l" in u:
        return round(val / 1_000_000.0, 6)
    if u == "g/l" or "mg/ml" in u:
        return round(val * 1000.0, 4)
    return round(val, 4)


def _normalize_log_koc(val: float, unit: str, endpoint: str) -> Optional[float]:
    if val <= 0:
        return None
    u = (unit or "").strip().lower()
    ep = (endpoint or "").strip().lower()
    if ("log" in u or "log koc" in ep or "logkfoc" in ep) and val <= 7.0:
        return round(max(0.0, min(6.5, val)), 2)
    return round(max(0.0, min(6.5, math.log10(max(1.0, val)))), 2)


def _normalize_bee_ug(val: float, unit: str) -> Optional[float]:
    if val <= 0:
        return None
    u = (unit or "").strip().lower()
    if "ng" in u:
        return round(val / 1000.0, 4)
    if "mg" in u:
        return round(val * 1000.0, 2)
    return round(val, 3)


def _record_priority_rank(rec: Dict[str, Any]) -> Tuple[int, float]:
    sk = str(rec.get("source_kind") or "")
    kl = str(rec.get("klimisch") or "").strip()
    m = re.match(r"^\s*([1-4])\b", kl)
    k_num = int(m.group(1)) if m else 9
    if sk == "iuclid":
        tier = 0 if k_num == 1 else (1 if k_num == 2 else 3)
    elif sk == "wetlab":
        tier = 2
    else:
        tier = 4 if k_num <= 2 else 5
    return (tier, float(k_num))


def extract_experimental_env_anchors(
    conn: sqlite3.Connection,
    smiles: str,
    *,
    cas: Optional[str] = None,
) -> Dict[str, Any]:
    """Extract highest-reliability experimental anchors (Soil DT50, log Koc, Aquatic EC50, Bee LD50)."""
    ev = get_compound_experimental_evidence(conn, smiles, cas=cas, include_live_oecd=False)
    exp_recs = [r for r in (ev.get("records") or []) if r.get("is_experimental")]
    if not exp_recs:
        return {"anchors": {}, "anchor_signature": "none"}

    dt50_cands: List[Tuple[Tuple[int, float], float, Dict[str, Any]]] = []
    koc_cands: List[Tuple[Tuple[int, float], float, Dict[str, Any]]] = []
    aq_cands: List[Tuple[Tuple[int, float], float, Dict[str, Any]]] = []
    bee_cands: List[Tuple[Tuple[int, float], float, Dict[str, Any]]] = []

    for r in exp_recs:
        ep = str(r.get("endpoint") or "").lower()
        sec = str(r.get("section") or "").lower()
        src_lbl = str(r.get("source_label") or "").lower()
        sp = str(r.get("species") or "").lower()
        val_txt = str(r.get("value") or "")
        unit_txt = str(r.get("unit") or "")
        num = _parse_first_float(val_txt)
        if num is None or num <= 0:
            continue
        rank = _record_priority_rank(r)

        if (
            any(tok in ep for tok in ("soil dt50", "biodegradation in soil", "measured soil dt50"))
            or (ep == "dt50" and ("soil" in src_lbl or "soil" in sec))
        ):
            dt_days = _normalize_dt50_days(num, unit_txt)
            if dt_days is not None:
                dt50_cands.append((rank, dt_days, r))
        elif any(tok in ep for tok in ("soil koc", "adsorption/desorption", "kfoc")) or ep in ("koc", "kos"):
            lk = _normalize_log_koc(num, unit_txt, ep)
            if lk is not None:
                koc_cands.append((rank, lk, r))
        elif any(tok in f"{ep} {sp}" for tok in ("honeybee", "apis mellifera", "arthropod", "bee ")) and (
            "ld50" in ep or "ug/bee" in unit_txt.lower() or "µg/bee" in unit_txt.lower()
        ):
            bee_ug = _normalize_bee_ug(num, unit_txt)
            if bee_ug is not None:
                bee_cands.append((rank, bee_ug, r))
        elif "ecotox" in sec and any(tok in ep for tok in ("ec50", "lc50", "erc50")) and any(
            tok in f"{ep} {sp}" for tok in ("daphnia", "fish", "algae", "aquatic", "oncorhynchus", "pimephales", "raphidocelis", "pseudokirchneriella")
        ):
            mg_l = _normalize_conc_mg_l(num, unit_txt)
            if mg_l is not None:
                aq_cands.append((rank, mg_l, r))

    anchors: Dict[str, Dict[str, Any]] = {}

    def _pack(param: str, val: float, disp_unit: str, rec: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "parameter": param,
            "value": val,
            "display_value": f"{val} {disp_unit}".strip(),
            "unit": disp_unit,
            "source_badge": str(rec.get("evidence_badge") or "EXPERIMENTAL"),
            "source_label": str(rec.get("source_label") or ""),
            "klimisch": str(rec.get("klimisch") or ""),
            "guideline": str(rec.get("guideline") or ""),
        }

    if dt50_cands:
        dt50_cands.sort(key=lambda x: x[0])
        _, v, rec = dt50_cands[0]
        anchors["soil_dt50_days"] = _pack("Soil Aerobic DT50", v, "d", rec)
    if koc_cands:
        koc_cands.sort(key=lambda x: x[0])
        _, v, rec = koc_cands[0]
        anchors["log_koc"] = _pack("Soil Adsorption (log Koc)", v, "log mL/g", rec)
    if aq_cands:
        # Prefer Klimisch 1/2 IUCLID/OECD tier first, then most sensitive species (min EC50)
        aq_cands.sort(key=lambda x: (x[0][0], x[1]))
        _, v, rec = aq_cands[0]
        anchors["aquatic_ec50_mg_l"] = _pack("Aquatic Acute EC50/LC50", v, "mg/L", rec)
    if bee_cands:
        bee_cands.sort(key=lambda x: (x[0][0], x[1]))
        _, v, rec = bee_cands[0]
        anchors["bee_ld50_ug_bee"] = _pack("Honeybee Acute LD50", v, "µg/bee", rec)

    if not anchors:
        sig = "none"
    else:
        sig = "|".join(f"{k}={anchors[k]['value']}" for k in sorted(anchors.keys()))
    return {"anchors": anchors, "anchor_signature": sig}


_QSAR_ENDPOINT_SPECS: Dict[str, Dict[str, Any]] = {
    "log_kow": {
        "label": "Experimental Log Kow",
        "units": "log Pow",
        "keywords": ("log kow", "partition coefficient", "log p", "logp", "log pow", "kow"),
        "wetlab_keys": (),
    },
    "water_solubility": {
        "label": "Experimental Water Solubility (mg/L)",
        "units": "mg/L",
        "keywords": ("water solubility",),
        "wetlab_keys": ("sol_um",),
    },
    "soil_dt50": {
        "label": "Experimental Soil DT50 (days)",
        "units": "d",
        "keywords": ("soil dt50", "biodegradation in soil", "measured soil dt50", "dt50"),
        "wetlab_keys": ("soil_dt50",),
    },
    "soil_koc": {
        "label": "Experimental Soil log Koc",
        "units": "log mL/g",
        "keywords": ("soil koc", "adsorption/desorption", "kfoc", "koc", "kos"),
        "wetlab_keys": (),
    },
    "aquatic_ec50": {
        "label": "Experimental Aquatic EC50/LC50 (mg/L)",
        "units": "mg/L",
        "keywords": ("aquatic invertebrate", "fish acute", "algae", "lc50", "ec50", "erc50"),
        "wetlab_keys": (),
    },
    "bee_ld50": {
        "label": "Experimental Honeybee LD50 (µg/bee)",
        "units": "µg/bee",
        "keywords": ("honeybee", "arthropod", "bee oral", "bee contact"),
        "wetlab_keys": (),
    },
    "pka": {
        "label": "Experimental pKa",
        "units": "pKa",
        "keywords": ("pka", "dissociation constant"),
        "wetlab_keys": (),
    },
}


def _normalize_qsar_endpoint_value(ep_key: str, val: float, unit: str, endpoint_str: str) -> Optional[float]:
    if ep_key == "water_solubility":
        return _normalize_conc_mg_l(val, unit)
    if ep_key == "soil_dt50":
        return _normalize_dt50_days(val, unit)
    if ep_key == "soil_koc":
        return _normalize_log_koc(val, unit, endpoint_str)
    if ep_key == "aquatic_ec50":
        return _normalize_conc_mg_l(val, unit)
    if ep_key == "bee_ld50":
        return _normalize_bee_ug(val, unit)
    return round(val, 4)


def extract_experimental_qsar_dataset(
    conn: sqlite3.Connection,
    endpoint_key: str = "log_kow",
    *,
    max_klimisch: Optional[int] = 2,
    include_oecd: bool = True,
    include_wetlab: bool = True,
    custom_query: str = "",
) -> Dict[str, Any]:
    """Collect deduplicated experimental records across IUCLID, Wet-Lab & OECD DB ready for Train Local QSAR."""
    clean_custom = (custom_query or "").strip()
    eff_key = (endpoint_key or "log_kow").strip().lower()
    spec = _QSAR_ENDPOINT_SPECS.get(eff_key)
    if clean_custom:
        ep_label = f"Experimental: {clean_custom}"
        ep_units = spec["units"] if spec else ""
        keywords = tuple(tok.strip().lower() for tok in clean_custom.split(",") if tok.strip())
        wetlab_keys: Tuple[str, ...] = spec["wetlab_keys"] if spec else ()
    elif spec:
        ep_label = spec["label"]
        ep_units = spec["units"]
        keywords = spec["keywords"]
        wetlab_keys = spec["wetlab_keys"]
    else:
        ep_label = f"Experimental: {eff_key}"
        ep_units = ""
        keywords = (eff_key,)
        wetlab_keys = ()

    candidates: Dict[str, Tuple[int, Dict[str, Any]]] = {}

    def _keep_candidate(canon: str, priority: int, row_obj: Dict[str, Any]) -> None:
        prev = candidates.get(canon)
        if prev is None or priority < prev[0]:
            candidates[canon] = (priority, row_obj)

    # 1. IUCLID .i6z experimental_iuclid studies only (strictly excludes QSAR/calc records)
    iuc_rows = conn.execute(
        """
        SELECT s.*, d.is_sample AS dossier_is_sample
        FROM mollab_iuclid_studies s
        LEFT JOIN mollab_iuclid_dossiers d ON d.id = s.dossier_id
        WHERE s.data_origin = 'experimental_iuclid'
          AND s.canonical_smiles != ''
        ORDER BY COALESCE(s.klimisch_score, 9) ASC, s.id ASC
        """
    ).fetchall()
    for r in iuc_rows:
        ks = r["klimisch_score"]
        if max_klimisch is not None and ks is not None and int(ks) > int(max_klimisch):
            continue
        ep_name = str(r["endpoint"] or "")
        if not any(kw in ep_name.lower() for kw in keywords):
            continue
        raw_num = r["numeric_value"] if r["numeric_value"] is not None else _parse_first_float(r["value_text"])
        if raw_num is None:
            continue
        norm_v = _normalize_qsar_endpoint_value(eff_key, float(raw_num), str(r["unit"] or ""), ep_name)
        if norm_v is None:
            continue
        canon = str(r["canonical_smiles"])
        prio = 0 if ks == 1 else (1 if ks == 2 else 3)
        badge = "EXPERIMENTAL · IUCLID .i6z (Sample)" if r["dossier_is_sample"] else "EXPERIMENTAL · IUCLID .i6z"
        _keep_candidate(
            canon,
            prio,
            {
                "name": str(r["substance_name"] or canon[:24]),
                "canonical_smiles": canon,
                "value": norm_v,
                "unit": ep_units or str(r["unit"] or ""),
                "source_badge": badge,
                "klimisch": str(r["klimisch_label"] or (f"Klimisch {ks}" if ks else "")),
                "endpoint": ep_name,
                "_kind": "iuclid",
            },
        )

    # 2. Wet-Lab saved records on mollab_compounds
    if include_wetlab and (wetlab_keys or clean_custom):
        comp_rows = conn.execute(
            """
            SELECT name, canonical_smiles, experimental_json
            FROM mollab_compounds
            WHERE experimental_json IS NOT NULL AND experimental_json != '{}' AND canonical_smiles != ''
            """
        ).fetchall()
        for cr in comp_rows:
            try:
                exp_obj = json.loads(cr["experimental_json"] or "{}")
            except Exception:
                continue
            if not isinstance(exp_obj, dict):
                continue
            for wk, wv in exp_obj.items():
                wk_l = str(wk).lower()
                if wetlab_keys and wk_l not in wetlab_keys:
                    continue
                if not wetlab_keys and not any(kw in wk_l for kw in keywords):
                    continue
                fval = _parse_first_float(wv)
                if fval is None:
                    continue
                if wk_l == "sol_um":
                    # Not convertible without MW; store direct value only if custom/compatible
                    continue
                canon = str(cr["canonical_smiles"])
                _keep_candidate(
                    canon,
                    2,
                    {
                        "name": str(cr["name"] or canon[:24]),
                        "canonical_smiles": canon,
                        "value": round(float(fval), 4),
                        "unit": ep_units,
                        "source_badge": "EXPERIMENTAL · Wet-Lab",
                        "klimisch": "",
                        "endpoint": wk,
                        "_kind": "wetlab",
                    },
                )

    # 3. Cached OECD Toolbox experimental DB hits (strictly excludes in_silico_predicted)
    if include_oecd:
        cache_rows = conn.execute(
            """
            SELECT cache_key, payload_json
            FROM mollab_cache
            WHERE cache_key LIKE 'oecd:v2:latest:%' OR cache_key LIKE 'oecd:v1:latest:%'
            ORDER BY CASE WHEN cache_key LIKE 'oecd:v2:latest:%' THEN 0 ELSE 1 END
            """
        ).fetchall()
        seen_oecd_canon: set[str] = set()
        for cr in cache_rows:
            try:
                payload = json.loads(cr["payload_json"] or "{}")
            except Exception:
                continue
            if not isinstance(payload, dict) or payload.get("source") != "live_webapi":
                continue
            canon = str(payload.get("canonical_smiles") or "")
            if not canon or canon in seen_oecd_canon:
                continue
            seen_oecd_canon.add(canon)
            cname = str(payload.get("name") or (payload.get("registered_names") or [canon[:24]])[0])
            for rec in (payload.get("experimental_data") or []):
                if not isinstance(rec, dict) or rec.get("data_origin") == "in_silico_predicted":
                    continue
                kl_str = str(rec.get("klimisch") or "").strip()
                m_kl = re.match(r"^\s*([1-4])\b", kl_str)
                if max_klimisch is not None and m_kl and int(m_kl.group(1)) > int(max_klimisch):
                    continue
                ep_str = str(rec.get("endpoint") or "")
                sec_str = str(rec.get("section") or "")
                db_str = str(rec.get("database") or "")
                pos_str = str(rec.get("position") or "")
                unit_str = str(rec.get("unit") or "").strip()
                ep_low = ep_str.lower()
                combo_low = f"{ep_str} {db_str} {pos_str} {sec_str}".lower()
                if eff_key == "soil_dt50" and not clean_custom:
                    if not (
                        any(tok in combo_low for tok in ("soil dt50", "biodegradation in soil", "measured soil dt50"))
                        or ("dt50" in ep_low and "soil" in combo_low)
                    ):
                        continue
                elif eff_key == "aquatic_ec50" and not clean_custom:
                    if not (any(kw in ep_low for kw in keywords) and "ecotox" in sec_str.lower()):
                        continue
                    u_low = unit_str.lower()
                    if u_low and not any(tok in u_low for tok in ("mg/l", "ug/l", "µg/l", "g/l", "ng/l", "ppm", "ppb")):
                        continue
                elif eff_key in ("log_kow", "water_solubility", "soil_koc", "pka") and not clean_custom:
                    if not any(kw in ep_low for kw in keywords):
                        continue
                else:
                    if not any(kw in combo_low for kw in keywords):
                        continue
                fval = _parse_first_float(rec.get("value"))
                if fval is None:
                    continue
                norm_v = _normalize_qsar_endpoint_value(eff_key, float(fval), unit_str, ep_str)
                if norm_v is None:
                    continue
                k_val = int(m_kl.group(1)) if m_kl else 9
                _keep_candidate(
                    canon,
                    4 if k_val <= 2 else 5,
                    {
                        "name": cname,
                        "canonical_smiles": canon,
                        "value": norm_v,
                        "unit": ep_units or str(rec.get("unit") or ""),
                        "source_badge": f"EXPERIMENTAL · OECD ({rec.get('database') or 'DB'})",
                        "klimisch": kl_str,
                        "endpoint": ep_str,
                        "_kind": "oecd",
                    },
                )

    rows_out: List[Dict[str, Any]] = []
    iuclid_rows = 0
    oecd_rows = 0
    wetlab_rows = 0
    lines: List[str] = []
    for _, item in sorted(candidates.values(), key=lambda x: (x[0], x[1]["name"])):
        kind = item.pop("_kind")
        if kind == "iuclid":
            iuclid_rows += 1
        elif kind == "oecd":
            oecd_rows += 1
        elif kind == "wetlab":
            wetlab_rows += 1
        rows_out.append(item)
        safe_nm = item["name"].replace(",", " ")
        lines.append(f"{item['canonical_smiles']}, {item['value']}, {safe_nm}")

    return {
        "endpoint_key": eff_key,
        "endpoint_label": ep_label,
        "units": ep_units,
        "row_count": len(rows_out),
        "iuclid_rows": iuclid_rows,
        "oecd_rows": oecd_rows,
        "wetlab_rows": wetlab_rows,
        "labeled_text": "\n".join(lines),
        "rows": rows_out,
    }

