from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from .database import get_connection, get_core_settings, save_core_settings
from .llm import (
    AVAILABLE_GEMINI_LIVE_MODELS,
    AVAILABLE_GEMINI_MODELS,
    DEFAULT_GEMINI_LIVE_MODEL,
    DEFAULT_GEMINI_MODEL,
    DEFAULT_LOCAL_LLM_BASE_URL,
    DEFAULT_LOCAL_LLM_MODEL,
    VALID_GEMINI_LIVE_MODEL_IDS,
    VALID_GEMINI_MODEL_IDS,
    VALID_LLM_PROVIDERS,
    list_local_llm_models,
)


class GeminiModelMeta(BaseModel):
    id: str
    label: str
    tier: str
    description: str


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


class LocalLlmModelsResponse(BaseModel):
    reachable: bool
    base_url: str
    models: List[str] = []
    error: Optional[str] = None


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
    )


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
            update_dict["local_llm_base_url"] = payload.local_llm_base_url.strip().rstrip("/")

        if payload.local_llm_model is not None and payload.local_llm_model.strip():
            update_dict["local_llm_model"] = payload.local_llm_model.strip()

        if payload.clear_local_llm_api_key:
            update_dict["local_llm_api_key"] = ""
        elif payload.local_llm_api_key is not None and payload.local_llm_api_key.strip():
            update_dict["local_llm_api_key"] = payload.local_llm_api_key.strip()

        saved = save_core_settings(conn, update_dict)
        return _build_response(saved)
    finally:
        conn.close()


@router.get("/local-llm/models", response_model=LocalLlmModelsResponse)
def get_local_llm_models(base_url: Optional[str] = Query(None)):
    return list_local_llm_models(base_url=base_url)
