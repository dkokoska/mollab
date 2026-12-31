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


class CompareItemInput(BaseModel):
    name: Optional[str] = None
    smiles: str
    measured_value: Optional[float] = None
    measured_unit: Optional[str] = None
    measured_label: Optional[str] = None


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
    measured_value: Optional[float] = None
    measured_unit: Optional[str] = None
    measured_pchembl: Optional[float] = None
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
    mean_delta_pchembl: Optional[float] = None
    example_pairs: List[str] = Field(default_factory=list)
    example_from_name: Optional[str] = None
    example_to_name: Optional[str] = None
    example_from_smiles: Optional[str] = None
    example_to_smiles: Optional[str] = None
    example_from_svg: Optional[str] = None
    example_to_svg: Optional[str] = None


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
    quantum: Optional["QuantumProfileResponse"] = None
    epa_ctx: Optional["EpaCtxProfileResponse"] = None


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
    indexed_notes: int = 0
    total_notes: int = 0
    provider: str = "gemini"
    model: str
    dimensions: int
    stale_model_count: int = 0
    needs_reindex: bool = False


class MemoryReindexResponse(MemoryStatusResponse):
    newly_indexed_compounds: int = 0
    newly_indexed_reports: int = 0
    newly_indexed_notes: int = 0
    skipped_up_to_date: int = 0
    errors: List[str] = Field(default_factory=list)


class MemorySearchRequest(BaseModel):
    query: str = ""
    smiles: Optional[str] = None
    limit: int = Field(8, ge=1, le=25)
    auto_index: bool = True
    mode: str = "semantic"
    entity_types: Optional[List[str]] = None
    project_id: Optional[int] = None


class MemorySearchHit(BaseModel):
    entity_type: str
    entity_id: str
    title: str
    canonical_smiles: str = ""
    similarity: float
    chem_tanimoto: Optional[float] = None
    scaffold_hop_score: Optional[float] = None
    hop_badge: str = ""
    snippet: str = ""
    svg: str = ""
    metadata: Dict[str, Any] = Field(default_factory=dict)
    updated_at: str


class MemorySearchResponse(BaseModel):
    query: str
    canonical_smiles: Optional[str] = None
    provider: str = "gemini"
    model: str
    mode: str = "semantic"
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


class DiskCacheStat(BaseModel):
    id: str
    label: str
    status: str
    detail: str
    count: int = 0
    size_mb: float = 0.0


class CacheStatsResponse(BaseModel):
    db_path: str
    db_size_kb: float
    total_cache_entries: int
    categories: List[CacheCategoryCount] = Field(default_factory=list)
    table_counts: Dict[str, int] = Field(default_factory=dict)
    disk_caches: List[DiskCacheStat] = Field(default_factory=list)


class CacheClearResponse(BaseModel):
    category: str
    deleted_count: int
    remaining_count: int


class DownstreamExportPackRequest(BaseModel):
    pack_type: str  # "synthesis" | "cadd_physics" | "regulatory"
    compounds: List[CompareItemInput] = Field(..., min_length=1, max_length=30)
    pdb_id: str = "6J63"
    domain_profile: str = "agro_herbicide"
    application_rate_g_ha: float = Field(100.0, ge=1.0, le=5000.0)


class TtsSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    voice: str = Field(default="Sadaltager", max_length=40)
    style: str = Field(
        default="Clear, warm, natural scientific narration at a steady pace.",
        max_length=240,
    )
    model: str = Field(default="gemini-3.8-flash-tts", max_length=60)


class QuantumAtomItem(BaseModel):
    idx: int
    symbol: str
    is_heavy: bool
    x: float
    y: float
    z: float
    partial_charge: float
    f_minus: float
    f_plus: float
    f_zero: float
    role_tag: str = ""


class QuantumProfileRequest(BaseModel):
    smiles: str
    name: Optional[str] = None
    solvent: str = "water"
    force: bool = False


class QuantumProfileResponse(BaseModel):
    canonical_smiles: str
    name: str
    solvent: str
    net_charge: int
    engine: str
    engine_label: str
    homo_ev: float
    lumo_ev: float
    gap_ev: float
    dipole_debye: float
    dipole_vector: List[float] = Field(default_factory=list)
    total_energy_eh: float
    solvation_kcal_mol: Optional[float] = None
    min_charge_e: float
    max_charge_e: float
    photostability_band: str
    photostability_note: str
    molblock_3d: str
    reactivity_svg: str
    atoms: List[QuantumAtomItem] = Field(default_factory=list)
    plain_summary: str
    chemist_summary: str
    runtime_ms: float = 0.0


class PublicHarvestPresetItem(BaseModel):
    id: str
    label: str
    category: str
    description: str
    source_hint: str
    default_limit: int
    tags: List[str] = Field(default_factory=list)


class PublicHarvestPresetsResponse(BaseModel):
    presets: List[PublicHarvestPresetItem] = Field(default_factory=list)


class PublicHarvestRequest(BaseModel):
    preset_id: Optional[str] = None
    query: str = ""
    source: str = "auto"  # "auto" | "chembl" | "pubchem"
    limit: int = Field(24, ge=4, le=60)
    min_mw: Optional[float] = Field(None, ge=0.0, le=3000.0)
    max_mw: Optional[float] = Field(None, ge=0.0, le=3000.0)
    offset: int = Field(0, ge=0)
    force_refresh: bool = False


class PublicHarvestItem(BaseModel):
    name: str
    canonical_smiles: str
    inchikey: str
    formula: str
    source: str
    external_id: str = ""
    max_phase: Optional[float] = None
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    svg: str
    already_in_library: bool = False


class PublicHarvestResponse(BaseModel):
    label: str
    source_summary: str
    query_used: str
    preset_id: Optional[str] = None
    offset: int = 0
    next_offset: int = 0
    total_returned: int = 0
    cached: bool = False
    warnings: List[str] = Field(default_factory=list)
    items: List[PublicHarvestItem] = Field(default_factory=list)


class PublicHarvestImportItem(BaseModel):
    name: str = ""
    smiles: str
    source: str = "Public Harvest"
    external_id: str = ""


class PublicHarvestImportRequest(BaseModel):
    target: str = "project"  # "project" | "custom_dataset" | "both"
    project_id: Optional[int] = None
    new_project_name: str = ""
    dataset_name: str = ""
    tags: List[str] = Field(default_factory=list)
    items: List[PublicHarvestImportItem] = Field(..., min_length=1, max_length=100)


class PublicHarvestSavedItem(BaseModel):
    id: int
    name: str
    canonical_smiles: str


class PublicHarvestImportResponse(BaseModel):
    project_id: Optional[int] = None
    project_name: Optional[str] = None
    compounds_saved: int = 0
    compounds_skipped: int = 0
    dataset_id: Optional[int] = None
    dataset_name: Optional[str] = None
    saved_compounds: List[PublicHarvestSavedItem] = Field(default_factory=list)


class StarterDeckItem(BaseModel):
    name: str
    canonical_smiles: str
    source: str
    source_label: str
    tag: str = ""
    subtitle: str = ""
    mw: Optional[float] = None
    clogp: Optional[float] = None
    svg: str = ""


class StarterDeckResponse(BaseModel):
    total_available: int = 0
    pool_counts: Dict[str, int] = Field(default_factory=dict)
    source: str = "all"
    query: str = ""
    randomized: bool = False
    items: List[StarterDeckItem] = Field(default_factory=list)


class OpsinStatusBlock(BaseModel):
    ready: bool = True
    local_ready: bool = False
    java_available: bool = False
    py2opsin_installed: bool = False
    mode: str = "OPSIN Web API + SQLite Cache"
    setup_command: str = ""


class StructureOcrStatusResponse(BaseModel):
    opsin: OpsinStatusBlock
    molscribe_installed: bool = False
    molscribe_python: Optional[str] = None
    checkpoint_cached: bool = False
    checkpoint_path: Optional[str] = None
    cuda_available: bool = False
    gemini_vision_available: bool = False
    ready: bool = False
    mode: str = ""
    setup_command: str = ""


class StructureOcrCandidate(BaseModel):
    name: str
    smiles: str
    canonical_smiles: str
    inchikey: str
    formula: str
    svg: str
    confidence: float = 0.0
    mw: float
    clogp: float
    tpsa: float
    qed: float
    notes: str = ""
    resolution_method: str = ""


class StructureOcrResponse(BaseModel):
    engine_used: str
    device: str = "CPU"
    cached: bool = False
    runtime_ms: Optional[float] = None
    warnings: List[str] = Field(default_factory=list)
    structures: List[StructureOcrCandidate] = Field(default_factory=list)
