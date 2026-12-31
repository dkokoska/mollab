from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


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
    daily_dose_mg: float = Field(100.0, ge=0.1, le=10000.0)
    f_pen: float = Field(0.01, ge=0.0001, le=0.5)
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


class EmaEraBlock(BaseModel):
    daily_dose_mg: float
    f_pen: float
    pec_sw_ug_l: float
    action_limit_ug_l: float = 0.01
    phase2_triggered: bool = False
    pbt_screen_triggered: bool = False
    stp_removal_pct: float = 0.0
    pec_sw_refined_ug_l: float = 0.0
    pnec_sw_ug_l: float = 0.0
    rq_phase2: float = 0.0
    rq_refined: float = 0.0
    pnec_algae_ug_l: Optional[float] = None
    pnec_daphnia_ug_l: Optional[float] = None
    pnec_fish_ug_l: Optional[float] = None
    limiting_trophic_level: Optional[str] = None
    pec_gw_ug_l: Optional[float] = None
    pnec_gw_ug_l: Optional[float] = None
    rq_gw: Optional[float] = None
    pec_sed_ug_kg: Optional[float] = None
    pnec_sed_ug_kg: Optional[float] = None
    rq_sed: Optional[float] = None
    required_oecd_studies: List[str] = Field(default_factory=list)
    verdict: str = "go"
    phase_label: str = ""
    plain_summary: str = ""
    chemist_detail: str = ""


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
    ema_era: Optional[EmaEraBlock] = None
    jurisdictions: List[JurisdictionVerdict] = Field(default_factory=list)
    higher_tier_studies: List[HigherTierStudyItem] = Field(default_factory=list)
    recommended_mitigations: List[str] = Field(default_factory=list)
    measured_anchored: bool = False
    soil_dt50_source: str = "In Silico (MolLab Env Fate)"
    koc_source: str = "In Silico (pH-Aware Koc)"
    measured_anchors: List[EnvMeasuredAnchorItem] = Field(default_factory=list)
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


class NotebookMoleculeAttachment(BaseModel):
    smiles: str
    name: str = ""
    role: str = "Lead"
    canonical_smiles: str = ""
    svg: str = ""
    formula: str = ""
    mw: Optional[float] = None
    clogp: Optional[float] = None
    tpsa: Optional[float] = None
    qed: Optional[float] = None


class NotebookMetricItem(BaseModel):
    label: str
    value: str
    tone: str = "slate"


class NotebookEntryCreateRequest(BaseModel):
    title: str
    content: str
    category: str = Field(default="agent_answer")
    status: str = Field(default="draft")
    prompt: str = Field(default="")
    active_smiles: str = Field(default="")
    active_name: str = Field(default="")
    model: str = Field(default="")
    tags: List[str] = Field(default_factory=list)
    molecules: List[NotebookMoleculeAttachment] = Field(default_factory=list)
    metrics: List[NotebookMetricItem] = Field(default_factory=list)
    pinned: bool = Field(default=False)
    project_id: Optional[int] = Field(default=None)


class NotebookEntryUpdateRequest(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None
    status: Optional[str] = None
    active_smiles: Optional[str] = None
    active_name: Optional[str] = None
    tags: Optional[List[str]] = None
    molecules: Optional[List[NotebookMoleculeAttachment]] = None
    metrics: Optional[List[NotebookMetricItem]] = None
    pinned: Optional[bool] = None
    project_id: Optional[int] = None


class NotebookEntryRecord(BaseModel):
    id: int
    project_id: Optional[int] = None
    title: str
    category: str
    status: str = "draft"
    prompt: str
    content: str
    active_smiles: str
    active_name: str
    model: str
    tags: List[str] = Field(default_factory=list)
    molecules: List[NotebookMoleculeAttachment] = Field(default_factory=list)
    metrics: List[NotebookMetricItem] = Field(default_factory=list)
    pinned: bool = False
    created_at: str
    updated_at: str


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


# ---- Library Experimental Attachment & 2D Structure Search ----


class AttachExperimentalRequest(BaseModel):
    project_id: Optional[int] = None
    smiles: str = Field(..., min_length=1)
    name: str = ""
    experimental: Dict[str, Any] = Field(default_factory=dict)
    tags: List[str] = Field(default_factory=list)
    notes: str = ""


class StructureSearchRequest(BaseModel):
    query_smiles: str = Field(..., min_length=1)
    mode: str = Field("substructure", description="'substructure' or 'similarity'")
    source: str = Field("library", description="'library' or 'pubchem'")
    threshold: float = Field(0.35, ge=0.05, le=1.0)
    limit: int = Field(20, ge=1, le=50)
    project_id: Optional[int] = None


class StructureSearchHit(BaseModel):
    name: str
    smiles: str
    inchikey: str = ""
    formula: str = ""
    mw: float = 0.0
    clogp: float = 0.0
    similarity_pct: float = 0.0
    matched_atoms: List[int] = Field(default_factory=list)
    source_label: str = "Saved Library"
    project_name: str = ""
    moa_group: str = ""
    pubchem_cid: Optional[int] = None
    svg: str = ""


class StructureSearchResponse(BaseModel):
    query_smiles: str
    mode: str
    source: str
    total_searched: int = 0
    hit_count: int = 0
    cached: bool = False
    warnings: List[str] = Field(default_factory=list)
    hits: List[StructureSearchHit] = Field(default_factory=list)


# ── US EPA CompTox / CTX API Schemas ─────────────────────────────────────────


class EpaCtxStatusResponse(BaseModel):
    configured: bool = False
    base_url: str = ""
    ecotox_total: int = 0
    ecotox_with_dtxsid: int = 0
    ecotox_smiles_linked: int = 0
    ecotox_missing_smiles: int = 0
    cached_profiles: int = 0


class EpaCtxBackfillResponse(BaseModel):
    configured: bool = False
    queried_dtxsids: int = 0
    resolved_smiles: int = 0
    updated_rows: int = 0
    skipped_unparseable: int = 0
    structure_linked_total: int = 0
    remaining_missing: int = 0
    elapsed_s: float = 0.0
    message: str = ""


class EpaCtxBioactivityHit(BaseModel):
    aeid: int
    assay_name: str = ""
    target_family: str = ""
    bio_process: str = ""
    source: str = ""
    gene_symbol: str = ""
    ac50_um: Optional[float] = None
    hitc: Optional[float] = None
    top_over_cutoff: Optional[float] = None


class EpaCtxToxValItem(BaseModel):
    toxval_type: str
    super_category: str = ""
    value: Optional[float] = None
    units: str = ""
    route: str = ""
    species: str = ""
    human_eco: str = ""
    source: str = ""
    year: Optional[int] = None


class EpaCtxCancerItem(BaseModel):
    source: str = ""
    exposure_route: str = ""
    cancer_call: str = ""
    url: Optional[str] = None


class EpaCtxGenetoxSummary(BaseModel):
    genetox_call: str = ""
    ames: str = ""
    micronucleus: str = ""
    reports_positive: int = 0
    reports_negative: int = 0
    reports_other: int = 0


class EpaCtxRegListItem(BaseModel):
    list_name: str = ""
    label: str = ""
    type: str = ""
    short_description: str = ""


class EpaCtxOperaPropItem(BaseModel):
    prop_name: str = ""
    value: Optional[float] = None
    units: str = ""
    model_name: str = ""
    category: str = ""


class EpaCtxProfileResponse(BaseModel):
    configured: bool = False
    found: bool = False
    canonical_smiles: str
    inchikey: str = ""
    dtxsid: Optional[str] = None
    dtxcid: Optional[str] = None
    preferred_name: Optional[str] = None
    casrn: Optional[str] = None
    mol_formula: Optional[str] = None
    resolve_source: str = ""
    comptox_url: Optional[str] = None
    genra_url: Optional[str] = None
    overall_signal: str = "Not Listed"
    plain_summary: str = ""
    chemist_detail: str = ""
    active_mc: Optional[int] = None
    total_mc: Optional[int] = None
    active_sc: Optional[int] = None
    total_sc: Optional[int] = None
    hit_rate_pct: Optional[float] = None
    cytotox_median_um: Optional[float] = None
    cytotox_lower_um: Optional[float] = None
    toxcast_hits: List[EpaCtxBioactivityHit] = Field(default_factory=list)
    endocrine_flags: List[str] = Field(default_factory=list)
    toxval_total_records: int = 0
    toxref_study_count: int = 0
    toxval_items: List[EpaCtxToxValItem] = Field(default_factory=list)
    cancer_calls: List[EpaCtxCancerItem] = Field(default_factory=list)
    genetox: Optional[EpaCtxGenetoxSummary] = None
    regulatory_lists_total: int = 0
    pfas_list_flag: bool = False
    edsp_list_flag: bool = False
    fifra_list_flag: bool = False
    tsca_list_flag: bool = False
    regulatory_lists: List[EpaCtxRegListItem] = Field(default_factory=list)
    opera_properties: List[EpaCtxOperaPropItem] = Field(default_factory=list)
    functional_uses: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    fetched_at: str = ""
    cached: bool = False
    error: Optional[str] = None
