"""Security-friendly native Office (.xlsx, .pptx) and chemistry (.sdf) series exporters."""

from __future__ import annotations

import io
from typing import Any, Dict, List, Optional, Tuple

import openpyxl
from openpyxl.drawing.image import Image as XLImage
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
from rdkit import Chem
from rdkit.Chem import AllChem, Draw

from .dossier_pack import _parse_dmta_from_notes_and_tags


def _mol_png_bytes(
    smiles: str,
    highlight_atoms: Optional[List[int]] = None,
    size: Tuple[int, int] = (240, 150),
) -> Optional[bytes]:
    """Render a 2D chemical depiction PNG using RDKit + Pillow."""
    mol = Chem.MolFromSmiles((smiles or "").strip())
    if mol is None:
        return None
    n_atoms = mol.GetNumAtoms()
    hl = sorted({int(i) for i in (highlight_atoms or []) if 0 <= int(i) < n_atoms})
    try:
        pil_img = Draw.MolToImage(mol, size=size, highlightAtoms=hl or None)
        buf = io.BytesIO()
        pil_img.save(buf, format="PNG")
        return buf.getvalue()
    except Exception:
        return None


def _seed_meta_map(pack: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    seed_compounds: List[Dict[str, Any]] = (pack.get("seed") or {}).get("compounds") or []
    out: Dict[str, Dict[str, Any]] = {}
    for sc in seed_compounds:
        s_key = str(sc.get("canonical_smiles") or sc.get("smiles") or "").strip()
        if s_key and s_key not in out:
            out[s_key] = sc
    return out


def _extract_moa_label(hz_full: Dict[str, Any]) -> str:
    moa_pred = hz_full.get("moa_prediction") or {}
    moa_exact = moa_pred.get("exact_match") or {}
    if moa_exact:
        return f"{moa_exact.get('code_display', '')} ({moa_exact.get('moa_label', '')})".strip()
    if moa_pred.get("predicted_code"):
        return f"{moa_pred.get('predicted_code', '')} ({moa_pred.get('predicted_moa_label', '')})".strip()
    return "—"


def _extract_reg_flag(hz_sum: Dict[str, Any], hz_full: Dict[str, Any]) -> str:
    if hz_sum.get("regulatory_flag"):
        return str(hz_sum["regulatory_flag"])
    if (hz_full.get("efsa_regulatory") or {}).get("banned_or_flagged_proximity"):
        return "Flagged"
    return "Clean"


def render_series_excel_bytes(pack: Dict[str, Any]) -> bytes:
    """Export series profiles, embedded 2D depictions, ADMET/Fate, Experimental Evidence, and MMPs to .xlsx."""
    wb = openpyxl.Workbook()
    profiles_list = list((pack.get("profiles") or {}).values())
    hz_summaries = pack.get("hazard_summaries") or {}
    crop_hazards = pack.get("crop_hazards") or {}
    pbpk_map = pack.get("baseline_pbpk") or {}
    env_fate_map = pack.get("env_fate") or {}
    oecd_map = pack.get("oecd") or {}
    exp_ev_map = pack.get("experimental_evidence") or {}
    plant_bk_map = pack.get("plant_biokinetics") or {}
    mmps_list = pack.get("mmps") or []
    seed_meta = _seed_meta_map(pack)

    header_fill = PatternFill("solid", fgColor="0F172A")
    header_font = Font(bold=True, color="F8FAFC", size=10)
    zebra_fill = PatternFill("solid", fgColor="F8FAFC")
    wrap_align = Alignment(vertical="center", wrap_text=True)

    dmta_fills = {
        "lead": PatternFill("solid", fgColor="DCFCE7"),
        "followup": PatternFill("solid", fgColor="E0F2FE"),
        "synthesize": PatternFill("solid", fgColor="EDE9FE"),
        "dropped": PatternFill("solid", fgColor="FEE2E2"),
    }

    # Sheet 1: Summary Matrix with embedded 2D structure thumbnails
    ws1 = wb.active
    ws1.title = "Summary Matrix"
    headers1 = [
        "2D Structure",
        "Name",
        "DMTA Status",
        "DMTA Rationale",
        "Formula",
        "MW",
        "cLogP",
        "LogD7.4",
        "TPSA",
        "QED",
        "SA",
        "Rules / Tice",
        "Agro / Mobility",
        "MoA Class",
        "Alerts",
        "Soil DT50 (d)",
        "GUS",
        "PMT",
        "Bee Risk",
        "EPA Aquatic",
        "Data Basis",
        "Canonical SMILES",
    ]
    ws1.append(headers1)
    ws1.freeze_panes = "A2"
    ws1.row_dimensions[1].height = 24
    for col_idx in range(1, len(headers1) + 1):
        cell = ws1.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    widths1 = [22, 20, 14, 30, 14, 9, 9, 9, 9, 8, 8, 14, 24, 22, 9, 12, 8, 14, 12, 14, 18, 36]
    for idx, w in enumerate(widths1, start=1):
        ws1.column_dimensions[get_column_letter(idx)].width = w

    kept_buffers: List[io.BytesIO] = []
    for row_idx, prof in enumerate(profiles_list, start=2):
        canon = prof["canonical_smiles"]
        d = prof["descriptors"]
        agro = prof.get("agro") or {}
        hz_sum = hz_summaries.get(canon) or {}
        hz_full = crop_hazards.get(canon) or {}
        ef = env_fate_map.get(canon) or {}
        ef_exp = ef.get("exposure") or {}
        exp_ev = exp_ev_map.get(canon) or {}
        sc = seed_meta.get(canon) or {}
        dmta_key, dmta_note = _parse_dmta_from_notes_and_tags(
            str(sc.get("notes") or ""), list(sc.get("tags") or [])
        )
        tice_pass = agro.get("tice_herbicide_pass")
        rule_str = (
            "Tice Pass"
            if tice_pass is True
            else (
                "Tice Flag"
                if tice_pass is False
                else f"Lipinski {4 - int((prof.get('rules') or {}).get('lipinski_violations', 0))}/4"
            )
        )
        mob_str = agro.get("mobility_class") or (prof.get("boiled_egg") or {}).get("region") or "—"
        moa_str = _extract_moa_label(hz_full)
        alerts_list = prof.get("alerts") or []
        dt50_val = ef.get("soil_dt50_days") if ef else agro.get("soil_dt50_days")
        gus_val = ef_exp.get("gus_at_ph") if ef_exp else agro.get("gus_score")
        pmt_str = ef.get("pmt_status") or agro.get("pmt_status") or "—"
        bee_risk = hz_sum.get("bee_tox_risk") or (hz_full.get("bee_toxicity") or {}).get("risk_level") or "—"
        aq_min = hz_sum.get("min_aquatic_mg_l")
        aq_str = f"{aq_min:.2f} mg/L" if isinstance(aq_min, (int, float)) else (hz_sum.get("aquatic_ecotox_level") or "—")
        exp_cnt = int(exp_ev.get("experimental_count") or 0)
        basis_str = f"Exp ({exp_cnt}) + In Silico" if exp_cnt > 0 else "In Silico Only"

        ws1.append(
            [
                "",
                prof.get("name", ""),
                dmta_key.upper() if dmta_key else "",
                dmta_note,
                prof.get("formula", ""),
                d.get("mw"),
                d.get("clogp"),
                d.get("logd_74"),
                d.get("tpsa"),
                d.get("qed"),
                d.get("sa_score"),
                rule_str,
                mob_str,
                moa_str,
                len(alerts_list),
                dt50_val,
                gus_val,
                pmt_str,
                bee_risk,
                aq_str,
                basis_str,
                canon,
            ]
        )
        ws1.row_dimensions[row_idx].height = 76
        for c_i in range(1, len(headers1) + 1):
            cell = ws1.cell(row=row_idx, column=c_i)
            cell.alignment = wrap_align
            if row_idx % 2 == 1:
                cell.fill = zebra_fill
        if dmta_key and dmta_key in dmta_fills:
            ws1.cell(row=row_idx, column=3).fill = dmta_fills[dmta_key]
            ws1.cell(row=row_idx, column=3).font = Font(bold=True, size=9)
        if exp_cnt > 0:
            ws1.cell(row=row_idx, column=21).fill = PatternFill("solid", fgColor="D1FAE5")

        alert_atoms: List[int] = []
        for al in alerts_list:
            alert_atoms.extend(al.get("atom_indices") or [])
        png = _mol_png_bytes(canon, highlight_atoms=alert_atoms, size=(150, 96))
        if png:
            img_buf = io.BytesIO(png)
            kept_buffers.append(img_buf)
            xl_img = XLImage(img_buf)
            xl_img.width = 144
            xl_img.height = 92
            ws1.add_image(xl_img, f"A{row_idx}")

    # Sheet 2: ADMET, Plant Biokinetics & Environmental Fate
    ws2 = wb.create_sheet("ADMET & Env Fate")
    headers2 = [
        "Compound",
        "ADMET Abs",
        "ADMET Tox",
        "ADMET DrugLike",
        "hERG %",
        "DILI %",
        "AMES %",
        "Oral F %",
        "Oral t1/2 (h)",
        "Soil DT50 (d)",
        "log Koc",
        "GUS",
        "PMT Status",
        "Degradate Traps",
        "EU Verdict",
        "US Verdict",
        "Brazil Class",
        "Plant Translocation",
        "TSCF",
        "Kleier Phloem",
        "24h Uptake %",
        "OECD Cramer / Verhaar / Alerts",
    ]
    ws2.append(headers2)
    ws2.freeze_panes = "A2"
    for c_i in range(1, len(headers2) + 1):
        cell = ws2.cell(row=1, column=c_i)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    for prof in profiles_list:
        canon = prof["canonical_smiles"]
        admet_blk = prof.get("admet") or {}
        ad_sum = admet_blk.get("summary") or {}
        ad_raw = admet_blk.get("raw") or {}
        nca = (pbpk_map.get(canon) or {}).get("nca") or {}
        ef = env_fate_map.get(canon) or {}
        ef_exp = ef.get("exposure") or {}
        jmap = {str(j.get("jurisdiction", "")): str(j.get("verdict", "")) for j in (ef.get("jurisdictions") or [])}
        plant_bk = plant_bk_map.get(canon) or {}
        oecd = oecd_map.get(canon) or {}
        oh = oecd.get("headline") or {}
        oecd_summary = (
            f"{oh.get('cramer_class', '—')} | {oh.get('verhaar_class', '—')} | {oecd.get('active_alert_count', 0)}/{oecd.get('total_profilers', 0)}"
            if oecd
            else "—"
        )
        ws2.append(
            [
                prof.get("name", ""),
                ad_sum.get("absorption_score"),
                ad_sum.get("tox_safety_score"),
                ad_sum.get("druglike_score"),
                round(float(ad_raw["hERG"]) * 100, 1) if isinstance(ad_raw.get("hERG"), (int, float)) else None,
                round(float(ad_raw["DILI"]) * 100, 1) if isinstance(ad_raw.get("DILI"), (int, float)) else None,
                round(float(ad_raw["AMES"]) * 100, 1) if isinstance(ad_raw.get("AMES"), (int, float)) else None,
                nca.get("bioavailability_pct"),
                nca.get("half_life_hr"),
                ef.get("soil_dt50_days"),
                ef_exp.get("log_koc_at_ph"),
                ef_exp.get("gus_at_ph"),
                ef.get("pmt_status"),
                ef.get("degradate_trap_count"),
                jmap.get("EU"),
                jmap.get("US"),
                jmap.get("Brazil"),
                plant_bk.get("translocation_class"),
                plant_bk.get("tscf"),
                plant_bk.get("kleier_phloem_index"),
                plant_bk.get("foliar_uptake_pct"),
                oecd_summary,
            ]
        )
    for idx in range(1, len(headers2) + 1):
        ws2.column_dimensions[get_column_letter(idx)].width = 16 if idx != 1 and idx != len(headers2) else 26

    # Sheet 3: Experimental Evidence
    ws3 = wb.create_sheet("Experimental Evidence")
    headers3 = [
        "Compound",
        "Data Origin",
        "Experimental?",
        "Section",
        "Endpoint",
        "Value",
        "Unit",
        "Species",
        "Duration",
        "Guideline",
        "Klimisch",
        "GLP",
        "Year",
    ]
    ws3.append(headers3)
    ws3.freeze_panes = "A2"
    for c_i in range(1, len(headers3) + 1):
        cell = ws3.cell(row=1, column=c_i)
        cell.fill = header_fill
        cell.font = header_font
    for prof in profiles_list:
        canon = prof["canonical_smiles"]
        recs = (exp_ev_map.get(canon) or {}).get("records") or []
        for rec in recs:
            ws3.append(
                [
                    prof.get("name", ""),
                    rec.get("evidence_badge", ""),
                    "Yes" if rec.get("is_experimental") else "In Silico",
                    rec.get("section", ""),
                    rec.get("endpoint", ""),
                    rec.get("value", ""),
                    rec.get("unit", ""),
                    rec.get("species", ""),
                    rec.get("duration", ""),
                    rec.get("guideline", ""),
                    rec.get("klimisch", ""),
                    rec.get("glp", ""),
                    rec.get("year", ""),
                ]
            )
    for idx in range(1, len(headers3) + 1):
        ws3.column_dimensions[get_column_letter(idx)].width = 18

    # Sheet 4: MMP Cliff Transforms
    ws4 = wb.create_sheet("MMP Cliff Transforms")
    headers4 = ["R-Group Transform", "Pairs", "Example Pairs", "ΔcLogP", "ΔTPSA", "ΔQED", "ΔhERG"]
    ws4.append(headers4)
    ws4.freeze_panes = "A2"
    for c_i in range(1, len(headers4) + 1):
        cell = ws4.cell(row=1, column=c_i)
        cell.fill = header_fill
        cell.font = header_font
    for m in mmps_list:
        ws4.append(
            [
                m.get("transform", ""),
                m.get("pair_count", 1),
                ", ".join(str(p) for p in (m.get("example_pairs") or [])),
                m.get("mean_delta_clogp"),
                m.get("mean_delta_tpsa"),
                m.get("mean_delta_qed"),
                m.get("mean_delta_herg"),
            ]
        )
    ws4.column_dimensions["A"].width = 34
    ws4.column_dimensions["C"].width = 38

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def _add_textbox(
    slide,
    left: float,
    top: float,
    width: float,
    height: float,
    text: str,
    *,
    font_size: int = 11,
    bold: bool = False,
    color: Tuple[int, int, int] = (15, 23, 42),
    align: PP_ALIGN = PP_ALIGN.LEFT,
) -> None:
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size = Pt(font_size)
    run.font.bold = bold
    run.font.color.rgb = RGBColor(*color)


def _add_card(
    slide,
    left: float,
    top: float,
    width: float,
    height: float,
    *,
    fill: Tuple[int, int, int] = (248, 250, 252),
    line: Tuple[int, int, int] = (203, 213, 225),
) -> Any:
    shp = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(left),
        Inches(top),
        Inches(width),
        Inches(height),
    )
    shp.fill.solid()
    shp.fill.fore_color.rgb = RGBColor(*fill)
    shp.line.color.rgb = RGBColor(*line)
    shp.line.width = Pt(1)
    return shp


def render_series_pptx_bytes(pack: Dict[str, Any]) -> bytes:
    """Export an Executive Series Review PowerPoint deck (.pptx, 16:9)."""
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    meta = pack.get("meta") or {}
    profiles_list = list((pack.get("profiles") or {}).values())
    hz_summaries = pack.get("hazard_summaries") or {}
    crop_hazards = pack.get("crop_hazards") or {}
    env_fate_map = pack.get("env_fate") or {}
    oecd_map = pack.get("oecd") or {}
    exp_ev_map = pack.get("experimental_evidence") or {}
    plant_bk_map = pack.get("plant_biokinetics") or {}
    mmps_list = pack.get("mmps") or []
    seed_meta = _seed_meta_map(pack)

    gen_at = str(meta.get("generated_at") or "")[:19].replace("T", " ")

    # Slide 1: Cover
    s1 = prs.slides.add_slide(blank_layout)
    bg = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
    bg.fill.solid()
    bg.fill.fore_color.rgb = RGBColor(15, 23, 42)
    bg.line.fill.background()

    _add_textbox(
        s1, 0.85, 1.35, 11.6, 0.45,
        "MOLLAB · MOLECULE LEARNING CENTER",
        font_size=13, bold=True, color=(52, 211, 153),
    )
    _add_textbox(
        s1, 0.85, 1.85, 11.6, 1.1,
        str(meta.get("title") or "Executive Series Dossier & Decision Review"),
        font_size=34, bold=True, color=(248, 250, 252),
    )
    _add_textbox(
        s1, 0.85, 3.05, 11.4, 0.6,
        f"Compounds Reviewed: {len(profiles_list)}   |   MMP Cliff Transforms: {len(mmps_list)}   |   Generated: {gen_at} UTC",
        font_size=14, color=(148, 163, 184),
    )
    _add_card(s1, 0.85, 4.15, 11.6, 1.4, fill=(30, 41, 59), line=(51, 65, 85))
    _add_textbox(
        s1, 1.05, 4.3, 11.2, 0.35,
        "PROVENANCE & DECISION HYGIENE",
        font_size=11, bold=True, color=(56, 189, 248),
    )
    _add_textbox(
        s1, 1.05, 4.7, 11.2, 0.7,
        "EXPERIMENTAL (IUCLID .i6z / OECD QSAR Toolbox DB / Wet-Lab plates) is tagged separately from IN SILICO estimates (RDKit / ADMET-AI / Mechanistic Fate). DMTA status pills reflect bench hypothesis logs.",
        font_size=12, color=(226, 232, 240),
    )
    _add_textbox(
        s1, 0.85, 6.75, 11.6, 0.4,
        "Educational & exploratory research output — verify in silico estimates experimentally before regulatory or synthesis commitments.",
        font_size=10, color=(148, 163, 184),
    )

    # Slide 2: Series Overview Matrix
    s2 = prs.slides.add_slide(blank_layout)
    _add_textbox(
        s2, 0.55, 0.35, 12.2, 0.45,
        f"Series Overview Matrix ({min(len(profiles_list), 12)} of {len(profiles_list)} Compounds)",
        font_size=22, bold=True, color=(15, 23, 42),
    )
    rows_n = min(len(profiles_list), 12) + 1
    cols_headers = ["Compound", "DMTA", "MW", "cLogP", "Mobility / Egg", "MoA", "Alerts", "DT50 / PMT", "Data Basis"]
    tbl_shape = s2.shapes.add_table(rows_n, len(cols_headers), Inches(0.55), Inches(0.95), Inches(12.23), Inches(5.9))
    tbl = tbl_shape.table
    col_widths = [1.85, 1.05, 0.85, 0.85, 2.05, 1.75, 0.75, 1.55, 1.53]
    for ci, cw in enumerate(col_widths):
        tbl.columns[ci].width = Inches(cw)
    for ci, h in enumerate(cols_headers):
        cell = tbl.cell(0, ci)
        cell.fill.solid()
        cell.fill.fore_color.rgb = RGBColor(15, 23, 42)
        cell.text = h
        p = cell.text_frame.paragraphs[0]
        p.font.size = Pt(10)
        p.font.bold = True
        p.font.color.rgb = RGBColor(248, 250, 252)

    for r_i, prof in enumerate(profiles_list[:12], start=1):
        canon = prof["canonical_smiles"]
        d = prof["descriptors"]
        agro = prof.get("agro") or {}
        ef = env_fate_map.get(canon) or {}
        hz_full = crop_hazards.get(canon) or {}
        exp_ev = exp_ev_map.get(canon) or {}
        sc = seed_meta.get(canon) or {}
        dmta_key, _ = _parse_dmta_from_notes_and_tags(str(sc.get("notes") or ""), list(sc.get("tags") or []))
        exp_cnt = int(exp_ev.get("experimental_count") or 0)
        vals = [
            str(prof.get("name", ""))[:24],
            dmta_key.upper() if dmta_key else "—",
            f"{d.get('mw', '—')}",
            f"{d.get('clogp', '—')}",
            str(agro.get("mobility_class") or (prof.get("boiled_egg") or {}).get("region") or "—")[:26],
            _extract_moa_label(hz_full)[:22],
            str(len(prof.get("alerts") or [])),
            f"{ef.get('soil_dt50_days', agro.get('soil_dt50_days', '—'))}d / {ef.get('pmt_status', agro.get('pmt_status', '—'))}"[:20],
            f"Exp ({exp_cnt})" if exp_cnt > 0 else "In Silico",
        ]
        for ci, v in enumerate(vals):
            cell = tbl.cell(r_i, ci)
            if r_i % 2 == 0:
                cell.fill.solid()
                cell.fill.fore_color.rgb = RGBColor(248, 250, 252)
            cell.text = v
            p = cell.text_frame.paragraphs[0]
            p.font.size = Pt(9.5)
            p.font.color.rgb = RGBColor(15, 23, 42)

    # Slides 3..N: Individual Compound Cards (cap at 16 slides)
    for prof in profiles_list[:16]:
        canon = prof["canonical_smiles"]
        d = prof["descriptors"]
        agro = prof.get("agro") or {}
        hz_sum = hz_summaries.get(canon) or {}
        hz_full = crop_hazards.get(canon) or {}
        ef = env_fate_map.get(canon) or {}
        ef_exp = ef.get("exposure") or {}
        oecd = oecd_map.get(canon) or {}
        exp_ev = exp_ev_map.get(canon) or {}
        plant_bk = plant_bk_map.get(canon) or {}
        sc = seed_meta.get(canon) or {}
        dmta_key, dmta_note = _parse_dmta_from_notes_and_tags(
            str(sc.get("notes") or ""), list(sc.get("tags") or [])
        )
        exp_cnt = int(exp_ev.get("experimental_count") or 0)

        slide = prs.slides.add_slide(blank_layout)
        # Header band
        hdr = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.95))
        hdr.fill.solid()
        hdr.fill.fore_color.rgb = RGBColor(15, 23, 42)
        hdr.line.fill.background()

        dmta_txt = f"  [DMTA: {dmta_key.upper()}]" if dmta_key else ""
        basis_txt = f"EXP ({exp_cnt}) + IN SILICO" if exp_cnt > 0 else "IN SILICO ONLY"
        _add_textbox(
            slide, 0.55, 0.12, 9.2, 0.42,
            f"{prof.get('name', canon)}{dmta_txt}",
            font_size=20, bold=True, color=(248, 250, 252),
        )
        _add_textbox(
            slide, 0.55, 0.54, 9.5, 0.32,
            f"{prof.get('formula', '')}  ·  InChIKey: {prof.get('inchikey', '')}" + (f"  ·  Rationale: {dmta_note[:70]}" if dmta_note else ""),
            font_size=10, color=(148, 163, 184),
        )
        _add_textbox(
            slide, 9.9, 0.25, 2.9, 0.4,
            basis_txt,
            font_size=10, bold=True, color=(52, 211, 153) if exp_cnt > 0 else (148, 163, 184),
            align=PP_ALIGN.RIGHT,
        )

        # Left 2D Structure Box
        _add_card(slide, 0.55, 1.15, 4.35, 3.6, fill=(255, 255, 255), line=(203, 213, 225))
        alert_atoms: List[int] = []
        alerts_list = prof.get("alerts") or []
        for al in alerts_list:
            alert_atoms.extend(al.get("atom_indices") or [])
        png = _mol_png_bytes(canon, highlight_atoms=alert_atoms, size=(420, 300))
        if png:
            slide.shapes.add_picture(io.BytesIO(png), Inches(0.75), Inches(1.28), width=Inches(3.95))
        _add_textbox(
            slide, 0.55, 4.85, 4.35, 1.9,
            f"Canonical SMILES:\n{canon}\n\n"
            + (
                f"Plant Biokinetics:\n{plant_bk.get('translocation_class', '—')} · TSCF {plant_bk.get('tscf', '—')} · Kleier {plant_bk.get('kleier_phloem_index', '—')}"
                if plant_bk
                else f"BOILED-Egg: {(prof.get('boiled_egg') or {}).get('region', '—')}"
            ),
            font_size=9.5, color=(51, 65, 85),
        )

        # Right KPI Grid (6 boxes: 3x2)
        kpis = [
            ("MW / cLogP / TPSA", f"{d.get('mw')} Da  ·  {d.get('clogp')}  ·  {d.get('tpsa')} Å²"),
            ("QED / SA Score", f"{d.get('qed')}  /  {d.get('sa_score')}"),
            ("Mobility / Window", str(agro.get("mobility_class") or (prof.get("boiled_egg") or {}).get("region") or "—")[:34]),
            ("MoA Classification", _extract_moa_label(hz_full)[:34]),
            ("Soil DT50 / GUS / PMT", f"{ef.get('soil_dt50_days', agro.get('soil_dt50_days', '—'))} d  ·  GUS {ef_exp.get('gus_at_ph', agro.get('gus_score', '—'))}  ·  {ef.get('pmt_status', agro.get('pmt_status', '—'))}"),
            ("Bee / EPA Aq / Reg", f"{hz_sum.get('bee_tox_risk', '—')}  ·  {hz_sum.get('aquatic_ecotox_level', '—')}  ·  {_extract_reg_flag(hz_sum, hz_full)}"),
        ]
        for k_idx, (klbl, kval) in enumerate(kpis):
            col_k = k_idx % 3
            row_k = k_idx // 3
            kx = 5.15 + col_k * 2.58
            ky = 1.15 + row_k * 1.12
            _add_card(slide, kx, ky, 2.46, 0.98)
            _add_textbox(slide, kx + 0.1, ky + 0.08, 2.26, 0.25, klbl.upper(), font_size=8.5, bold=True, color=(100, 116, 139))
            _add_textbox(slide, kx + 0.1, ky + 0.36, 2.26, 0.55, kval, font_size=11, bold=True, color=(15, 23, 42))

        # Right Lower Provenance & Alerts Summary
        _add_card(slide, 5.15, 3.45, 7.62, 3.55, fill=(255, 255, 255), line=(203, 213, 225))
        lines: List[str] = []
        if alerts_list:
            lines.append("STRUCTURAL ALERTS: " + "; ".join(f"{a.get('catalog')}: {a.get('description')}" for a in alerts_list[:3]))
        else:
            lines.append("STRUCTURAL ALERTS: None triggered across active catalogs.")

        if oecd:
            oh = oecd.get("headline") or {}
            lines.append(f"OECD TOOLBOX: Cramer {oh.get('cramer_class', '—')} | Verhaar {oh.get('verhaar_class', '—')} | Active alerts {oecd.get('active_alert_count', 0)}/{oecd.get('total_profilers', 0)}")

        recs = exp_ev.get("records") or []
        if recs:
            exp_recs = [r for r in recs if r.get("is_experimental")][:3]
            if exp_recs:
                lines.append("EXPERIMENTAL RECORDS:")
                for r in exp_recs:
                    lines.append(f"  • [{r.get('evidence_badge', 'EXP')}] {r.get('endpoint', '')}: {r.get('value', '')} {r.get('unit', '')} ({r.get('klimisch', '')})")

        _add_textbox(
            slide, 5.32, 3.6, 7.28, 3.25,
            "\n\n".join(lines),
            font_size=10.5, color=(30, 41, 59),
        )

    # Final Slide: Matched Molecular Pairs
    if mmps_list:
        ms = prs.slides.add_slide(blank_layout)
        _add_textbox(
            ms, 0.55, 0.35, 12.2, 0.45,
            f"Series Matched Molecular Pairs ({len(mmps_list)} Transforms)",
            font_size=22, bold=True, color=(15, 23, 42),
        )
        m_rows = min(len(mmps_list), 10) + 1
        m_headers = ["Transform", "Pairs", "Example Pairs", "ΔcLogP", "ΔTPSA", "ΔQED", "ΔhERG"]
        mtbl_s = ms.shapes.add_table(m_rows, len(m_headers), Inches(0.55), Inches(0.95), Inches(12.23), Inches(5.6))
        mtbl = mtbl_s.table
        for ci, mh in enumerate(m_headers):
            c = mtbl.cell(0, ci)
            c.fill.solid()
            c.fill.fore_color.rgb = RGBColor(15, 23, 42)
            c.text = mh
            c.text_frame.paragraphs[0].font.size = Pt(10)
            c.text_frame.paragraphs[0].font.bold = True
            c.text_frame.paragraphs[0].font.color.rgb = RGBColor(248, 250, 252)
        for ri, m in enumerate(mmps_list[:10], start=1):
            row_vals = [
                str(m.get("transform", ""))[:36],
                str(m.get("pair_count", 1)),
                ", ".join(str(p) for p in (m.get("example_pairs") or []))[:36] or "—",
                str(m.get("mean_delta_clogp", "—")),
                str(m.get("mean_delta_tpsa", "—")),
                str(m.get("mean_delta_qed", "—")),
                str(m.get("mean_delta_herg") if m.get("mean_delta_herg") is not None else "—"),
            ]
            for ci, rv in enumerate(row_vals):
                cell = mtbl.cell(ri, ci)
                cell.text = rv
                cell.text_frame.paragraphs[0].font.size = Pt(9.5)

    out = io.BytesIO()
    prs.save(out)
    return out.getvalue()


def render_series_sdf_bytes(pack: Dict[str, Any]) -> bytes:
    """Export curated series molecules + MolLab properties as an SD file (.sdf)."""
    profiles_list = list((pack.get("profiles") or {}).values())
    env_fate_map = pack.get("env_fate") or {}
    exp_ev_map = pack.get("experimental_evidence") or {}
    seed_meta = _seed_meta_map(pack)

    sio = io.StringIO()
    writer = Chem.SDWriter(sio)
    for prof in profiles_list:
        canon = prof["canonical_smiles"]
        mol = Chem.MolFromSmiles(canon)
        if mol is None:
            continue
        AllChem.Compute2DCoords(mol)
        d = prof["descriptors"]
        agro = prof.get("agro") or {}
        ef = env_fate_map.get(canon) or {}
        exp_ev = exp_ev_map.get(canon) or {}
        sc = seed_meta.get(canon) or {}
        dmta_key, dmta_note = _parse_dmta_from_notes_and_tags(
            str(sc.get("notes") or ""), list(sc.get("tags") or [])
        )
        exp_cnt = int(exp_ev.get("experimental_count") or 0)

        mol.SetProp("_Name", str(prof.get("name") or canon))
        mol.SetProp("Name", str(prof.get("name") or canon))
        mol.SetProp("Formula", str(prof.get("formula") or ""))
        mol.SetProp("InChIKey", str(prof.get("inchikey") or ""))
        mol.SetProp("DMTA_Status", dmta_key.upper() if dmta_key else "")
        mol.SetProp("DMTA_Rationale", dmta_note)
        mol.SetProp("MW", str(d.get("mw", "")))
        mol.SetProp("cLogP", str(d.get("clogp", "")))
        mol.SetProp("TPSA", str(d.get("tpsa", "")))
        mol.SetProp("QED", str(d.get("qed", "")))
        mol.SetProp("Agro_Mobility", str(agro.get("mobility_class") or ""))
        dt50 = ef.get("soil_dt50_days") if ef else agro.get("soil_dt50_days")
        mol.SetProp("Soil_DT50_days", "" if dt50 is None else str(dt50))
        mol.SetProp("PMT_Status", str(ef.get("pmt_status") or agro.get("pmt_status") or ""))
        mol.SetProp("Alerts_Count", str(len(prof.get("alerts") or [])))
        mol.SetProp("Data_Basis", f"Exp ({exp_cnt}) + In Silico" if exp_cnt > 0 else "In Silico Only")
        writer.write(mol)
    writer.close()
    return sio.getvalue().encode("utf-8")
