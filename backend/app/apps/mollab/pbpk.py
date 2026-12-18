import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from scipy.integrate import solve_ivp

# Reference 70 kg adult human physiology + Rodgers & Rowland (2005/2006) tissue composition
# Vol frac at 70kg (~70 L total); flow frac summing to cardiac output Q_CO = 390 L/hr (~6.5 L/min)
TISSUE_PARAMS: List[Dict[str, Any]] = [
    {"id": "lung", "name": "Lung", "vol_70": 0.53, "q_frac": 1.00, "f_ew": 0.336, "f_iw": 0.446, "f_nl": 0.022, "f_np": 0.0128, "pr_ratio": 0.212, "ap_ratio": 0.050},
    {"id": "liver", "name": "Liver", "vol_70": 1.80, "q_frac": 0.255, "f_ew": 0.161, "f_iw": 0.573, "f_nl": 0.014, "f_np": 0.0240, "pr_ratio": 0.086, "ap_ratio": 0.050},
    {"id": "kidney", "name": "Kidney", "vol_70": 0.31, "q_frac": 0.190, "f_ew": 0.273, "f_iw": 0.483, "f_nl": 0.012, "f_np": 0.0242, "pr_ratio": 0.130, "ap_ratio": 0.050},
    {"id": "gut", "name": "Gut", "vol_70": 1.15, "q_frac": 0.165, "f_ew": 0.282, "f_iw": 0.475, "f_nl": 0.038, "f_np": 0.0125, "pr_ratio": 0.158, "ap_ratio": 0.050},
    {"id": "spleen", "name": "Spleen", "vol_70": 0.18, "q_frac": 0.025, "f_ew": 0.207, "f_iw": 0.579, "f_nl": 0.008, "f_np": 0.0113, "pr_ratio": 0.097, "ap_ratio": 0.045},
    {"id": "heart", "name": "Heart", "vol_70": 0.33, "q_frac": 0.040, "f_ew": 0.320, "f_iw": 0.456, "f_nl": 0.014, "f_np": 0.0111, "pr_ratio": 0.157, "ap_ratio": 0.045},
    {"id": "brain", "name": "Brain", "vol_70": 1.40, "q_frac": 0.120, "f_ew": 0.162, "f_iw": 0.620, "f_nl": 0.039, "f_np": 0.0565, "pr_ratio": 0.048, "ap_ratio": 0.015},
    {"id": "muscle", "name": "Muscle", "vol_70": 28.0, "q_frac": 0.170, "f_ew": 0.118, "f_iw": 0.630, "f_nl": 0.010, "f_np": 0.0072, "pr_ratio": 0.064, "ap_ratio": 0.030},
    {"id": "adipose", "name": "Adipose", "vol_70": 14.5, "q_frac": 0.052, "f_ew": 0.135, "f_iw": 0.017, "f_nl": 0.853, "f_np": 0.0016, "pr_ratio": 0.049, "ap_ratio": 0.010},
    {"id": "skin", "name": "Skin", "vol_70": 3.30, "q_frac": 0.050, "f_ew": 0.382, "f_iw": 0.291, "f_nl": 0.060, "f_np": 0.0044, "pr_ratio": 0.277, "ap_ratio": 0.040},
    {"id": "rest", "name": "Rest of Body", "vol_70": 13.0, "q_frac": 0.123, "f_ew": 0.200, "f_iw": 0.500, "f_nl": 0.015, "f_np": 0.0100, "pr_ratio": 0.100, "ap_ratio": 0.030},
]
# Note: in a serial-gut-to-liver topology, portal flow Q_liver_total = Q_liver_art + Q_gut + Q_spleen;
# here Q_co = 390 L/hr splits into arterial branches (liver_art 0.065 + gut 0.165 + spleen 0.025 = 0.255 portal+hepatic).
HEPATIC_ART_FRAC = 0.065

TISSUE_IDS: List[str] = [t["id"] for t in TISSUE_PARAMS]


def calculate_rodgers_rowland_kp(
    clogp: float,
    fup: float,
    ionization_type: str = "neutral",
    acidic_pka: Optional[float] = None,
    basic_pka: Optional[float] = None,
    rbp: float = 1.0,
) -> Dict[str, float]:
    """Mechanistic Rodgers & Rowland tissue-to-plasma partition coefficients (Kp)."""
    p_lip = 10.0 ** max(-3.0, min(6.5, float(clogp)))
    p_vo = 10.0 ** (1.115 * max(-3.0, min(6.5, float(clogp))) - 1.35)  # vegetable oil proxy for adipose

    ph_p = 7.4
    ph_iw = 7.0
    ph_bc = 7.22
    f_iw_bc = 0.603
    f_nl_bc = 0.0017
    f_np_bc = 0.0029
    ap_bc = 0.05  # mM equivalent acidic phospholipids in RBCs

    # Ionization ratios (X = ionized / unionized in aqueous compartment)
    x_p = x_iw = x_bc = 0.0
    ion = (ionization_type or "neutral").strip().lower()
    if ion == "acid" and acidic_pka is not None:
        x_p = 10.0 ** max(-8.0, min(8.0, ph_p - acidic_pka))
        x_iw = 10.0 ** max(-8.0, min(8.0, ph_iw - acidic_pka))
        x_bc = 10.0 ** max(-8.0, min(8.0, ph_bc - acidic_pka))
    elif ion == "base" and basic_pka is not None:
        x_p = 10.0 ** max(-8.0, min(8.0, basic_pka - ph_p))
        x_iw = 10.0 ** max(-8.0, min(8.0, basic_pka - ph_iw))
        x_bc = 10.0 ** max(-8.0, min(8.0, basic_pka - ph_bc))
    elif ion == "zwitterion" and acidic_pka is not None and basic_pka is not None:
        x_p = 10.0 ** max(-8.0, min(8.0, ph_p - acidic_pka)) + 10.0 ** max(-8.0, min(8.0, basic_pka - ph_p))
        x_iw = 10.0 ** max(-8.0, min(8.0, ph_iw - acidic_pka)) + 10.0 ** max(-8.0, min(8.0, basic_pka - ph_iw))
        x_bc = 10.0 ** max(-8.0, min(8.0, ph_bc - acidic_pka)) + 10.0 ** max(-8.0, min(8.0, basic_pka - ph_bc))

    # Blood-to-plasma ratio estimate if default
    k_pu_bc = max(
        0.1,
        (rbp - (1.0 - 0.45)) / (0.45 * max(0.005, fup)) if rbp > 0.5 else 1.0,
    )
    if ion == "base" and basic_pka is not None and basic_pka > 6.5:
        ka_bc = max(0.0, (k_pu_bc - ((1.0 + x_bc) / (1.0 + x_p)) * f_iw_bc - (p_lip * f_nl_bc + (0.3 * p_lip + 0.7) * f_np_bc) / (1.0 + x_p)) * ((1.0 + x_p) / max(1e-6, ap_bc * max(1e-4, x_bc))))
        ka_bc = min(ka_bc, 50.0)
    else:
        ka_bc = 0.0

    kp_map: Dict[str, float] = {}
    for t in TISSUE_PARAMS:
        tid = t["id"]
        f_ew = t["f_ew"]
        f_iw = t["f_iw"]
        f_nl = t["f_nl"]
        f_np = t["f_np"]
        lip_p = p_vo if tid == "adipose" else p_lip

        nl_term = lip_p * f_nl
        np_term = (0.3 * lip_p + 0.7) * f_np

        if ion == "base" and basic_pka is not None and basic_pka > 6.5:
            # Rodgers & Rowland Eq. for moderate-to-strong bases (binding to acidic phospholipids)
            ion_iw = ((1.0 + x_iw) / (1.0 + x_p)) * f_iw
            ap_term = ka_bc * t["ap_ratio"] * (x_iw / (1.0 + x_p))
            kp_u = f_ew + ion_iw + (nl_term + np_term) / (1.0 + x_p) + ap_term
        else:
            # Neutral, acid, or weak base (binding to extracellular albumin/lipoproteins)
            ion_iw = ((1.0 + x_iw) / (1.0 + x_p)) * f_iw
            pr_term = ((1.0 / max(0.005, fup)) - 1.0 - (lip_p * 0.0035 + (0.3 * lip_p + 0.7) * 0.0012) / (1.0 + x_p)) * t["pr_ratio"]
            pr_term = max(0.0, pr_term)
            kp_u = f_ew + ion_iw + (nl_term + np_term) / (1.0 + x_p) + pr_term

        kp_plasma = max(0.05, min(250.0, kp_u * fup))
        kp_map[tid] = round(float(kp_plasma), 3)

    return kp_map


def simulate_pbpk(
    params: Dict[str, Any],
    chem_profile: Dict[str, Any],
    admet_priors: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    desc = chem_profile["descriptors"]
    ion = chem_profile["ionization"]
    priors = admet_priors or {}
    mw = max(50.0, float(desc["mw"]))
    clogp = float(desc["clogp"])

    dose_mg = float(params.get("dose_mg", 100.0))
    route = str(params.get("route", "oral")).strip().lower()
    if route not in ("oral", "iv_bolus", "iv_infusion", "sc_depot", "im_depot"):
        route = "oral"
    infusion_hr = max(0.05, float(params.get("infusion_hours", 1.0)))
    interval_hr = max(0.5, float(params.get("interval_hours", 24.0)))
    num_doses = max(1, min(28, int(params.get("num_doses", 1))))
    sim_hr = max(1.0, min(336.0, float(params.get("sim_hours", 24.0))))
    bw = float(params.get("body_weight_kg", 70.0))
    bw_scale = bw / 70.0

    use_priors = bool(params.get("use_admet_priors", True))
    fup = float(
        params["fup"]
        if params.get("fup") is not None
        else (priors.get("fup", 0.35) if use_priors else 0.35)
    )
    cl_int_ul = float(
        params["cl_int_ul_min_mg"]
        if params.get("cl_int_ul_min_mg") is not None
        else (priors.get("cl_int_ul_min_mg", 12.0) if use_priors else 12.0)
    )
    ka = float(
        params["ka_per_hr"]
        if params.get("ka_per_hr") is not None
        else (priors.get("ka_per_hr", 1.1) if use_priors else 1.1)
    )
    fa = float(
        params["fa"]
        if params.get("fa") is not None
        else (priors.get("fa", 0.85) if use_priors else 0.85)
    )
    rbp = float(
        params["rbp"]
        if params.get("rbp") is not None
        else (priors.get("rbp", 1.0) if use_priors else 1.0)
    )
    ion_type = str(params.get("ionization_type") or ion.get("ionization_type") or "neutral").lower()
    pka_override = params.get("pka")
    acid_pka = float(pka_override) if (pka_override is not None and ion_type in ("acid", "zwitterion")) else ion.get("acidic_pka")
    base_pka = float(pka_override) if (pka_override is not None and ion_type in ("base", "zwitterion")) else ion.get("basic_pka")
    renal_scale = float(params.get("renal_gfr_scale", 1.0))

    # Clinical scenarios: DDI, Hepatic Impairment, Renal Impairment, Food Effect
    ddi_mode = str(params.get("ddi_mode") or "none").strip().lower()
    hepatic_imp = str(params.get("hepatic_impairment") or "normal").strip().lower()
    renal_imp = str(params.get("renal_impairment") or "normal").strip().lower()
    food_state = str(params.get("food_state") or "fasted").strip().lower()

    scenario_tags: List[str] = []
    cl_mult = 1.0
    q_hep_mult = 1.0
    q_gut_mult = 1.0

    if ddi_mode == "cyp_strong_inhibitor":
        cl_mult *= 0.20
        scenario_tags.append("DDI: Strong CYP Inhibitor (CLint x0.20)")
    elif ddi_mode == "cyp_moderate_inhibitor":
        cl_mult *= 0.50
        scenario_tags.append("DDI: Moderate CYP Inhibitor (CLint x0.50)")
    elif ddi_mode == "cyp_inducer":
        cl_mult *= 3.00
        scenario_tags.append("DDI: CYP Inducer (CLint x3.0)")

    if hepatic_imp == "child_pugh_a":
        cl_mult *= 0.70
        q_hep_mult *= 0.85
        fup = min(0.99, fup * 1.15)
        scenario_tags.append("Hepatic: Child-Pugh A")
    elif hepatic_imp == "child_pugh_b":
        cl_mult *= 0.45
        q_hep_mult *= 0.70
        fup = min(0.99, fup * 1.35)
        scenario_tags.append("Hepatic: Child-Pugh B")
    elif hepatic_imp == "child_pugh_c":
        cl_mult *= 0.20
        q_hep_mult *= 0.55
        fup = min(0.99, fup * 1.60)
        scenario_tags.append("Hepatic: Child-Pugh C")

    if renal_imp == "mild":
        renal_scale *= 0.70
        scenario_tags.append("Renal: Mild CKD (GFR x0.70)")
    elif renal_imp == "moderate":
        renal_scale *= 0.45
        scenario_tags.append("Renal: Moderate CKD (GFR x0.45)")
    elif renal_imp == "severe":
        renal_scale *= 0.20
        scenario_tags.append("Renal: Severe CKD (GFR x0.20)")

    if food_state == "fed_high_fat":
        ka *= 0.55
        q_gut_mult = 1.25
        if clogp > 2.0:
            fa = min(0.98, fa * 1.30)
        scenario_tags.append("Food: Fed High-Fat Meal")

    cl_int_eff = max(0.02, cl_int_ul * cl_mult)

    kp_map = calculate_rodgers_rowland_kp(
        clogp=clogp,
        fup=fup,
        ionization_type=ion_type,
        acidic_pka=acid_pka,
        basic_pka=base_pka,
        rbp=rbp,
    )

    # Organ volumes (L) and blood flows (L/hr) scaled to body weight
    q_co = 390.0 * (bw_scale ** 0.75)
    v_ven = 3.60 * bw_scale
    v_art = 1.80 * bw_scale

    vols: Dict[str, float] = {}
    flows: Dict[str, float] = {}
    for t in TISSUE_PARAMS:
        tid = t["id"]
        vols[tid] = t["vol_70"] * bw_scale
        if tid == "liver":
            flows[tid] = q_co * HEPATIC_ART_FRAC * q_hep_mult
        elif tid == "gut":
            flows[tid] = q_co * t["q_frac"] * q_gut_mult
        else:
            flows[tid] = q_co * t["q_frac"]
    flows["lung"] = sum(flows[tid] for tid in TISSUE_IDS if tid != "lung")

    # Well-stirred intrinsic hepatic clearance -> plasma clearance (L/hr)
    # MPPGL = 40 mg microsomal protein / g liver, liver mass = vols["liver"] * 1000 g
    liver_grams = vols["liver"] * 1000.0
    cl_int_l_hr = (cl_int_eff * 1e-6) * 40.0 * liver_grams * 60.0
    q_liver_total = flows["liver"] + flows["gut"] + flows["spleen"]
    cl_hepatic_blood = (q_liver_total * fup * cl_int_l_hr / max(0.4, rbp)) / max(
        1e-6, (q_liver_total + fup * cl_int_l_hr / max(0.4, rbp))
    )
    cl_hepatic_l_hr = cl_hepatic_blood * rbp
    er_hepatic = min(0.99, cl_hepatic_blood / max(1e-6, q_liver_total))

    # Passive glomerular filtration: ~7.5 L/hr (125 mL/min) in 70 kg adult
    cl_renal_l_hr = 7.5 * (bw_scale ** 0.75) * fup * renal_scale
    cl_total_l_hr = cl_hepatic_l_hr + cl_renal_l_hr

    # Effective Kp divided by Rbp for whole-blood flow-limited differential equations
    kp_blood = {tid: max(0.04, kp_map[tid] / max(0.4, rbp)) for tid in TISSUE_IDS}

    # State vector y (in mg amounts!):
    # 0: A_gut_lumen
    # 1: A_ven
    # 2: A_art
    # 3..13: TISSUE_IDS order ("lung", "liver", "kidney", "gut", "spleen", "heart", "brain", "muscle", "adipose", "skin", "rest")
    idx = {"gut_lumen": 0, "ven": 1, "art": 2}
    for i, tid in enumerate(TISSUE_IDS):
        idx[tid] = 3 + i

    # Pre-unpack static arrays for fast inner RHS
    q_lung = flows["lung"]
    v_lung = vols["lung"]
    kp_lung = kp_blood["lung"]

    q_gut = flows["gut"]
    q_spleen = flows["spleen"]
    q_liver_art = flows["liver"]
    v_liver = vols["liver"]
    kp_liver = kp_blood["liver"]

    q_kidney = flows["kidney"]
    v_kidney = vols["kidney"]
    kp_kidney = kp_blood["kidney"]

    other_non_portal = ["heart", "brain", "muscle", "adipose", "skin", "rest"]

    is_depot = route in ("sc_depot", "im_depot")
    if route == "sc_depot":
        ka_eff = min(ka * 0.25, 0.22)
        f_depot = 0.78
    elif route == "im_depot":
        ka_eff = min(ka * 0.55, 0.55)
        f_depot = 0.88
    else:
        ka_eff = ka
        f_depot = 1.0

    def make_rhs(inf_rate_mg_hr: float):
        def rhs(_t: float, y: np.ndarray) -> np.ndarray:
            dy = np.zeros_like(y)
            c_ven = y[1] / v_ven
            c_art = y[2] / v_art
            c_lung_out = (y[idx["lung"]] / v_lung) / kp_lung

            # Depot (SC/IM) absorbs into venous blood bypassing portal first-pass; Oral enters Gut tissue
            abs_rate = ka_eff * y[0]
            dy[0] = -abs_rate

            # Lung receives all venous return + delivers to arterial
            dy[idx["lung"]] = q_lung * (c_ven - c_lung_out)

            # Gut & Spleen drain into portal vein
            c_gut_out = (y[idx["gut"]] / vols["gut"]) / kp_blood["gut"]
            dy[idx["gut"]] = q_gut * (c_art - c_gut_out) + (0.0 if is_depot else abs_rate)

            c_spleen_out = (y[idx["spleen"]] / vols["spleen"]) / kp_blood["spleen"]
            dy[idx["spleen"]] = q_spleen * (c_art - c_spleen_out)

            # Liver receives hepatic artery + portal blood; clears via cl_hepatic_blood
            c_liver_ven = (y[idx["liver"]] / v_liver) / kp_liver
            # Unbound intrinsic elimination inside liver well-stirred compartment:
            # rate_elim = cl_int_u_blood * c_liver_ven / (or using fup * cl_int * (c_liver / kp_u))
            # Using well-stirred exact equivalence on venous exit concentration:
            liver_in = q_liver_art * c_art + q_gut * c_gut_out + q_spleen * c_spleen_out
            dy[idx["liver"]] = liver_in - q_liver_total * c_liver_ven - cl_hepatic_blood * c_liver_ven

            # Kidney clears passively via blood
            c_kid_out = (y[idx["kidney"]] / v_kidney) / kp_kidney
            dy[idx["kidney"]] = q_kidney * (c_art - c_kid_out) - cl_renal_l_hr * (c_kid_out / max(0.4, rbp))

            ven_return = q_liver_total * c_liver_ven + q_kidney * c_kid_out

            arterial_out = q_liver_art + q_gut + q_spleen + q_kidney
            for tid in other_non_portal:
                i_t = idx[tid]
                q_t = flows[tid]
                c_out = (y[i_t] / vols[tid]) / kp_blood[tid]
                dy[i_t] = q_t * (c_art - c_out)
                ven_return += q_t * c_out
                arterial_out += q_t

            dy[2] = q_lung * c_lung_out - arterial_out * c_art
            dy[1] = ven_return - q_lung * c_ven + inf_rate_mg_hr + (abs_rate if is_depot else 0.0)
            return dy

        return rhs

    # Build exact event boundaries for dosing impulses / infusions
    boundaries: set[float] = {0.0, sim_hr}
    dose_times = [k * interval_hr for k in range(num_doses) if k * interval_hr < sim_hr]
    for td in dose_times:
        boundaries.add(td)
        if route == "iv_infusion":
            t_end = min(sim_hr, td + infusion_hr)
            boundaries.add(t_end)
    sorted_bounds = sorted(boundaries)

    y_curr = np.zeros(3 + len(TISSUE_IDS), dtype=float)
    all_t: List[float] = []
    all_y: List[np.ndarray] = []

    target_total_pts = 180
    for s_idx in range(len(sorted_bounds) - 1):
        t0 = sorted_bounds[s_idx]
        t1 = sorted_bounds[s_idx + 1]
        if t1 - t0 < 1e-6:
            continue

        # Apply impulse dose at t0 if a dosing event begins at t0
        if any(abs(t0 - td) < 1e-6 for td in dose_times):
            if route == "oral":
                y_curr[0] += dose_mg * fa
            elif is_depot:
                y_curr[0] += dose_mg * f_depot
            elif route == "iv_bolus":
                y_curr[1] += dose_mg

        inf_active = route == "iv_infusion" and any(
            td - 1e-6 <= t0 < min(sim_hr, td + infusion_hr) - 1e-6 for td in dose_times
        )
        inf_rate = (dose_mg / infusion_hr) if inf_active else 0.0

        n_pts = max(12, int(round(target_total_pts * (t1 - t0) / sim_hr)))
        t_eval = np.linspace(t0, t1, n_pts)
        sol = solve_ivp(
            make_rhs(inf_rate),
            (t0, t1),
            y_curr,
            method="BDF",
            t_eval=t_eval,
            rtol=1e-5,
            atol=1e-8,
        )
        if not sol.success or sol.y.shape[1] == 0:
            sol = solve_ivp(
                make_rhs(inf_rate),
                (t0, t1),
                y_curr,
                method="Radau",
                t_eval=t_eval,
                rtol=1e-5,
                atol=1e-8,
            )
        if not sol.success or sol.y.shape[1] == 0:
            raise ValueError("PBPK ODE solver failed to converge for these parameters.")
        y_curr = sol.y[:, -1].copy()
        if all_t:
            all_t.extend(sol.t[1:].tolist())
            all_y.append(sol.y[:, 1:])
        else:
            all_t.extend(sol.t.tolist())
            all_y.append(sol.y)

    if all_y:
        y_mat = np.concatenate(all_y, axis=1)
    else:
        all_t = [0.0, sim_hr]
        y_mat = np.zeros((3 + len(TISSUE_IDS), 2), dtype=float)

    t_arr = np.asarray(all_t, dtype=float)
    # Venous plasma concentration: 1 mg / 1 L = 1000 ng/mL
    c_ven_blood_ng_ml = np.maximum(0.0, (y_mat[1, :] / v_ven) * 1000.0)
    c_plasma_ng_ml = c_ven_blood_ng_ml / max(0.4, rbp)
    c_plasma_uM = c_plasma_ng_ml / mw  # ng/mL == ug/L -> divided by MW (g/mol) gives uM!

    organ_ng_ml: Dict[str, List[float]] = {}
    kp_table: List[Dict[str, Any]] = []
    auc_plasma = float(np.trapezoid(c_plasma_ng_ml, t_arr))

    for t in TISSUE_PARAMS:
        tid = t["id"]
        c_org = np.maximum(0.0, (y_mat[idx[tid], :] / vols[tid]) * 1000.0)
        organ_ng_ml[tid] = [round(float(x), 3) for x in c_org]
        org_cmax = float(np.max(c_org))
        org_auc = float(np.trapezoid(c_org, t_arr))
        kp_table.append(
            {
                "tissue": t["name"],
                "volume_l": round(vols[tid], 2),
                "blood_flow_l_hr": round(flows[tid], 2),
                "kp": kp_map[tid],
                "cmax_ng_ml": round(org_cmax, 2),
                "auc_ng_hr_ml": round(org_auc, 2),
                "tissue_to_plasma_auc": round(org_auc / auc_plasma, 2) if auc_plasma > 1e-6 else kp_map[tid],
            }
        )

    cmax_idx = int(np.argmax(c_plasma_ng_ml))
    cmax_ng = float(c_plasma_ng_ml[cmax_idx])
    tmax_hr = float(t_arr[cmax_idx])

    # Estimate terminal elimination half-life from Vss & CL or tail log-linear slope
    vss_l = v_ven + v_art + sum(vols[tid] * kp_map[tid] for tid in TISSUE_IDS)
    vss_l_kg = vss_l / bw
    half_life_hr: Optional[float] = None
    if num_doses == 1 and cmax_idx < len(t_arr) - 5 and cmax_ng > 1e-6:
        tail_mask = (t_arr > tmax_hr + 0.15 * (sim_hr - tmax_hr)) & (c_plasma_ng_ml > cmax_ng * 0.01)
        if np.sum(tail_mask) >= 4:
            slope, _ = np.polyfit(t_arr[tail_mask], np.log(c_plasma_ng_ml[tail_mask]), 1)
            if slope < -1e-4:
                half_life_hr = round(float(-math.log(2.0) / slope), 2)
                c_last = float(c_plasma_ng_ml[-1])
                auc_inf = auc_plasma + c_last / abs(slope)
            else:
                auc_inf = auc_plasma
        else:
            auc_inf = auc_plasma
    else:
        auc_inf = auc_plasma

    if half_life_hr is None and cl_total_l_hr > 1e-4:
        half_life_hr = round(0.693 * vss_l / cl_total_l_hr, 2)

    if route == "oral":
        bioavail_pct = round(100.0 * fa * (1.0 - er_hepatic), 1)
    elif route == "sc_depot":
        bioavail_pct = 78.0
    elif route == "im_depot":
        bioavail_pct = 88.0
    else:
        bioavail_pct = 100.0

    cl_ml_min_kg = (cl_total_l_hr * 1000.0 / 60.0) / bw

    # Optional Therapeutic Window coverage (MEC / MTC in ng/mL)
    mec = params.get("mec_ng_ml")
    mtc = params.get("mtc_ng_ml")
    therapeutic_window: Optional[Dict[str, Any]] = None
    if mec is not None or mtc is not None:
        mec_v = float(mec) if mec is not None else None
        mtc_v = float(mtc) if mtc is not None else None
        dt = np.diff(t_arr)
        c_mid = 0.5 * (c_plasma_ng_ml[:-1] + c_plasma_ng_ml[1:])
        total_span = max(1e-6, float(t_arr[-1] - t_arr[0]))
        if mec_v is not None and mtc_v is not None:
            in_win = (c_mid >= mec_v) & (c_mid <= mtc_v)
        elif mec_v is not None:
            in_win = c_mid >= mec_v
        else:
            in_win = c_mid <= mtc_v  # type: ignore[operator]
        hrs_in = round(float(np.sum(dt[in_win])), 2)
        hrs_above = round(float(np.sum(dt[c_mid > mtc_v])), 2) if mtc_v is not None else 0.0
        hrs_below = round(float(np.sum(dt[c_mid < mec_v])), 2) if mec_v is not None else 0.0
        therapeutic_window = {
            "mec_ng_ml": mec_v,
            "mtc_ng_ml": mtc_v,
            "hours_in_window": hrs_in,
            "pct_in_window": round(100.0 * hrs_in / total_span, 1),
            "hours_above_mtc": hrs_above,
            "hours_below_mec": hrs_below,
        }

    # Optional reference comparison against Normal/Fasted baseline when scenario modifiers are active
    baseline_comparison: Optional[Dict[str, Any]] = None
    if scenario_tags and not bool(params.get("_skip_baseline", False)):
        base_params = dict(params)
        base_params["ddi_mode"] = "none"
        base_params["hepatic_impairment"] = "normal"
        base_params["renal_impairment"] = "normal"
        base_params["food_state"] = "fasted"
        base_params["_skip_baseline"] = True
        base_res = simulate_pbpk(base_params, chem_profile, admet_priors)
        b_cmax = max(1e-6, float(base_res["nca"]["cmax_ng_ml"]))
        b_auc = max(1e-6, float(base_res["nca"]["auc_0_t_ng_hr_ml"]))
        b_t = np.asarray(base_res["time_hr"], dtype=float)
        b_ng = np.interp(t_arr, b_t, np.asarray(base_res["plasma_ng_ml"], dtype=float))
        b_um = np.interp(t_arr, b_t, np.asarray(base_res["plasma_uM"], dtype=float))
        baseline_comparison = {
            "scenario_tags": scenario_tags,
            "baseline_cmax_ng_ml": round(float(base_res["nca"]["cmax_ng_ml"]), 2),
            "baseline_auc_0_t": round(float(base_res["nca"]["auc_0_t_ng_hr_ml"]), 2),
            "cmax_fold_change": round(cmax_ng / b_cmax, 2),
            "auc_fold_change": round(auc_plasma / b_auc, 2),
            "baseline_plasma_ng_ml": [round(float(x), 3) for x in b_ng],
            "baseline_plasma_uM": [round(float(x), 4) for x in b_um],
        }

    return {
        "name": chem_profile["name"],
        "canonical_smiles": chem_profile["canonical_smiles"],
        "mw": round(mw, 2),
        "route": route,
        "dose_mg": round(dose_mg, 2),
        "sim_hours": round(sim_hr, 2),
        "inputs_used": {
            "fup": round(fup, 4),
            "cl_int_ul_min_mg": round(cl_int_eff, 2),
            "ka_per_hr": round(ka, 2),
            "fa": round(fa, 3),
            "rbp": round(rbp, 2),
            "ionization_type": ion_type,
            "acidic_pka": acid_pka,
            "basic_pka": base_pka,
            "renal_gfr_scale": round(renal_scale, 2),
            "body_weight_kg": round(bw, 1),
            "ddi_mode": ddi_mode,
            "hepatic_impairment": hepatic_imp,
            "renal_impairment": renal_imp,
            "food_state": food_state,
        },
        "nca": {
            "cmax_ng_ml": round(cmax_ng, 2),
            "cmax_uM": round(float(c_plasma_uM[cmax_idx]), 3),
            "tmax_hr": round(tmax_hr, 2),
            "auc_0_t_ng_hr_ml": round(auc_plasma, 2),
            "auc_0_inf_ng_hr_ml": round(auc_inf, 2),
            "half_life_hr": half_life_hr,
            "vss_l_kg": round(vss_l_kg, 2),
            "cl_ml_min_kg": round(cl_ml_min_kg, 2),
            "cl_hepatic_l_hr": round(cl_hepatic_l_hr, 2),
            "cl_renal_l_hr": round(cl_renal_l_hr, 2),
            "extraction_ratio": round(er_hepatic, 3),
            "bioavailability_pct": bioavail_pct,
        },
        "kp_table": kp_table,
        "time_hr": [round(float(x), 3) for x in t_arr],
        "plasma_ng_ml": [round(float(x), 3) for x in c_plasma_ng_ml],
        "plasma_uM": [round(float(x), 4) for x in c_plasma_uM],
        "organ_ng_ml": organ_ng_ml,
        "therapeutic_window": therapeutic_window,
        "baseline_comparison": baseline_comparison,
    }


def simulate_pbpk_overlay(
    items: List[Tuple[Dict[str, Any], Optional[Dict[str, Any]]]],
    shared_params: Dict[str, Any],
) -> Dict[str, Any]:
    sim_hr = float(shared_params.get("sim_hours", 24.0))
    common_t = np.linspace(0.0, sim_hr, 160)
    series: List[Dict[str, Any]] = []
    p_copy = dict(shared_params)
    p_copy["_skip_baseline"] = True

    for chem_profile, priors in items:
        res = simulate_pbpk(p_copy, chem_profile, priors)
        src_t = np.asarray(res["time_hr"], dtype=float)
        ng_interp = np.interp(common_t, src_t, np.asarray(res["plasma_ng_ml"], dtype=float))
        um_interp = np.interp(common_t, src_t, np.asarray(res["plasma_uM"], dtype=float))
        series.append(
            {
                "name": res["name"],
                "canonical_smiles": res["canonical_smiles"],
                "mw": res["mw"],
                "nca": res["nca"],
                "plasma_ng_ml": [round(float(x), 3) for x in ng_interp],
                "plasma_uM": [round(float(x), 4) for x in um_interp],
                "inputs_used": res["inputs_used"],
            }
        )

    return {
        "route": str(shared_params.get("route", "oral")),
        "dose_mg": float(shared_params.get("dose_mg", 100.0)),
        "sim_hours": sim_hr,
        "time_hr": [round(float(x), 3) for x in common_t],
        "series": series,
    }
