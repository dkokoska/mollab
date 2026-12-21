"""3D Physical Organic Router (HOMO/LUMO Orbitals, Torsion PES, Chirality/Mirror Lab, UV-Vis Color)."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from ..db import get_mollab_connection
from ..models import (
    CachedPayloadResponse,
    PhysOrgOverviewRequest,
    QuantumOrbitalsRequest,
    TorsionScanRequest,
)
from ..physorg import (
    PHYSORG_PRESETS,
    compute_physorg_overview,
    compute_quantum_orbitals,
    compute_torsion_scan,
    get_cached_quantum_orbitals,
)

router = APIRouter(prefix="/physorg", tags=["physorg"])


@router.get("/presets", response_model=Dict[str, Any])
def read_physorg_presets():
    return {"presets": PHYSORG_PRESETS}


@router.post("/overview", response_model=Dict[str, Any])
def read_physorg_overview(req: PhysOrgOverviewRequest):
    try:
        return compute_physorg_overview(req.smiles, name=req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/orbitals/cached", response_model=CachedPayloadResponse)
def read_cached_orbitals(smiles: str = Query(...)):
    conn = get_mollab_connection()
    try:
        res = get_cached_quantum_orbitals(conn, smiles)
        return {"cached": bool(res is not None), "result": res}
    finally:
        conn.close()


@router.post("/orbitals", response_model=Dict[str, Any])
async def run_quantum_orbitals(req: QuantumOrbitalsRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return compute_quantum_orbitals(conn, req.smiles, force=req.force)
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/torsion", response_model=Dict[str, Any])
async def run_torsion_scan(req: TorsionScanRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return compute_torsion_scan(
                conn,
                req.smiles,
                dihedral_atoms=req.dihedral_atoms,
                refine_xtb=req.refine_xtb,
                force=req.force,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
