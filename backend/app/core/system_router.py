from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .database import get_connection, get_core_settings, save_core_settings
from .llm import (
    AVAILABLE_GEMINI_LIVE_MODELS,
    AVAILABLE_GEMINI_MODELS,
    DEFAULT_GEMINI_LIVE_MODEL,
    DEFAULT_GEMINI_MODEL,
    VALID_GEMINI_LIVE_MODEL_IDS,
    VALID_GEMINI_MODEL_IDS,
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


class SystemSettingsUpdate(BaseModel):
    gemini_api_key: Optional[str] = None
    clear_gemini_api_key: bool = False
    gemini_model: Optional[str] = None
    gemini_live_model: Optional[str] = None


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
    return SystemSettingsResponse(
        gemini_api_key="",
        gemini_api_key_configured=bool(raw_key),
        gemini_api_key_masked=_mask_api_key(raw_key),
        gemini_model=raw_model if raw_model in VALID_GEMINI_MODEL_IDS else DEFAULT_GEMINI_MODEL,
        gemini_live_model=raw_live if raw_live in VALID_GEMINI_LIVE_MODEL_IDS else DEFAULT_GEMINI_LIVE_MODEL,
        available_gemini_models=[GeminiModelMeta(**m) for m in AVAILABLE_GEMINI_MODELS],
        available_gemini_live_models=[GeminiModelMeta(**m) for m in AVAILABLE_GEMINI_LIVE_MODELS],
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

        saved = save_core_settings(conn, update_dict)
        return _build_response(saved)
    finally:
        conn.close()
