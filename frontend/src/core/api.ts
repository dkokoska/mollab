import { request } from "./http";
import type {
  LocalEmbeddingProbeResponse,
  LocalLlmModelsResponse,
  LocalLlmProbeRequest,
  LocalLlmProbeResponse,
  LocalLlmServerActionRequest,
  LocalLlmServerStatusResponse,
  McpServerInfoResponse,
  ServerActionRequest,
  ServerActionResponse,
  ServerHealthResponse,
  ServerLogsResponse,
  ServerStatusResponse,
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
  probeLocalEmbedding: (payload: { base_url?: string; model?: string }) =>
    request<LocalEmbeddingProbeResponse>("/api/system/local-embedding/probe", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 35_000,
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

  getServerHealth: () =>
    request<ServerHealthResponse>("/api/system/health", {
      timeoutMs: 2500,
      cache: "no-store",
    }),
  getServerStatus: () => request<ServerStatusResponse>("/api/system/server/status"),
  getServerLogs: (tail = 80) =>
    request<ServerLogsResponse>(`/api/system/server/logs?tail=${tail}`),
  triggerServerAction: (payload: ServerActionRequest) =>
    request<ServerActionResponse>("/api/system/server/action", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 15_000,
    }),
  getMcpInfo: () => request<McpServerInfoResponse>("/api/system/mcp/info"),
};

export async function waitForServerReboot(
  previousBootId: string,
  maxWaitMs = 75_000,
  onTickSec?: (elapsedSec: number) => void
): Promise<ServerHealthResponse | null> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < maxWaitMs) {
    onTickSec?.(Math.floor((Date.now() - startedAt) / 1000));
    await new Promise((resolve) => window.setTimeout(resolve, 1200));
    onTickSec?.(Math.floor((Date.now() - startedAt) / 1000));
    try {
      const h = await coreApi.getServerHealth();
      if (h.status === "ok" && h.boot_id && h.boot_id !== previousBootId) {
        return h;
      }
    } catch {
      // expected while backend restarts
    }
  }
  return null;
}
