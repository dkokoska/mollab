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
