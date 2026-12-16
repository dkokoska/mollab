export type SettingsTabId = "ai" | "compute" | "data" | "server";

export const VALID_SETTINGS_TABS: SettingsTabId[] = ["ai", "compute", "data", "server"];

export function parseSettingsTabFromHash(hash?: string): SettingsTabId | null {
  if (!hash) return null;
  const qIdx = hash.indexOf("?");
  if (qIdx < 0) return null;
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  const raw = (params.get("tab") || "").trim().toLowerCase() as SettingsTabId;
  return VALID_SETTINGS_TABS.includes(raw) ? raw : null;
}

export function formatUptime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}
