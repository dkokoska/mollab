from fastapi import APIRouter

from .routers import (
    discovery_qsar,
    library,
    profiler,
    regulatory,
    simulation,
)

router = APIRouter(prefix="/api/mollab", tags=["mollab"])
router.include_router(profiler.router)
router.include_router(simulation.router)
router.include_router(discovery_qsar.router)
router.include_router(library.router)
router.include_router(regulatory.router)
