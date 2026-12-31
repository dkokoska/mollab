import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Save,
  Server,
  Wrench,
} from "lucide-react";
import { mollabApi } from "../../apps/mollab/api";
import { PageTabBar, type AlphaTabItem } from "../components/AlphaTabs";
import type {
  CacheStatsResponse,
  CustomDatasetRecord,
  EngineStatusResponse,
  EpaCtxStatusResponse,
  GpuEnginesStatusResponse,
  HazardDatasetStatusItem,
} from "../../apps/mollab/types";
import { useElapsedSeconds } from "../../apps/mollab/useElapsedSeconds";
import { coreApi } from "../api";
import type {
  LocalEmbeddingProbeResponse,
  LocalLlmModelMeta,
  LocalLlmProbeResponse,
  LocalLlmServerStatusResponse,
  ServerHealthResponse,
  SystemSettingsResponse,
} from "../types";
import { AiLlmTab } from "./settings/AiLlmTab";
import { ComputeGpuTab } from "./settings/ComputeGpuTab";
import { DataCacheTab } from "./settings/DataCacheTab";
import { ServerTab } from "./settings/ServerTab";
import { parseSettingsTabFromHash, type SettingsTabId } from "./settings/shared";

interface Props {
  hash?: string;
  onNavigateHash?: (targetHash: string) => void;
  onSettingsSaved?: (updated: SystemSettingsResponse) => void;
}

export const SettingsPage: React.FC<Props> = ({
  hash,
  onNavigateHash,
  onSettingsSaved,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    const fromHash = parseSettingsTabFromHash(hash ?? window.location.hash);
    if (fromHash) return fromHash;
    try {
      const queued = sessionStorage.getItem("mollab_settings_tab") as SettingsTabId | null;
      if (queued && ["ai", "compute", "data", "server"].includes(queued)) {
        sessionStorage.removeItem("mollab_settings_tab");
        return queued;
      }
    } catch {
      // ignore storage errors
    }
    return "ai";
  });

  useEffect(() => {
    const fromHash = parseSettingsTabFromHash(hash);
    if (fromHash) {
      setActiveTab(fromHash);
    }
  }, [hash]);

  const [settings, setSettings] = useState<SystemSettingsResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // AI & Local LLM draft state
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [newGeminiKey, setNewGeminiKey] = useState("");
  const [clearGeminiKey, setClearGeminiKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState("gemini-3.5-flash-lite");
  const [geminiLiveModel, setGeminiLiveModel] = useState("gemini-4-live");
  const [llmProvider, setLlmProvider] = useState<"gemini" | "local_openai">("gemini");
  const [localLlmBaseUrl, setLocalLlmBaseUrl] = useState("http://127.0.0.1:11434/v1");
  const [localLlmModel, setLocalLlmModel] = useState("gemma4:latest");
  const [newLocalLlmKey, setNewLocalLlmKey] = useState("");
  const [detectedLocalModels, setDetectedLocalModels] = useState<LocalLlmModelMeta[]>([]);
  const [probingLocal, setProbingLocal] = useState(false);
  const [localProbe, setLocalProbe] = useState<LocalLlmProbeResponse | null>(null);
  const [embeddingProvider, setEmbeddingProvider] = useState<"gemini" | "ollama">("gemini");
  const [localEmbeddingBaseUrl, setLocalEmbeddingBaseUrl] = useState("http://127.0.0.1:11434");
  const [localEmbeddingModel, setLocalEmbeddingModel] = useState("embeddinggemma-biomed");
  const [probingEmbed, setProbingEmbed] = useState(false);
  const [embedProbe, setEmbedProbe] = useState<LocalEmbeddingProbeResponse | null>(null);

  // Local llama-server control state
  const [serverCommand, setServerCommand] = useState("llama-server");
  const [serverModelPath, setServerModelPath] = useState("");
  const [serverHost, setServerHost] = useState("127.0.0.1");
  const [serverPort, setServerPort] = useState<number>(8080);
  const [serverExtraArgs, setServerExtraArgs] = useState("");
  const [serverStatus, setServerStatus] = useState<LocalLlmServerStatusResponse | null>(null);
  const [serverAction, setServerAction] = useState<"starting" | "stopping" | "restarting" | null>(null);
  const [serverActionMsg, setServerActionMsg] = useState<string | null>(null);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [showServerLogs, setShowServerLogs] = useState(false);

  // Compute, Data & Server telemetry state
  const [engineStatus, setEngineStatus] = useState<EngineStatusResponse | null>(null);
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStatsResponse | null>(null);
  const [clearingCat, setClearingCat] = useState<string | null>(null);
  const [cacheMsg, setCacheMsg] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<HazardDatasetStatusItem[]>([]);
  const [customDatasets, setCustomDatasets] = useState<CustomDatasetRecord[]>([]);
  const [syncingDataset, setSyncingDataset] = useState<string | null>(null);
  const [datasetMsg, setDatasetMsg] = useState<string | null>(null);
  const [epaCtxStatus, setEpaCtxStatus] = useState<EpaCtxStatusResponse | null>(null);
  const [backfillingCtx, setBackfillingCtx] = useState(false);
  const [mollabHealth, setMollabHealth] = useState<ServerHealthResponse | null>(null);
  const syncElapsedSec = useElapsedSeconds(syncingDataset !== null || backfillingCtx);

  const saveShortcutRef = useRef<() => void>(() => {});

  const loadOpsTelemetry = useCallback(async () => {
    const [rSt, rGpu, rCache, rDs, rCustom, rHealth, rCtx] = await Promise.allSettled([
      mollabApi.getStatus(),
      mollabApi.getGpuEnginesStatus(),
      mollabApi.getCacheStats(),
      mollabApi.getHazardDatasetsStatus(),
      mollabApi.listCustomDatasets(),
      coreApi.getServerHealth(),
      mollabApi.getEpaCtxStatus(),
    ]);
    if (rSt.status === "fulfilled") setEngineStatus(rSt.value);
    if (rGpu.status === "fulfilled") setGpuStatus(rGpu.value);
    if (rCache.status === "fulfilled") setCacheStats(rCache.value);
    if (rDs.status === "fulfilled") setDatasets(rDs.value.datasets);
    if (rCustom.status === "fulfilled") setCustomDatasets(rCustom.value.datasets);
    if (rHealth.status === "fulfilled") setMollabHealth(rHealth.value);
    if (rCtx.status === "fulfilled") setEpaCtxStatus(rCtx.value);
  }, []);

  const refreshServerStatus = useCallback(
    async (opts?: { autoExpandMissingCmd?: boolean }) => {
      try {
        const st = await coreApi.getLocalLlmServerStatus();
        setServerStatus(st);
        if (opts?.autoExpandMissingCmd && !st.command_found) {
          setShowServerConfig(true);
        }
        if (st.loaded_models && st.loaded_models.length > 0) {
          setDetectedLocalModels((prev) =>
            prev.length > 0
              ? prev
              : st.loaded_models.map((id) => ({ id, status: "loaded", modalities: ["text"] }))
          );
        }
        return st;
      } catch {
        return null;
      }
    },
    []
  );

  const applyServerSettings = useCallback((res: SystemSettingsResponse) => {
    setSettings(res);
    setClearGeminiKey(false);
    setNewGeminiKey("");
    setNewLocalLlmKey("");
    setGeminiModel(res.gemini_model || "gemini-3.5-flash-lite");
    setGeminiLiveModel(res.gemini_live_model || "gemini-4-live");
    setLlmProvider(res.llm_provider === "local_openai" ? "local_openai" : "gemini");
    setLocalLlmBaseUrl(res.local_llm_base_url || "http://127.0.0.1:11434/v1");
    setLocalLlmModel(res.local_llm_model || "gemma4:latest");
    setServerCommand(res.local_llm_server_command || "llama-server");
    setServerModelPath(res.local_llm_server_model_path || "");
    setServerHost(res.local_llm_server_host || "127.0.0.1");
    setServerPort(res.local_llm_server_port ?? 8080);
    setServerExtraArgs(res.local_llm_server_extra_args || "");
    setEmbeddingProvider(res.embedding_provider === "ollama" ? "ollama" : "gemini");
    setLocalEmbeddingBaseUrl(res.local_embedding_base_url || "http://127.0.0.1:11434");
    setLocalEmbeddingModel(res.local_embedding_model || "embeddinggemma-biomed");
  }, []);

  const loadSettings = useCallback(() => {
    setErrorMsg(null);
    coreApi
      .getSystemSettings()
      .then((res) => applyServerSettings(res))
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Failed to load settings"));
  }, [applyServerSettings]);

  useEffect(() => {
    loadSettings();
    void loadOpsTelemetry();
    void refreshServerStatus({ autoExpandMissingCmd: true });
  }, [loadSettings, loadOpsTelemetry, refreshServerStatus]);

  useEffect(() => {
    if (serverStatus?.status !== "starting") return;
    const timer = window.setInterval(() => {
      void refreshServerStatus().then((nextSt) => {
        if (nextSt && nextSt.status === "running") {
          void loadOpsTelemetry();
        }
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [serverStatus?.status, refreshServerStatus, loadOpsTelemetry]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveShortcutRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isDirty = useMemo(() => {
    if (!settings) return false;
    if (clearGeminiKey || newGeminiKey.trim() !== "" || newLocalLlmKey.trim() !== "") {
      return true;
    }
    if (geminiModel !== (settings.gemini_model || "gemini-3.5-flash-lite")) return true;
    if (geminiLiveModel !== (settings.gemini_live_model || "gemini-4-live")) return true;
    const savedProv = settings.llm_provider === "local_openai" ? "local_openai" : "gemini";
    if (llmProvider !== savedProv) return true;
    if ((localLlmBaseUrl.trim() || "http://127.0.0.1:11434/v1") !== (settings.local_llm_base_url || "http://127.0.0.1:11434/v1")) {
      return true;
    }
    if ((localLlmModel.trim() || "gemma4:latest") !== (settings.local_llm_model || "gemma4:latest")) {
      return true;
    }
    if ((serverCommand.trim() || "llama-server") !== (settings.local_llm_server_command || "llama-server")) {
      return true;
    }
    if (serverModelPath.trim() !== (settings.local_llm_server_model_path || "")) return true;
    if ((serverHost.trim() || "127.0.0.1") !== (settings.local_llm_server_host || "127.0.0.1")) {
      return true;
    }
    if ((Number(serverPort) || 8080) !== (settings.local_llm_server_port ?? 8080)) return true;
    if (serverExtraArgs.trim() !== (settings.local_llm_server_extra_args || "")) return true;
    const savedEmbProv = settings.embedding_provider === "ollama" ? "ollama" : "gemini";
    if (embeddingProvider !== savedEmbProv) return true;
    if ((localEmbeddingBaseUrl.trim() || "http://127.0.0.1:11434") !== (settings.local_embedding_base_url || "http://127.0.0.1:11434")) {
      return true;
    }
    if ((localEmbeddingModel.trim() || "embeddinggemma-biomed") !== (settings.local_embedding_model || "embeddinggemma-biomed")) {
      return true;
    }
    return false;
  }, [
    settings,
    clearGeminiKey,
    newGeminiKey,
    newLocalLlmKey,
    geminiModel,
    geminiLiveModel,
    llmProvider,
    localLlmBaseUrl,
    localLlmModel,
    serverCommand,
    serverModelPath,
    serverHost,
    serverPort,
    serverExtraArgs,
    embeddingProvider,
    localEmbeddingBaseUrl,
    localEmbeddingModel,
  ]);

  const handleSave = useCallback(async () => {
    if (!settings || saving) return;
    setSaving(true);
    setSavedMsg(false);
    setErrorMsg(null);
    try {
      const trimmedKey = newGeminiKey.trim();
      const trimmedLocalKey = newLocalLlmKey.trim();
      const updated = await coreApi.saveSystemSettings({
        gemini_api_key: clearGeminiKey ? undefined : trimmedKey || undefined,
        clear_gemini_api_key: clearGeminiKey,
        gemini_model: geminiModel,
        gemini_live_model: geminiLiveModel,
        llm_provider: llmProvider,
        local_llm_base_url: localLlmBaseUrl.trim() || "http://127.0.0.1:11434/v1",
        local_llm_model: localLlmModel.trim() || "gemma4:latest",
        local_llm_api_key: trimmedLocalKey || undefined,
        local_llm_server_command: serverCommand.trim() || "llama-server",
        local_llm_server_model_path: serverModelPath.trim(),
        local_llm_server_host: serverHost.trim() || "127.0.0.1",
        local_llm_server_port: Number(serverPort) || 8080,
        local_llm_server_extra_args: serverExtraArgs.trim(),
        embedding_provider: embeddingProvider,
        local_embedding_base_url: localEmbeddingBaseUrl.trim() || "http://127.0.0.1:11434",
        local_embedding_model: localEmbeddingModel.trim() || "embeddinggemma-biomed",
      });
      applyServerSettings(updated);
      setSavedMsg(true);
      onSettingsSaved?.(updated);
      void refreshServerStatus();
      window.setTimeout(() => setSavedMsg(false), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }, [
    settings,
    saving,
    newGeminiKey,
    newLocalLlmKey,
    clearGeminiKey,
    geminiModel,
    geminiLiveModel,
    llmProvider,
    localLlmBaseUrl,
    localLlmModel,
    serverCommand,
    serverModelPath,
    serverHost,
    serverPort,
    serverExtraArgs,
    embeddingProvider,
    localEmbeddingBaseUrl,
    localEmbeddingModel,
    applyServerSettings,
    onSettingsSaved,
    refreshServerStatus,
  ]);

  saveShortcutRef.current = () => {
    if (isDirty && !saving) {
      void handleSave();
    }
  };

  const handleClearCache = async (category: string) => {
    setClearingCat(category);
    setCacheMsg(null);
    try {
      const res = await mollabApi.clearCache(category);
      setCacheMsg(`Cleared ${res.deleted_count} cached entry(ies) from "${res.category}".`);
      await loadOpsTelemetry();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to clear cache");
    } finally {
      setClearingCat(null);
    }
  };

  const handleSyncDataset = async (ds: "all" | "apistox" | "efsa" | "watchlist" | "ecotox" | "moa") => {
    setSyncingDataset(ds);
    setDatasetMsg(null);
    setErrorMsg(null);
    try {
      const res = await mollabApi.syncHazardDatasets(ds);
      setDatasets(res.datasets);
      const summary = res.datasets.map((d) => `${d.dataset_key}: ${d.row_count.toLocaleString()}`).join(" · ");
      setDatasetMsg(`Synced crop-protection hazard databases (${summary}).`);
      await loadOpsTelemetry();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Dataset sync failed");
    } finally {
      setSyncingDataset(null);
    }
  };

  const handleBackfillEcotoxCtx = async () => {
    setBackfillingCtx(true);
    setDatasetMsg(null);
    setErrorMsg(null);
    try {
      const res = await mollabApi.backfillEcotoxViaCtx(200);
      setDatasetMsg(res.message);
      await loadOpsTelemetry();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "EPA CTX backfill failed");
    } finally {
      setBackfillingCtx(false);
    }
  };

  const handleProbeLocalLlm = async (runTest = true) => {
    setProbingLocal(true);
    setLocalProbe(null);
    try {
      const res = await coreApi.probeLocalLlm({
        base_url: localLlmBaseUrl.trim() || undefined,
        model: localLlmModel.trim() || undefined,
        run_test: runTest,
      });
      setLocalProbe(res);
      setDetectedLocalModels(res.models || []);
      if (res.reachable && res.models.length > 0) {
        const modelIds = res.models.map((m) => m.id);
        if (!modelIds.includes(localLlmModel)) {
          setLocalLlmModel(res.loaded_model || modelIds[0]);
        }
      }
    } catch (err) {
      setLocalProbe({
        reachable: false,
        base_url: localLlmBaseUrl.trim(),
        models: [],
        loaded_model: "",
        selected_model: localLlmModel.trim(),
        test_ok: false,
        test_latency_ms: null,
        tokens_per_sec: null,
        test_reply: "",
        error: err instanceof Error ? err.message : "Failed to query local server",
      });
    } finally {
      setProbingLocal(false);
    }
  };

  const buildServerActionPayload = () => ({
    command: serverCommand.trim() || "llama-server",
    model_path: serverModelPath.trim(),
    host: serverHost.trim() || "127.0.0.1",
    port: Number(serverPort) || 8080,
    extra_args: serverExtraArgs.trim(),
    save_config: true,
  });

  const handleServerAction = async (action: "start" | "stop" | "restart") => {
    const modeMap = {
      start: "starting",
      stop: "stopping",
      restart: "restarting",
    } as const;
    setServerAction(modeMap[action]);
    setServerActionMsg(null);
    setErrorMsg(null);
    try {
      let res: LocalLlmServerStatusResponse;
      if (action === "start") {
        res = await coreApi.startLocalLlmServer(buildServerActionPayload());
      } else if (action === "restart") {
        res = await coreApi.restartLocalLlmServer(buildServerActionPayload());
      } else {
        res = await coreApi.stopLocalLlmServer(true);
      }
      setServerStatus(res);
      setServerActionMsg(res.error ? res.error : res.message);
      if (res.error && res.log_tail && res.log_tail.length > 0) {
        setShowServerLogs(true);
      }
      if (res.loaded_models && res.loaded_models.length > 0) {
        setDetectedLocalModels(res.loaded_models.map((id) => ({ id, status: "loaded", modalities: ["text"] })));
      }
      await loadOpsTelemetry();
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to ${action} local llama-server`;
      setServerActionMsg(msg);
      setShowServerConfig(true);
    } finally {
      setServerAction(null);
    }
  };

  const handleSyncBaseUrl = () => {
    const rawHost = serverHost.trim() || "127.0.0.1";
    const syncHost =
      rawHost === "0.0.0.0" || rawHost === "::"
        ? "127.0.0.1"
        : rawHost.includes(":") && !rawHost.startsWith("[")
        ? `[${rawHost}]`
        : rawHost;
    const portNum = Number(serverPort) || 8080;
    setLocalLlmBaseUrl(`http://${syncHost}:${portNum}/v1`);
  };

  if (!settings) {
    if (errorMsg) {
      return (
        <div className="max-w-xl py-8 space-y-3">
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
            {errorMsg}
          </div>
          <button
            type="button"
            onClick={loadSettings}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 font-medium"
          >
            Retry
          </button>
        </div>
      );
    }
    return <div className="py-10 text-center text-sm text-slate-400">Loading MolLab settings...</div>;
  }

  const syncedHazardCount = datasets.filter((d) => d.status === "ready" && d.row_count > 0).length;

  const tabs: {
    id: SettingsTabId;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }[] = [
    {
      id: "ai",
      label: "AI & Local LLM",
      icon: <KeyRound className="w-3.5 h-3.5" />,
      badge: llmProvider === "local_openai" ? "Local LLM" : "Gemini",
    },
    {
      id: "compute",
      label: "Compute & GPU",
      icon: <Cpu className="w-3.5 h-3.5" />,
      badge:
        gpuStatus?.vram_free_gb != null
          ? `${gpuStatus.vram_free_gb} GB Free`
          : engineStatus?.cuda_available
          ? "CUDA"
          : "CPU",
    },
    {
      id: "data",
      label: "Data & Cache",
      icon: <Database className="w-3.5 h-3.5" />,
      badge: `${syncedHazardCount + customDatasets.length} datasets`,
    },
    {
      id: "server",
      label: "Server",
      icon: <Server className="w-3.5 h-3.5" />,
      badge: mollabHealth?.status === "ok" ? `PID ${mollabHealth.pid}` : undefined,
    },
  ];

  const selectTab = (tabId: SettingsTabId) => {
    setActiveTab(tabId);
    onNavigateHash?.(`#/settings?tab=${tabId}`);
  };

  return (
    <div className="max-w-5xl space-y-5">
      {/* Sticky Top Header & Alpha Tab Bar */}
      <div className="sticky top-9 z-20 -mx-2 px-2 pt-1 bg-[#0b1120]/95 backdrop-blur-md space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wrench className="w-5 h-5 text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-100 leading-tight">MolLab Settings</h1>
              <p className="text-xs text-slate-400 truncate">
                AI providers &amp; llama-server, GPU compute, local datasets/cache, and MolLab runtime control
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isDirty ? (
              <span className="hidden sm:inline-flex items-center px-2 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-[11px] font-medium text-amber-300">
                Unsaved changes
              </span>
            ) : savedMsg ? (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-medium text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" /> Saved
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !isDirty}
              title="Save changes (Ctrl+S)"
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                isDirty
                  ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm shadow-emerald-500/20"
                  : "bg-slate-800/80 text-slate-400 border border-slate-700/80 cursor-default"
              } disabled:opacity-60`}
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Saving..." : isDirty ? "Save Changes" : "Saved"}
            </button>
          </div>
        </div>

        <PageTabBar
          ariaLabel="MolLab Settings sections"
          activeId={activeTab}
          onChange={selectTab}
          tabs={tabs.map((t): AlphaTabItem<SettingsTabId> => ({
            id: t.id,
            label: t.label,
            icon: t.icon,
            badge: t.badge,
            dot:
              t.id === "server"
                ? mollabHealth?.status === "ok"
                  ? "emerald"
                  : "rose"
                : null,
          }))}
        />
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {activeTab === "ai" && (
        <AiLlmTab
          settings={settings}
          showGeminiKey={showGeminiKey}
          onToggleShowGeminiKey={() => setShowGeminiKey((v) => !v)}
          newGeminiKey={newGeminiKey}
          onChangeNewGeminiKey={setNewGeminiKey}
          clearGeminiKey={clearGeminiKey}
          onChangeClearGeminiKey={setClearGeminiKey}
          geminiModel={geminiModel}
          onChangeGeminiModel={setGeminiModel}
          geminiLiveModel={geminiLiveModel}
          onChangeGeminiLiveModel={setGeminiLiveModel}
          llmProvider={llmProvider}
          onChangeLlmProvider={setLlmProvider}
          localLlmBaseUrl={localLlmBaseUrl}
          onChangeLocalLlmBaseUrl={setLocalLlmBaseUrl}
          localLlmModel={localLlmModel}
          onChangeLocalLlmModel={setLocalLlmModel}
          newLocalLlmKey={newLocalLlmKey}
          onChangeNewLocalLlmKey={setNewLocalLlmKey}
          detectedLocalModels={detectedLocalModels}
          probingLocal={probingLocal}
          localProbe={localProbe}
          onProbeLocalLlm={(runTest) => void handleProbeLocalLlm(runTest)}
          serverCommand={serverCommand}
          onChangeServerCommand={setServerCommand}
          serverModelPath={serverModelPath}
          onChangeServerModelPath={setServerModelPath}
          serverHost={serverHost}
          onChangeServerHost={setServerHost}
          serverPort={serverPort}
          onChangeServerPort={setServerPort}
          serverExtraArgs={serverExtraArgs}
          onChangeServerExtraArgs={setServerExtraArgs}
          serverStatus={serverStatus}
          serverAction={serverAction}
          serverActionMsg={serverActionMsg}
          showServerConfig={showServerConfig}
          onToggleServerConfig={() => setShowServerConfig((v) => !v)}
          showServerLogs={showServerLogs}
          onToggleServerLogs={() => setShowServerLogs((v) => !v)}
          onServerAction={(act) => void handleServerAction(act)}
          onRefreshServerStatus={() => void refreshServerStatus()}
          onSyncBaseUrl={handleSyncBaseUrl}
          embeddingProvider={embeddingProvider}
          onChangeEmbeddingProvider={setEmbeddingProvider}
          localEmbeddingBaseUrl={localEmbeddingBaseUrl}
          onChangeLocalEmbeddingBaseUrl={setLocalEmbeddingBaseUrl}
          localEmbeddingModel={localEmbeddingModel}
          onChangeLocalEmbeddingModel={setLocalEmbeddingModel}
          probingEmbed={probingEmbed}
          embedProbe={embedProbe}
          onProbeLocalEmbedding={() => {
            setProbingEmbed(true);
            setErrorMsg(null);
            coreApi
              .probeLocalEmbedding({
                base_url: localEmbeddingBaseUrl.trim() || "http://127.0.0.1:11434",
                model: localEmbeddingModel.trim() || "embeddinggemma-biomed",
              })
              .then((res) => setEmbedProbe(res))
              .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Embedding probe failed"))
              .finally(() => setProbingEmbed(false));
          }}
        />
      )}

      {activeTab === "compute" && (
        <ComputeGpuTab
          engineStatus={engineStatus}
          gpuStatus={gpuStatus}
          llamaStatus={serverStatus}
          llamaStopping={serverAction === "stopping"}
          onStopLlamaServer={() => void handleServerAction("stop")}
          onRefreshTelemetry={loadOpsTelemetry}
        />
      )}

      {activeTab === "data" && (
        <DataCacheTab
          datasets={datasets}
          syncingDataset={syncingDataset}
          syncElapsedSec={syncElapsedSec}
          datasetMsg={datasetMsg}
          onSyncDataset={(ds) => void handleSyncDataset(ds)}
          epaCtxStatus={epaCtxStatus}
          backfillingCtx={backfillingCtx}
          onBackfillEcotoxCtx={() => void handleBackfillEcotoxCtx()}
          customDatasets={customDatasets}
          onNavigateHash={onNavigateHash}
          cacheStats={cacheStats}
          clearingCat={clearingCat}
          cacheMsg={cacheMsg}
          onClearCache={(cat) => void handleClearCache(cat)}
        />
      )}

      {activeTab === "server" && <ServerTab />}
    </div>
  );
};
