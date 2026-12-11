import type React from "react";

export type AppId = "mollab";

export interface AppNavItem {
  id: string;
  label: string;
  hash: string;
  icon: React.ReactNode;
  group?: string;
}

export interface AppShellProps {
  activeTab: string;
  hash: string;
  onNavigateHash: (hash: string) => void;
  learningMode?: boolean;
  onToggleLearningMode?: () => void;
}

export interface GeminiModelMeta {
  id: string;
  label: string;
  tier: string;
  description: string;
}

export interface SystemSettingsResponse {
  gemini_api_key: string;
  gemini_api_key_configured?: boolean;
  gemini_api_key_masked?: string;
  gemini_model?: string;
  gemini_live_model?: string;
  available_gemini_models?: GeminiModelMeta[];
  available_gemini_live_models?: GeminiModelMeta[];
  llm_provider?: "gemini" | "local_openai" | string;
  local_llm_base_url?: string;
  local_llm_model?: string;
  local_llm_api_key_configured?: boolean;
  local_llm_api_key_masked?: string;
}

export interface SystemSettingsUpdate {
  gemini_api_key?: string;
  clear_gemini_api_key?: boolean;
  gemini_model?: string;
  gemini_live_model?: string;
  llm_provider?: "gemini" | "local_openai" | string;
  local_llm_base_url?: string;
  local_llm_model?: string;
  local_llm_api_key?: string;
  clear_local_llm_api_key?: boolean;
}

export interface LocalLlmModelsResponse {
  reachable: boolean;
  base_url: string;
  models: string[];
  error?: string | null;
}
