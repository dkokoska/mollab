"""Pydantic models for Explore labs (Bench, PhysOrg, Reactions, Spectra) and shared utility responses."""

from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, Field


# ---- Shared lightweight utility response models ----


class DeleteResultResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    deleted: bool
    id: Optional[int] = None


class HighlightSvgResponse(BaseModel):
    svg: str


class CachedPayloadResponse(BaseModel):
    cached: bool
    result: Optional[Any] = None


class SynonymsResponse(BaseModel):
    synonyms: List[str] = Field(default_factory=list)
    source: str = ""


class GpuUnloadResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    unloaded_model: Optional[str] = None
    vram_free_gb: Optional[float] = None


# ---- Bench & Equilibria Lab ----


class TitrationRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    target_ph: float = 7.4
    override_pka: Optional[List[float]] = None


class CalibrationRequest(BaseModel):
    csv_text: str = Field(..., min_length=3)
    weighting: str = "none"
    conc_unit: str = "µM"
    signal_unit: str = "mAU"
    unknown_signals: Optional[List[float]] = None


class KineticsFitRequest(BaseModel):
    model_type: str = "ic50_4pl"
    csv_text: str = Field(..., min_length=3)
    x_unit: str = ""
    y_unit: str = ""


class BenchRecipeRequest(BaseModel):
    mode: str = "stock"
    smiles: str = ""
    name: str = ""
    mw_g_mol: Optional[float] = None
    target_conc: float = 10.0
    conc_unit: str = "mM"
    target_volume: float = 1.0
    volume_unit: str = "mL"
    purity_pct: float = 100.0
    salt_factor: float = 1.0
    stock_solvent: str = "DMSO"
    top_assay_conc_um: float = 100.0
    dilution_factor: float = 3.0
    dilution_steps: int = 8
    well_volume_ul: float = 100.0
    buffer_id: str = "phosphate"
    buffer_ph: float = 7.4
    buffer_molarity_mm: float = 50.0
    buffer_volume_ml: float = 500.0


class FormulationRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    lens: str = "pharma"
    dose_mg: float = 100.0
    salt_id: str = "free"
    melting_point_c: Optional[float] = None
    spray_ph: float = 6.5
    water_hardness_ppm: float = 150.0
    adjuvant_id: str = "none"


class AdmeAssayRequest(BaseModel):
    assay_type: str = "microsomal"
    csv_text: str = ""
    species: str = "human"
    protein_mg_ml: float = 0.5
    assay_format: str = "caco2"
    c0_donor: float = 10.0
    c_acceptor_ab: float = 0.0
    c_donor_end_ab: float = 0.0
    c_acceptor_ba: float = 0.0
    c_donor_end_ba: float = 0.0
    area_cm2: float = 0.33
    vol_acceptor_ml: float = 0.8
    vol_donor_ml: float = 0.25
    time_sec: float = 7200.0
    c_buffer: float = 0.0
    c_plasma: float = 0.0
    c_t0: float = 0.0
    dilution_factor: float = 1.0


class PlatePotencyAssayRequest(BaseModel):
    assay_type: str = "plate_qc"
    csv_text: str = ""
    pos_ctrl_col: int = 1
    neg_ctrl_col: int = 12
    hit_threshold_pct: float = 50.0
    signal_direction: str = "inhibition"
    comparison_mode: str = "selectivity"
    label_a: str = "On-Target"
    label_b: str = "Off-Target"
    x_unit: str = "nM"
    y_unit: str = "% Activity"
    ic50_nm: float = 50.0
    substrate_um: float = 50.0
    km_um: float = 10.0
    mechanism: str = "competitive"
    alpha: float = 1.0
    enzyme_conc_nm: float = 0.0
    drug_a_name: str = "Agent A"
    drug_b_name: str = "Agent B"
    unit_a: str = "nM"
    unit_b: str = "nM"
    synergy_goal: str = "efficacy"


class EnvFateAssayRequest(BaseModel):
    assay_type: str = "focus_dt50"
    csv_text: str = ""
    oc_pct: float = 2.0
    smiles: str = ""


# ---- 3D Physical Organic Lab ----


class PhysOrgOverviewRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""


class QuantumOrbitalsRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    force: bool = False


class TorsionScanRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    dihedral_atoms: List[int] = Field(..., min_length=4, max_length=4)
    refine_xtb: bool = False
    force: bool = False


# ---- Reactions & Reactivity Lab ----


class FunctionalGroupRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""


class ReactionSimulateRequest(BaseModel):
    reactant_a: str = Field(..., min_length=1)
    reactant_b: str = ""
    name_a: str = ""
    name_b: str = ""
    reaction_id: str = "auto"


class FukuiMatchRequest(BaseModel):
    smiles_a: str = Field(..., min_length=1)
    smiles_b: str = Field(..., min_length=1)
    name_a: str = ""
    name_b: str = ""


class ReactionQuizCheckRequest(BaseModel):
    quiz_id: str
    guess: str


# ---- Analytical Chemistry & Spectroscopy Lab ----


class SpectraAnalyzeRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""


class SpectraHighlightRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    atom_indices: List[int] = Field(default_factory=list)
    color: str = "cyan"


class QuantumIrRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    force: bool = False


class SampleDatasetRequest(BaseModel):
    dataset_id: str
    baseline_correct: bool = True
    prominence_pct: float = 5.0
    compare_smiles: Optional[str] = None


class MysteryCheckRequest(BaseModel):
    puzzle_id: str
    guess: str


class HrmsWatchlistRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    domain_profile: str = "agro_herbicide"
    observed_mz: Optional[float] = None
    polarity: str = "pos"
    ppm_tol: float = Field(10.0, ge=0.5, le=250.0)


class HrmsAdductItem(BaseModel):
    label: str
    polarity: str
    mz: float


class HrmsWatchlistSpecies(BaseModel):
    name: str
    kind: str
    transform: str = ""
    formula: str = ""
    exact_mass: float
    smiles: str
    svg: str = ""
    adducts: List[HrmsAdductItem] = Field(default_factory=list)


class HrmsMatchItem(BaseModel):
    species_name: str
    kind: str
    smiles: str
    formula: str = ""
    adduct: str
    polarity: str
    calc_mz: float
    observed_mz: float
    delta_da: float
    delta_ppm: float
    within_tol: bool = False
    match_grade: str = ""


class HrmsWatchlistResponse(BaseModel):
    parent_name: str
    parent_formula: str
    parent_exact_mass: float
    domain_profile: str
    polarity: str
    ppm_tol: float
    observed_mz: Optional[float] = None
    watchlist: List[HrmsWatchlistSpecies] = Field(default_factory=list)
    matches: List[HrmsMatchItem] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""


class HplcScoutRequest(BaseModel):
    smiles: str = Field(..., min_length=1)
    name: str = ""
    domain_profile: str = "agro_herbicide"


class HplcGradientPoint(BaseModel):
    time_min: float
    pct_b: int
    phase: str


class HplcScoutResponse(BaseModel):
    name: str
    canonical_smiles: str
    column: str
    mode: str
    mobile_phase_a: str
    mobile_phase_b: str
    recommended_ph: str
    gradient_start_b_pct: int
    gradient_end_b_pct: int
    gradient_time_min: float
    ionization_polarity: str
    uv_wavelength_nm: str
    retention_class: str
    domain_qc_title: str
    domain_qc_notes: List[str] = Field(default_factory=list)
    gradient_points: List[HplcGradientPoint] = Field(default_factory=list)
    plain_summary: str = ""
    chemist_detail: str = ""


class NmrImpuritiesRequest(BaseModel):
    peaks_ppm: List[float] = Field(default_factory=list)
    solvent: str = "CDCl3"
    nucleus: str = "1H"
    tolerance_ppm: Optional[float] = None


class QnmrPurityRequest(BaseModel):
    analyte_integral: float = Field(..., gt=0)
    std_integral: float = Field(..., gt=0)
    analyte_protons: float = Field(..., gt=0)
    std_protons: float = Field(..., gt=0)
    analyte_mw: Optional[float] = None
    analyte_smiles: Optional[str] = None
    std_mw: float = Field(..., gt=0)
    analyte_mass_mg: float = Field(..., gt=0)
    std_mass_mg: float = Field(..., gt=0)
    std_purity_pct: float = Field(99.5, gt=0, le=105.0)


class NmrCandidateInput(BaseModel):
    name: str = ""
    smiles: str


class NmrRankCandidatesRequest(BaseModel):
    exp_h_ppm: List[float] = Field(default_factory=list)
    exp_c_ppm: List[float] = Field(default_factory=list)
    candidates: List[NmrCandidateInput] = Field(default_factory=list)
    solvent: str = "CDCl3"


class TlcCompoundInput(BaseModel):
    name: str = ""
    smiles: str


class TlcSimulateRequest(BaseModel):
    compounds: List[TlcCompoundInput] = Field(default_factory=list)
    eluent_system: str = "hexane_etoac"
    polar_pct: float = Field(30.0, ge=0.0, le=100.0)
    modifier: str = "none"
