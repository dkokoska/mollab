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
  local_llm_server_command?: string;
  local_llm_server_model_path?: string;
  local_llm_server_host?: string;
  local_llm_server_port?: number;
  local_llm_server_extra_args?: string;
  embedding_provider?: "gemini" | "ollama" | string;
  local_embedding_base_url?: string;
  local_embedding_model?: string;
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
  local_llm_server_command?: string;
  local_llm_server_model_path?: string;
  local_llm_server_host?: string;
  local_llm_server_port?: number;
  local_llm_server_extra_args?: string;
  embedding_provider?: "gemini" | "ollama" | string;
  local_embedding_base_url?: string;
  local_embedding_model?: string;
}

export interface LocalEmbeddingProbeResponse {
  reachable: boolean;
  base_url: string;
  model: string;
  model_installed: boolean;
  dimensions: number;
  latency_ms?: number | null;
  installed_models: string[];
  error: string;
}

export interface LocalLlmModelsResponse {
  reachable: boolean;
  base_url: string;
  models: string[];
  error?: string | null;
}

export interface LocalLlmModelMeta {
  id: string;
  status: string;
  modalities: string[];
  context_length?: number | null;
  vram_gb?: number | null;
}

export interface LocalLlmProbeRequest {
  base_url?: string;
  model?: string;
  run_test?: boolean;
}

export interface LocalLlmProbeResponse {
  reachable: boolean;
  base_url: string;
  models: LocalLlmModelMeta[];
  loaded_model: string;
  selected_model: string;
  test_ok?: boolean | null;
  test_latency_ms?: number | null;
  tokens_per_sec?: number | null;
  test_reply: string;
  error: string;
}

export interface LocalLlmServerActionRequest {
  command?: string;
  model_path?: string;
  host?: string;
  port?: number;
  extra_args?: string;
  save_config?: boolean;
}

export interface LocalLlmServerStatusResponse {
  status: "running" | "starting" | "external" | "stopped" | string;
  running: boolean;
  managed: boolean;
  stoppable: boolean;
  pid?: number | null;
  process_name: string;
  base_url: string;
  host: string;
  port: number;
  command: string;
  command_resolved: string;
  command_found: boolean;
  model_path: string;
  extra_args: string;
  reachable: boolean;
  loaded_models: string[];
  uptime_seconds?: number | null;
  log_tail: string[];
  message: string;
  error: string;
}

export interface ServerHealthResponse {
  status: string;
  app: string;
  pid: number;
  boot_id: string;
  started_at: string;
  uptime_sec: number;
}

export interface ServerLastControlAction {
  action: string;
  port: number;
  requested_at: string;
  previous_pid: number;
  previous_boot_id: string;
}

export interface ServerStatusResponse {
  status: string;
  app: string;
  pid: number;
  boot_id: string;
  started_at: string;
  uptime_sec: number;
  port: number;
  lan_url: string;
  python_version: string;
  platform: string;
  manage_script_available: boolean;
  supports_restart: boolean;
  last_control_action?: ServerLastControlAction | null;
}

export interface ServerLogsResponse {
  stdout: string[];
  stderr: string[];
  control: string[];
  stdout_path: string;
  stderr_path: string;
  control_path: string;
}

export interface ServerActionRequest {
  action: "restart" | "rebuild" | "stop";
  port?: number;
}

export interface ServerActionResponse {
  ok: boolean;
  action: string;
  port: number;
  previous_boot_id: string;
  previous_pid: number;
  message: string;
}

export interface McpServerInfoResponse {
  server_name: string;
  server_version: string;
  protocol_version: string;
  endpoint_url: string;
  stdio_script: string;
  tool_count: number;
  resource_count: number;
  tool_names: string[];
  http_client_config: Record<string, unknown>;
  stdio_client_config: Record<string, unknown>;
}
