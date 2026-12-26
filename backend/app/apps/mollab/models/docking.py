from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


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
    strain_status: str = ""
    estimated_ki_nm: Optional[float] = None
    native_contact_overlap_pct: Optional[float] = None
    metal_anchor_distance_a: Optional[float] = None
    metal_anchor_status: Optional[str] = None
    hbond_count: int
    molblock: str
    interactions: List[DockingInteraction] = Field(default_factory=list)
    pose_sanity: Optional[Dict[str, Any]] = None
    cnn_pose_score: Optional[float] = None
    cnn_affinity_pkd: Optional[float] = None
    cnn_affinity_kcal: Optional[float] = None
    cnn_verdict: str = ""
    cnn_rank: Optional[int] = None
    consensus_score: Optional[float] = None
    consensus_rank: Optional[int] = None
    cnn_channels: Dict[str, float] = Field(default_factory=dict)


class Ligand2DAtom(BaseModel):
    idx: int
    label: str
    symbol: str
    x: float
    y: float
    formal_charge: int = 0
    aromatic: bool = False


class Ligand2DBond(BaseModel):
    a1: int
    a2: int
    order: float = 1.0
    aromatic: bool = False


class Ligand2DGraph(BaseModel):
    atoms: List[Ligand2DAtom] = Field(default_factory=list)
    bonds: List[Ligand2DBond] = Field(default_factory=list)


class DockingResponse(BaseModel):
    pdb_id: str
    target_name: str
    engine: str
    device: str
    runtime_ms: float
    pocket_center: List[float]
    box_size: float
    receptor_pdb: str
    native_ligand_pdb: Optional[str] = None
    native_ligand_resname: Optional[str] = None
    reference_benchmark_kcal_mol: Optional[float] = None
    delta_vs_reference_kcal_mol: Optional[float] = None
    metal_present: Optional[str] = None
    layperson_summary: str = ""
    chemist_summary: str = ""
    ligand_smiles: str
    ligand_2d: Optional[Ligand2DGraph] = None
    cnn_engine: str = ""
    vina_cnn_agreement: str = ""
    consensus_top_pose_rank: Optional[int] = None
    cached: bool = False
    poses: List[DockingPose] = Field(default_factory=list)


class DockingBatchItemInput(BaseModel):
    smiles: str
    name: Optional[str] = None


class DockingBatchRequest(BaseModel):
    items: List[DockingBatchItemInput]
    pdb_id: str
    conformer_count: int = Field(8, ge=2, le=16)
    box_size: float = Field(22.0, ge=14.0, le=32.0)
    force: bool = False


class DockingBatchRow(BaseModel):
    rank: int
    name: str
    smiles: str
    svg: str = ""
    affinity_kcal_mol: Optional[float] = None
    estimated_ki_nm: Optional[float] = None
    ligand_efficiency: Optional[float] = None
    strain_kcal_mol: Optional[float] = None
    strain_status: Optional[str] = None
    hbond_count: int = 0
    native_contact_overlap_pct: Optional[float] = None
    metal_anchor_distance_a: Optional[float] = None
    metal_anchor_status: Optional[str] = None
    clash_count: int = 0
    tsr_hotspot_contacts: List[str] = Field(default_factory=list)
    top_contacts: List[str] = Field(default_factory=list)
    delta_vs_reference_kcal_mol: Optional[float] = None
    delta_vs_best_kcal_mol: Optional[float] = None
    cnn_pose_score: Optional[float] = None
    cnn_affinity_pkd: Optional[float] = None
    consensus_score: Optional[float] = None
    cnn_verdict: Optional[str] = None
    cached: bool = False
    error: Optional[str] = None


class DockingBatchResponse(BaseModel):
    pdb_id: str
    target_name: str
    reference_benchmark_kcal_mol: Optional[float] = None
    metal_present: Optional[str] = None
    device: str
    runtime_ms: float
    layperson_summary: str = ""
    chemist_summary: str = ""
    rows: List[DockingBatchRow] = Field(default_factory=list)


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


class CofoldingSelectivityPairPreset(BaseModel):
    target_pdb_id: str
    target_label: str
    offtarget_pdb_id: str
    offtarget_label: str
    moa_code: str = ""
    domain: str = "agro"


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


class PocketSphereItem(BaseModel):
    x: float
    y: float
    z: float
    r: float
    apolar: bool = False


class DetectedPocketItem(BaseModel):
    rank: int
    pocket_id: str
    color: str
    center: List[float]
    radius_a: float
    volume_a3: float
    alpha_sphere_count: int
    hydrophobicity_pct: float
    enclosure_score: float
    druggability_score: float
    druggability_tier: str
    site_classification: str
    overlaps_native_ligand: bool = False
    metal_present: Optional[str] = None
    lining_residues: List[str] = Field(default_factory=list)
    tsr_hotspots: List[str] = Field(default_factory=list)
    avoids_known_tsr: bool = True
    spheres: List[PocketSphereItem] = Field(default_factory=list)


class PocketDetectRequest(BaseModel):
    pdb_id: Optional[str] = "6J63"
    pdb_text: Optional[str] = None
    max_pockets: int = Field(6, ge=1, le=10)
    min_spheres: int = Field(8, ge=3, le=30)


class PocketDetectResponse(BaseModel):
    pdb_id: str
    target_name: str
    receptor_pdb: str
    native_ligand_pdb: Optional[str] = None
    pockets: List[DetectedPocketItem] = Field(default_factory=list)
    plain_summary: str
    chemist_summary: str
    runtime_ms: float = 0.0


class PharmacophoreFeatureItem(BaseModel):
    id: str
    family: str
    label: str
    color: str
    x: float
    y: float
    z: float
    radius: float = 1.25
    atom_indices: List[int] = Field(default_factory=list)
    enabled: bool = True


class PharmacophoreExtractRequest(BaseModel):
    smiles: str = ""
    name: str = ""
    molblock: Optional[str] = None


class PharmacophoreExtractResponse(BaseModel):
    name: str
    smiles: str
    svg: str
    molblock: str
    source: str
    features: List[PharmacophoreFeatureItem] = Field(default_factory=list)
    feature_counts: Dict[str, int] = Field(default_factory=dict)
    plain_summary: str
    chemist_summary: str
    runtime_ms: float = 0.0


class PharmacophoreScreenItemInput(BaseModel):
    name: str = ""
    smiles: str


class PharmacophoreScreenRequest(BaseModel):
    query_smiles: str
    features: List[PharmacophoreFeatureItem]
    pool_source: str = "curated"
    custom_items: Optional[List[PharmacophoreScreenItemInput]] = None
    tolerance_a: float = Field(1.8, ge=0.6, le=4.0)
    max_hits: int = Field(25, ge=1, le=50)
    project_id: Optional[int] = None


class PharmacophoreHitItem(BaseModel):
    name: str
    smiles: str
    svg: str
    aligned_molblock: str
    matched_count: int
    total_features: int
    match_pct: float
    rmsd_angstrom: float
    pharmacophore_score: float
    tanimoto_2d: float
    scaffold_hop_index: float
    is_scaffold_hop: bool
    matched_families: List[str] = Field(default_factory=list)
    mw: float
    clogp: float
    tpsa: float


class PharmacophoreScreenResponse(BaseModel):
    query_smiles: str
    pool_source: str
    evaluated_count: int
    scaffold_hop_count: int
    hits: List[PharmacophoreHitItem] = Field(default_factory=list)
    plain_summary: str
    chemist_summary: str
    runtime_ms: float = 0.0


class MdEngineStatusResponse(BaseModel):
    available: bool
    openmm_version: Optional[str] = None
    active_platform: Optional[str] = None
    available_platforms: List[str] = Field(default_factory=list)
    device_name: Optional[str] = None
    note: str = ""


class PoseStabilityRequest(BaseModel):
    smiles: str
    pdb_id: str = "6J63"
    ligand_molblock: Optional[str] = None
    ligand_name: Optional[str] = None
    mutation: Optional[str] = None
    duration_ps: float = Field(50.0, ge=5.0, le=200.0)
    temperature_k: float = Field(300.0, ge=250.0, le=350.0)
    n_frames: int = Field(40, ge=8, le=60)
    pocket_radius_a: float = Field(10.0, ge=7.0, le=14.0)
    center: Optional[List[float]] = None
    pdb_text: Optional[str] = None


class PoseStabilityFrameMetric(BaseModel):
    frame: int
    time_ps: float
    ligand_rmsd_a: float
    potential_kcal_mol: float
    active_contacts: int
    min_metal_dist_a: Optional[float] = None


class PoseStabilityContactOccupancy(BaseModel):
    residue: str
    contact_type: str
    occupancy_pct: float
    mean_distance_a: float
    is_tsr_site: bool = False
    frame_hits: List[str] = Field(default_factory=list)


class PoseSanityRequest(BaseModel):
    molblock: str
    pdb_id: Optional[str] = None
    expected_smiles: Optional[str] = None
    strain_kcal_mol: Optional[float] = None


class PoseSanityResponse(BaseModel):
    verdict: str
    passed_count: int
    total_checks: int
    pass_rate_pct: float
    failed_checks: List[str] = Field(default_factory=list)
    checks: List[Dict[str, Any]] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_summary: str = ""


class PoseStabilityResponse(BaseModel):
    pdb_id: str
    target_name: str
    canonical_smiles: str
    ligand_name: str
    mutation: Optional[str] = None
    platform: str
    device_name: str
    duration_ps: float
    temperature_k: float
    n_frames: int
    pocket_atom_count: int
    mean_rmsd_a: float
    max_rmsd_a: float
    final_rmsd_a: float
    settle_shift_a: float = 0.0
    thermal_fluctuation_a: float = 0.0
    stability_score: float
    verdict: str
    receptor_snapshot_pdb: str
    initial_pose_molblock: str
    trajectory_molblocks: List[str] = Field(default_factory=list)
    frames: List[PoseStabilityFrameMetric] = Field(default_factory=list)
    contact_occupancy: List[PoseStabilityContactOccupancy] = Field(default_factory=list)
    plain_summary: str
    chemist_summary: str
    runtime_ms: float = 0.0


# ---- AlphaFold Kinome Ser/Thr Signaling Explorer ----


class KinomeKinasePreset(BaseModel):
    uniprot_id: str
    gene: str
    name: str
    group: str
    family: str
    therapeutic_area: str
    pdb_id: str
    ref_inhibitor_name: str
    ref_inhibitor_smiles: str
    note: str


class KinomeSubstratePreset(BaseModel):
    uniprot_id: str
    gene: str
    name: str
    biology: str
    example_sites: List[str] = Field(default_factory=list)
    note: str


class KinomeOrganismMeta(BaseModel):
    id: str
    label: str
    taxid: int
    cutoffs: List[float] = Field(default_factory=list)


class KinomePresetsResponse(BaseModel):
    kinases: List[KinomeKinasePreset] = Field(default_factory=list)
    substrates: List[KinomeSubstratePreset] = Field(default_factory=list)
    organisms: List[KinomeOrganismMeta] = Field(default_factory=list)
    confidence_tiers: List[str] = Field(default_factory=list)
    license_notice: str
    terms_url: str


class KinomeKinaseRequest(BaseModel):
    accession: str = Field(..., min_length=1)
    min_tier: Optional[str] = "low"
    min_prob: float = Field(0.0, ge=0.0, le=1.0)
    exclude_cis: bool = False
    top_k: int = Field(30, ge=1, le=100)
    force: bool = False


class KinomeSubstrateHit(BaseModel):
    substrate_accession: str
    substrate_description: Optional[str] = None
    site_1idx: str
    residue: str = ""
    pos_1idx: int
    prob: float
    etd10: float
    confidence_tier: str
    is_cis_autophosphorylation: bool = False


class KinomeKinaseResponse(BaseModel):
    kinase_uniprot: str
    kinase_gene: str
    kinase_family: str
    kinase_group: str
    kinase_description: Optional[str] = None
    organism: str
    min_tier: Optional[str] = None
    exclude_cis: bool = False
    data_source: str
    offline_fallback: bool = False
    cached: bool = False
    api_total_proteins: int = 0
    api_fetched_proteins: int = 0
    api_page_truncated: bool = False
    total_sites_passing: int = 0
    returned_sites_count: int = 0
    tier_cutoffs: List[float] = Field(default_factory=list)
    docking_pdb_id: Optional[str] = None
    docking_inhibitor_name: Optional[str] = None
    docking_inhibitor_smiles: Optional[str] = None
    substrates: List[KinomeSubstrateHit] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_summary: str = ""
    license_notice: str
    terms_url: str
    runtime_ms: float = 0.0


class KinomeProteinRequest(BaseModel):
    accession: str = Field(..., min_length=1)
    site: Optional[str] = None
    min_tier: Optional[str] = "low"
    top_k: int = Field(10, ge=1, le=30)
    max_sites: int = Field(40, ge=1, le=100)
    force: bool = False


class KinomeUpstreamKinase(BaseModel):
    rank_1idx: int
    kinase_uniprot: str
    kinase_gene: str
    kinase_family: str
    kinase_group: str
    prob: float
    is_cis_autophosphorylation: bool = False


class KinomeSiteEntry(BaseModel):
    site_1idx: str
    residue: str = ""
    pos_1idx: int
    etd10: float
    confidence_tier: str
    p_top1: float
    p_top2: Optional[float] = None
    separation: Optional[float] = None
    abstention_flag: bool = False
    ambiguous_flag: bool = False
    top_kinases: List[KinomeUpstreamKinase] = Field(default_factory=list)


class KinomeProteinResponse(BaseModel):
    uniprot_id: str
    substrate_description: Optional[str] = None
    organism: str
    queried_site: Optional[str] = None
    min_tier: Optional[str] = None
    data_source: str
    offline_fallback: bool = False
    cached: bool = False
    total_matching_sites: int = 0
    returned_sites_count: int = 0
    tier_cutoffs: List[float] = Field(default_factory=list)
    tier_counts: Dict[str, int] = Field(default_factory=dict)
    sites: List[KinomeSiteEntry] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_summary: str = ""
    license_notice: str
    terms_url: str
    runtime_ms: float = 0.0


# ---- Custom / External Dataset Registry & Zenodo Connector ----
