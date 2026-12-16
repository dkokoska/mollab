from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class EngineStatusResponse(BaseModel):
    rdkit_available: bool
    scipy_available: bool
    torch_available: bool
    cuda_available: bool
    gpu_name: Optional[str] = None
    admet_ai_available: bool
    admet_ai_loaded: bool
    db_path: str


class ResolveNameResponse(BaseModel):
    query: str
    name: str
    smiles: str
    canonical_smiles: str
    inchikey: str
    cid: Optional[int] = None
    chembl_id: Optional[str] = None
    source: str


class AlertItem(BaseModel):
    catalog: str  # "PAINS" | "Brenk" | "ICH M7" | "Reactive / DILI" | "Agro / Ecotox" | "NIH" | "ChEMBL" | "Custom"
    description: str
    atom_indices: List[int] = Field(default_factory=list)
    severity: str = "medium"  # "high" | "medium" | "info"
    category: str = "MedChem"
    remediation: str = ""
    svg: Optional[str] = None


class DescriptorsBlock(BaseModel):
    mw: float
    exact_mw: float
    clogp: float
    logd_74: float
    tpsa: float
    hbd: int
    hba: int
    rotb: int
    fsp3: float
    heavy_atoms: int
    rings: int
    aromatic_rings: int
    aliphatic_rings: int
    molar_refractivity: float
    formal_charge: int
    qed: float
    sa_score: float
    cns_mpo: float


class SolubilityBlock(BaseModel):
    esol_logs: float
    esol_mg_ml: float
    solubility_class: str


class BoiledEggBlock(BaseModel):
    wlogp: float
    tpsa: float
    hia_in_egg: bool
    bbb_in_yolk: bool
    region: str  # "BBB+ (Yolk)" | "HIA+ (White)" | "Outside Egg"


class IonizationBlock(BaseModel):
    ionization_type: str  # "neutral" | "acid" | "base" | "zwitterion"
    acidic_pka: Optional[float] = None
    basic_pka: Optional[float] = None
    dominant_pka: Optional[float] = None


class RulesBlock(BaseModel):
    lipinski_violations: int
    lipinski_pass: bool
    veber_pass: bool
    egan_pass: bool
    ghose_pass: bool


class AdmetEndpointItem(BaseModel):
    key: str
    label: str
    category: str
    value: float
    units: str = ""
    drugbank_percentile: Optional[float] = None
    status: str = "info"  # "favorable" | "moderate" | "caution" | "info"
    description: str = ""


class AdmetPredictionBlock(BaseModel):
    available: bool
    device: str = "cpu"
    cached: bool = False
    runtime_ms: Optional[float] = None
    endpoints: List[AdmetEndpointItem] = Field(default_factory=list)
    raw: Dict[str, float] = Field(default_factory=dict)
    pbpk_priors: Dict[str, Any] = Field(default_factory=dict)
    error: Optional[str] = None


class CompoundProfileRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    include_admet: bool = True
    highlight_alerts: bool = False
    force_admet: bool = False
    domain_profile: str = "agro_herbicide"
    alert_suites: Optional[List[str]] = None


class RegulatoryCutoffFlag(BaseModel):
    criterion: str
    severity: str = "medium"  # "high" | "medium"
    detail: str = ""


class AgroProfileBlock(BaseModel):
    tice_herbicide_pass: bool
    tice_herbicide_violations: int
    tice_fungicide_pass: bool
    tice_fungicide_violations: int
    tice_insecticide_pass: bool
    tice_insecticide_violations: int
    phloem_mobile: bool
    xylem_mobile: bool
    cuticular_penetration: bool
    mobility_class: str
    log_koc: float
    log_koc_ph5: Optional[float] = None
    log_koc_ph75: Optional[float] = None
    soil_dt50_days: Optional[float] = None
    persistence_class: Optional[str] = None
    gus_score: Optional[float] = None
    gus_class: Optional[str] = None
    pmt_status: Optional[str] = None
    pbt_status: Optional[str] = None
    tfa_precursor: bool = False
    leaching_risk: str
    log_bcf: float
    aquatic_bioaccum_risk: str
    mammalian_safety_score: Optional[float] = None
    endocrine_risk_score: Optional[float] = None
    endocrine_risk_level: str = "Unknown"
    endocrine_flags: List[str] = Field(default_factory=list)
    cutoff_flags: List[RegulatoryCutoffFlag] = Field(default_factory=list)
    hazard_summary: str = "Low"
    herbicide_score: float
    fungicide_score: float
    insecticide_score: float


class CompoundProfileResponse(BaseModel):
    name: str
    input_smiles: str
    canonical_smiles: str
    inchikey: str
    formula: str
    svg: str
    svg_alerts: str
    descriptors: DescriptorsBlock
    solubility: SolubilityBlock
    boiled_egg: BoiledEggBlock
    ionization: IonizationBlock
    rules: RulesBlock
    alerts: List[AlertItem] = Field(default_factory=list)
    admet: Optional[AdmetPredictionBlock] = None
    agro: Optional[AgroProfileBlock] = None


class PbpkRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    dose_mg: float = Field(100.0, gt=0.0, le=5000.0)
    route: str = "oral"  # "oral" | "iv_bolus" | "iv_infusion"
    infusion_hours: float = Field(1.0, gt=0.0, le=48.0)
    interval_hours: float = Field(24.0, gt=0.5, le=168.0)
    num_doses: int = Field(1, ge=1, le=28)
    sim_hours: float = Field(24.0, gt=0.5, le=336.0)
    body_weight_kg: float = Field(70.0, ge=20.0, le=200.0)
    use_admet_priors: bool = True
    fup: Optional[float] = Field(None, ge=0.001, le=1.0)
    cl_int_ul_min_mg: Optional[float] = Field(None, ge=0.05, le=2000.0)
    ka_per_hr: Optional[float] = Field(None, ge=0.02, le=10.0)
    fa: Optional[float] = Field(None, ge=0.01, le=1.0)
    rbp: Optional[float] = Field(None, ge=0.4, le=3.0)
    pka: Optional[float] = Field(None, ge=0.0, le=14.0)
    ionization_type: Optional[str] = None
    renal_gfr_scale: float = Field(1.0, ge=0.0, le=2.0)
    ddi_mode: str = "none"
    hepatic_impairment: str = "normal"
    renal_impairment: str = "normal"
    food_state: str = "fasted"
    mec_ng_ml: Optional[float] = Field(None, ge=0.0)
    mtc_ng_ml: Optional[float] = Field(None, ge=0.0)
    save_run: bool = False
    compound_id: Optional[int] = None


class PbpkTissueKp(BaseModel):
    tissue: str
    volume_l: float
    blood_flow_l_hr: float
    kp: float
    cmax_ng_ml: float
    auc_ng_hr_ml: float
    tissue_to_plasma_auc: float


class PbpkNcaMetrics(BaseModel):
    cmax_ng_ml: float
    cmax_uM: float
    tmax_hr: float
    auc_0_t_ng_hr_ml: float
    auc_0_inf_ng_hr_ml: float
    half_life_hr: Optional[float] = None
    vss_l_kg: float
    cl_ml_min_kg: float
    cl_hepatic_l_hr: float
    cl_renal_l_hr: float
    extraction_ratio: float
    bioavailability_pct: float


class TherapeuticWindowMetrics(BaseModel):
    mec_ng_ml: Optional[float] = None
    mtc_ng_ml: Optional[float] = None
    hours_in_window: float
    pct_in_window: float
    hours_above_mtc: float
    hours_below_mec: float


class BaselinePbpkComparison(BaseModel):
    scenario_tags: List[str] = Field(default_factory=list)
    baseline_cmax_ng_ml: float
    baseline_auc_0_t: float
    cmax_fold_change: float
    auc_fold_change: float
    baseline_plasma_ng_ml: List[float] = Field(default_factory=list)
    baseline_plasma_uM: List[float] = Field(default_factory=list)


class PbpkResponse(BaseModel):
    name: str
    canonical_smiles: str
    mw: float
    route: str
    dose_mg: float
    sim_hours: float
    inputs_used: Dict[str, Any] = Field(default_factory=dict)
    nca: PbpkNcaMetrics
    kp_table: List[PbpkTissueKp] = Field(default_factory=list)
    time_hr: List[float] = Field(default_factory=list)
    plasma_ng_ml: List[float] = Field(default_factory=list)
    plasma_uM: List[float] = Field(default_factory=list)
    organ_ng_ml: Dict[str, List[float]] = Field(default_factory=dict)
    therapeutic_window: Optional[TherapeuticWindowMetrics] = None
    baseline_comparison: Optional[BaselinePbpkComparison] = None
    run_id: Optional[int] = None


class PbpkOverlayItemInput(BaseModel):
    smiles: str
    name: Optional[str] = None


class PbpkOverlayRequest(BaseModel):
    compounds: List[PbpkOverlayItemInput] = Field(..., min_length=1, max_length=5)
    dose_mg: float = Field(100.0, gt=0.0, le=5000.0)
    route: str = "oral"
    infusion_hours: float = Field(1.0, gt=0.0, le=48.0)
    interval_hours: float = Field(24.0, gt=0.5, le=168.0)
    num_doses: int = Field(1, ge=1, le=28)
    sim_hours: float = Field(24.0, gt=0.5, le=336.0)
    body_weight_kg: float = Field(70.0, ge=20.0, le=200.0)
    use_admet_priors: bool = True


class PbpkOverlaySeries(BaseModel):
    name: str
    canonical_smiles: str
    mw: float
    nca: PbpkNcaMetrics
    plasma_ng_ml: List[float] = Field(default_factory=list)
    plasma_uM: List[float] = Field(default_factory=list)
    inputs_used: Dict[str, Any] = Field(default_factory=dict)


class PbpkOverlayResponse(BaseModel):
    route: str
    dose_mg: float
    sim_hours: float
    time_hr: List[float] = Field(default_factory=list)
    series: List[PbpkOverlaySeries] = Field(default_factory=list)


class CompareItemInput(BaseModel):
    name: Optional[str] = None
    smiles: str


class CompareRequest(BaseModel):
    compounds: List[CompareItemInput] = Field(..., min_length=1, max_length=50)
    reference_index: int = 0
    include_admet: bool = True
    include_pbpk: bool = False
    dose_mg: float = Field(100.0, gt=0.0, le=5000.0)
    route: str = "oral"
    domain_profile: str = "agro_herbicide"
    qsar_model_id: Optional[int] = None


class CompareRow(BaseModel):
    index: int
    name: str
    canonical_smiles: str
    inchikey: str
    svg: str
    mw: float
    clogp: float
    logd_74: float
    tpsa: float
    hbd: int
    hba: int
    rotb: int
    fsp3: float
    qed: float
    sa_score: float
    cns_mpo: float
    esol_logs: float
    boiled_egg: BoiledEggBlock
    lipinski_pass: bool
    pains_count: int
    brenk_count: int
    high_alerts_count: int = 0
    alert_tags: List[str] = Field(default_factory=list)
    similarity_to_ref: float
    delta_mw: Optional[float] = None
    delta_clogp: Optional[float] = None
    delta_tpsa: Optional[float] = None
    delta_qed: Optional[float] = None
    hia_prob: Optional[float] = None
    bbb_prob: Optional[float] = None
    herg_prob: Optional[float] = None
    ames_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    ppbr_pct: Optional[float] = None
    clearance_hep: Optional[float] = None
    cyp3a4_inh: Optional[float] = None
    pbpk_cmax_ng_ml: Optional[float] = None
    pbpk_tmax_hr: Optional[float] = None
    pbpk_auc_inf: Optional[float] = None
    pbpk_half_life_hr: Optional[float] = None
    pbpk_bioavail_pct: Optional[float] = None
    agro: Optional[AgroProfileBlock] = None
    bee_tox_risk: Optional[str] = None
    bee_tox_prob: Optional[float] = None
    regulatory_flag: Optional[str] = None
    regulatory_detail: Optional[str] = None
    aquatic_ecotox_level: Optional[str] = None
    min_aquatic_mg_l: Optional[float] = None
    dtxsid: Optional[str] = None
    qsar_pred: Optional[float] = None
    qsar_ci_low: Optional[float] = None
    qsar_ci_high: Optional[float] = None
    qsar_ad_status: Optional[str] = None
    error: Optional[str] = None


class MmpTransformItem(BaseModel):
    transform: str
    from_group: str
    to_group: str
    pair_count: int
    mean_delta_clogp: float
    mean_delta_tpsa: float
    mean_delta_qed: float
    mean_delta_herg: Optional[float] = None
    mean_delta_dili: Optional[float] = None
    mean_delta_bioavail_pct: Optional[float] = None
    example_pairs: List[str] = Field(default_factory=list)


class CompareResponse(BaseModel):
    reference_name: Optional[str] = None
    reference_smiles: Optional[str] = None
    qsar_model: Optional["QsarModelSummary"] = None
    rows: List[CompareRow] = Field(default_factory=list)
    mmps: List[MmpTransformItem] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class ReadAcrossRequest(BaseModel):
    smiles: str
    min_similarity: float = Field(0.45, ge=0.25, le=0.95)
    limit: int = Field(10, ge=1, le=20)
    include_chembl: bool = True
    force: bool = False


class ReadAcrossActivity(BaseModel):
    target_name: str
    target_chembl_id: Optional[str] = None
    assay_type: Optional[str] = None
    standard_type: Optional[str] = None
    standard_value: Optional[float] = None
    standard_units: Optional[str] = None
    pchembl_value: Optional[float] = None


class ReadAcrossAnalog(BaseModel):
    source: str  # "ChEMBL" | "Library"
    external_id: str
    name: str
    canonical_smiles: str
    max_phase: Optional[int] = None
    morgan_tanimoto: float
    maccs_tanimoto: float
    mcs_atom_count: int
    mcs_diff_svg: str
    mw: float
    clogp: float
    tpsa: float
    delta_mw: float
    delta_clogp: float
    delta_tpsa: float
    ionization_match: bool
    alert_concordance: str
    activities: List[ReadAcrossActivity] = Field(default_factory=list)
    admet_summary: Dict[str, float] = Field(default_factory=dict)


class ReadAcrossConsensusItem(BaseModel):
    metric: str
    source: str
    n_analogs: int
    weighted_estimate: str
    range_summary: str
    admet_ai_value: Optional[str] = None
    notes: str = ""


class ReadAcrossResponse(BaseModel):
    target_canonical_smiles: str
    target_svg: str
    applicability_confidence: str  # "High" | "Moderate" | "Low"
    confidence_reason: str
    analogs: List[ReadAcrossAnalog] = Field(default_factory=list)
    consensus: List[ReadAcrossConsensusItem] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    cached: bool = False


class MedChemCopilotRequest(BaseModel):
    smiles: str
    objective: str = "Improve oral bioavailability, solubility, and safety margin while maintaining drug-likeness"
    use_deep_reasoning: bool = False
    force: bool = False


class MedChemProposal(BaseModel):
    name: str
    modification: str
    proposed_smiles: str
    canonical_smiles: str
    svg: str
    rationale: str
    expected_impact: str
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    delta_mw: float
    delta_clogp: float
    delta_tpsa: float
    delta_qed: float
    delta_sa: float
    herg_prob: Optional[float] = None
    delta_herg: Optional[float] = None
    dili_prob: Optional[float] = None
    delta_dili: Optional[float] = None
    hia_prob: Optional[float] = None
    pbpk_bioavail_pct: Optional[float] = None
    delta_bioavail_pct: Optional[float] = None


class MedChemCopilotResponse(BaseModel):
    canonical_smiles: str
    executive_summary: str
    key_liabilities: List[str] = Field(default_factory=list)
    proposals: List[MedChemProposal] = Field(default_factory=list)
    model: str = ""
    generated_at: str
    cached: bool = False


class ProjectCreateRequest(BaseModel):
    name: str
    target_name: str = ""
    description: str = ""


class ProjectRecord(BaseModel):
    id: int
    name: str
    target_name: str
    description: str
    compound_count: int = 0
    created_at: str
    updated_at: str


class CompoundSaveRequest(BaseModel):
    project_id: Optional[int] = None
    name: Optional[str] = None
    smiles: str
    notes: str = ""
    tags: List[str] = Field(default_factory=list)
    experimental: Dict[str, Any] = Field(default_factory=dict)
    include_admet: bool = True


class CompoundUpdateRequest(BaseModel):
    name: Optional[str] = None
    project_id: Optional[int] = None
    notes: Optional[str] = None
    tags: Optional[List[str]] = None
    experimental: Optional[Dict[str, Any]] = None


class CompoundRecord(BaseModel):
    id: int
    project_id: int
    project_name: str = ""
    name: str
    smiles: str
    canonical_smiles: str
    inchikey: str
    formula: str
    svg: str = ""
    mw: Optional[float] = None
    clogp: Optional[float] = None
    tpsa: Optional[float] = None
    qed: Optional[float] = None
    sa_score: Optional[float] = None
    pains_count: int = 0
    profile: Dict[str, Any] = Field(default_factory=dict)
    admet: Dict[str, Any] = Field(default_factory=dict)
    pbpk_summary: Dict[str, Any] = Field(default_factory=dict)
    experimental: Dict[str, Any] = Field(default_factory=dict)
    notes: str = ""
    tags: List[str] = Field(default_factory=list)
    created_at: str
    updated_at: str


# ── Phase 2 Schemas (Sketcher, Explainability, Metabolism, 3D/Docking, Enum/SDF) ──


class SketchAtom(BaseModel):
    idx: int
    symbol: str
    x: float
    y: float
    formal_charge: int = 0
    is_aromatic: bool = False
    in_ring: bool = False
    implicit_h: int = 0
    degree: int = 0


class SketchBond(BaseModel):
    idx: int
    a1: int
    a2: int
    order: float
    is_aromatic: bool = False


class SketchGraphRequest(BaseModel):
    smiles: str


class SketchMutationRequest(BaseModel):
    smiles: str
    action: str
    atom_idx: Optional[int] = None
    target_atom_idx: Optional[int] = None
    value: Optional[str] = None


class SketchGraphResponse(BaseModel):
    canonical_smiles: str
    formula: str
    atoms: List[SketchAtom] = Field(default_factory=list)
    bonds: List[SketchBond] = Field(default_factory=list)
    descriptors: DescriptorsBlock
    boiled_egg: BoiledEggBlock
    solubility: SolubilityBlock
    alerts_count: int = 0
    high_alerts_count: int = 0
    dominant_pka: Optional[float] = None
    agro_herbicide_score: Optional[float] = None
    agro_mobility_class: Optional[str] = None
    soil_dt50_days: Optional[float] = None
    deltas: Optional[Dict[str, float]] = None
    change_summary: Optional[str] = None


class ExplainRequest(BaseModel):
    smiles: str
    mode: str = "clogp"  # "clogp" | "tpsa" | "alerts" | "admet"
    endpoint: str = "hERG"


class AtomContributionItem(BaseModel):
    atom_idx: int
    symbol: str
    contribution: float
    note: str


class ExplainResponse(BaseModel):
    canonical_smiles: str
    mode: str
    endpoint: str
    baseline_value: float
    svg: str
    legend_positive: str
    legend_negative: str
    summary: str
    top_atoms: List[AtomContributionItem] = Field(default_factory=list)


class MetabolitesRequest(BaseModel):
    smiles: str
    include_admet: bool = True
    max_metabolites: int = Field(8, ge=1, le=16)
    force: bool = False


class MetaboliteCandidate(BaseModel):
    pathway: str
    enzyme: str
    lability: str
    reactive_alert: bool = False
    canonical_smiles: str
    svg: str
    mw: float
    clogp: float
    tpsa: float
    qed: float
    delta_clogp: float
    delta_tpsa: float
    alerts_count: int = 0
    high_alerts_count: int = 0
    alert_tags: List[str] = Field(default_factory=list)
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    ames_prob: Optional[float] = None
    delta_dili: Optional[float] = None
    delta_herg: Optional[float] = None


class MetabolitesResponse(BaseModel):
    canonical_smiles: str
    parent_som_svg: str
    soft_spot_count: int
    cached: bool = False
    metabolites: List[MetaboliteCandidate] = Field(default_factory=list)


class CachedPanelsResponse(BaseModel):
    canonical_smiles: str
    read_across: Optional[ReadAcrossResponse] = None
    copilot: Optional[MedChemCopilotResponse] = None
    metabolites: Optional[MetabolitesResponse] = None
    txgemma: Optional["TxGemmaConsensusResponse"] = None
    cellgemma: Optional["CellGemmaPerturbationResponse"] = None
    env_fate: Optional["EnvFateAssessmentResponse"] = None
    moa_deep: Optional["MoaDeepResponse"] = None


class ConformersRequest(BaseModel):
    smiles: str
    num_confs: int = Field(8, ge=1, le=24)


class ConformerEntry(BaseModel):
    conf_id: int
    rank: int
    energy_kcal: float
    rel_energy_kcal: float
    molblock: str


class ConformersResponse(BaseModel):
    canonical_smiles: str
    conformer_count: int
    npr1: float
    npr2: float
    shape_class: str
    radius_of_gyration: float
    asphericity: float
    spherocity: float
    mol_volume_3d: float
    intramol_hbonds: int
    fsp3: float
    rotatable_bonds: int
    conformers: List[ConformerEntry] = Field(default_factory=list)


class ResistanceSiteItem(BaseModel):
    residue: str
    mutation: str
    risk: str = "Moderate"
    note: str = ""


class DockingTargetItem(BaseModel):
    pdb_id: str
    name: str
    family: str
    domain: str = "pharma"
    moa_code: Optional[str] = None
    moa_group: Optional[str] = None
    resistance_sites: List[ResistanceSiteItem] = Field(default_factory=list)
    description: str
    ligand_resname: Optional[str] = None
    default_center: List[float] = Field(default_factory=list)


class DockingRequest(BaseModel):
    smiles: str
    pdb_id: str = "3LN1"
    num_poses: int = Field(5, ge=1, le=10)
    conformer_count: int = Field(10, ge=2, le=24)
    box_size: float = Field(22.0, ge=12.0, le=34.0)
    center: Optional[List[float]] = None
    force: bool = False


class DockingInteraction(BaseModel):
    residue: str
    receptor_atom: str
    ligand_atom: str
    interaction_type: str
    distance_angstrom: float
    ligand_coord: List[float] = Field(default_factory=list)
    receptor_coord: List[float] = Field(default_factory=list)


class DockingPose(BaseModel):
    pose_rank: int
    affinity_kcal_mol: float
    ligand_efficiency: float
    strain_kcal_mol: float
    hbond_count: int
    molblock: str
    interactions: List[DockingInteraction] = Field(default_factory=list)


class DockingResponse(BaseModel):
    pdb_id: str
    target_name: str
    engine: str
    device: str
    runtime_ms: float
    pocket_center: List[float]
    box_size: float
    receptor_pdb: str
    ligand_smiles: str
    cached: bool = False
    poses: List[DockingPose] = Field(default_factory=list)


class SelectivityPanelRequest(BaseModel):
    smiles: str
    conformer_count: int = Field(8, ge=2, le=16)
    box_size: float = Field(22.0, ge=14.0, le=32.0)
    force: bool = False
    domain_profile: Optional[str] = None


class SelectivityTargetResult(BaseModel):
    pdb_id: str
    target_name: str
    family: str
    moa_code: Optional[str] = None
    is_off_target: bool = False
    best_affinity_kcal_mol: Optional[float] = None
    ligand_efficiency: Optional[float] = None
    hbond_count: int = 0
    top_residues: List[str] = Field(default_factory=list)
    cached: bool = False
    error: Optional[str] = None


class SelectivityPanelResponse(BaseModel):
    ligand_smiles: str
    device: str
    runtime_ms: float
    results: List[SelectivityTargetResult] = Field(default_factory=list)


class EnumerateRequest(BaseModel):
    core_smiles: str
    r1_groups: List[str]
    r2_groups: Optional[List[str]] = None
    max_compounds: int = Field(36, ge=1, le=50)


class EnumeratedItem(BaseModel):
    name: str
    smiles: str
    r1: str
    r2: str = ""


class EnumerateResponse(BaseModel):
    core_smiles: str
    count: int
    compounds: List[EnumeratedItem] = Field(default_factory=list)


class SdfExportRequest(BaseModel):
    compounds: List[CompareItemInput]
    include_3d: bool = True


# ── Phase 4 Schemas (Lead Optimization Loop, Retrosynthesis, Doc2Mol & Lit) ────


class LeadOptLoopRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    domain_profile: str = "agro_herbicide"
    objective: str = "Improve oral bioavailability, reduce hERG & DILI toxicity risk, and maintain balanced QED/SA"
    generations: int = Field(3, ge=1, le=5)
    candidates_per_gen: int = Field(8, ge=4, le=12)
    include_docking: bool = False
    docking_pdb_id: str = "3LN1"
    target_herg_max: float = Field(0.30, ge=0.05, le=0.95)
    target_dili_max: float = Field(0.40, ge=0.05, le=0.95)
    target_f_min: float = Field(50.0, ge=5.0, le=95.0)
    target_cns_mpo_min: Optional[float] = Field(None, ge=1.0, le=6.0)
    use_deep_reasoning: bool = False
    enforce_reg_safe_gates: bool = True
    avoid_pmt_vpvm: bool = True
    avoid_tfa_triazole: bool = True
    max_gus: float = Field(2.8, ge=0.0, le=10.0)
    qsar_model_id: Optional[int] = None
    force: bool = False


class LeadOptCandidate(BaseModel):
    generation: int
    name: str
    modification: str
    rationale: str = ""
    canonical_smiles: str
    svg: str
    mpo_score: float
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    cns_mpo: float
    alerts_count: int = 0
    high_alerts_count: int = 0
    alert_tags: List[str] = Field(default_factory=list)
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    ames_prob: Optional[float] = None
    hia_prob: Optional[float] = None
    pbpk_bioavail_pct: Optional[float] = None
    pbpk_cmax_ng_ml: Optional[float] = None
    docking_affinity_kcal: Optional[float] = None
    passes_herg: bool = False
    passes_dili: bool = False
    passes_f: bool = False
    passes_reg_safe: Optional[bool] = None
    passes_all: bool = False
    eu_verdict: Optional[str] = None
    us_verdict: Optional[str] = None
    brazil_class: Optional[str] = None
    pmt_status: Optional[str] = None
    gus_score: Optional[float] = None
    tfa_or_triazole_flag: Optional[bool] = None
    degradate_trap_count: Optional[int] = None
    aquatic_rq: Optional[float] = None
    bee_rq: Optional[float] = None
    qsar_pred: Optional[float] = None
    qsar_ad_status: Optional[str] = None


class LeadOptGeneration(BaseModel):
    generation: int
    best_score: float
    mean_score: float
    valid_count: int
    best_candidate_name: str
    candidates: List[LeadOptCandidate] = Field(default_factory=list)


class LeadOptLoopResponse(BaseModel):
    parent_smiles: str
    parent_name: str
    objective: str
    include_docking: bool = False
    docking_pdb_id: Optional[str] = None
    qsar_model_name: Optional[str] = None
    parent_score: float
    best_score: float
    score_gain: float
    total_evaluated: int
    model: str = ""
    generated_at: str
    cached: bool = False
    warnings: List[str] = Field(default_factory=list)
    parent_record: LeadOptCandidate
    top_winners: List[LeadOptCandidate] = Field(default_factory=list)
    generations: List[LeadOptGeneration] = Field(default_factory=list)


class RetrosynthesisRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    max_steps: int = Field(4, ge=2, le=6)
    use_deep_reasoning: bool = False
    force: bool = False


class RetroMaterial(BaseModel):
    name: str
    smiles: str
    svg: str = ""
    mw: Optional[float] = None
    role: str = ""
    commercial_availability: str = ""
    valid_smiles: bool = True
    safety_alerts: List[str] = Field(default_factory=list)


class RetroStep(BaseModel):
    step_number: int
    reaction_name: str
    reactants_smiles: str
    reactants_svg: str = ""
    product_smiles: str
    product_svg: str = ""
    reagents: str = ""
    solvent: str = ""
    conditions: str = ""
    expected_yield: str = "—"
    rationale: str = ""
    green_chem_note: str = ""
    reactants_valid: bool = True
    product_valid: bool = True
    safety_alerts: List[str] = Field(default_factory=list)


class RetrosynthesisResponse(BaseModel):
    target_smiles: str
    target_name: str
    target_svg: str
    sa_score: float
    strategy_summary: str
    estimated_difficulty: str
    overall_yield_est: str
    key_risks: List[str] = Field(default_factory=list)
    target_match: bool = False
    invalid_smiles_count: int = 0
    model: str = ""
    generated_at: str
    cached: bool = False
    starting_materials: List[RetroMaterial] = Field(default_factory=list)
    steps: List[RetroStep] = Field(default_factory=list)


class Doc2MolCompound(BaseModel):
    compound_id: str
    name: str
    canonical_smiles: str
    svg: str
    r_group_label: str = ""
    assay_type: str = ""
    assay_value: str = ""
    assay_units: str = ""
    pchembl_est: Optional[float] = None
    lle: Optional[float] = None
    notes: str = ""
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    lipinski_pass: bool
    alerts_count: int = 0
    high_alerts_count: int = 0
    alert_tags: List[str] = Field(default_factory=list)
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    ames_prob: Optional[float] = None
    bbb_prob: Optional[float] = None
    bioavailability_prob: Optional[float] = None
    solubility_log_s: Optional[float] = None


class Doc2MolUnparsedItem(BaseModel):
    compound_id: str = ""
    name: str = ""
    raw_smiles: str = ""
    r_group_label: str = ""
    assay_type: str = ""
    assay_value: str = ""
    assay_units: str = ""
    notes: str = ""
    reason: str = ""


class Doc2MolExtractResponse(BaseModel):
    id: Optional[int] = None
    document_title: str
    source_type: str
    source_ref: str = ""
    target_name: str = ""
    assay_summary: str = ""
    markush_core_smiles: str = ""
    markush_core_svg: str = ""
    validated_count: int
    compounds: List[Doc2MolCompound] = Field(default_factory=list)
    unparsed_entries: List[str] = Field(default_factory=list)
    unparsed_items: List[Doc2MolUnparsedItem] = Field(default_factory=list)
    model: str = ""
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class Doc2MolStageStatus(BaseModel):
    id: str
    label: str
    status: str = "pending"  # pending | running | done | error
    detail: str = ""


class Doc2MolExtractJobStatus(BaseModel):
    job_id: str
    status: str = "running"  # running | completed | failed
    stage: str = "fetch"
    stage_index: int = 1
    total_stages: int = 3
    message: str = ""
    stages: List[Doc2MolStageStatus] = Field(default_factory=list)
    compounds_found: int = 0
    resolved_count: int = 0
    validated_count: int = 0
    unparsed_count: int = 0
    result: Optional[Doc2MolExtractResponse] = None
    error: Optional[str] = None


class Doc2MolExtractionSummary(BaseModel):
    id: int
    document_title: str
    source_type: str
    source_ref: str = ""
    target_name: str = ""
    validated_count: int
    unparsed_count: int
    model: str = ""
    created_at: str
    updated_at: str


class Doc2MolRepairRequest(BaseModel):
    action: str = "upsert"  # upsert | attach_markush | remove_compound | dismiss_unparsed | update_core
    compound_id: str = ""
    name: str = ""
    smiles: str = ""
    markush_core_smiles: Optional[str] = None
    r_group_smiles: str = ""
    r_group_label: str = ""
    assay_type: str = ""
    assay_value: str = ""
    assay_units: str = ""
    pchembl_est: Optional[float] = None
    notes: str = ""
    replace_canonical_smiles: Optional[str] = None
    unparsed_index: Optional[int] = None


class Doc2MolActivityCliff(BaseModel):
    compound_a_id: str
    compound_a_name: str
    compound_a_smiles: str
    pchembl_a: float
    compound_b_id: str
    compound_b_name: str
    compound_b_smiles: str
    pchembl_b: float
    tanimoto: float
    delta_pchembl: float
    sali: float


class Doc2MolSarAnalyticsResponse(BaseModel):
    extraction_id: int
    admet_device: str = ""
    admet_available: bool = False
    compounds: List[Doc2MolCompound] = Field(default_factory=list)
    activity_cliffs: List[Doc2MolActivityCliff] = Field(default_factory=list)
    mmps: List[MmpTransformItem] = Field(default_factory=list)
    summary: Dict[str, Any] = Field(default_factory=dict)


class Doc2MolExportRequest(BaseModel):
    document_title: str = "doc2mol_series"
    compounds: List[Doc2MolCompound]
    include_3d: bool = False


class LiteratureDossierRequest(BaseModel):
    query: str
    smiles: Optional[str] = None
    force: bool = False


class LiteraturePaperItem(BaseModel):
    source: str
    paper_id: str
    title: str
    authors: str = ""
    venue: str = ""
    year: str = ""
    cited_by_count: Optional[int] = None
    url: str = ""
    oa_pdf_url: Optional[str] = None


class LiteratureDossierResponse(BaseModel):
    query: str
    canonical_smiles: Optional[str] = None
    executive_brief: str = ""
    mechanism_and_indications: str = ""
    known_class_liabilities: List[str] = Field(default_factory=list)
    clinical_precedent_highlights: List[str] = Field(default_factory=list)
    candidate_cross_check: str = ""
    pubmed_papers: List[LiteraturePaperItem] = Field(default_factory=list)
    openalex_works: List[LiteraturePaperItem] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    model: str = ""
    generated_at: str
    cached: bool = False


class AgentToolStep(BaseModel):
    tool: str
    status: str
    summary: str
    duration_ms: float
    args_preview: str = ""


class AgentMoleculeCard(BaseModel):
    name: str
    canonical_smiles: str
    svg: str = ""
    badge: str = ""
    mw: Optional[float] = None
    clogp: Optional[float] = None
    tpsa: Optional[float] = None
    qed: Optional[float] = None
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    pbpk_bioavail_pct: Optional[float] = None
    docking_affinity_kcal: Optional[float] = None


class AgentMessageRecord(BaseModel):
    id: int
    thread_id: int
    role: str
    content: str
    tool_steps: List[AgentToolStep] = Field(default_factory=list)
    molecules: List[AgentMoleculeCard] = Field(default_factory=list)
    model: str = ""
    created_at: str


class AgentThreadSummary(BaseModel):
    id: int
    title: str
    active_smiles: str = ""
    active_name: str = ""
    message_count: int = 0
    created_at: str
    updated_at: str


class AgentThreadDetailResponse(BaseModel):
    thread: AgentThreadSummary
    messages: List[AgentMessageRecord] = Field(default_factory=list)


class AgentChatRequest(BaseModel):
    message: str
    thread_id: Optional[int] = None
    active_smiles: Optional[str] = None
    active_name: Optional[str] = None
    domain_profile: str = "agro_herbicide"
    learning_mode: bool = True


class AgentChatResponse(BaseModel):
    thread: AgentThreadSummary
    message: AgentMessageRecord


# ── Phase 5 Schemas (Deep Research, Calibrated Decisions, Embedding 2, RTX 5090 Engines & Co-Folding) ──


class DeepResearchRequest(BaseModel):
    query: str
    smiles: Optional[str] = None
    mode: str = "standard"  # "standard" | "max"


class DeepResearchJobResponse(BaseModel):
    id: int
    interaction_id: str
    query: str
    canonical_smiles: str = ""
    agent: str
    status: str
    report_markdown: str = ""
    thinking_summaries: List[str] = Field(default_factory=list)
    citations: List[Dict[str, str]] = Field(default_factory=list)
    error: str = ""
    created_at: str
    updated_at: str


class CalibratedTriageRequest(BaseModel):
    compounds: List[CompareItemInput]
    objective: str = "Balanced oral small-molecule lead with clean hERG/DILI safety and good F%"
    reference_smiles: Optional[str] = None
    force: bool = False


class CalibratedTriageItem(BaseModel):
    rank: int
    name: str
    canonical_smiles: str
    svg: str
    advance_prob: float
    advance_confidence: float
    desirability_score: float
    tractability_score: float
    priority_index: float
    risk_class: str
    risk_confidence: float
    risk_probabilities: Dict[str, float] = Field(default_factory=dict)
    cached: bool = False


class CalibratedTriageResponse(BaseModel):
    objective: str
    model: str
    total_output_tokens: int = 0
    total_input_tokens: int = 0
    evaluated_count: int
    generated_at: str
    items: List[CalibratedTriageItem] = Field(default_factory=list)


class MemoryStatusResponse(BaseModel):
    indexed_compounds: int
    total_compounds: int
    indexed_reports: int
    total_reports: int
    model: str
    dimensions: int


class MemoryReindexResponse(MemoryStatusResponse):
    newly_indexed_compounds: int = 0
    newly_indexed_reports: int = 0
    skipped_up_to_date: int = 0
    errors: List[str] = Field(default_factory=list)


class MemorySearchRequest(BaseModel):
    query: str = ""
    smiles: Optional[str] = None
    limit: int = Field(8, ge=1, le=25)
    auto_index: bool = True


class MemorySearchHit(BaseModel):
    entity_type: str
    entity_id: str
    title: str
    canonical_smiles: str = ""
    similarity: float
    snippet: str = ""
    svg: str = ""
    metadata: Dict[str, Any] = Field(default_factory=dict)
    updated_at: str


class MemorySearchResponse(BaseModel):
    query: str
    canonical_smiles: Optional[str] = None
    model: str
    dimensions: int
    total_indexed: int
    hits: List[MemorySearchHit] = Field(default_factory=list)


class GpuEngineItem(BaseModel):
    id: str
    name: str
    category: str
    ready: bool
    mode: str
    license: str
    model_ref: str
    reason: str
    setup_command: str = ""


class GpuEnginesStatusResponse(BaseModel):
    cuda_available: bool
    gpu_name: Optional[str] = None
    vram_gb: Optional[float] = None
    vram_free_gb: Optional[float] = None
    loaded_hf_model_id: Optional[str] = None
    torch_version: str = ""
    transformers_installed: bool = False
    accelerate_installed: bool = False
    boltz_installed: bool = False
    hf_token_configured: bool = False
    boltz_api_configured: bool = False
    engines: List[GpuEngineItem] = Field(default_factory=list)


class TxGemmaConsensusRequest(BaseModel):
    smiles: str
    endpoints: Optional[List[str]] = None
    allow_gemini_second_opinion: bool = False
    force: bool = False


class TxGemmaEndpointComparison(BaseModel):
    key: str
    label: str
    admet_ai_prob: Optional[float] = None
    secondary_prob: Optional[float] = None
    secondary_label: str
    agreement: str
    tdc_prompt: str
    rationale: str = ""


class TxGemmaConsensusResponse(BaseModel):
    canonical_smiles: str
    local_txgemma_ready: bool
    engine_used: str
    is_llm_second_opinion: bool = False
    agreement_pct: Optional[float] = None
    setup_command: str = ""
    warnings: List[str] = Field(default_factory=list)
    comparisons: List[TxGemmaEndpointComparison] = Field(default_factory=list)
    cached: bool = False


class CellGemmaPerturbationRequest(BaseModel):
    smiles: str
    cell_line: str = "HepG2"
    dose_um: float = Field(10.0, ge=0.01, le=1000.0)
    allow_gemini_estimate: bool = False
    force: bool = False


class CellGemmaPathwayItem(BaseModel):
    pathway: str
    direction: str
    score: float
    mechanism: str = ""


class CellGemmaPerturbationResponse(BaseModel):
    canonical_smiles: str
    cell_line: str
    dose_um: float
    local_cellgemma_ready: bool
    engine_used: str
    is_llm_estimate: bool = False
    cytotoxicity_risk: str
    summary: str
    upregulated_genes: List[str] = Field(default_factory=list)
    downregulated_genes: List[str] = Field(default_factory=list)
    pathways: List[CellGemmaPathwayItem] = Field(default_factory=list)
    setup_command: str = ""
    warnings: List[str] = Field(default_factory=list)
    cached: bool = False


class CofoldingPrepareRequest(BaseModel):
    pdb_id: Optional[str] = None
    protein_sequence: Optional[str] = None
    ligand_smiles: str
    ligand_name: str = ""
    target_name: str = ""


class CofoldingPrepareResponse(BaseModel):
    pdb_id: str = ""
    target_name: str
    protein_sequence: str
    sequence_length: int
    ligand_smiles: str
    ligand_name: str
    boltz_yaml: str
    af3_json: str
    engine_licenses: Dict[str, str] = Field(default_factory=dict)


class CofoldingRunRequest(CofoldingPrepareRequest):
    engine: str = "boltz2"


class CofoldingJobResponse(BaseModel):
    id: int
    engine: str
    license_notice: str
    pdb_id: str = ""
    target_name: str = ""
    protein_sequence: str = ""
    ligand_smiles: str
    ligand_name: str = ""
    status: str
    iptm: Optional[float] = None
    plddt: Optional[float] = None
    affinity_pred: Optional[float] = None
    complex_format: str = "cif"
    complex_text: str = ""
    ligand_molblock: str = ""
    pocket_center: List[float] = Field(default_factory=list)
    plif: List[DockingInteraction] = Field(default_factory=list)
    boltz_yaml: str = ""
    af3_json: str = ""
    notes: str = ""
    created_at: str


# ── Wide-Net Discovery, Agro Mode, BRICS & Local QSAR Schemas ────────────────


class QsarTrainRequest(BaseModel):
    name: str
    target_name: str = ""
    domain_profile: str = "agro_herbicide"
    doc2mol_extraction_ids: List[int] = Field(default_factory=list)
    project_id: Optional[int] = None
    custom_dataset_id: Optional[int] = None
    labeled_text: str = ""
    featurizer_key: str = "morgan_physchem"
    task_type: str = "auto"
    target_units: str = ""
    higher_is_better: Optional[bool] = None
    raw_file_text: str = ""
    raw_file_name: str = ""
    smiles_col: str = ""
    name_col: str = ""
    target_col: str = ""


class QsarModelSummary(BaseModel):
    id: int
    name: str
    target_name: str = ""
    domain_profile: str = "agro_herbicide"
    source_summary: str = ""
    n_train: int
    r2_cv: Optional[float] = None
    rmse_cv: Optional[float] = None
    featurizer_key: str = "morgan_physchem"
    task_type: str = "regression"
    target_units: str = ""
    higher_is_better: bool = True
    n_scaffolds: Optional[int] = None
    r2_scaffold_cv: Optional[float] = None
    rmse_scaffold_cv: Optional[float] = None
    mae_cv: Optional[float] = None
    spearman_r: Optional[float] = None
    roc_auc_cv: Optional[float] = None
    roc_auc_scaffold_cv: Optional[float] = None
    f1_cv: Optional[float] = None
    accuracy_cv: Optional[float] = None
    best_ridge_alpha: Optional[float] = None
    created_at: str
    updated_at: str


class QsarOofRecord(BaseModel):
    name: str
    canonical_smiles: str
    observed: float
    oof_pred: float
    residual: float
    abs_error: float
    scaffold: str = ""


class QsarFeatureDriver(BaseModel):
    feature_index: int
    label: str
    importance: float


class QsarModelDetailResponse(QsarModelSummary):
    target_min: Optional[float] = None
    target_max: Optional[float] = None
    oof_records: List[QsarOofRecord] = Field(default_factory=list)
    outliers: List[QsarOofRecord] = Field(default_factory=list)
    top_features: List[QsarFeatureDriver] = Field(default_factory=list)


class QsarPredictItemInput(BaseModel):
    name: Optional[str] = None
    smiles: str


class QsarBatchPredictRequest(BaseModel):
    items: List[QsarPredictItemInput] = Field(..., min_length=1, max_length=200)
    render_svg: bool = True


class QsarPredictionRow(BaseModel):
    name: str
    canonical_smiles: str
    inchikey: str
    svg: str = ""
    predicted_value: float
    predicted_label: Optional[str] = None
    uncertainty: float
    ci_low: float
    ci_high: float
    qsar_train_sim: float
    qsar_ad_status: str
    nearest_train_name: Optional[str] = None
    nearest_train_smiles: Optional[str] = None
    nearest_train_observed: Optional[float] = None


class QsarBatchPredictResponse(BaseModel):
    model: QsarModelSummary
    predictions: List[QsarPredictionRow] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class BricsHopRequest(BaseModel):
    seed_smiles: List[str]
    max_generated: int = Field(60, ge=5, le=200)


class BricsCandidateItem(BaseModel):
    name: str
    smiles: str
    source: str


class BricsHopResponse(BaseModel):
    seed_count: int
    fragment_count: int
    generated_count: int
    candidates: List[BricsCandidateItem] = Field(default_factory=list)


class WideNetScreenHit(BaseModel):
    rank: int
    name: str
    source: str
    canonical_smiles: str
    svg: str
    composite_score: float
    domain_score: float
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    lipinski_pass: bool
    alerts_count: int = 0
    high_alerts_count: int = 0
    alert_tags: List[str] = Field(default_factory=list)
    tanimoto_2d: Optional[float] = None
    usrcat_sim: Optional[float] = None
    max_patent_tanimoto: Optional[float] = None
    patent_novelty_flag: str = ""
    nearest_patent_ref: str = ""
    predicted_pchembl: Optional[float] = None
    qsar_uncertainty: Optional[float] = None
    qsar_ci_low: Optional[float] = None
    qsar_ci_high: Optional[float] = None
    qsar_ad_status: Optional[str] = None
    qsar_train_sim: Optional[float] = None
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    ames_prob: Optional[float] = None
    ld50_zhu: Optional[float] = None
    bioavailability_prob: Optional[float] = None
    agro: Optional[AgroProfileBlock] = None
    murcko_scaffold: str = ""
    scaffold_cluster: str = ""
    moa_code: Optional[str] = None
    moa_label: Optional[str] = None
    moa_nearest_active: Optional[str] = None
    moa_similarity: Optional[float] = None
    moa_resistance_risk: Optional[str] = None
    novel_moa_flag: bool = False
    ml_moa_code: Optional[str] = None
    ml_moa_prob: Optional[float] = None
    ood_novel_moa_score: Optional[float] = None
    bee_tox_risk: Optional[str] = None
    bee_tox_prob: Optional[float] = None
    aquatic_ecotox_level: Optional[str] = None
    min_aquatic_mg_l: Optional[float] = None
    regulatory_flag: Optional[str] = None
    dtxsid: Optional[str] = None
    pmt_status: Optional[str] = None
    gus_score: Optional[float] = None
    eu_verdict: Optional[str] = None
    us_verdict: Optional[str] = None
    brazil_class: Optional[str] = None
    tfa_or_triazole_flag: Optional[bool] = None
    aquatic_rq: Optional[float] = None
    bee_rq: Optional[float] = None


class WideNetScreenResponse(BaseModel):
    id: Optional[int] = None
    run_name: str
    domain_profile: str
    reference_smiles: Optional[str] = None
    summary: Dict[str, Any] = Field(default_factory=dict)
    warnings: List[str] = Field(default_factory=list)
    hits: List[WideNetScreenHit] = Field(default_factory=list)
    created_at: str


class DiscoveryRunSummary(BaseModel):
    id: int
    run_name: str
    domain_profile: str
    input_count: int
    returned_count: int
    summary: Dict[str, Any] = Field(default_factory=dict)
    created_at: str


# ── Structural Alerts & Custom SMARTS Rules Schemas ──────────────────────────


class CustomAlertCreateRequest(BaseModel):
    name: str
    smarts: str
    severity: str = "medium"
    category: str = "Custom"
    domain: str = "all"
    remediation: str = ""
    enabled: bool = True


class CustomAlertUpdateRequest(BaseModel):
    name: Optional[str] = None
    smarts: Optional[str] = None
    severity: Optional[str] = None
    category: Optional[str] = None
    domain: Optional[str] = None
    remediation: Optional[str] = None
    enabled: Optional[bool] = None


class CustomAlertRecord(BaseModel):
    id: int
    name: str
    smarts: str
    severity: str
    category: str
    domain: str
    remediation: str
    enabled: bool
    created_at: str
    updated_at: str


class AlertScreenRequest(BaseModel):
    smiles: str
    domain_profile: str = "agro_herbicide"
    suites: Optional[List[str]] = None
    test_smarts: Optional[str] = None


class AlertScreenResponse(BaseModel):
    canonical_smiles: str
    svg_clean: str
    svg_alerts: str
    alerts: List[AlertItem] = Field(default_factory=list)
    severity_counts: Dict[str, int] = Field(default_factory=dict)
    test_smarts_match_count: int = 0
    test_smarts_svg: Optional[str] = None


class CacheCategoryCount(BaseModel):
    category: str
    label: str
    count: int


class CacheStatsResponse(BaseModel):
    db_path: str
    db_size_kb: float
    total_cache_entries: int
    categories: List[CacheCategoryCount] = Field(default_factory=list)
    table_counts: Dict[str, int] = Field(default_factory=dict)


class CacheClearResponse(BaseModel):
    category: str
    deleted_count: int
    remaining_count: int


class GhsHazardStatement(BaseModel):
    code: str
    text: str
    category: str = "Other"
    severity: str = "info"


class GhsHazardResponse(BaseModel):
    found: bool
    inchikey: str
    cid: Optional[int] = None
    signal_word: Optional[str] = None
    pictograms: List[str] = Field(default_factory=list)
    h_statements: List[GhsHazardStatement] = Field(default_factory=list)
    high_concern_codes: List[str] = Field(default_factory=list)
    source_url: Optional[str] = None
    cached: bool = False
    error: Optional[str] = None


class HazardDatasetStatusItem(BaseModel):
    dataset_key: str
    label: str
    status: str = "not_synced"
    row_count: int = 0
    synced_at: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class HazardDatasetsStatusResponse(BaseModel):
    datasets: List[HazardDatasetStatusItem] = Field(default_factory=list)


class BeeToxNeighbor(BaseModel):
    name: str
    cas: str = ""
    canonical_smiles: str
    tanimoto: float
    epa_toxic: bool = False
    ppdb_level: int = 0
    ppdb_label: str = ""
    toxicity_type: str = ""
    agro_class: str = ""
    source: str = ""


class BeeToxAssessment(BaseModel):
    dataset_synced: bool = False
    dataset_count: int = 0
    exact_match: Optional[BeeToxNeighbor] = None
    ml_toxic_prob: Optional[float] = None
    ml_cv_roc_auc: Optional[float] = None
    risk_level: str = "Not Synced"
    neighbors: List[BeeToxNeighbor] = Field(default_factory=list)


class EfsaHazardNeighbor(BaseModel):
    substance_name: str
    cas: str = ""
    canonical_smiles: str
    tanimoto: float
    genotoxicity: str = ""
    adi_text: str = ""
    arfd_text: str = ""
    aoel_text: str = ""
    human_noael_text: str = ""
    ecotox_water_text: str = ""
    ecotox_soil_text: str = ""
    regulatory_status: str = ""
    regulatory_reason: str = ""
    source: str = ""


class EfsaRegulatoryAssessment(BaseModel):
    dataset_count: int = 0
    exact_match: Optional[EfsaHazardNeighbor] = None
    banned_or_flagged_proximity: bool = False
    proximity_summary: str = ""
    neighbors: List[EfsaHazardNeighbor] = Field(default_factory=list)


class EcotoxNeighbor(BaseModel):
    chemical_name: str
    cas: str = ""
    dtxsid: str = ""
    canonical_smiles: str = ""
    tanimoto: float = 0.0
    fish_acute_mg_l: Optional[float] = None
    fish_summary: str = ""
    invert_acute_mg_l: Optional[float] = None
    invert_summary: str = ""
    algae_acute_mg_l: Optional[float] = None
    algae_summary: str = ""
    bird_summary: str = ""
    worm_summary: str = ""
    min_aquatic_mg_l: Optional[float] = None
    aquatic_hazard_level: str = ""
    study_count: int = 0
    comptox_url: Optional[str] = None
    genra_url: Optional[str] = None


class EpaEcotoxAssessment(BaseModel):
    dataset_synced: bool = False
    total_chemicals: int = 0
    structure_linked_count: int = 0
    exact_match: Optional[EcotoxNeighbor] = None
    aquatic_risk_level: str = "Not Synced"
    dtxsid: Optional[str] = None
    comptox_url: Optional[str] = None
    genra_url: Optional[str] = None
    neighbors: List[EcotoxNeighbor] = Field(default_factory=list)


class MoaNeighbor(BaseModel):
    system: str
    group_code: str
    code_display: str
    moa_label: str = ""
    chemical_class: str = ""
    active_name: str
    resistance_risk: str = ""
    canonical_smiles: str = ""
    tanimoto: float = 0.0
    source: str = ""


class MoaPredictionAssessment(BaseModel):
    dataset_synced: bool = False
    total_actives: int = 0
    structure_linked_count: int = 0
    exact_match: Optional[MoaNeighbor] = None
    predicted_code: Optional[str] = None
    predicted_moa_label: Optional[str] = None
    predicted_chemical_class: Optional[str] = None
    resistance_risk: Optional[str] = None
    nearest_active: Optional[str] = None
    nearest_tanimoto: Optional[float] = None
    novel_moa_candidate: bool = False
    neighbors: List[MoaNeighbor] = Field(default_factory=list)


class MoaSampleActive(BaseModel):
    name: str
    canonical_smiles: str


class MoaGroupItem(BaseModel):
    system: str
    group_code: str
    code_display: str
    moa_label: str = ""
    resistance_risk: str = ""
    active_count: int = 0
    linked_count: int = 0
    chembl_query: str = ""
    tsr_note: str = ""
    sample_actives: List[MoaSampleActive] = Field(default_factory=list)


class CropHazardDatasetsResponse(BaseModel):
    canonical_smiles: str
    inchikey: str
    bee_toxicity: BeeToxAssessment
    efsa_regulatory: EfsaRegulatoryAssessment
    epa_ecotox: Optional[EpaEcotoxAssessment] = None
    moa_prediction: Optional[MoaPredictionAssessment] = None


class EnvFateRequest(BaseModel):
    smiles: str
    application_rate_g_ha: float = Field(100.0, ge=1.0, le=10000.0)
    use_pattern: str = "foliar_spray"  # "foliar_spray" | "soil_incorporated" | "seed_treatment"
    soil_ph: float = Field(6.5, ge=4.0, le=9.0)
    num_applications: int = Field(1, ge=1, le=6)
    buffer_zone_m: float = Field(5.0, ge=0.0, le=100.0)
    domain_profile: str = "agro_herbicide"
    include_admet: bool = True
    max_degradates: int = Field(12, ge=1, le=20)
    use_experimental_anchors: bool = True
    force: bool = False


class EnvDegradateItem(BaseModel):
    name: str
    generation: int = 1
    pathway_id: str
    pathway_category: str
    pathway_label: str
    pathway_description: str = ""
    parent_pathway: str = "Parent"
    canonical_smiles: str
    svg: str
    mw: float
    clogp: float
    soil_dt50_days: float
    log_koc: float
    gus_score: float
    gus_class: str
    pmt_status: str
    pbt_status: str
    alerts_count: int = 0
    high_alerts_count: int = 0
    alert_tags: List[str] = Field(default_factory=list)
    ames_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    carc_prob: Optional[float] = None
    endocrine_risk_level: str = "Unknown"
    groundwater_relevant: bool = False
    toxicologically_relevant: bool = False
    worse_than_parent: bool = False
    trap_reasons: List[str] = Field(default_factory=list)


class ExposureRiskBlock(BaseModel):
    application_rate_g_ha: float
    use_pattern: str
    soil_ph: float
    num_applications: int
    buffer_zone_m: float
    effective_rate_g_ha: float
    soil_dt50_days: float
    log_koc_at_ph: float
    gus_at_ph: float
    gus_class_at_ph: str
    pec_surface_water_ug_l: float
    pec_soil_mg_kg: float
    pec_groundwater_ug_l: float
    aquatic_ec50_mg_l: float
    aquatic_endpoint_source: str
    aquatic_ter: float
    aquatic_rq: float
    aquatic_status: str
    bee_ld50_ug_bee: float
    bee_endpoint_source: str
    bee_hq_efsa: float
    bee_rq_beerex: float
    bee_status: str
    aoel_mg_kg_day: float
    aoel_source: str
    dermal_absorption_pct: float
    operator_dose_mg_kg_day: float
    operator_pct_aoel: float
    operator_mos: float
    operator_status: str


class JurisdictionVerdict(BaseModel):
    jurisdiction: str
    framework: str
    verdict: str
    triggers: List[str] = Field(default_factory=list)
    summary: str = ""


class HigherTierStudyItem(BaseModel):
    study: str
    trigger: str
    impact: str


class EnvMeasuredAnchorItem(BaseModel):
    parameter: str
    measured_value: str
    in_silico_value: str
    unit: str = ""
    source_badge: str = "EXPERIMENTAL"
    klimisch: str = ""
    guideline: str = ""


class EnvFateAssessmentResponse(BaseModel):
    canonical_smiles: str
    inchikey: str
    soil_dt50_days: float
    persistence_class: str
    log_koc_ph5: float
    log_koc_ph65: float
    log_koc_ph75: float
    gus_score: float
    gus_class: str
    pmt_status: str
    pbt_status: str
    tfa_precursor: bool = False
    triazole_precursor: bool = False
    degradate_trap_count: int = 0
    degradates: List[EnvDegradateItem] = Field(default_factory=list)
    exposure: ExposureRiskBlock
    jurisdictions: List[JurisdictionVerdict] = Field(default_factory=list)
    higher_tier_studies: List[HigherTierStudyItem] = Field(default_factory=list)
    recommended_mitigations: List[str] = Field(default_factory=list)
    measured_anchored: bool = False
    soil_dt50_source: str = "In Silico (MolLab Env Fate)"
    koc_source: str = "In Silico (pH-Aware Koc)"
    measured_anchors: List[EnvMeasuredAnchorItem] = Field(default_factory=list)
    cached: bool = False


class MoaDeepRequest(BaseModel):
    smiles: str
    top_k: int = Field(5, ge=1, le=10)
    include_3d: bool = True
    force: bool = False


class MoaMlClassProb(BaseModel):
    system: str
    group_code: str
    code_display: str
    moa_label: str = ""
    resistance_risk: str = ""
    probability: float


class Moa3DMatchItem(BaseModel):
    system: str
    group_code: str
    code_display: str
    moa_label: str = ""
    active_name: str
    canonical_smiles: str
    usrcat_sim: float
    pharm2d_sim: float
    tanimoto_2d: float
    combined_3d_score: float
    scaffold_hop: bool = False


class MoaDeepResponse(MoaPredictionAssessment):
    canonical_smiles: str
    ml_available: bool = False
    ml_classes_count: int = 0
    ml_trained_actives: int = 0
    ml_cv_macro_f1: Optional[float] = None
    ml_cv_accuracy: Optional[float] = None
    top_k_ml_predictions: List[MoaMlClassProb] = Field(default_factory=list)
    ood_novel_moa_score: float = 0.0
    novelty_tier: str = ""
    best_usrcat_sim: Optional[float] = None
    scaffold_hop_detected: bool = False
    pharmacophore_3d_matches: List[Moa3DMatchItem] = Field(default_factory=list)
    interpretation: str = ""
    runtime_ms: float = 0.0
    cached: bool = False


class DockingResistanceScanRequest(BaseModel):
    smiles: str
    pdb_id: str = "6J63"
    mutations: Optional[List[str]] = None
    conformer_count: int = Field(8, ge=2, le=16)
    box_size: float = Field(22.0, ge=12.0, le=34.0)
    force: bool = False


class MutantDockingResultItem(BaseModel):
    mutation: str
    residue: str
    risk: str = "Moderate"
    in_pocket: bool = True
    wt_contact_present: bool = False
    wt_affinity_kcal_mol: float
    mutant_affinity_kcal_mol: float
    delta_delta_g: float
    estimated_fold_loss: float
    verdict: str
    mut_hbonds: int = 0
    mut_clashes: int = 0
    note: str = ""


class DockingResistanceScanResponse(BaseModel):
    pdb_id: str
    target_name: str
    moa_code: Optional[str] = None
    ligand_smiles: str
    engine: str
    device: str
    wt_affinity_kcal_mol: float
    wt_hbond_count: int = 0
    wt_top_residues: List[str] = Field(default_factory=list)
    tsr_resilience_score: float
    summary_verdict: str
    mutants: List[MutantDockingResultItem] = Field(default_factory=list)
    runtime_ms: float = 0.0
    cached: bool = False


class TargetSelectivityRequest(BaseModel):
    smiles: str
    moa_code: Optional[str] = None
    target_query: Optional[str] = None
    force: bool = False


class SpeciesSelectivityRow(BaseModel):
    species_group: str
    organism: str
    target_chembl_id: str
    target_name: str
    assay_count: int
    median_ic50_nm: float
    median_pchembl: Optional[float] = None
    data_scope: str = "ChEMBL Target Benchmark"
    best_analog_name: Optional[str] = None
    best_analog_tanimoto: Optional[float] = None


class TargetSelectivityResponse(BaseModel):
    canonical_smiles: str
    moa_code: Optional[str] = None
    target_family: str
    target_query: str
    safety_context: str = ""
    selectivity_ratio: Optional[float] = None
    selectivity_band: str = ""
    matched_analogs_count: int = 0
    species_rows: List[SpeciesSelectivityRow] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    runtime_ms: float = 0.0
    cached: bool = False


class QsarMmpTransformItem(BaseModel):
    transform: str
    from_group: str
    to_group: str
    pair_count: int
    mean_delta_pchembl: float
    max_delta_pchembl: float
    cliff_count: int = 0
    example_pairs: List[str] = Field(default_factory=list)


class QsarActivityCliffItem(BaseModel):
    transform: str
    core_scaffold: str
    compound_a_name: str
    compound_a_smiles: str
    pchembl_a: float
    compound_b_name: str
    compound_b_smiles: str
    pchembl_b: float
    delta_pchembl: float


class QsarActivityCliffsResponse(BaseModel):
    model_id: int
    model_name: str
    target_name: str = ""
    n_train: int
    r2_cv: Optional[float] = None
    rmse_cv: Optional[float] = None
    cliff_threshold: float = 0.8
    transforms: List[QsarMmpTransformItem] = Field(default_factory=list)
    activity_cliffs: List[QsarActivityCliffItem] = Field(default_factory=list)


class CofoldingSelectivityPairPreset(BaseModel):
    target_pdb_id: str
    target_label: str
    offtarget_pdb_id: str
    offtarget_label: str
    moa_code: str = ""


class CofoldingSelectivityPairRequest(BaseModel):
    ligand_smiles: str
    ligand_name: str = ""
    target_pdb_id: str = "6J63"
    offtarget_pdb_id: Optional[str] = None
    engine: str = "boltz2"


class CofoldingSelectivityPairResponse(BaseModel):
    ligand_smiles: str
    ligand_name: str = ""
    target_pdb_id: str
    offtarget_pdb_id: str
    delta_iptm: Optional[float] = None
    delta_affinity_pred: Optional[float] = None
    selectivity_verdict: str
    target_job: CofoldingJobResponse
    offtarget_job: CofoldingJobResponse


# ---- Custom / External Dataset Registry & Zenodo Connector ----

class CuratedCatalogItem(BaseModel):
    catalog_key: str
    slug: str
    name: str
    kind: str
    paper_doi: str = ""
    doi: str = ""
    zenodo_record_id: str = ""
    license: str = ""
    source_url: str = ""
    paper_url: str = ""
    preferred_filename: str = ""
    description: str = ""
    installed: bool = False
    dataset_id: Optional[int] = None
    row_count: int = 0
    descriptor_count: int = 0
    updated_at: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class CustomDatasetRecord(BaseModel):
    id: int
    slug: str
    name: str
    kind: str
    source_type: str
    source_url: str = ""
    doi: str = ""
    license: str = ""
    description: str = ""
    smiles_col: str = "smiles"
    name_col: str = ""
    target_col: str = ""
    target_units: str = ""
    descriptor_count: int = 0
    row_count: int = 0
    storage_dir: str = ""
    status: str = "ready"
    has_descriptor_space: bool = False
    has_student_projector: bool = False
    metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: str
    updated_at: str


class CustomDatasetsListResponse(BaseModel):
    datasets: List[CustomDatasetRecord] = Field(default_factory=list)
    catalog: List[CuratedCatalogItem] = Field(default_factory=list)


class CustomDatasetPreviewResponse(BaseModel):
    filename: str
    format: str
    delimiter: str
    columns: List[str] = Field(default_factory=list)
    total_columns: int = 0
    estimated_rows: int = 0
    sample_rows: List[Dict[str, str]] = Field(default_factory=list)
    numeric_descriptor_count: int = 0
    numeric_descriptor_sample: List[str] = Field(default_factory=list)
    suggested_smiles_col: str = ""
    suggested_name_col: str = ""
    suggested_target_col: str = ""
    suggested_kind: str = "screening_library"


class CustomDatasetSearchRequest(BaseModel):
    query_smiles: str
    mode: str = "hybrid"
    top_k: int = Field(20, ge=1, le=200)


class CustomDatasetSearchHit(BaseModel):
    name: str
    canonical_smiles: str
    inchikey: str
    target_value: str = ""
    tanimoto: float
    descriptor_sim: Optional[float] = None
    combined_score: float
    svg: str = ""
    provenance: str = ""


class CustomDatasetSearchResponse(BaseModel):
    dataset_id: int
    dataset_name: str
    doi: str = ""
    query_canonical_smiles: str
    mode_used: str
    searched_rows: int
    hits: List[CustomDatasetSearchHit] = Field(default_factory=list)


class ZenodoFileItem(BaseModel):
    filename: str
    size_bytes: int = 0
    checksum: str = ""
    download_url: str


class ZenodoInspectResponse(BaseModel):
    record_id: str
    title: str
    doi: str = ""
    license: str = ""
    creators: List[str] = Field(default_factory=list)
    source_url: str = ""
    files: List[ZenodoFileItem] = Field(default_factory=list)


class ZenodoImportRequest(BaseModel):
    record_or_doi: str
    filename: str = ""
    name: str = ""
    slug: str = ""
    kind: str = "auto"
    smiles_col: str = ""
    name_col: str = ""
    target_col: str = ""
    paper_doi: str = ""
    max_rows: int = Field(50000, ge=6, le=100000)


# ---- Pluggable Featurizer Registry & QSAR Benchmark Studio ----

class FeaturizerInfoItem(BaseModel):
    key: str
    label: str
    dims: int
    kind: str
    description: str = ""
    is_baseline: bool = False
    default_selected: bool = False
    source_dataset_slug: Optional[str] = None
    doi: Optional[str] = None


class BenchmarkSourcePreset(BaseModel):
    source_kind: str
    key: str
    label: str
    task_type: str
    n_samples: int


class FeaturizersStatusResponse(BaseModel):
    featurizers: List[FeaturizerInfoItem] = Field(default_factory=list)
    benchmark_presets: List[BenchmarkSourcePreset] = Field(default_factory=list)


class FeaturizerBenchmarkRequest(BaseModel):
    source_kind: str = "builtin"
    builtin_key: str = "agro_solubility_demo"
    custom_dataset_id: Optional[int] = None
    qsar_model_id: Optional[int] = None
    doc2mol_extraction_ids: List[int] = Field(default_factory=list)
    project_id: Optional[int] = None
    labeled_text: str = ""
    featurizer_keys: List[str] = Field(default_factory=list)
    split_mode: str = "scaffold"
    n_splits: int = Field(5, ge=2, le=10)
    task_type: str = "auto"


class FeaturizerBenchmarkRow(BaseModel):
    featurizer_key: str
    label: str
    kind: str
    dims: int
    ms_per_mol: float
    primary_metric_name: str
    primary_score: float
    delta_vs_baseline: float
    recommendation: str
    r2_cv: Optional[float] = None
    rmse_cv: Optional[float] = None
    mae_cv: Optional[float] = None
    spearman_r: Optional[float] = None
    roc_auc_cv: Optional[float] = None
    f1_cv: Optional[float] = None
    accuracy_cv: Optional[float] = None


class FeaturizerBenchmarkResponse(BaseModel):
    dataset_label: str
    task_type: str
    split_mode: str
    n_splits: int
    n_samples: int
    n_scaffolds: int
    baseline_key: str
    recommended_key: str
    results: List[FeaturizerBenchmarkRow] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


class AssayFeedbackImportRequest(BaseModel):
    raw_csv_text: str = Field(..., min_length=5)
    project_id: Optional[int] = None
    qsar_model_id: Optional[int] = None
    auto_retrain_qsar: bool = False
    retrain_model_name: str = ""
    target_col_override: str = ""
    domain_profile: str = "agro_herbicide"


class AssayFeedbackRowResult(BaseModel):
    compound_id: int
    name: str
    canonical_smiles: str
    inchikey: str = ""
    status: str
    measured_potency: Optional[float] = None
    predicted_qsar: Optional[float] = None
    qsar_ci_low: Optional[float] = None
    qsar_ci_high: Optional[float] = None
    qsar_ad_status: Optional[str] = None
    potency_residual: Optional[float] = None
    outside_ci90: bool = False
    measured_logs: Optional[float] = None
    esol_logs: Optional[float] = None
    logs_residual: Optional[float] = None


class AssayFeedbackImportResponse(BaseModel):
    project_id: int
    imported_count: int
    updated_count: int
    created_count: int
    potency_rmse: Optional[float] = None
    potency_mae: Optional[float] = None
    logs_rmse: Optional[float] = None
    outlier_count: int = 0
    retrained_qsar_model: Optional[QsarModelSummary] = None
    rows: List[AssayFeedbackRowResult] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class PlantBiokineticsRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    application_mode: str = "foliar_spray"
    rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"
    rain_at_hr: Optional[float] = Field(None, ge=0.0, le=168.0)
    sim_hours: float = Field(72.0, ge=12.0, le=168.0)


class PlantBiokineticsKpis(BaseModel):
    systemicity_class: str
    foliar_uptake_24h_pct: float
    rainfastness_pct: float
    tscf: float
    kleier_phloem_index: float
    phloem_to_xylem_ratio: float
    cmax_phloem_ug_g: float
    tmax_phloem_hr: float
    cmax_xylem_ug_g: float
    plant_half_life_hr: float


class PlantBiokineticsSeries(BaseModel):
    surface_pct: List[float] = Field(default_factory=list)
    cuticle_pct: List[float] = Field(default_factory=list)
    mesophyll_ug_g: List[float] = Field(default_factory=list)
    xylem_ug_g: List[float] = Field(default_factory=list)
    phloem_sink_ug_g: List[float] = Field(default_factory=list)


class PlantBiokineticsResponse(BaseModel):
    canonical_smiles: str
    name: str
    application_mode: str
    rate_g_ha: float
    adjuvant: str
    rain_at_hr: Optional[float] = None
    time_hr: List[float] = Field(default_factory=list)
    series: PlantBiokineticsSeries
    kpis: PlantBiokineticsKpis
    notes: List[str] = Field(default_factory=list)


class PlantBiokineticsOverlayRequest(BaseModel):
    compounds: List[CompareItemInput] = Field(..., min_length=1, max_length=5)
    application_mode: str = "foliar_spray"
    rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)
    adjuvant: str = "none"
    rain_at_hr: Optional[float] = Field(None, ge=0.0, le=168.0)
    sim_hours: float = Field(72.0, ge=12.0, le=168.0)


class PlantBiokineticsOverlayItem(BaseModel):
    name: str
    canonical_smiles: str
    systemicity_class: str
    tscf: float
    kleier_phloem_index: float
    foliar_uptake_24h_pct: float
    cmax_phloem_ug_g: float
    cmax_xylem_ug_g: float
    phloem_sink_ug_g: List[float] = Field(default_factory=list)
    xylem_ug_g: List[float] = Field(default_factory=list)


class PlantBiokineticsOverlayResponse(BaseModel):
    application_mode: str
    rate_g_ha: float
    adjuvant: str
    rain_at_hr: Optional[float] = None
    time_hr: List[float] = Field(default_factory=list)
    compounds: List[PlantBiokineticsOverlayItem] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class DownstreamExportPackRequest(BaseModel):
    pack_type: str  # "synthesis" | "cadd_physics" | "regulatory"
    compounds: List[CompareItemInput] = Field(..., min_length=1, max_length=30)
    pdb_id: str = "6J63"
    domain_profile: str = "agro_herbicide"
    application_rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)


class OecdSimulatorItem(BaseModel):
    guid: str
    caption: str
    is_observed: bool = False
    product_name: str = "metabolite"


class OecdWorkflowItem(BaseModel):
    guid: str
    caption: str
    endpoint: Optional[str] = None
    rigid_path: Optional[str] = None


class OecdCatalogOptionItem(BaseModel):
    guid: str
    caption: str
    extra: str = ""


class OecdToolboxStatusResponse(BaseModel):
    installed: bool = False
    binary_path: str = ""
    base_url: str = "http://127.0.0.1:16384"
    reachable: bool = False
    managed_running: bool = False
    pid: Optional[int] = None
    toolbox_version: str = ""
    webapi_version: str = ""
    profiler_count: int = 0
    simulator_count: int = 0
    workflow_count: int = 0
    calculator_count: int = 0
    simulators: List[OecdSimulatorItem] = Field(default_factory=list)
    workflows: List[OecdWorkflowItem] = Field(default_factory=list)
    profilers: List[OecdCatalogOptionItem] = Field(default_factory=list)
    databases: List[OecdCatalogOptionItem] = Field(default_factory=list)
    message: str = ""
    error: str = ""


class OecdWebApiStartRequest(BaseModel):
    port: int = Field(16384, ge=1024, le=65535)


class OecdAssessRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    include_metabolism: bool = True
    simulator_guids: Optional[List[str]] = None
    include_experimental_data: bool = True
    include_calculators: bool = False
    force: bool = False
    base_url: Optional[str] = None


class OecdFallbackSummary(BaseModel):
    cramer_class: str
    ttc_ug_kg_day: float
    verhaar_class: str
    rationale: List[str] = Field(default_factory=list)


class OecdProfilerFinding(BaseModel):
    profiler_guid: str
    profiler_name: str
    profiler_type: str = ""
    domain: str = "other"
    categories: List[str] = Field(default_factory=list)
    is_alert: bool = False


class OecdMetaboliteItem(BaseModel):
    simulator: str
    smiles: str
    inchikey: str = ""
    mw: float
    clogp: float
    alert_count: int = 0
    top_alert: str = ""


class OecdExperimentalRecord(BaseModel):
    database: str
    endpoint: str
    position: str = ""
    section: str = ""
    value: str = ""
    unit: str = ""
    species: str = ""
    duration: str = ""
    effect: str = ""
    guideline: str = ""
    klimisch: str = ""
    glp: str = ""
    purpose_flag: str = ""
    study_result_type: str = ""
    data_origin: str = "experimental_measured"
    year: str = ""
    reference: str = ""
    iuclid_id: str = ""


class OecdCalculatorValue(BaseModel):
    calculator: str
    value: str
    units: str = ""


class OecdAssessResponse(BaseModel):
    canonical_smiles: str
    name: str
    inchikey: str
    source: str
    toolbox_online: bool = False
    toolbox_version: str = ""
    cached: bool = False
    chem_id: Optional[str] = None
    cas: Optional[str] = None
    ec_number: Optional[str] = None
    registered_names: List[str] = Field(default_factory=list)
    open_fallback: OecdFallbackSummary
    headline: Dict[str, str] = Field(default_factory=dict)
    total_profilers: int = 0
    active_alert_count: int = 0
    profilers: List[OecdProfilerFinding] = Field(default_factory=list)
    metabolites: List[OecdMetaboliteItem] = Field(default_factory=list)
    experimental_data: List[OecdExperimentalRecord] = Field(default_factory=list)
    experimental_total_count: int = 0
    experimental_databases: Dict[str, int] = Field(default_factory=dict)
    calculators: List[OecdCalculatorValue] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


class OecdWorkflowRunRequest(BaseModel):
    smiles: str
    workflow_guid: str
    base_url: Optional[str] = None


class OecdWorkflowRunResponse(BaseModel):
    canonical_smiles: str
    chem_id: str
    workflow_guid: str
    result: Any = None
    report_pdf_url: str


class OecdDegradateInput(BaseModel):
    name: str = ""
    smiles: str
    pathway: str = "Environmental Degradate"


class OecdDegradateGenotoxRequest(BaseModel):
    parent_smiles: str
    parent_name: str = ""
    degradates: List[OecdDegradateInput] = Field(default_factory=list)
    include_rat_s9: bool = True
    base_url: Optional[str] = None


class OecdDegradateGenotoxRow(BaseModel):
    name: str
    canonical_smiles: str
    pathway: str
    cramer_class: str
    ttc_ug_kg_day: float
    dna_alerts: str
    ames_alerts: str
    s9_metabolite_alerts: str
    genotox_verdict: str
    eu_gw_relevance: str


class OecdDegradateGenotoxResponse(BaseModel):
    parent_name: str
    canonical_parent_smiles: str
    source: str
    toolbox_online: bool = False
    toolbox_version: str = ""
    total_screened: int = 0
    alert_count: int = 0
    rows: List[OecdDegradateGenotoxRow] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


class OecdGroupingRequest(BaseModel):
    smiles: str
    profiler_guid: Optional[str] = None
    database_guids: Optional[List[str]] = None
    top_k: int = Field(12, ge=1, le=25)
    base_url: Optional[str] = None


class OecdGroupedAnalogItem(BaseModel):
    chem_id: str
    name: str
    cas: Optional[str] = None
    ec_number: Optional[str] = None
    canonical_smiles: str
    tanimoto: float
    mw: float
    clogp: float
    svg: str


class OecdGroupingResponse(BaseModel):
    canonical_smiles: str
    chem_id: str
    toolbox_version: str = ""
    profiler_guid: str
    profiler_name: str
    target_categories: List[str] = Field(default_factory=list)
    databases_used: List[str] = Field(default_factory=list)
    total_category_members: int = 0
    analogs: List[OecdGroupedAnalogItem] = Field(default_factory=list)


class OecdQsarModelItem(BaseModel):
    guid: str
    caption: str
    position: str
    donator: str = ""


class OecdQsarListResponse(BaseModel):
    models: List[OecdQsarModelItem] = Field(default_factory=list)


class OecdQsarApplyRequest(BaseModel):
    smiles: str
    qsar_guid: str
    base_url: Optional[str] = None


class OecdQsarApplyResponse(BaseModel):
    canonical_smiles: str
    chem_id: str
    qsar_guid: str
    prediction: Any = None
    domain_status: str = "Unknown"
    qprf_pdf_url: str
    qmrf_pdf_url: str


# ── IUCLID 6 (.i6z) Dossier Ingestion & Unified Experimental Evidence ────────


class IuclidStudyRecord(BaseModel):
    id: int
    dossier_id: int
    dossier_filename: str = ""
    is_sample: bool = False
    substance_name: str = ""
    cas: str = ""
    canonical_smiles: str = ""
    inchikey: str = ""
    oht_template: str = ""
    section: str = "Other"
    endpoint: str = ""
    qualifier: str = ""
    numeric_value: Optional[float] = None
    value_text: str = ""
    unit: str = ""
    species: str = ""
    duration: str = ""
    guideline: str = ""
    klimisch_score: Optional[int] = None
    klimisch_label: str = ""
    glp_compliant: str = ""
    purpose_flag: str = ""
    study_result_type: str = ""
    data_origin: str = "experimental_iuclid"
    reference_year: str = ""
    notes: str = ""
    created_at: str = ""


class IuclidDossierSummary(BaseModel):
    id: int
    filename: str
    dossier_uuid: str = ""
    substance_name: str = ""
    cas: str = ""
    ec_number: str = ""
    iupac_name: str = ""
    canonical_smiles: str = ""
    inchikey: str = ""
    study_count: int = 0
    experimental_count: int = 0
    in_silico_count: int = 0
    is_sample: bool = False
    imported_at: str = ""


class IuclidImportResponse(BaseModel):
    dossier: IuclidDossierSummary
    studies: List[IuclidStudyRecord] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


class ExperimentalEvidenceRecord(BaseModel):
    source_kind: str
    source_label: str
    is_experimental: bool = True
    evidence_badge: str
    section: str = "Other"
    endpoint: str = ""
    value: str = ""
    unit: str = ""
    species: str = ""
    duration: str = ""
    guideline: str = ""
    klimisch: str = ""
    glp: str = ""
    purpose_flag: str = ""
    year: str = ""
    reference: str = ""
    iuclid_id: str = ""


class PredictedVsMeasuredItem(BaseModel):
    property: str
    predicted_value: str
    predicted_source: str
    measured_value: str
    measured_source: str
    evidence_badge: str
    klimisch: str = ""


class CompoundExperimentalEvidenceResponse(BaseModel):
    canonical_smiles: str
    inchikey: str
    cas: Optional[str] = None
    experimental_count: int = 0
    in_silico_dossier_count: int = 0
    iuclid_count: int = 0
    oecd_experimental_count: int = 0
    oecd_total_corpus_count: int = 0
    wetlab_count: int = 0
    records: List[ExperimentalEvidenceRecord] = Field(default_factory=list)
    predicted_vs_measured: List[PredictedVsMeasuredItem] = Field(default_factory=list)


class ExperimentalQsarRow(BaseModel):
    name: str
    canonical_smiles: str
    value: float
    unit: str = ""
    source_badge: str = "EXPERIMENTAL"
    klimisch: str = ""
    endpoint: str = ""


class ExperimentalQsarExtractResponse(BaseModel):
    endpoint_key: str
    endpoint_label: str
    units: str = ""
    row_count: int = 0
    iuclid_rows: int = 0
    oecd_rows: int = 0
    wetlab_rows: int = 0
    labeled_text: str = ""
    rows: List[ExperimentalQsarRow] = Field(default_factory=list)


class TtsSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    voice: str = Field(default="Sadaltager", max_length=40)
    style: str = Field(
        default="Clear, warm, natural scientific narration at a steady pace.",
        max_length=240,
    )
    model: str = Field(default="gemini-3.8-flash-tts", max_length=60)


CompareResponse.model_rebuild()
CachedPanelsResponse.model_rebuild()



