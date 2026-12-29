from contextlib import asynccontextmanager
import hmac
import os
from pathlib import Path
from typing import Any, Dict

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .apps.mollab.db import init_mollab_db
from .apps.mollab.router import router as mollab_router
from .core import system_router
from .core.database import init_db
from .core.live_router import router as live_router
from .core.server_control import get_health_payload

_ACCESS_COOKIE_NAME = "mollab_access"
_ACCESS_EXEMPT_PATHS = frozenset(
    {
        "/api/health",
        "/api/system/access-status",
        "/api/system/access-unlock",
        "/api/system/access-lock",
    }
)


def _configured_access_token() -> str:
    return os.environ.get("MOLLAB_ACCESS_TOKEN", "").strip()


def _extract_request_token(request: Request) -> str:
    auth = (request.headers.get("authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    header_tok = (request.headers.get("x-mollab-token") or "").strip()
    if header_tok:
        return header_tok
    return (request.cookies.get(_ACCESS_COOKIE_NAME) or "").strip()


def _is_access_authorized(request: Request) -> bool:
    expected = _configured_access_token()
    if not expected:
        return True
    provided = _extract_request_token(request)
    if not provided:
        return False
    return hmac.compare_digest(provided, expected)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    init_mollab_db()
    yield


app = FastAPI(title="MolLab API", version="2.14.1", lifespan=lifespan)


@app.middleware("http")
async def _access_token_gate(request: Request, call_next):
    path = request.url.path or ""
    is_protected_path = path.startswith("/api/") or path == "/mcp"
    if (
        is_protected_path
        and path not in _ACCESS_EXEMPT_PATHS
        and request.method.upper() != "OPTIONS"
        and not _is_access_authorized(request)
    ):
        return JSONResponse(
            status_code=401,
            content={"detail": "MolLab access token required."},
        )
    response = await call_next(request)
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system_router.router)
app.include_router(live_router)
app.include_router(mollab_router)


@app.get("/api/health", response_model=Dict[str, Any])
def health():
    return get_health_payload()


@app.get("/api/system/access-status", response_model=Dict[str, Any])
def access_status(request: Request):
    return {
        "protected": bool(_configured_access_token()),
        "unlocked": _is_access_authorized(request),
    }


@app.post("/api/system/access-unlock", response_model=Dict[str, Any])
async def access_unlock(request: Request, response: Response):
    expected = _configured_access_token()
    if not expected:
        return {"protected": False, "unlocked": True}
    try:
        body = await request.json()
    except Exception:
        body = {}
    provided = str((body or {}).get("token") or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid access token.")
    response.set_cookie(
        key=_ACCESS_COOKIE_NAME,
        value=expected,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 30,
    )
    return {"protected": True, "unlocked": True}


@app.post("/api/system/access-lock", response_model=Dict[str, Any])
def access_lock(response: Response):
    response.delete_cookie(key=_ACCESS_COOKIE_NAME, path="/")
    return {"protected": bool(_configured_access_token()), "unlocked": not bool(_configured_access_token())}


@app.post("/mcp", include_in_schema=True)
async def mcp_http_endpoint(request: Request):
    """Streamable HTTP JSON-RPC 2.0 endpoint for MolLab MCP Server."""
    from .apps.mollab.mcp_server import handle_mcp_message

    try:
        payload = await request.json()
    except Exception:
        return Response(
            content='{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Invalid JSON"}}',
            status_code=400,
            media_type="application/json",
        )
    resp = await run_in_threadpool(handle_mcp_message, payload)
    if resp is None:
        return Response(status_code=204)
    return resp


FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend_assets")

    _dist_root = FRONTEND_DIST.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        if full_path:
            candidate = (_dist_root / full_path).resolve()
            if candidate.is_relative_to(_dist_root) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(_dist_root / "index.html", headers={"Cache-Control": "no-store"})
