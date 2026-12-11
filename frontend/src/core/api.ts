import { request } from "./http";
import type {
  LocalLlmModelsResponse,
  LocalLlmProbeRequest,
  LocalLlmProbeResponse,
  LocalLlmServerActionRequest,
  LocalLlmServerStatusResponse,
  SystemSettingsResponse,
  SystemSettingsUpdate,
} from "./types";

export const coreApi = {
  getSystemSettings: () => request<SystemSettingsResponse>("/api/system/settings"),
  saveSystemSettings: (payload: SystemSettingsUpdate) =>
    request<SystemSettingsResponse>("/api/system/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  detectLocalLlmModels: (baseUrl?: string) =>
    request<LocalLlmModelsResponse>(
      `/api/system/local-llm/models${baseUrl ? `?base_url=${encodeURIComponent(baseUrl)}` : ""}`
    ),
  probeLocalLlm: (payload: LocalLlmProbeRequest) =>
    request<LocalLlmProbeResponse>("/api/system/local-llm/probe", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getLocalLlmServerStatus: () =>
    request<LocalLlmServerStatusResponse>("/api/system/local-llm/server/status"),
  startLocalLlmServer: (payload?: LocalLlmServerActionRequest) =>
    request<LocalLlmServerStatusResponse>("/api/system/local-llm/server/start", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),
  stopLocalLlmServer: (allowStopExternal = true) =>
    request<LocalLlmServerStatusResponse>("/api/system/local-llm/server/stop", {
      method: "POST",
      body: JSON.stringify({ allow_stop_external: allowStopExternal }),
    }),
  restartLocalLlmServer: (payload?: LocalLlmServerActionRequest) =>
    request<LocalLlmServerStatusResponse>("/api/system/local-llm/server/restart", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),
};
