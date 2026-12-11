import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  DownloadCloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react";
import { mollabApi } from "../../apps/mollab/api";
import type { CacheStatsResponse, EngineStatusResponse, GpuEnginesStatusResponse, HazardDatasetStatusItem } from "../../apps/mollab/types";
import { formatElapsed, useElapsedSeconds } from "../../apps/mollab/useElapsedSeconds";
import { coreApi } from "../api";
import type {
  LocalLlmModelMeta,
  LocalLlmProbeResponse,
  LocalLlmServerStatusResponse,
  SystemSettingsResponse,
} from "../types";

interface Props {
  onSettingsSaved?: (updated: SystemSettingsResponse) => void;
}

export const SettingsPage: React.FC<Props> = ({ onSettingsSaved }) => {
  const [settings, setSettings] = useState<SystemSettingsResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
  const [engineStatus, setEngineStatus] = useState<EngineStatusResponse | null>(null);
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStatsResponse | null>(null);
  const [clearingCat, setClearingCat] = useState<string | null>(null);
  const [cacheMsg, setCacheMsg] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<HazardDatasetStatusItem[]>([]);
  const [syncingDataset, setSyncingDataset] = useState<string | null>(null);
  const [datasetMsg, setDatasetMsg] = useState<string | null>(null);
  const [unloadingGpu, setUnloadingGpu] = useState(false);
  const syncElapsedSec = useElapsedSeconds(syncingDataset !== null);

  const loadOpsTelemetry = useCallback(async () => {
    const [rSt, rGpu, rCache, rDs] = await Promise.allSettled([
      mollabApi.getStatus(),
      mollabApi.getGpuEnginesStatus(),
      mollabApi.getCacheStats(),
      mollabApi.getHazardDatasetsStatus(),
    ]);
    if (rSt.status === "fulfilled") setEngineStatus(rSt.value);
    if (rGpu.status === "fulfilled") setGpuStatus(rGpu.value);
    if (rCache.status === "fulfilled") setCacheStats(rCache.value);
    if (rDs.status === "fulfilled") setDatasets(rDs.value.datasets);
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

  const loadSettings = useCallback(() => {
    setErrorMsg(null);
    coreApi
      .getSystemSettings()
      .then((res) => {
        setSettings(res);
        setClearGeminiKey(false);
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
      })
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Failed to load settings"));
  }, []);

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
    const syncHost = rawHost === "0.0.0.0" || rawHost === "::" ? "127.0.0.1" : rawHost.includes(":") && !rawHost.startsWith("[") ? `[${rawHost}]` : rawHost;
    const portNum = Number(serverPort) || 8080;
    setLocalLlmBaseUrl(`http://${syncHost}:${portNum}/v1`);
  };

  const handleSave = async () => {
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
      });
      setSettings(updated);
      setNewGeminiKey("");
      setNewLocalLlmKey("");
      setClearGeminiKey(false);
      setGeminiModel(updated.gemini_model || geminiModel);
      setGeminiLiveModel(updated.gemini_live_model || geminiLiveModel);
      setLlmProvider(updated.llm_provider === "local_openai" ? "local_openai" : "gemini");
      if (updated.local_llm_base_url) setLocalLlmBaseUrl(updated.local_llm_base_url);
      if (updated.local_llm_model) setLocalLlmModel(updated.local_llm_model);
      if (updated.local_llm_server_command) setServerCommand(updated.local_llm_server_command);
      setServerModelPath(updated.local_llm_server_model_path ?? "");
      if (updated.local_llm_server_host) setServerHost(updated.local_llm_server_host);
      if (updated.local_llm_server_port != null) setServerPort(updated.local_llm_server_port);
      setServerExtraArgs(updated.local_llm_server_extra_args ?? "");
      setSavedMsg(true);
      onSettingsSaved?.(updated);
      void refreshServerStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Wrench className="w-5 h-5 text-emerald-400" />
          <span>MolLab Settings</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure Gemini API credentials and model defaults used by Doc2Mol, Deep Research, Lead Lab, Copilot, and Live Voice.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-200">Gemini API Credentials &amp; Models</h2>
          </div>
          {settings.gemini_api_key_configured ? (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
              Configured ({settings.gemini_api_key_masked || "••••"})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">
              Not Set
            </span>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-xs text-slate-400 block">
            {settings.gemini_api_key_configured ? "Replace Gemini API Key" : "Enter Gemini API Key"}
          </label>
          <div className="flex gap-2">
            <input
              type={showGeminiKey ? "text" : "password"}
              value={newGeminiKey}
              onChange={(e) => {
                setNewGeminiKey(e.target.value);
                setClearGeminiKey(false);
              }}
              placeholder={
                settings.gemini_api_key_configured
                  ? `Stored (${settings.gemini_api_key_masked}) — leave blank to keep existing`
                  : "Paste Gemini API key (AIza... / AQ...)"
              }
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => setShowGeminiKey((v) => !v)}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
              title={showGeminiKey ? "Hide API Key" : "Show API Key"}
            >
              {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {settings.gemini_api_key_configured && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={clearGeminiKey}
                onChange={(e) => {
                  setClearGeminiKey(e.target.checked);
                  if (e.target.checked) setNewGeminiKey("");
                }}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>Clear stored Gemini API key on save</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">Default Gemini Model</label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {(settings.available_gemini_models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.tier})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              {(settings.available_gemini_models || []).find((m) => m.id === geminiModel)?.description || ""}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">Gemini Live Voice Model</label>
            <select
              value={geminiLiveModel}
              onChange={(e) => setGeminiLiveModel(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {(settings.available_gemini_live_models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.tier})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              Used when clicking Live Voice inside MedChem Agent.
            </p>
          </div>
        </div>
      </div>

      {/* LLM Backend Provider: Gemini Cloud vs. Local llama-server / Ollama */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-200">
              LLM Execution Backend (Copilot, Lead Lab &amp; MedChem Agent)
            </h2>
            <p className="text-[11px] text-slate-400">
              Run offline via local llama.cpp <code className="text-cyan-300">llama-server</code> or Ollama, or use Gemini Cloud.
            </p>
          </div>
          <div className="flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setLlmProvider("gemini")}
              className={`px-3 py-1 rounded-md transition ${
                llmProvider === "gemini" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              Gemini Cloud
            </button>
            <button
              type="button"
              onClick={() => setLlmProvider("local_openai")}
              className={`px-3 py-1 rounded-md transition ${
                llmProvider === "local_openai" ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              Local LLM (llama-server / Ollama)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-300">OpenAI-Compatible Base URL</label>
              <div className="flex gap-1.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setLocalLlmBaseUrl("http://127.0.0.1:11434/v1")}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500"
                >
                  Ollama :11434/v1
                </button>
                <button
                  type="button"
                  onClick={() => setLocalLlmBaseUrl("http://127.0.0.1:8080/v1")}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500"
                >
                  llama-server :8080/v1
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={localLlmBaseUrl}
                onChange={(e) => setLocalLlmBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:11434/v1"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-100"
              />
              <button
                type="button"
                disabled={probingLocal}
                onClick={() => void handleProbeLocalLlm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-semibold whitespace-nowrap disabled:opacity-50"
              >
                {probingLocal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {probingLocal ? "Testing..." : "Detect Models & Test"}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-300 block">Local Model ID</label>
            {detectedLocalModels.length > 0 ? (
              <div className="flex gap-2">
                <select
                  value={localLlmModel}
                  onChange={(e) => setLocalLlmModel(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                >
                  {detectedLocalModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} [{m.status}] ({m.modalities.join(", ")}
                      {m.vram_gb != null ? `, ~${m.vram_gb} GB` : ""})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={localLlmModel}
                  onChange={(e) => setLocalLlmModel(e.target.value)}
                  placeholder="or custom"
                  className="w-36 bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-slate-100 font-mono"
                />
              </div>
            ) : (
              <input
                type="text"
                value={localLlmModel}
                onChange={(e) => setLocalLlmModel(e.target.value)}
                placeholder="gemma4:latest"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-100"
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="password"
            value={newLocalLlmKey}
            onChange={(e) => setNewLocalLlmKey(e.target.value)}
            placeholder={
              settings.local_llm_api_key_configured
                ? `Optional Bearer Key stored (${settings.local_llm_api_key_masked})`
                : "Optional Bearer Token (leave blank for local Ollama / llama-server)"
            }
            className="flex-1 min-w-[260px] bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-600"
          />
        </div>

        {localProbe && (
          <div
            className={`p-3 rounded-lg border text-[11px] space-y-1 ${
              localProbe.reachable && localProbe.test_ok !== false
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                : "bg-amber-500/10 border-amber-500/35 text-amber-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {localProbe.reachable
                  ? localProbe.test_ok === true
                    ? "Connected & JSON test passed"
                    : localProbe.test_ok === false
                    ? "Server reachable (chat test failed)"
                    : "Server reachable"
                  : "Server unreachable"}
              </span>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                {localProbe.loaded_model && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-950/60 border border-slate-700/80">
                    Loaded: {localProbe.loaded_model}
                  </span>
                )}
                {localProbe.tokens_per_sec != null && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-950/60 border border-slate-700/80">
                    {localProbe.tokens_per_sec} tok/s
                  </span>
                )}
                {localProbe.test_latency_ms != null && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-950/60 border border-slate-700/80">
                    {localProbe.test_latency_ms} ms
                  </span>
                )}
              </div>
            </div>
            {localProbe.error && <div className="text-rose-300">{localProbe.error}</div>}
            {localProbe.test_reply && (
              <div className="text-slate-300 font-mono truncate">Reply: {localProbe.test_reply}</div>
            )}
          </div>
        )}

        {/* Local llama-server Process Control */}
        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-semibold text-slate-200">Local llama-server Process Control</span>
              {serverStatus && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${
                    serverStatus.status === "running"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : serverStatus.status === "starting"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                      : serverStatus.status === "external"
                      ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                      : "bg-slate-800 border-slate-700 text-slate-400"
                  }`}
                >
                  {serverStatus.status === "running"
                    ? `Running${serverStatus.pid ? ` · PID ${serverStatus.pid}` : ""} · :${serverStatus.port}`
                    : serverStatus.status === "starting"
                    ? `Starting / Loading... · :${serverStatus.port}`
                    : serverStatus.status === "external"
                    ? `External${serverStatus.pid ? ` · PID ${serverStatus.pid}` : ""} · :${serverStatus.port}`
                    : `Stopped · :${serverStatus.port}`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                disabled={serverAction !== null || serverStatus?.status === "running" || serverStatus?.status === "starting" || serverStatus?.status === "external"}
                onClick={() => void handleServerAction("start")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold disabled:opacity-40 transition"
              >
                {serverAction === "starting" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                {serverAction === "starting" ? "Starting..." : "Start Server"}
              </button>
              <button
                type="button"
                disabled={serverAction !== null}
                onClick={() => void handleServerAction("restart")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-semibold disabled:opacity-40 transition"
              >
                {serverAction === "restarting" ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                {serverAction === "restarting" ? "Restarting..." : "Restart"}
              </button>
              <button
                type="button"
                disabled={serverAction !== null || !serverStatus?.stoppable}
                onClick={() => void handleServerAction("stop")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold disabled:opacity-40 transition"
              >
                {serverAction === "stopping" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Square className="w-3 h-3" />}
                {serverAction === "stopping" ? "Stopping..." : "Stop Server"}
              </button>
              <button
                type="button"
                disabled={serverAction !== null}
                onClick={() => void refreshServerStatus()}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                title="Refresh server status"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
          </div>

          {(serverActionMsg || (serverStatus?.error && serverStatus.status === "stopped")) && (
            <div
              className={`p-2.5 rounded-lg border text-[11px] ${
                serverStatus?.error
                  ? "bg-rose-500/10 border-rose-500/35 text-rose-200"
                  : "bg-slate-900/80 border-slate-700 text-slate-300"
              }`}
            >
              {serverActionMsg || serverStatus?.error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white font-medium"
            >
              {showServerConfig ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              <span>Launch Configuration</span>
              {serverStatus && (
                <span
                  className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] border ${
                    serverStatus.command_found
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                  }`}
                >
                  {serverStatus.command_found ? "Found" : "Not found on PATH"}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowServerLogs((v) => !v)}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Server Log ({serverStatus?.log_tail?.length ?? 0} lines)</span>
            </button>

            <span className="text-slate-500">
              Stop llama-server to reclaim GPU VRAM before loading ADMET-AI, TxGemma, or Boltz-2.
            </span>
          </div>

          {showServerConfig && (
            <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-medium text-slate-300">Executable or Launch Script</label>
                    {serverStatus && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          serverStatus.command_found
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                        }`}
                      >
                        {serverStatus.command_found ? "Found" : "Not found on PATH"}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={serverCommand}
                    onChange={(e) => setServerCommand(e.target.value)}
                    placeholder="llama-server or C:\tools\start-llama.ps1"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                  <p className="text-[10.5px] text-slate-500">
                    Binary name on PATH, full path to <code className="text-slate-300">llama-server.exe</code>, or a <code className="text-slate-300">.ps1</code> / <code className="text-slate-300">.bat</code> / <code className="text-slate-300">.sh</code> script.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-300 block">Model File (.gguf) or Models Directory</label>
                  <input
                    type="text"
                    value={serverModelPath}
                    onChange={(e) => setServerModelPath(e.target.value)}
                    placeholder="Optional if using a launch script (e.g. C:\models\gemma.gguf)"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                  <p className="text-[10.5px] text-slate-500">
                    Passed as <code className="text-slate-300">-m</code> for a file or <code className="text-slate-300">--models-dir</code> for a folder.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <label className="font-medium text-slate-300 block">Host</label>
                  <input
                    type="text"
                    value={serverHost}
                    onChange={(e) => setServerHost(e.target.value)}
                    placeholder="127.0.0.1"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-300 block">Port</label>
                  <input
                    type="number"
                    min={1024}
                    max={65535}
                    value={serverPort}
                    onChange={(e) => setServerPort(Number(e.target.value) || 8080)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-slate-300">Extra CLI Flags</label>
                    <button
                      type="button"
                      onClick={handleSyncBaseUrl}
                      className="text-[10.5px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500"
                    >
                      Sync Base URL
                    </button>
                  </div>
                  <input
                    type="text"
                    value={serverExtraArgs}
                    onChange={(e) => setServerExtraArgs(e.target.value)}
                    placeholder="-ngl 99 -c 16384 --jinja --flash-attn on"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}

          {showServerLogs && (
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                <span>Recent output from <code>.run/llama_server.log</code></span>
                <button
                  type="button"
                  onClick={() => void refreshServerStatus()}
                  className="text-cyan-300 hover:text-cyan-200 underline"
                >
                  Refresh Log
                </button>
              </div>
              <pre className="text-[10.5px] font-mono text-slate-300 max-h-44 overflow-y-auto whitespace-pre-wrap break-words">
                {serverStatus?.log_tail && serverStatus.log_tail.length > 0
                  ? serverStatus.log_tail.join("\n")
                  : "(No log output yet — start the server from MolLab to capture logs.)"}
              </pre>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50 transition"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Saving..." : "Save Settings"}</span>
        </button>
        {savedMsg && (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>Saved to mollab_settings.db</span>
          </span>
        )}
      </div>

      {/* Compute Engines & GPU Readiness */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-200">Local Compute Engines &amp; GPU Readiness</h2>
          </div>
          <div className="flex items-center gap-2">
            {gpuStatus?.loaded_hf_model_id && (
              <button
                type="button"
                disabled={unloadingGpu}
                onClick={async () => {
                  setUnloadingGpu(true);
                  try {
                    await mollabApi.unloadGpuModels();
                    await loadOpsTelemetry();
                  } finally {
                    setUnloadingGpu(false);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] text-amber-200 font-semibold disabled:opacity-50"
              >
                {unloadingGpu ? "Freeing VRAM..." : `Free VRAM (${gpuStatus.loaded_hf_model_id})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadOpsTelemetry()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
            <div className="text-[10.5px] text-slate-400">Accelerator</div>
            <div className="font-semibold text-slate-100">
              {engineStatus?.cuda_available
                ? `${engineStatus.gpu_name || "CUDA GPU"}`
                : "CPU Fallback"}
            </div>
            {gpuStatus?.vram_free_gb != null && gpuStatus?.vram_gb != null && (
              <div className="text-[10.5px] text-cyan-300 tabular-nums">
                Free VRAM: {gpuStatus.vram_free_gb} / {gpuStatus.vram_gb} GB
              </div>
            )}
            <div className="text-[10.5px] text-emerald-300">
              RDKit: {engineStatus?.rdkit_available ? "Ready" : "Unavailable"} · SciPy: {engineStatus?.scipy_available ? "Ready" : "Missing"}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
            <div className="text-[10.5px] text-slate-400">ADMET-AI Deep Learning</div>
            <div className="font-semibold text-slate-100">
              {engineStatus?.admet_ai_available ? "Installed" : "Not Installed"}
            </div>
            <div className="text-[10.5px] text-slate-400">
              {engineStatus?.admet_ai_loaded ? "Weights Loaded in VRAM" : "Lazy-loaded on first prediction"}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
            <div className="text-[10.5px] text-slate-400">Boltz-2 Co-Folding</div>
            <div className="font-semibold text-slate-100">
              {gpuStatus?.boltz_installed ? "Local CLI Ready" : "YAML / AF3 Export Mode"}
            </div>
            <div className="text-[10.5px] text-slate-400">
              {(gpuStatus?.engines || []).find((e) => e.id === "boltz2")?.mode || "Standalone .boltz_venv"}
            </div>
          </div>

          {(gpuStatus?.engines || [])
            .filter((e) => e.id === "txgemma" || e.id === "cellgemma")
            .map((eng) => (
              <div key={eng.id} className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                <div className="text-[10.5px] text-slate-400">{eng.name}</div>
                <div className="font-semibold text-slate-100">{eng.mode}</div>
                <div className="text-[10.5px] text-slate-400 truncate" title={eng.reason}>
                  {eng.reason}
                </div>
                {!eng.ready && eng.setup_command && (
                  <div
                    className="text-[10px] font-mono text-slate-300 bg-slate-950/70 border border-slate-800 rounded px-2 py-1 truncate"
                    title={eng.setup_command}
                  >
                    {eng.setup_command}
                  </div>
                )}
              </div>
            ))}
        </div>
      </div>

      {/* SQLite Persistence & Cache Manager */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-200">SQLite Store &amp; Cache Management</h2>
              {cacheStats && (
                <div className="text-[11px] text-slate-400">
                  <code className="text-slate-300">{cacheStats.db_path}</code> · {cacheStats.db_size_kb} KB · {cacheStats.total_cache_entries} cached entries
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={clearingCat !== null || (cacheStats?.total_cache_entries ?? 0) === 0}
            onClick={() => void handleClearCache("all")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-semibold disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {clearingCat === "all" ? "Clearing..." : "Clear All Cache"}
          </button>
        </div>

        {cacheMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300">
            {cacheMsg}
          </div>
        )}

        {cacheStats && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-[11px]">
              {[
                ["Projects", cacheStats.table_counts.mollab_projects ?? 0],
                ["Compounds", cacheStats.table_counts.mollab_compounds ?? 0],
                ["Doc2Mol Runs", cacheStats.table_counts.mollab_doc2mol_extractions ?? 0],
                ["Discovery Runs", cacheStats.table_counts.mollab_discovery_runs ?? 0],
                ["QSAR Models", cacheStats.table_counts.mollab_qsar_models ?? 0],
                ["Custom Alerts", cacheStats.table_counts.mollab_custom_alerts ?? 0],
                ["ApisTox Bees", cacheStats.table_counts.mollab_apistox ?? 0],
                ["EFSA / EU Hazards", cacheStats.table_counts.mollab_efsa_hazards ?? 0],
                ["EPA ECOTOX", cacheStats.table_counts.mollab_ecotox ?? 0],
                ["HRAC/FRAC/IRAC MoA", cacheStats.table_counts.mollab_agro_moa ?? 0],
              ].map(([lbl, cnt]) => (
                <span key={String(lbl)} className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                  {lbl}: <strong className="text-slate-100">{cnt}</strong>
                </span>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {cacheStats.categories.map((cat) => (
                <div
                  key={cat.category}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/70 border border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{cat.label}</div>
                    <div className="text-[10.5px] text-slate-400">{cat.count} entries</div>
                  </div>
                  <button
                    type="button"
                    disabled={cat.count === 0 || clearingCat !== null}
                    onClick={() => void handleClearCache(cat.category)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10.5px] text-slate-300 border border-slate-700 disabled:opacity-35"
                  >
                    {clearingCat === cat.category ? "..." : "Clear"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Crop-Protection Hazard Datasets (ApisTox, EFSA OpenFoodTox & US EPA ECOTOX) */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-200">
                Crop-Protection Hazard Datasets (ApisTox, EFSA OpenFoodTox &amp; US EPA ECOTOX)
              </h2>
              <p className="text-[11px] text-slate-400">
                Local SQLite + Morgan fingerprint read-across, CompTox/GenRA DTXSID links &amp; ML pollinator classifier stored in <code>mollab.db</code>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => void handleSyncDataset("apistox")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "apistox" ? `Syncing ApisTox (${formatElapsed(syncElapsedSec)})...` : "Sync ApisTox"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => void handleSyncDataset("efsa")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "efsa" ? `Syncing EFSA (${formatElapsed(syncElapsedSec)})...` : "Sync EFSA OpenFoodTox"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => void handleSyncDataset("ecotox")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "ecotox"
                ? `Syncing ECOTOX (${formatElapsed(syncElapsedSec)})...`
                : "Sync EPA ECOTOX (~137 MB)"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => void handleSyncDataset("moa")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-violet-300 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "moa"
                ? `Syncing MoA (${formatElapsed(syncElapsedSec)})...`
                : "Sync HRAC / FRAC / IRAC MoA"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => void handleSyncDataset("all")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDataset === "all" ? "animate-spin" : ""}`} />
              {syncingDataset === "all" ? `Syncing Core (${formatElapsed(syncElapsedSec)})...` : "Sync Core Datasets"}
            </button>
          </div>
        </div>

        {datasetMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300">
            {datasetMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {datasets.map((ds) => {
            const isReady = ds.status === "ready" && ds.row_count > 0;
            const meta = ds.metadata || {};
            return (
              <div key={ds.dataset_key} className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200 truncate" title={ds.label}>
                    {ds.label}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase shrink-0 ${
                      isReady
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : "bg-slate-800 border-slate-700 text-slate-400"
                    }`}
                  >
                    {isReady ? "Synced" : "Not Synced"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  {ds.row_count.toLocaleString()} chemicals indexed
                  {meta.cv_roc_auc != null ? ` · Bee ML CV AUC ${Number(meta.cv_roc_auc).toFixed(3)}` : ""}
                  {meta.toxic_count != null ? ` (${meta.toxic_count} bee-toxic)` : ""}
                  {meta.structure_linked_count != null
                    ? ` · ${Number(meta.structure_linked_count).toLocaleString()} SMILES-linked`
                    : ""}
                  {meta.high_aquatic_count != null
                    ? ` (${Number(meta.high_aquatic_count).toLocaleString()} high aquatic)`
                    : ""}
                </div>
                <div className="text-[10px] text-slate-500 truncate" title={meta.archive ? String(meta.archive) : undefined}>
                  {ds.synced_at
                    ? `Updated ${ds.synced_at.slice(0, 16).replace("T", " ")} UTC${meta.archive ? ` · ${meta.archive}` : ""}`
                    : "Click Sync above to download into mollab.db"}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
