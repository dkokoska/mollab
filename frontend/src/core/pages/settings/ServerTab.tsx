import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Hammer,
  Loader2,
  Plug,
  Power,
  RefreshCw,
  RotateCw,
  Server,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import { coreApi, waitForServerReboot } from "../../api";
import type { McpServerInfoResponse, ServerLogsResponse, ServerStatusResponse } from "../../types";
import { formatUptime } from "./shared";

export const ServerTab: React.FC = () => {
  const [status, setStatus] = useState<ServerStatusResponse | null>(null);
  const [logs, setLogs] = useState<ServerLogsResponse | null>(null);
  const [mcpInfo, setMcpInfo] = useState<McpServerInfoResponse | null>(null);
  const [mcpMode, setMcpMode] = useState<"http" | "stdio">("http");
  const [mcpCopied, setMcpCopied] = useState(false);
  const [logTab, setLogTab] = useState<"stderr" | "stdout" | "control">("stderr");
  const [loading, setLoading] = useState(true);
  const [confirmStop, setConfirmStop] = useState(false);

  const [phase, setPhase] = useState<"idle" | "restarting" | "rebuilding" | "reconnected" | "stopped" | "error">("idle");
  const [phaseMsg, setPhaseMsg] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const autoClearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autoClearTimerRef.current !== null) {
        window.clearTimeout(autoClearTimerRef.current);
      }
    };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [st, lg, mc] = await Promise.all([
        coreApi.getServerStatus(),
        coreApi.getServerLogs(80),
        coreApi.getMcpInfo().catch(() => null),
      ]);
      setStatus(st);
      setLogs(lg);
      setMcpInfo(mc);
      setPhase((prev) =>
        prev === "stopped" || prev === "error" || prev === "reconnected" ? "idle" : prev
      );
      if (phase === "stopped" || phase === "error" || phase === "reconnected") {
        setPhaseMsg("");
      }
    } catch (err) {
      setPhase("error");
      setPhaseMsg(err instanceof Error ? err.message : "Could not reach MolLab server.");
    } finally {
      setLoading(false);
    }
  }, [phase]);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleServerAction = async (action: "restart" | "rebuild" | "stop") => {
    setConfirmStop(false);
    setElapsedSec(0);
    try {
      const res = await coreApi.triggerServerAction({
        action,
        port: status?.port,
      });
      if (action === "stop") {
        setPhase("stopped");
        setPhaseMsg(
          status?.platform === "Windows"
            ? "MolLab server shutdown initiated. Run .\\manage.ps1 start on the host PC to start it again."
            : "MolLab server shutdown initiated. Restart mollab.service or run ./start.sh on the host to start it again."
        );
        return;
      }

      setPhase(action === "rebuild" ? "rebuilding" : "restarting");
      setPhaseMsg(res.message);
      const maxWait = action === "rebuild" ? 150_000 : 75_000;
      const booted = await waitForServerReboot(res.previous_boot_id, maxWait, setElapsedSec);
      if (autoClearTimerRef.current !== null) {
        window.clearTimeout(autoClearTimerRef.current);
        autoClearTimerRef.current = null;
      }
      if (booted) {
        setPhase("reconnected");
        // Immediately refresh status & logs in-place so the UI reflects the new PID/boot right away
        void Promise.all([coreApi.getServerStatus(), coreApi.getServerLogs(80)])
          .then(([st, lg]) => {
            setStatus(st);
            setLogs(lg);
          })
          .catch(() => {
            // non-fatal
          });

        if (action === "rebuild") {
          setPhaseMsg(`MolLab PID ${booted.pid} is online (boot ${booted.boot_id}) — reloading updated UI...`);
          window.setTimeout(() => {
            window.location.reload();
          }, 700);
        } else {
          setPhaseMsg(`MolLab PID ${booted.pid} is back online (boot ${booted.boot_id}).`);
        }

        autoClearTimerRef.current = window.setTimeout(() => {
          setPhase("idle");
          setPhaseMsg("");
        }, 5000);
      } else {
        setPhase("error");
        const latestLogs = await coreApi.getServerLogs(80).catch(() => null);
        if (latestLogs) {
          setLogs(latestLogs);
          if (latestLogs.control && latestLogs.control.length > 0) {
            setLogTab("control");
          }
        }
        setPhaseMsg("Server did not respond within timeout. Check control log or server logs on host.");
      }
    } catch (err) {
      setPhase("error");
      setPhaseMsg(err instanceof Error ? err.message : `Failed to ${action} MolLab server.`);
    }
  };

  const activeLines =
    logTab === "stderr"
      ? logs?.stderr || []
      : logTab === "control"
      ? logs?.control || []
      : logs?.stdout || [];
  const inTransition = phase === "restarting" || phase === "rebuilding";

  return (
    <div className="space-y-4 text-xs">
      {/* Live State Banner */}
      {phase !== "idle" && (
        <div
          className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
            phase === "reconnected"
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
              : phase === "stopped"
              ? "bg-amber-500/15 border-amber-500/40 text-amber-100"
              : phase === "error"
              ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
              : "bg-cyan-500/15 border-cyan-500/40 text-cyan-100"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {inTransition ? (
              <Loader2 className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
            ) : phase === "reconnected" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : phase === "error" ? (
              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Power className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <div>
              <div className="font-bold">{phaseMsg}</div>
              {inTransition && (
                <div className="text-[11px] opacity-80 tabular-nums">
                  Waiting for new boot ID on port {status?.port ?? (window.location.port || 8003)} · {elapsedSec}s elapsed
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {phase === "stopped" && (
              <button
                type="button"
                onClick={() => void refresh()}
                className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-amber-400"
              >
                Check Connection
              </button>
            )}
            {(phase === "reconnected" || phase === "error") && (
              <button
                type="button"
                aria-label="Dismiss status message"
                onClick={() => {
                  if (autoClearTimerRef.current !== null) {
                    window.clearTimeout(autoClearTimerRef.current);
                    autoClearTimerRef.current = null;
                  }
                  setPhase("idle");
                  setPhaseMsg("");
                }}
                className="p-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Runtime Status & Controls Card */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Server className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">MolLab Server Runtime</h2>
              <p className="text-[11px] text-slate-400">
                {status?.platform === "Windows" ? (
                  <>
                    Manage the FastAPI + Vite LAN server process via <code className="text-slate-300">manage.ps1</code> with zero-self-kill protection.
                  </>
                ) : (
                  <>
                    Inspect the FastAPI + Vite LAN server process (managed via <code className="text-slate-300">systemd mollab.service</code> or <code className="text-slate-300">start.sh</code> on Linux/macOS).
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || inTransition}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {status && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Status</div>
              <div className="mt-0.5 font-bold text-emerald-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Online
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Process PID</div>
              <div className="mt-0.5 font-mono font-bold text-slate-100">{status.pid}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Uptime</div>
              <div className="mt-0.5 font-bold text-slate-100 tabular-nums">
                {formatUptime(status.uptime_sec)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Boot ID</div>
              <div className="mt-0.5 font-mono text-cyan-300">{status.boot_id}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Host &amp; Python</div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {status.platform} · Py {status.python_version}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">LAN Address</div>
              <div className="mt-0.5 font-mono text-emerald-200 truncate" title={status.lan_url}>
                {status.lan_url.replace(/^http:\/\//, "")}
              </div>
            </div>
          </div>
        )}

        {status?.last_control_action && (
          <div className="text-[11px] text-slate-400">
            Last action:{" "}
            <strong className="text-slate-200">{status.last_control_action.action}</strong> (prev PID{" "}
            <code className="text-slate-300">{status.last_control_action.previous_pid}</code>, boot{" "}
            <code className="text-slate-300">{status.last_control_action.previous_boot_id}</code> at{" "}
            {status.last_control_action.requested_at.slice(0, 19).replace("T", " ")} UTC)
          </div>
        )}

        {/* Control Buttons */}
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={inTransition || !status?.supports_restart}
            onClick={() => void handleServerAction("restart")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50 transition"
          >
            <RotateCw className="w-4 h-4" />
            Restart Server
          </button>

          <button
            type="button"
            disabled={inTransition || !status?.supports_restart}
            onClick={() => void handleServerAction("rebuild")}
            title="Runs npm run build in frontend/ and restarts the Python backend"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold disabled:opacity-50 transition"
          >
            <Hammer className="w-4 h-4 text-amber-400" />
            Rebuild UI &amp; Restart
          </button>

          {!confirmStop ? (
            <button
              type="button"
              disabled={inTransition || !status?.supports_restart}
              onClick={() => setConfirmStop(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold disabled:opacity-50 ml-auto transition"
            >
              <Power className="w-4 h-4" />
              Stop Server
            </button>
          ) : (
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => void handleServerAction("stop")}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                Confirm Shut Down
              </button>
              <button
                type="button"
                onClick={() => setConfirmStop(false)}
                className="px-2.5 py-2 rounded-lg bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* MolLab MCP Server Card */}
      <div className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Plug className="w-4 h-4 text-cyan-400 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                MolLab MCP Server (External AI Clients)
              </h3>
              <p className="text-[11px] text-slate-400">
                Expose all {mcpInfo?.tool_count ?? 42} deterministic MolLab tools &amp; live Atlas GPU engines to Claude Desktop, Cursor, or Antigravity over JSON-RPC 2.0.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[10.5px]">
              {(["http", "stdio"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMcpMode(m)}
                  className={`px-2 py-0.5 rounded font-semibold ${
                    mcpMode === m ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {m === "http" ? "HTTP (/mcp)" : "Stdio"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const cfg = mcpInfo
                  ? JSON.stringify(mcpMode === "http" ? mcpInfo.http_client_config : mcpInfo.stdio_client_config, null, 2)
                  : "";
                if (cfg) {
                  void navigator.clipboard.writeText(cfg);
                  setMcpCopied(true);
                  window.setTimeout(() => setMcpCopied(false), 1800);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-semibold"
            >
              <Copy className="w-3 h-3" />
              {mcpCopied ? "Copied" : "Copy Config"}
            </button>
          </div>
        </div>
        {mcpInfo ? (
          <pre className="rounded-lg border border-slate-800 bg-slate-950/90 p-3 text-[11px] font-mono text-cyan-200 overflow-x-auto">
            {JSON.stringify(mcpMode === "http" ? mcpInfo.http_client_config : mcpInfo.stdio_client_config, null, 2)}
          </pre>
        ) : (
          <div className="text-[11px] text-slate-400">
            MCP endpoint is served at <code className="text-slate-200">/mcp</code> on the live MolLab backend.
          </div>
        )}
      </div>

      {/* Server Logs Tail */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-100">MolLab Server Logs</h3>
          </div>

          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setLogTab("stderr")}
              className={`px-2.5 py-1 rounded-md font-medium ${
                logTab === "stderr" ? "bg-slate-800 text-slate-100" : "text-slate-400"
              }`}
            >
              uvicorn / stderr ({logs?.stderr.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setLogTab("stdout")}
              className={`px-2.5 py-1 rounded-md font-medium ${
                logTab === "stdout" ? "bg-slate-800 text-slate-100" : "text-slate-400"
              }`}
            >
              stdout ({logs?.stdout.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setLogTab("control")}
              className={`px-2.5 py-1 rounded-md font-medium ${
                logTab === "control" ? "bg-slate-800 text-cyan-200" : "text-slate-400"
              }`}
            >
              control ({logs?.control?.length ?? 0})
            </button>
          </div>
        </div>

        <pre className="rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-[11px] font-mono text-slate-300 max-h-72 overflow-auto whitespace-pre-wrap break-all leading-relaxed">
          {activeLines.length > 0 ? activeLines.join("\n") : "No log output captured yet."}
        </pre>
      </div>
    </div>
  );
};
