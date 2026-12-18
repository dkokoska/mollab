import React, { useCallback, useEffect, useState } from "react";
import { Cpu, Play, RefreshCw, ShieldCheck, Square } from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../../apps/mollab/api";
import type {
  EngineStatusResponse,
  GpuEnginesStatusResponse,
  OecdToolboxStatusResponse,
} from "../../../apps/mollab/types";
import type { LocalLlmServerStatusResponse } from "../../types";

interface Props {
  engineStatus: EngineStatusResponse | null;
  gpuStatus: GpuEnginesStatusResponse | null;
  llamaStatus: LocalLlmServerStatusResponse | null;
  llamaStopping: boolean;
  onStopLlamaServer: () => void;
  onRefreshTelemetry: () => Promise<void>;
}

export const ComputeGpuTab: React.FC<Props> = ({
  engineStatus,
  gpuStatus,
  llamaStatus,
  llamaStopping,
  onStopLlamaServer,
  onRefreshTelemetry,
}) => {
  const [unloadingGpu, setUnloadingGpu] = useState(false);
  const [oecdStatus, setOecdStatus] = useState<OecdToolboxStatusResponse | null>(null);
  const [oecdBusy, setOecdBusy] = useState<"probe" | "start" | "stop" | null>(null);
  const [oecdErr, setOecdErr] = useState<string | null>(null);

  const refreshOecd = useCallback(async () => {
    if (IS_STANDALONE) return;
    setOecdBusy("probe");
    setOecdErr(null);
    try {
      const st = await mollabApi.getOecdStatus();
      setOecdStatus(st);
    } catch (e) {
      setOecdErr(e instanceof Error ? e.message : "Probe failed");
    } finally {
      setOecdBusy(null);
    }
  }, []);

  useEffect(() => {
    void refreshOecd();
  }, [refreshOecd]);

  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-emerald-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Local Compute Engines &amp; GPU Readiness
            </h2>
            <p className="text-[11px] text-slate-400">
              Monitor CUDA VRAM availability, OpenMM CUDA MD, 3D-CNN Pose Rescoring, GFN2-xTB Quantum &amp; 3D Orbitals/IR/Fukui Reactions, Bench Equilibria/Kinetics, MolScribe OCR, OPSIN IUPAC, ADMET-AI, Boltz-2, TxGemma, and CellGemma.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {llamaStatus?.stoppable && (
            <button
              type="button"
              disabled={llamaStopping}
              onClick={onStopLlamaServer}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[11px] text-rose-200 font-semibold disabled:opacity-50"
            >
              <Square className="w-3 h-3" />
              {llamaStopping ? "Stopping llama-server..." : "Stop llama-server to Free VRAM"}
            </button>
          )}
          {gpuStatus?.loaded_hf_model_id && (
            <button
              type="button"
              disabled={unloadingGpu}
              onClick={async () => {
                setUnloadingGpu(true);
                try {
                  await mollabApi.unloadGpuModels();
                  await onRefreshTelemetry();
                } finally {
                  setUnloadingGpu(false);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] text-amber-200 font-semibold disabled:opacity-50"
            >
              {unloadingGpu ? "Freeing VRAM..." : `Free VRAM (${gpuStatus.loaded_hf_model_id})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => void onRefreshTelemetry()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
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
            RDKit: {engineStatus?.rdkit_available ? "Ready" : "Unavailable"} · SciPy:{" "}
            {engineStatus?.scipy_available ? "Ready" : "Missing"}
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
          <div className="text-[10.5px] text-slate-400">ADMET-AI Deep Learning</div>
          <div className="font-semibold text-slate-100">
            {engineStatus?.admet_ai_available ? "Installed" : "Not Installed"}
          </div>
          <div className="text-[10.5px] text-slate-400">
            {engineStatus?.admet_ai_loaded
              ? "Weights Loaded in VRAM"
              : "Lazy-loaded on first prediction"}
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
          <div className="text-[10.5px] text-slate-400">Boltz-2 Co-Folding</div>
          <div className="font-semibold text-slate-100">
            {gpuStatus?.boltz_installed ? "Local CLI Ready" : "YAML / AF3 Export Mode"}
          </div>
          <div className="text-[10.5px] text-slate-400">
            {(gpuStatus?.engines || []).find((e) => e.id === "boltz2")?.mode ||
              "Standalone .boltz_venv"}
          </div>
        </div>

        {(gpuStatus?.engines || [])
          .filter((e) => e.id !== "admet_ai" && e.id !== "boltz2")
          .map((eng) => (
            <div key={eng.id} className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10.5px] text-slate-400 truncate" title={eng.name}>
                  {eng.name}
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${
                    eng.ready
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-slate-800 border-slate-700 text-slate-400"
                  }`}
                >
                  {eng.ready ? "Ready" : "Optional"}
                </span>
              </div>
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

      {/* Optional On-Demand OECD QSAR Toolbox 4.9 WebAPI Connector */}
      {!IS_STANDALONE && (
        <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-400" />
              <div>
                <div className="font-semibold text-slate-100 flex items-center gap-2">
                  <span>OECD QSAR Toolbox WebAPI (Optional On-Demand Engine)</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      oecdStatus?.reachable
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                        : oecdStatus?.installed
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                        : "bg-slate-800 border-slate-700 text-slate-400"
                    }`}
                  >
                    {oecdStatus?.reachable
                      ? `Online v${oecdStatus.toolbox_version || "4.9"} · WebAPI v${oecdStatus.webapi_version || "6"}`
                      : oecdStatus?.installed
                      ? "Installed (Stopped)"
                      : "Not Detected"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  MolLab caches OECD results in <code className="text-slate-300">mollab.db</code>, so WebAPI never needs to stay running continuously—start it when needed and stop anytime to free RAM.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {oecdStatus?.installed && !oecdStatus.reachable && (
                <button
                  type="button"
                  disabled={oecdBusy !== null}
                  onClick={async () => {
                    setOecdBusy("start");
                    setOecdErr(null);
                    try {
                      setOecdStatus(await mollabApi.startOecdWebApi(16384));
                    } catch (e) {
                      setOecdErr(e instanceof Error ? e.message : "Failed to start WebAPI");
                    } finally {
                      setOecdBusy(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold disabled:opacity-50"
                >
                  <Play className="w-3 h-3" />
                  {oecdBusy === "start" ? "Starting..." : "Start WebAPI"}
                </button>
              )}
              {(oecdStatus?.managed_running || oecdStatus?.reachable) && (
                <button
                  type="button"
                  disabled={oecdBusy !== null}
                  onClick={async () => {
                    setOecdBusy("stop");
                    setOecdErr(null);
                    try {
                      setOecdStatus(await mollabApi.stopOecdWebApi());
                    } catch (e) {
                      setOecdErr(e instanceof Error ? e.message : "Failed to stop WebAPI");
                    } finally {
                      setOecdBusy(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold disabled:opacity-50"
                >
                  <Square className="w-3 h-3" />
                  {oecdBusy === "stop" ? "Stopping..." : "Stop WebAPI"}
                </button>
              )}
              <button
                type="button"
                disabled={oecdBusy !== null}
                onClick={() => void refreshOecd()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${oecdBusy === "probe" ? "animate-spin" : ""}`} />
                Probe
              </button>
            </div>
          </div>

          {oecdErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-200">
              {oecdErr}
            </div>
          )}

          {oecdStatus && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
              <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2 truncate" title={oecdStatus.binary_path || "Not found"}>
                <span className="text-slate-500">Binary: </span>
                <span className="font-mono text-slate-200">{oecdStatus.binary_path || "Not installed"}</span>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                {oecdStatus.reachable ? (
                  <span className="text-emerald-200">
                    {oecdStatus.profiler_count} profilers &middot; {oecdStatus.simulator_count} simulators &middot; {oecdStatus.workflow_count} workflows &middot; {oecdStatus.calculator_count} calculators
                  </span>
                ) : (
                  <span className="text-slate-400">{oecdStatus.message}</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
