from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from .database import get_connection, get_core_settings, save_core_settings
from .server_control import (
    get_health_payload,
    get_server_status,
    read_server_logs,
    trigger_server_action,
)
from .llm import (
    AVAILABLE_GEMINI_LIVE_MODELS,
    AVAILABLE_GEMINI_MODELS,
    DEFAULT_GEMINI_LIVE_MODEL,
    DEFAULT_GEMINI_MODEL,
    DEFAULT_LOCAL_EMBEDDING_BASE_URL,
    DEFAULT_LOCAL_EMBEDDING_MODEL,
    DEFAULT_LOCAL_LLM_BASE_URL,
    DEFAULT_LOCAL_LLM_MODEL,
    VALID_EMBEDDING_PROVIDERS,
    VALID_GEMINI_LIVE_MODEL_IDS,
    VALID_GEMINI_MODEL_IDS,
    VALID_LLM_PROVIDERS,
    list_local_llm_models,
    probe_local_embedding,
    probe_local_llm,
    validate_local_llm_base_url,
)
from .local_llm_server import (
    get_local_llm_server_status,
    restart_local_llm_server,
    start_local_llm_server,
    stop_local_llm_server,
    validate_server_command,
    validate_server_host,
    validate_server_port,
)


class GeminiModelMeta(BaseModel):
    id: str
    label: str
    tier: str
    description: str


class LocalLlmModelMeta(BaseModel):
    id: str
    status: str = "available"
    modalities: List[str] = ["text"]
    context_length: Optional[int] = None
    vram_gb: Optional[float] = None


class LocalLlmProbeRequest(BaseModel):
    base_url: Optional[str] = None
    model: Optional[str] = None
    run_test: bool = False


class LocalLlmProbeResponse(BaseModel):
    reachable: bool
    base_url: str
    models: List[LocalLlmModelMeta] = []
    loaded_model: str = ""
    selected_model: str = ""
    test_ok: Optional[bool] = None
    test_latency_ms: Optional[float] = None
    tokens_per_sec: Optional[float] = None
    test_reply: str = ""
    error: str = ""


class LocalEmbeddingProbeRequest(BaseModel):
    base_url: Optional[str] = None
    model: Optional[str] = None


class LocalEmbeddingProbeResponse(BaseModel):
    reachable: bool
    base_url: str
    model: str
    model_installed: bool = False
    dimensions: int = 0
    latency_ms: Optional[float] = None
    installed_models: List[str] = []
    error: str = ""


class LocalLlmServerActionRequest(BaseModel):
    command: Optional[str] = None
    model_path: Optional[str] = None
    host: Optional[str] = None
    port: Optional[int] = None
    extra_args: Optional[str] = None
    save_config: bool = True


class LocalLlmServerStopRequest(BaseModel):
    allow_stop_external: bool = True


class LocalLlmServerStatusResponse(BaseModel):
    status: str
    running: bool
    managed: bool
    stoppable: bool
    pid: Optional[int] = None
    process_name: str = ""
    base_url: str = DEFAULT_LOCAL_LLM_BASE_URL
    host: str = "127.0.0.1"
    port: int = 8080
    command: str = "llama-server"
    command_resolved: str = ""
    command_found: bool = False
    model_path: str = ""
    extra_args: str = ""
    reachable: bool = False
    loaded_models: List[str] = []
    uptime_seconds: Optional[float] = None
    log_tail: List[str] = []
    message: str = ""
    error: str = ""


class SystemSettingsResponse(BaseModel):
    gemini_api_key: str = ""
    gemini_api_key_configured: bool = False
    gemini_api_key_masked: str = ""
    gemini_model: str = DEFAULT_GEMINI_MODEL
    gemini_live_model: str = DEFAULT_GEMINI_LIVE_MODEL
    available_gemini_models: List[GeminiModelMeta] = []
    available_gemini_live_models: List[GeminiModelMeta] = []
    llm_provider: str = "gemini"
    local_llm_base_url: str = DEFAULT_LOCAL_LLM_BASE_URL
    local_llm_model: str = DEFAULT_LOCAL_LLM_MODEL
    local_llm_api_key_configured: bool = False
    local_llm_api_key_masked: str = ""
    local_llm_server_command: str = "llama-server"
    local_llm_server_model_path: str = ""
    local_llm_server_host: str = "127.0.0.1"
    local_llm_server_port: int = 8080
    local_llm_server_extra_args: str = ""
    embedding_provider: str = "gemini"
    local_embedding_base_url: str = DEFAULT_LOCAL_EMBEDDING_BASE_URL
    local_embedding_model: str = DEFAULT_LOCAL_EMBEDDING_MODEL


class SystemSettingsUpdate(BaseModel):
    gemini_api_key: Optional[str] = None
    clear_gemini_api_key: bool = False
    gemini_model: Optional[str] = None
    gemini_live_model: Optional[str] = None
    llm_provider: Optional[str] = None
    local_llm_base_url: Optional[str] = None
    local_llm_model: Optional[str] = None
    local_llm_api_key: Optional[str] = None
    clear_local_llm_api_key: bool = False
    local_llm_server_command: Optional[str] = None
    local_llm_server_model_path: Optional[str] = None
    local_llm_server_host: Optional[str] = None
    local_llm_server_port: Optional[int] = None
    local_llm_server_extra_args: Optional[str] = None
    embedding_provider: Optional[str] = None
    local_embedding_base_url: Optional[str] = None
    local_embedding_model: Optional[str] = None


class LocalLlmModelsResponse(BaseModel):
    reachable: bool
    base_url: str
    models: List[str] = []
    error: Optional[str] = None


class ServerHealthResponse(BaseModel):
    status: str
    app: str = "mollab"
    pid: int
    boot_id: str
    started_at: str
    uptime_sec: float


class ServerStatusResponse(BaseModel):
    status: str
    app: str = "mollab"
    pid: int
    boot_id: str
    started_at: str
    uptime_sec: float
    port: int
    lan_url: str
    python_version: str
    platform: str
    manage_script_available: bool
    supports_restart: bool
    last_control_action: Optional[Dict[str, Any]] = None


class ServerLogsResponse(BaseModel):
    stdout: List[str] = []
    stderr: List[str] = []
    control: List[str] = []
    stdout_path: str
    stderr_path: str
    control_path: str


class ServerActionRequest(BaseModel):
    action: str
    port: Optional[int] = None


class ServerActionResponse(BaseModel):
    ok: bool
    action: str
    port: int
    previous_boot_id: str
    previous_pid: int
    message: str


router = APIRouter(prefix="/api/system", tags=["system"])


def _mask_api_key(key: str) -> str:
    cleaned = (key or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) >= 6:
        return f"••••{cleaned[-4:]}"
    return "••••"


def _build_response(cfg: Dict) -> SystemSettingsResponse:
    raw_key = str(cfg.get("gemini_api_key") or "").strip()
    raw_model = str(cfg.get("gemini_model") or "").strip()
    raw_live = str(cfg.get("gemini_live_model") or "").strip()
    raw_prov = str(cfg.get("llm_provider") or "gemini").strip().lower()
    raw_base = str(cfg.get("local_llm_base_url") or DEFAULT_LOCAL_LLM_BASE_URL).strip()
    raw_local_model = str(cfg.get("local_llm_model") or DEFAULT_LOCAL_LLM_MODEL).strip()
    raw_local_key = str(cfg.get("local_llm_api_key") or "").strip()
    raw_srv_cmd = str(cfg.get("local_llm_server_command") or "llama-server").strip() or "llama-server"
    raw_srv_model = str(cfg.get("local_llm_server_model_path") or "").strip()
    raw_srv_host = str(cfg.get("local_llm_server_host") or "127.0.0.1").strip() or "127.0.0.1"
    try:
        raw_srv_port = int(cfg.get("local_llm_server_port", 8080))
    except (TypeError, ValueError):
        raw_srv_port = 8080
    raw_srv_args = str(cfg.get("local_llm_server_extra_args") or "").strip()
    raw_emb_prov = str(cfg.get("embedding_provider") or "gemini").strip().lower()
    raw_emb_base = str(cfg.get("local_embedding_base_url") or DEFAULT_LOCAL_EMBEDDING_BASE_URL).strip()
    raw_emb_model = str(cfg.get("local_embedding_model") or DEFAULT_LOCAL_EMBEDDING_MODEL).strip()

    return SystemSettingsResponse(
        gemini_api_key="",
        gemini_api_key_configured=bool(raw_key),
        gemini_api_key_masked=_mask_api_key(raw_key),
        gemini_model=raw_model if raw_model in VALID_GEMINI_MODEL_IDS else DEFAULT_GEMINI_MODEL,
        gemini_live_model=raw_live if raw_live in VALID_GEMINI_LIVE_MODEL_IDS else DEFAULT_GEMINI_LIVE_MODEL,
        available_gemini_models=[GeminiModelMeta(**m) for m in AVAILABLE_GEMINI_MODELS],
        available_gemini_live_models=[GeminiModelMeta(**m) for m in AVAILABLE_GEMINI_LIVE_MODELS],
        llm_provider=raw_prov if raw_prov in VALID_LLM_PROVIDERS else "gemini",
        local_llm_base_url=raw_base or DEFAULT_LOCAL_LLM_BASE_URL,
        local_llm_model=raw_local_model or DEFAULT_LOCAL_LLM_MODEL,
        local_llm_api_key_configured=bool(raw_local_key),
        local_llm_api_key_masked=_mask_api_key(raw_local_key),
        local_llm_server_command=raw_srv_cmd,
        local_llm_server_model_path=raw_srv_model,
        local_llm_server_host=raw_srv_host,
        local_llm_server_port=raw_srv_port,
        local_llm_server_extra_args=raw_srv_args,
        embedding_provider=raw_emb_prov if raw_emb_prov in VALID_EMBEDDING_PROVIDERS else "gemini",
        local_embedding_base_url=raw_emb_base or DEFAULT_LOCAL_EMBEDDING_BASE_URL,
        local_embedding_model=raw_emb_model or DEFAULT_LOCAL_EMBEDDING_MODEL,
    )


def _extract_validated_server_overrides(payload: LocalLlmServerActionRequest) -> Dict:
    overrides: Dict = {}
    if payload.command is not None:
        overrides["local_llm_server_command"] = validate_server_command(payload.command)
    if payload.model_path is not None:
        overrides["local_llm_server_model_path"] = payload.model_path.strip()
    if payload.host is not None:
        overrides["local_llm_server_host"] = validate_server_host(payload.host)
    if payload.port is not None:
        overrides["local_llm_server_port"] = validate_server_port(payload.port)
    if payload.extra_args is not None:
        overrides["local_llm_server_extra_args"] = payload.extra_args.strip()
    return overrides


@router.get("/settings", response_model=SystemSettingsResponse)
def read_system_settings():
    conn = get_connection()
    try:
        return _build_response(get_core_settings(conn))
    finally:
        conn.close()


@router.put("/settings", response_model=SystemSettingsResponse)
def update_system_settings(payload: SystemSettingsUpdate):
    conn = get_connection()
    try:
        update_dict: Dict = {}

        if payload.clear_gemini_api_key:
            update_dict["gemini_api_key"] = ""
        elif payload.gemini_api_key is not None and payload.gemini_api_key.strip():
            update_dict["gemini_api_key"] = payload.gemini_api_key.strip()

        if payload.gemini_model is not None:
            m_clean = payload.gemini_model.strip()
            if m_clean not in VALID_GEMINI_MODEL_IDS:
                raise HTTPException(status_code=400, detail=f"Unsupported Gemini model '{m_clean}'.")
            update_dict["gemini_model"] = m_clean

        if payload.gemini_live_model is not None:
            lm_clean = payload.gemini_live_model.strip()
            if lm_clean not in VALID_GEMINI_LIVE_MODEL_IDS:
                raise HTTPException(status_code=400, detail=f"Unsupported Gemini Live model '{lm_clean}'.")
            update_dict["gemini_live_model"] = lm_clean

        if payload.llm_provider is not None:
            p_clean = payload.llm_provider.strip().lower()
            if p_clean not in VALID_LLM_PROVIDERS:
                raise HTTPException(status_code=400, detail=f"Unsupported LLM provider '{p_clean}'.")
            update_dict["llm_provider"] = p_clean

        if payload.local_llm_base_url is not None and payload.local_llm_base_url.strip():
            try:
                update_dict["local_llm_base_url"] = validate_local_llm_base_url(payload.local_llm_base_url)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        if payload.local_llm_model is not None and payload.local_llm_model.strip():
            update_dict["local_llm_model"] = payload.local_llm_model.strip()

        if payload.clear_local_llm_api_key:
            update_dict["local_llm_api_key"] = ""
        elif payload.local_llm_api_key is not None and payload.local_llm_api_key.strip():
            update_dict["local_llm_api_key"] = payload.local_llm_api_key.strip()

        if payload.local_llm_server_command is not None:
            try:
                update_dict["local_llm_server_command"] = validate_server_command(
                    payload.local_llm_server_command.strip() or "llama-server"
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        if payload.local_llm_server_model_path is not None:
            update_dict["local_llm_server_model_path"] = payload.local_llm_server_model_path.strip()

        if payload.local_llm_server_host is not None:
            try:
                update_dict["local_llm_server_host"] = validate_server_host(payload.local_llm_server_host)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        if payload.local_llm_server_port is not None:
            try:
                update_dict["local_llm_server_port"] = validate_server_port(payload.local_llm_server_port)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        if payload.local_llm_server_extra_args is not None:
            update_dict["local_llm_server_extra_args"] = payload.local_llm_server_extra_args.strip()

        if payload.embedding_provider is not None:
            ep_clean = payload.embedding_provider.strip().lower()
            if ep_clean not in VALID_EMBEDDING_PROVIDERS:
                raise HTTPException(status_code=400, detail=f"Unsupported embedding provider '{ep_clean}'.")
            update_dict["embedding_provider"] = ep_clean

        if payload.local_embedding_base_url is not None and payload.local_embedding_base_url.strip():
            try:
                update_dict["local_embedding_base_url"] = validate_local_llm_base_url(payload.local_embedding_base_url)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        if payload.local_embedding_model is not None and payload.local_embedding_model.strip():
            update_dict["local_embedding_model"] = payload.local_embedding_model.strip()

        saved = save_core_settings(conn, update_dict)
        return _build_response(saved)
    finally:
        conn.close()


@router.get("/local-llm/models", response_model=LocalLlmModelsResponse)
def get_local_llm_models(base_url: Optional[str] = Query(None)):
    try:
        return list_local_llm_models(base_url=base_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/local-llm/probe", response_model=LocalLlmProbeResponse)
def probe_local_llm_endpoint(payload: LocalLlmProbeRequest):
    try:
        result = probe_local_llm(
            base_url=payload.base_url,
            model=payload.model,
            run_test=bool(payload.run_test),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return LocalLlmProbeResponse(**result)


@router.post("/local-embedding/probe", response_model=LocalEmbeddingProbeResponse)
def probe_local_embedding_endpoint(payload: LocalEmbeddingProbeRequest):
    try:
        result = probe_local_embedding(
            base_url=payload.base_url,
            model=payload.model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return LocalEmbeddingProbeResponse(**result)


@router.get("/local-llm/server/status", response_model=LocalLlmServerStatusResponse)
def local_llm_server_status():
    return LocalLlmServerStatusResponse(**get_local_llm_server_status())


@router.post("/local-llm/server/start", response_model=LocalLlmServerStatusResponse)
def local_llm_server_start(payload: Optional[LocalLlmServerActionRequest] = None):
    req = payload or LocalLlmServerActionRequest()
    try:
        overrides = _extract_validated_server_overrides(req)
        if req.save_config and overrides:
            conn = get_connection()
            try:
                save_core_settings(conn, overrides)
            finally:
                conn.close()
        result = start_local_llm_server(overrides=overrides)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return LocalLlmServerStatusResponse(**result)


@router.post("/local-llm/server/stop", response_model=LocalLlmServerStatusResponse)
def local_llm_server_stop(payload: Optional[LocalLlmServerStopRequest] = None):
    req = payload or LocalLlmServerStopRequest()
    result = stop_local_llm_server(allow_stop_external=bool(req.allow_stop_external))
    return LocalLlmServerStatusResponse(**result)


@router.post("/local-llm/server/restart", response_model=LocalLlmServerStatusResponse)
def local_llm_server_restart(payload: Optional[LocalLlmServerActionRequest] = None):
    req = payload or LocalLlmServerActionRequest()
    try:
        overrides = _extract_validated_server_overrides(req)
        stop_res = stop_local_llm_server(allow_stop_external=True)
        if stop_res.get("error"):
            return LocalLlmServerStatusResponse(**stop_res)
        if req.save_config and overrides:
            conn = get_connection()
            try:
                save_core_settings(conn, overrides)
            finally:
                conn.close()
        result = start_local_llm_server(overrides=overrides)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return LocalLlmServerStatusResponse(**result)


# ---- MolLab Server Runtime Control & Logs ----

@router.get("/health", response_model=ServerHealthResponse)
def read_system_health():
    return get_health_payload()


@router.get("/server/status", response_model=ServerStatusResponse)
def read_server_status(request: Request):
    eff_port = request.url.port or None
    return get_server_status(port=eff_port)


@router.get("/server/logs", response_model=ServerLogsResponse)
def get_server_logs_endpoint(tail: int = Query(80, ge=10, le=300)):
    return read_server_logs(tail_lines=tail)


@router.post("/server/action", response_model=ServerActionResponse)
def post_server_action(payload: ServerActionRequest, request: Request):
    eff_port = payload.port or request.url.port or None
    try:
        return trigger_server_action(payload.action, port=eff_port)
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/mcp/info", response_model=Dict[str, Any])
def read_mcp_info(request: Request):
    from ..apps.mollab.mcp_server import get_mcp_info

    base = str(request.base_url).rstrip("/")
    return get_mcp_info(base_url=base)
