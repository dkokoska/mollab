from fastapi import APIRouter

from .routers import (
    bench,
    datasets,
    discovery_qsar,
    library,
    notebook,
    physorg,
    profiler,
    reactions,
    regulatory,
    simulation,
    spectra,
)

router = APIRouter(prefix="/api/mollab", tags=["mollab"])
router.include_router(profiler.router)
router.include_router(simulation.router)
router.include_router(discovery_qsar.router)
router.include_router(library.router)
router.include_router(datasets.router)
router.include_router(notebook.router)
router.include_router(regulatory.router)
router.include_router(spectra.router)
router.include_router(physorg.router)
router.include_router(reactions.router)
router.include_router(bench.router)
