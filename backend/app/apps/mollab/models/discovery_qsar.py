from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from .core import AgroProfileBlock, CompareItemInput, MmpTransformItem
from .regulatory_eln import MoaPredictionAssessment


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
    mode: str = "ai"
    force: bool = False


class RetroScorecard(BaseModel):
    longest_linear_steps: int = 0
    atom_economy_pct: float = 0.0
    ich_m7_alert_count: int = 0
    chiral_centers: int = 0
    sa_score: float = 0.0
    cog_tier: str = ""
    agro_scalability_verdict: str = "caution"
    process_notes: List[str] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""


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
    scorecard: Optional[RetroScorecard] = None


class LeadLiabilityItem(BaseModel):
    key: str
    label: str
    severity: str = "ok"
    value_str: str = ""
    fix_objective: str = ""


class LeadQuickObjective(BaseModel):
    label: str
    tag: str = ""
    objective: str


class LeadTriageResponse(BaseModel):
    canonical_smiles: str
    name: str
    svg: str = ""
    formula: str = ""
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    cns_mpo: float
    esol_logs: float
    agro_score: float
    gus_score: float
    log_koc: float
    pmt_status: str = "Low"
    tfa_precursor: bool = False
    alerts_count: int = 0
    liabilities: List[LeadLiabilityItem] = Field(default_factory=list)
    quick_objectives: List[LeadQuickObjective] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""


class BioisostereRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    domain_profile: str = "agro_herbicide"
    max_variants: int = Field(18, ge=4, le=36)


class BioisostereVariant(BaseModel):
    name: str
    transform_label: str
    category: str
    rationale: str = ""
    canonical_smiles: str
    svg: str = ""
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    cns_mpo: float
    esol_logs: float
    agro_score: float
    gus_score: float
    log_koc: float
    tfa_precursor: bool = False
    alerts_count: int = 0
    delta_clogp: float = 0.0
    delta_tpsa: float = 0.0
    delta_qed: float = 0.0
    delta_esol: float = 0.0
    delta_agro: float = 0.0
    delta_gus: float = 0.0
    improvement_tags: List[str] = Field(default_factory=list)
    rank_score: float = 0.0


class BioisostereResponse(BaseModel):
    parent: Dict[str, Any] = Field(default_factory=dict)
    total_generated: int = 0
    variants: List[BioisostereVariant] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""


class LeadLabHistoryItem(BaseModel):
    kind: str
    smiles: str
    name: str
    summary: str = ""
    score: float = 0.0
    model: str = ""
    generated_at: str = ""


class LeadLabHistoryResponse(BaseModel):
    lead_opt: List[LeadLabHistoryItem] = Field(default_factory=list)
    retrosynthesis: List[LeadLabHistoryItem] = Field(default_factory=list)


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


class LiteratureRerankItem(BaseModel):
    paper_id: str
    title: str
    venue: str = ""
    authors: str = ""
    year: str = ""
    snippet: str = ""


class LiteratureRerankRequest(BaseModel):
    query: str
    papers: List[LiteratureRerankItem] = Field(default_factory=list)


class LiteratureRerankScore(BaseModel):
    paper_id: str
    semantic_score: float


class LiteratureRerankResponse(BaseModel):
    query: str
    provider: str = ""
    model: str = ""
    dimensions: int = 768
    scores: List[LiteratureRerankScore] = Field(default_factory=list)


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


class AgentThreadRenameRequest(BaseModel):
    title: str


class AgentChatRequest(BaseModel):
    message: str
    thread_id: Optional[int] = None
    active_smiles: Optional[str] = None
    active_name: Optional[str] = None
    domain_profile: str = "agro_herbicide"
    learning_mode: bool = True
    llm_provider: Optional[str] = Field(
        default=None,
        description="Optional per-request override: 'gemini', 'local_openai', or None/'auto'",
    )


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
    cns_mpo: Optional[float] = None
    in_planta_score: Optional[float] = None
    in_planta_verdict: Optional[str] = None
    in_planta_bottleneck: Optional[str] = None
    ema_era_pec_ug_l: Optional[float] = None
    ema_era_pbt_triggered: Optional[bool] = None
    ema_era_rq_refined: Optional[float] = None
    al_selection_tag: Optional[str] = None
    al_acquisition_score: Optional[float] = None
    al_rationale: Optional[str] = None
    ctx_dtxsid: Optional[str] = None
    ctx_toxcast_active: Optional[int] = None
    ctx_toxcast_total: Optional[int] = None
    ctx_cancer_call: Optional[str] = None
    ctx_genetox_call: Optional[str] = None
    ctx_reg_lists_count: Optional[int] = None
    ctx_pfas_flag: Optional[bool] = None
    ctx_signal: Optional[str] = None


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


# ── DMTA Parity & R-Group SAR Matrix (Option 3) ──────────────────────────────


class DmtaParityPoint(BaseModel):
    id: int
    name: str
    smiles: str
    measured: float
    predicted: float
    plot_x: float
    plot_y: float
    residual: float
    abs_err: float
    fold_error: Optional[float] = None
    within_band: bool = False
    is_outlier: bool = False


class DmtaParityEndpointSummary(BaseModel):
    key: str
    label: str
    short_label: str
    domain: str
    unit: str
    scale: str
    pred_source: str
    tol_label: str
    tol_band: float
    n: int = 0
    r2: Optional[float] = None
    mae: Optional[float] = None
    rmse: Optional[float] = None
    bias: Optional[float] = None
    pct_within_band: Optional[float] = None
    outlier_count: int = 0
    verdict: str = "insufficient"
    calibration_hint: str = ""
    points: List[DmtaParityPoint] = Field(default_factory=list)


class DmtaParityResponse(BaseModel):
    mode: str
    project_id: Optional[int] = None
    total_compounds_scanned: int = 0
    total_paired_points: int = 0
    demo_available: bool = False
    recommended_endpoint: str = "logs"
    endpoints: List[DmtaParityEndpointSummary] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""


class RGroupSarItemInput(BaseModel):
    name: str = ""
    smiles: str = Field(..., min_length=1)
    measured_ic50_nm: Optional[float] = None
    qsar_pred: Optional[float] = None
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None


class RGroupSarRequest(BaseModel):
    items: List[RGroupSarItemInput] = Field(..., min_length=2)
    core_smarts: str = ""
    domain_profile: str = "agro_herbicide"


class RGroupHeaderItem(BaseModel):
    key: str
    label: str
    smiles: str
    svg: str = ""
    count: int = 0


class RGroupSarCell(BaseModel):
    r1_key: str
    r2_key: str
    name: str
    smiles: str
    svg: str = ""
    mw: float
    clogp: float
    tpsa: float
    qed: float
    sa_score: float
    agro_score: float
    log_koc: Optional[float] = None
    herg_prob: Optional[float] = None
    dili_prob: Optional[float] = None
    ic50_nm: Optional[float] = None
    pic50: Optional[float] = None
    qsar_pred: Optional[float] = None


class FreeWilsonSuggestion(BaseModel):
    r1_key: str
    r2_key: str
    r1_label: str
    r2_label: str
    predicted_score: float
    metric_key: str
    rationale: str = ""


class RGroupSarResponse(BaseModel):
    core_smiles: str
    core_svg: str = ""
    matched_count: int = 0
    unmatched_count: int = 0
    unmatched_names: List[str] = Field(default_factory=list)
    r1_label: str = "R1"
    r2_label: str = "R2"
    r1_groups: List[RGroupHeaderItem] = Field(default_factory=list)
    r2_groups: List[RGroupHeaderItem] = Field(default_factory=list)
    cells: List[RGroupSarCell] = Field(default_factory=list)
    free_wilson_suggestions: List[FreeWilsonSuggestion] = Field(default_factory=list)
    insights: List[str] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""
