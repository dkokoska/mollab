import React, { useEffect, useState } from "react";
import { ChevronRight, Cpu, FlaskConical, PanelLeftClose, PanelLeftOpen, Server, Wrench } from "lucide-react";
import { mollabApi } from "../../apps/mollab/api";
import type {
  EngineStatusResponse,
  GpuEnginesStatusResponse,
  OecdToolboxStatusResponse,
} from "../../apps/mollab/types";
import { coreApi } from "../api";
import type { AppNavItem, SystemSettingsResponse } from "../types";

const COLLAPSE_STORAGE_KEY = "mollab_sidebar_collapsed_v1";

interface Props {
  navItems: AppNavItem[];
  activeTab: string;
  isSettingsActive: boolean;
  activeSettingsTab?: "ai" | "compute" | "data" | "server" | null;
  isStandalone?: boolean;
  onNavigateHash: (hash: string) => void;
}

export const Sidebar: React.FC<Props> = ({
  navItems,
  activeTab,
  isSettingsActive,
  activeSettingsTab = null,
  isStandalone = false,
  onNavigateHash,
}) => {
  const isComputeActive = activeSettingsTab === "compute";
  const isServerActive = activeSettingsTab === "server";
  const isGeneralSettingsActive =
    activeSettingsTab === "ai" || activeSettingsTab === "data";
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [serverHealth, setServerHealth] = useState<{
    state: "checking" | "online" | "offline";
    pid?: number;
  }>({ state: "checking" });
  const [engineStatus, setEngineStatus] = useState<EngineStatusResponse | null>(null);
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [oecdStatus, setOecdStatus] = useState<OecdToolboxStatusResponse | null>(null);
  const [sysSettings, setSysSettings] = useState<SystemSettingsResponse | null>(null);

  useEffect(() => {
    if (isStandalone) return;
    let active = true;
    const poll = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const [hRes, stRes, gpuRes, oecdRes, cfgRes] = await Promise.allSettled([
        coreApi.getServerHealth(),
        mollabApi.getStatus(),
        mollabApi.getGpuEnginesStatus(),
        mollabApi.getOecdStatus(),
        coreApi.getSystemSettings(),
      ]);
      if (!active) return;
      if (hRes.status === "fulfilled") {
        setServerHealth(
          hRes.value.status === "ok"
            ? { state: "online", pid: hRes.value.pid }
            : { state: "offline" }
        );
      } else {
        setServerHealth({ state: "offline" });
      }
      if (stRes.status === "fulfilled") setEngineStatus(stRes.value);
      if (gpuRes.status === "fulfilled") setGpuStatus(gpuRes.value);
      if (oecdRes.status === "fulfilled") setOecdStatus(oecdRes.value);
      if (cfgRes.status === "fulfilled") setSysSettings(cfgRes.value);
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isStandalone]);

  const gpuShortName = (() => {
    if (!engineStatus) return "Probing GPU...";
    if (!engineStatus.cuda_available) return "CPU Fallback";
    const full = engineStatus.gpu_name || "CUDA GPU";
    return full.replace(/^NVIDIA\s+GeForce\s+/i, "").replace(/^NVIDIA\s+/i, "");
  })();

  const activeModelChips = (() => {
    const chips: { label: string; tone: string }[] = [];
    if (engineStatus?.admet_ai_available) {
      chips.push({
        label: engineStatus.admet_ai_loaded ? "ADMET-AI*" : "ADMET-AI",
        tone: "bg-emerald-500/15 border-emerald-500/35 text-emerald-300",
      });
    }
    if (oecdStatus?.reachable) {
      chips.push({
        label: `OECD ${oecdStatus.toolbox_version || "4.9"}`,
        tone: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
      });
    }
    if (gpuStatus?.boltz_installed) {
      chips.push({
        label: "Boltz-2",
        tone: "bg-violet-500/15 border-violet-500/35 text-violet-200",
      });
    }
    if (gpuStatus?.loaded_hf_model_id) {
      const shortHf = gpuStatus.loaded_hf_model_id.split("/").pop() || "HF GPU";
      chips.push({
        label: shortHf,
        tone: "bg-amber-500/20 border-amber-500/40 text-amber-200",
      });
    }
    if (sysSettings?.llm_provider === "local_openai") {
      chips.push({
        label: sysSettings.local_llm_model ? sysSettings.local_llm_model.split(":")[0] : "Local LLM",
        tone: "bg-teal-500/15 border-teal-500/35 text-teal-200",
      });
    } else if (sysSettings?.gemini_api_key_configured) {
      chips.push({
        label: "Gemini",
        tone: "bg-sky-500/15 border-sky-500/35 text-sky-200",
      });
    }
    return chips;
  })();

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return (
    <aside
      className={`${
        collapsed ? "w-16" : "w-56"
      } shrink-0 border-r border-slate-800 bg-[#0d1424] flex flex-col justify-between sticky top-9 h-[calc(100vh-2.25rem)] overflow-y-auto overflow-x-hidden transition-[width] duration-200`}
    >
      <div>
        <div
          className={`border-b border-slate-800 h-14 px-2.5 flex items-center ${
            collapsed ? "justify-center" : "justify-between gap-1"
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="w-10 h-10 flex items-center justify-center rounded-lg text-slate-300 hover:text-slate-100 hover:bg-slate-800/70 transition shrink-0"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <>
              <button
                type="button"
                title="MolLab Home"
                onClick={() => onNavigateHash("#/mollab/home")}
                className="flex items-center gap-2.5 min-w-0 flex-1 px-1 h-10 rounded-lg hover:bg-slate-800/50 transition text-left"
              >
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 flex items-center justify-center font-bold shrink-0">
                  <FlaskConical className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold tracking-tight text-slate-100 truncate">
                    MolLab
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    Molecule Learning Center
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={toggleCollapsed}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        <nav className="p-2.5 space-y-1">
          {navItems.map((item, idx) => {
            const active = !isSettingsActive && activeTab === item.id;
            const prevGroup = idx > 0 ? navItems[idx - 1].group : undefined;
            const showGroupHeader = Boolean(item.group && item.group !== prevGroup);

            return (
              <React.Fragment key={item.id}>
                {showGroupHeader && (
                  collapsed ? (
                    <div className="my-2 border-t border-slate-800/90" title={item.group} />
                  ) : (
                    <div className="px-2.5 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {item.group}
                    </div>
                  )
                )}
                <button
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => onNavigateHash(item.hash)}
                  className={`w-full flex items-center ${
                    collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                  } rounded-lg text-[13px] font-medium text-left transition ${
                    active
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && <span className="leading-snug text-left">{item.label}</span>}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto">
        {!isStandalone && (
          <div className="px-2.5 pb-3 space-y-1.5">
            <button
              type="button"
              title={
                `${engineStatus?.cuda_available ? engineStatus.gpu_name || "CUDA GPU" : "CPU Mode"}` +
                (gpuStatus?.vram_free_gb != null && gpuStatus?.vram_gb != null
                  ? ` (${gpuStatus.vram_free_gb}/${gpuStatus.vram_gb} GB VRAM free)`
                  : "") +
                (activeModelChips.length > 0
                  ? ` · Active: ${activeModelChips.map((c) => c.label).join(", ")}`
                  : "") +
                " — Open Compute & Engines"
              }
              onClick={() => onNavigateHash("#/settings?tab=compute")}
              className={`w-full ${
                collapsed ? "flex items-center justify-center px-2 py-2" : "px-2.5 py-2 text-left space-y-1.5"
              } rounded-lg border transition ${
                isComputeActive
                  ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                  : "border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-800/70"
              }`}
            >
              {collapsed ? (
                <span className="relative inline-flex items-center justify-center text-emerald-300">
                  <Cpu className="w-4 h-4" />
                  <span
                    className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ${
                      engineStatus?.cuda_available ? "bg-emerald-400" : "bg-slate-400"
                    }`}
                  />
                </span>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-1 text-[10.5px]">
                    <span className="inline-flex items-center gap-1.5 min-w-0 font-semibold text-slate-200">
                      <Cpu className={`w-3.5 h-3.5 shrink-0 ${engineStatus?.cuda_available ? "text-emerald-400" : "text-slate-400"}`} />
                      <span className="truncate">{gpuShortName}</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      {gpuStatus?.vram_free_gb != null && gpuStatus?.vram_gb != null && (
                        <span className="text-[9.5px] font-mono text-cyan-300 tabular-nums">
                          {gpuStatus.vram_free_gb}/{gpuStatus.vram_gb}G
                        </span>
                      )}
                      <ChevronRight className="w-3 h-3 text-slate-400" />
                    </span>
                  </div>
                  {activeModelChips.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {activeModelChips.map((chip) => (
                        <span
                          key={chip.label}
                          className={`px-1.5 py-0.2 rounded border text-[9px] font-medium leading-tight ${chip.tone}`}
                        >
                          {chip.label}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </button>

            <button
              type="button"
              title={
                serverHealth.state === "online"
                  ? `MolLab Server Online${serverHealth.pid ? ` (PID ${serverHealth.pid})` : ""} — Open Server Controls`
                  : serverHealth.state === "offline"
                  ? "MolLab Server Offline — Open Server Controls"
                  : "Checking MolLab Server Status..."
              }
              onClick={() => onNavigateHash("#/settings?tab=server")}
              className={`w-full flex items-center ${
                collapsed ? "justify-center px-2 py-2" : "justify-between px-2.5 py-1.5"
              } rounded-lg border text-[11px] font-medium transition ${
                isServerActive
                  ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                  : serverHealth.state === "offline"
                  ? "bg-rose-500/10 border-rose-500/35 text-rose-200 hover:bg-rose-500/20"
                  : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              {collapsed ? (
                <span className="relative inline-flex items-center justify-center">
                  <Server className="w-4 h-4" />
                  <span
                    className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ${
                      serverHealth.state === "online"
                        ? "bg-emerald-400"
                        : serverHealth.state === "offline"
                        ? "bg-rose-400"
                        : "bg-amber-400"
                    }`}
                  />
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        serverHealth.state === "online"
                          ? "bg-emerald-400 animate-pulse"
                          : serverHealth.state === "offline"
                          ? "bg-rose-400"
                          : "bg-amber-400 animate-pulse"
                      }`}
                    />
                    <span className="truncate">
                      {serverHealth.state === "online"
                        ? "Server Online"
                        : serverHealth.state === "offline"
                        ? "Server Offline"
                        : "Checking Server"}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 shrink-0">
                    {serverHealth.pid ? `${serverHealth.pid}` : ""}
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              title="Settings (AI & LLM, Models & Cache) — Open Settings"
              onClick={() => onNavigateHash("#/settings?tab=ai")}
              className={`w-full flex items-center ${
                collapsed ? "justify-center px-2 py-2" : "justify-between px-2.5 py-1.5"
              } rounded-lg border text-[11px] font-medium transition ${
                isGeneralSettingsActive
                  ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                  : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              {collapsed ? (
                <Wrench className="w-4 h-4" />
              ) : (
                <>
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Wrench className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">Settings</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 shrink-0">
                    AI &middot; Data
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {!collapsed && (
          <div className="p-4 border-t border-slate-800/80 text-[11px] text-slate-500 space-y-1">
            <div>{isStandalone ? "Offline Learning Pack" : "Educational Sandbox"}</div>
            <div>{isStandalone ? "Non-Commercial · Offline HTML" : "Non-Commercial · Local GPU"}</div>
          </div>
        )}
      </div>
    </aside>
  );
};
