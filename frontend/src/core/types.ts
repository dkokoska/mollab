import type React from "react";

export type AppId = "mollab";

export interface AppNavItem {
  id: string;
  label: string;
  hash: string;
  icon: React.ReactNode;
}

export interface AppShellProps {
  activeTab: string;
  hash: string;
  onNavigateHash: (hash: string) => void;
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
}

export interface SystemSettingsUpdate {
  gemini_api_key?: string;
  clear_gemini_api_key?: boolean;
  gemini_model?: string;
  gemini_live_model?: string;
}
