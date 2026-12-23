import React from "react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  Sparkles,
  Square,
  Terminal,
} from "lucide-react";
import type {
  LocalEmbeddingProbeResponse,
  LocalLlmModelMeta,
  LocalLlmProbeResponse,
  LocalLlmServerStatusResponse,
  SystemSettingsResponse,
} from "../../types";

interface Props {
  settings: SystemSettingsResponse;
  showGeminiKey: boolean;
  onToggleShowGeminiKey: () => void;
  newGeminiKey: string;
  onChangeNewGeminiKey: (val: string) => void;
  clearGeminiKey: boolean;
  onChangeClearGeminiKey: (val: boolean) => void;
  geminiModel: string;
  onChangeGeminiModel: (val: string) => void;
  geminiLiveModel: string;
  onChangeGeminiLiveModel: (val: string) => void;
  llmProvider: "gemini" | "local_openai";
  onChangeLlmProvider: (val: "gemini" | "local_openai") => void;
  localLlmBaseUrl: string;
  onChangeLocalLlmBaseUrl: (val: string) => void;
  localLlmModel: string;
  onChangeLocalLlmModel: (val: string) => void;
  newLocalLlmKey: string;
  onChangeNewLocalLlmKey: (val: string) => void;
  detectedLocalModels: LocalLlmModelMeta[];
  probingLocal: boolean;
  localProbe: LocalLlmProbeResponse | null;
  onProbeLocalLlm: (runTest: boolean) => void;
  serverCommand: string;
  onChangeServerCommand: (val: string) => void;
  serverModelPath: string;
  onChangeServerModelPath: (val: string) => void;
  serverHost: string;
  onChangeServerHost: (val: string) => void;
  serverPort: number;
  onChangeServerPort: (val: number) => void;
  serverExtraArgs: string;
  onChangeServerExtraArgs: (val: string) => void;
  serverStatus: LocalLlmServerStatusResponse | null;
  serverAction: "starting" | "stopping" | "restarting" | null;
  serverActionMsg: string | null;
  showServerConfig: boolean;
  onToggleServerConfig: () => void;
  showServerLogs: boolean;
  onToggleServerLogs: () => void;
  onServerAction: (action: "start" | "stop" | "restart") => void;
  onRefreshServerStatus: () => void;
  onSyncBaseUrl: () => void;
  embeddingProvider: "gemini" | "ollama";
  onChangeEmbeddingProvider: (val: "gemini" | "ollama") => void;
  localEmbeddingBaseUrl: string;
  onChangeLocalEmbeddingBaseUrl: (val: string) => void;
  localEmbeddingModel: string;
  onChangeLocalEmbeddingModel: (val: string) => void;
  probingEmbed: boolean;
  embedProbe: LocalEmbeddingProbeResponse | null;
  onProbeLocalEmbedding: () => void;
}

export const AiLlmTab: React.FC<Props> = ({
  settings,
  showGeminiKey,
  onToggleShowGeminiKey,
  newGeminiKey,
  onChangeNewGeminiKey,
  clearGeminiKey,
  onChangeClearGeminiKey,
  geminiModel,
  onChangeGeminiModel,
  geminiLiveModel,
  onChangeGeminiLiveModel,
  llmProvider,
  onChangeLlmProvider,
  localLlmBaseUrl,
  onChangeLocalLlmBaseUrl,
  localLlmModel,
  onChangeLocalLlmModel,
  newLocalLlmKey,
  onChangeNewLocalLlmKey,
  detectedLocalModels,
  probingLocal,
  localProbe,
  onProbeLocalLlm,
  serverCommand,
  onChangeServerCommand,
  serverModelPath,
  onChangeServerModelPath,
  serverHost,
  onChangeServerHost,
  serverPort,
  onChangeServerPort,
  serverExtraArgs,
  onChangeServerExtraArgs,
  serverStatus,
  serverAction,
  serverActionMsg,
  showServerConfig,
  onToggleServerConfig,
  showServerLogs,
  onToggleServerLogs,
  onServerAction,
  onRefreshServerStatus,
  onSyncBaseUrl,
  embeddingProvider,
  onChangeEmbeddingProvider,
  localEmbeddingBaseUrl,
  onChangeLocalEmbeddingBaseUrl,
  localEmbeddingModel,
  onChangeLocalEmbeddingModel,
  probingEmbed,
  embedProbe,
  onProbeLocalEmbedding,
}) => {
  return (
    <div className="space-y-5 text-xs">
      {/* Gemini Cloud Credentials & Model Defaults */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Gemini API Credentials &amp; Models</h2>
              <p className="text-[11px] text-slate-400">
                Used by Doc2Mol extraction, Deep Research, Lead Lab, Copilot, and Live Voice when using Gemini Cloud.
              </p>
            </div>
          </div>
          {settings.gemini_api_key_configured ? (
            <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-medium">
              Configured ({settings.gemini_api_key_masked || "••••"})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">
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
                onChangeNewGeminiKey(e.target.value);
                onChangeClearGeminiKey(false);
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
              onClick={onToggleShowGeminiKey}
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
                  onChangeClearGeminiKey(e.target.checked);
                  if (e.target.checked) onChangeNewGeminiKey("");
                }}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>Clear stored Gemini API key on save</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800/80">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">Default Gemini Model</label>
            <select
              value={geminiModel}
              onChange={(e) => onChangeGeminiModel(e.target.value)}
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
              onChange={(e) => onChangeGeminiLiveModel(e.target.value)}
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

      {/* LLM Execution Backend & Local llama-server Control */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              LLM Execution Backend (Copilot, Lead Lab &amp; MedChem Agent)
            </h2>
            <p className="text-[11px] text-slate-400">
              Run offline via local llama.cpp <code className="text-cyan-300">llama-server</code> or Ollama, or route to Gemini Cloud.
            </p>
          </div>
          <div className="flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => onChangeLlmProvider("gemini")}
              className={`px-3 py-1 rounded-md transition ${
                llmProvider === "gemini" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              Gemini Cloud
            </button>
            <button
              type="button"
              onClick={() => onChangeLlmProvider("local_openai")}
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
                  onClick={() => onChangeLocalLlmBaseUrl("http://127.0.0.1:11434/v1")}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500"
                >
                  Ollama :11434/v1
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLocalLlmBaseUrl("http://127.0.0.1:8080/v1")}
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
                onChange={(e) => onChangeLocalLlmBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:11434/v1"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-100"
              />
              <button
                type="button"
                disabled={probingLocal}
                onClick={() => onProbeLocalLlm(true)}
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
                  onChange={(e) => onChangeLocalLlmModel(e.target.value)}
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
                  onChange={(e) => onChangeLocalLlmModel(e.target.value)}
                  placeholder="or custom"
                  className="w-36 bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-slate-100 font-mono"
                />
              </div>
            ) : (
              <input
                type="text"
                value={localLlmModel}
                onChange={(e) => onChangeLocalLlmModel(e.target.value)}
                placeholder="gemma4:latest"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-100"
              />
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Recommended Local Models:
            </span>
            {(
              [
                {
                  id: "medgemma2:26b",
                  badge: "Pharma/Clinical · 26B MoE",
                  title:
                    "MedGemma 2 26B MoE (~4B active params, 256K ctx) — best local model for Pharma/Clinical reasoning, structured tool calling & citation RAG on 32 GB GPUs (RTX 5090).",
                },
                {
                  id: "medgemma2:4b",
                  badge: "Pharma Edge · E4B",
                  title:
                    "MedGemma 2 E4B (~4–5 GB quantized, 128K ctx) — fast local biomedical multimodal + tool calling.",
                },
                {
                  id: "gemma4:e4b",
                  badge: "Fast General / Agro",
                  title: "Gemma 4 E4B — fast everyday local model for agrochemical & general chemistry.",
                },
                {
                  id: "gemma4:latest",
                  badge: "Balanced All-Rounder",
                  title: "Gemma 4 default local tag — balanced reasoning for general & agro workflows.",
                },
              ] as const
            ).map((preset) => {
              const active = localLlmModel.trim().toLowerCase() === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeLocalLlmModel(preset.id)}
                  title={preset.title}
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] transition-colors whitespace-nowrap ${
                    active
                      ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
                  }`}
                >
                  <code className="font-mono font-semibold">{preset.id}</code>{" "}
                  <span className="text-slate-400">· {preset.badge}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[10.5px] text-slate-500">
            Use <strong className="text-slate-300">MedGemma 2</strong> (HAI-DEF) for local Pharma/Clinical tool calling &amp; citation-grounded RAG; keep <strong className="text-slate-300">Gemma 4</strong> for Agrochemical &amp; general organic/analytical chemistry. Biomedical embeddings (<code className="text-cyan-300">embeddinggemma-biomed</code>) are configured below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="password"
            value={newLocalLlmKey}
            onChange={(e) => onChangeNewLocalLlmKey(e.target.value)}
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
                disabled={
                  serverAction !== null ||
                  serverStatus?.status === "running" ||
                  serverStatus?.status === "starting" ||
                  serverStatus?.status === "external"
                }
                onClick={() => onServerAction("start")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold disabled:opacity-40 transition"
              >
                {serverAction === "starting" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                {serverAction === "starting" ? "Starting..." : "Start Server"}
              </button>
              <button
                type="button"
                disabled={serverAction !== null}
                onClick={() => onServerAction("restart")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-semibold disabled:opacity-40 transition"
              >
                {serverAction === "restarting" ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                {serverAction === "restarting" ? "Restarting..." : "Restart"}
              </button>
              <button
                type="button"
                disabled={serverAction !== null || !serverStatus?.stoppable}
                onClick={() => onServerAction("stop")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold disabled:opacity-40 transition"
              >
                {serverAction === "stopping" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Square className="w-3 h-3" />}
                {serverAction === "stopping" ? "Stopping..." : "Stop Server"}
              </button>
              <button
                type="button"
                disabled={serverAction !== null}
                onClick={onRefreshServerStatus}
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
              onClick={onToggleServerConfig}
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
              onClick={onToggleServerLogs}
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
                    onChange={(e) => onChangeServerCommand(e.target.value)}
                    placeholder="llama-server or /path/to/start-llama.sh"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                  <p className="text-[10.5px] text-slate-500">
                    Binary name on PATH, full path to <code className="text-slate-300">llama-server</code> (<code className="text-slate-300">llama-server.exe</code> on Windows), or a <code className="text-slate-300">.sh</code> / <code className="text-slate-300">.ps1</code> / <code className="text-slate-300">.bat</code> script.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-300 block">Model File (.gguf) or Models Directory</label>
                  <input
                    type="text"
                    value={serverModelPath}
                    onChange={(e) => onChangeServerModelPath(e.target.value)}
                    placeholder="Optional if using a launch script (e.g. /models/gemma.gguf)"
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
                    onChange={(e) => onChangeServerHost(e.target.value)}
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
                    onChange={(e) => onChangeServerPort(Number(e.target.value) || 8080)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-slate-300">Extra CLI Flags</label>
                    <button
                      type="button"
                      onClick={onSyncBaseUrl}
                      className="text-[10.5px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500"
                    >
                      Sync Base URL
                    </button>
                  </div>
                  <input
                    type="text"
                    value={serverExtraArgs}
                    onChange={(e) => onChangeServerExtraArgs(e.target.value)}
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
                <span>
                  Recent output from <code>.run/llama_server.log</code>
                </span>
                <button
                  type="button"
                  onClick={onRefreshServerStatus}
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

      {/* Semantic Memory & Biomedical Embeddings */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Semantic Memory &amp; Biomedical Embeddings
              </h2>
              <p className="text-[11px] text-slate-400">
                Powers Library Semantic Recall, Lab Notebook ELN indexing, and Bio Scaffold-Hopper (768-dim cosine space).
              </p>
            </div>
          </div>

          <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => onChangeEmbeddingProvider("ollama")}
              className={`px-3 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                embeddingProvider === "ollama"
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              Local Ollama (embeddinggemma-biomed)
            </button>
            <button
              type="button"
              onClick={() => onChangeEmbeddingProvider("gemini")}
              className={`px-3 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                embeddingProvider === "gemini"
                  ? "bg-violet-500/20 text-violet-200 border border-violet-500/40"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              Cloud Gemini (gemini-embedding-2)
            </button>
          </div>
        </div>

        {embeddingProvider === "ollama" ? (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5 space-y-1">
                <label className="text-[10.5px] font-medium text-slate-300 block">
                  Ollama Base URL
                </label>
                <input
                  type="text"
                  value={localEmbeddingBaseUrl}
                  onChange={(e) => onChangeLocalEmbeddingBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono text-[11.5px]"
                />
              </div>
              <div className="md:col-span-5 space-y-1">
                <label className="text-[10.5px] font-medium text-slate-300 block">
                  Embedding Model Tag
                </label>
                <input
                  type="text"
                  value={localEmbeddingModel}
                  onChange={(e) => onChangeLocalEmbeddingModel(e.target.value)}
                  placeholder="embeddinggemma-biomed"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono text-[11.5px]"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={probingEmbed}
                  onClick={onProbeLocalEmbedding}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  {probingEmbed ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  {probingEmbed ? "Testing..." : "Test Embedding"}
                </button>
              </div>
            </div>

            {embedProbe && (
              <div
                className={`p-2.5 rounded-lg border text-[11px] ${
                  embedProbe.reachable && embedProbe.dimensions > 0
                    ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-200"
                    : "bg-amber-500/10 border-amber-500/35 text-amber-200"
                }`}
              >
                {embedProbe.reachable && embedProbe.dimensions > 0 ? (
                  <span>
                    Ready: <strong>{embedProbe.model}</strong> returned{" "}
                    <strong>{embedProbe.dimensions}d</strong> normalized vector in{" "}
                    <strong>{embedProbe.latency_ms} ms</strong> ({embedProbe.base_url}).
                  </span>
                ) : (
                  <div className="space-y-1">
                    <div>{embedProbe.error || "Embedding test failed."}</div>
                    {embedProbe.reachable && !embedProbe.model_installed && (
                      <div className="font-mono text-[10.5px] text-amber-100">
                        Pull it locally: <code>ollama pull {embedProbe.model}</code>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <p className="text-[10.5px] text-slate-400">
              100% offline &amp; private (~550 MB text-only VRAM, 8,192-token context). Remember to click{" "}
              <strong>Save Settings</strong>, then run <strong>Sync Memory</strong> inside Library when switching embedding providers so vector spaces stay aligned.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">
            Uses Cloud <code>gemini-embedding-2</code> (multimodal text + 2D structure PNG, 768-dim) via your configured Gemini API key above. Switch to Local Ollama for zero-key offline biomedical &amp; Lab Notebook embeddings.
          </p>
        )}
      </div>
    </div>
  );
};
