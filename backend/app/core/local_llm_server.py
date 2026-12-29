import csv
import ctypes
from datetime import datetime, timezone
import io
import ipaddress
import json
import os
from pathlib import Path
import shlex
import shutil
import signal
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import requests

from .database import get_connection, get_core_settings
from .llm import DEFAULT_LOCAL_LLM_BASE_URL, _extract_model_meta_list

RUN_DIR = Path(__file__).resolve().parent.parent.parent.parent / ".run"
PID_FILE_NAME = "llama_server.pid"
LOG_FILE_NAME = "llama_server.log"

_SERVER_LOCK = threading.Lock()
_MANAGED_PROC: Optional[subprocess.Popen] = None

_SHELL_DISALLOWED_CHARS = ("\n", "\r", "\x00")


def _pid_file() -> Path:
    return RUN_DIR / PID_FILE_NAME


def _log_file() -> Path:
    return RUN_DIR / LOG_FILE_NAME


def validate_server_host(host: str) -> str:
    cleaned = (host or "").strip()
    if not cleaned:
        raise ValueError("Server host cannot be empty.")
    if any(ch in cleaned for ch in _SHELL_DISALLOWED_CHARS) or any(c.isspace() for c in cleaned):
        raise ValueError("Invalid characters in server host.")

    low = cleaned.lower()
    if low in ("127.0.0.1", "localhost", "0.0.0.0", "::1"):
        return cleaned

    try:
        ip_obj = ipaddress.ip_address(cleaned)
    except ValueError as exc:
        raise ValueError(
            "Server host must be 127.0.0.1, localhost, 0.0.0.0, ::1, or a private LAN IP."
        ) from exc

    if ip_obj.is_link_local or ip_obj.is_multicast:
        raise ValueError("Link-local or multicast addresses are not allowed for server host.")
    if not (ip_obj.is_loopback or ip_obj.is_private or ip_obj.is_unspecified):
        raise ValueError("Public IP addresses are not allowed for local server host.")
    return cleaned


def validate_server_port(port: int) -> int:
    try:
        val = int(port)
    except (TypeError, ValueError) as exc:
        raise ValueError("Server port must be an integer between 1024 and 65535.") from exc
    if val < 1024 or val > 65535:
        raise ValueError("Server port must be between 1024 and 65535.")
    return val


def parse_extra_args(raw: str) -> List[str]:
    text = (raw or "").strip()
    if not text:
        return []
    if any(ch in text for ch in _SHELL_DISALLOWED_CHARS):
        raise ValueError("Extra CLI flags cannot contain newlines or null bytes.")
    tokens = shlex.split(text, posix=(os.name != "nt"))
    cleaned: List[str] = []
    for tok in tokens:
        if os.name == "nt" and len(tok) >= 2 and tok[0] == tok[-1] and tok[0] in ('"', "'"):
            tok = tok[1:-1]
        if tok:
            cleaned.append(tok)
    return cleaned


def resolve_server_command(command: str) -> Optional[str]:
    cleaned = (command or "").strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    if not cleaned:
        return None

    looks_like_path = (
        os.sep in cleaned
        or "/" in cleaned
        or cleaned.startswith(".")
        or (len(cleaned) >= 2 and cleaned[1] == ":")
    )
    cand = Path(cleaned)
    if looks_like_path or cand.is_file():
        return str(cand.resolve()) if cand.is_file() else None
    found = shutil.which(cleaned)
    return found


def _has_flag(tokens: List[str], *flags: str) -> bool:
    flag_set = set(flags)
    for tok in tokens:
        if tok in flag_set:
            return True
        if any(tok.startswith(f"{fl}=") for fl in flag_set):
            return True
    return False


_SCRIPT_EXTENSIONS = frozenset({".sh", ".ps1", ".bat", ".cmd", ".py", ".js", ".rb", ".pl", ".vbs"})


def validate_server_command(command: str) -> str:
    cleaned = (command or "").strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    if not cleaned:
        raise ValueError("Server command cannot be empty.")
    if any(ch in cleaned for ch in _SHELL_DISALLOWED_CHARS):
        raise ValueError("Invalid characters in server command.")
    p = Path(cleaned)
    suffix = p.suffix.lower()
    if suffix in _SCRIPT_EXTENSIONS:
        raise ValueError(
            f"Disallowed script extension '{suffix}' for local LLM server command. "
            "Use the llama-server or ollama executable directly."
        )
    stem = p.stem.lower()
    if not (stem.startswith("llama-server") or stem.startswith("llama_server") or stem == "ollama"):
        raise ValueError(
            f"Disallowed local LLM server executable '{p.name}'. "
            "Only llama-server and ollama binaries are allowed."
        )
    return cleaned


def build_launch_argv(
    command: str,
    model_path: str = "",
    host: str = "127.0.0.1",
    port: int = 8080,
    extra_args: str = "",
) -> Tuple[List[str], str]:
    clean_host = validate_server_host(host)
    clean_port = validate_server_port(port)
    validated_cmd = validate_server_command(command)
    resolved = resolve_server_command(validated_cmd)
    if not resolved:
        raise ValueError(
            f"Server executable not found: '{validated_cmd}'. "
            "Configure the full path or ensure it is on PATH."
        )
    validate_server_command(resolved)

    extra_tokens = parse_extra_args(extra_args)

    argv: List[str] = [resolved]
    if not _has_flag(extra_tokens, "--host", "-h"):
        argv.extend(["--host", clean_host])
    if not _has_flag(extra_tokens, "--port"):
        argv.extend(["--port", str(clean_port)])

    clean_model = (model_path or "").strip()
    if len(clean_model) >= 2 and clean_model[0] == clean_model[-1] and clean_model[0] in ('"', "'"):
        clean_model = clean_model[1:-1].strip()
    if clean_model:
        m_path = Path(clean_model)
        if not m_path.exists():
            raise ValueError(f"Model path does not exist: '{clean_model}'.")
        if not _has_flag(extra_tokens, "-m", "--model", "--models-dir"):
            if m_path.is_dir():
                argv.extend(["--models-dir", str(m_path)])
            else:
                argv.extend(["-m", str(m_path)])

    argv.extend(extra_tokens)
    return argv, resolved


def _is_pid_alive(pid: int) -> bool:
    if not pid or pid <= 0:
        return False
    if os.name == "nt":
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        STILL_ACTIVE = 259
        handle = ctypes.windll.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if not handle:
            return False
        try:
            exit_code = ctypes.c_ulong()
            ok = ctypes.windll.kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code))
            return bool(ok and exit_code.value == STILL_ACTIVE)
        finally:
            ctypes.windll.kernel32.CloseHandle(handle)
    try:
        os.kill(int(pid), 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def _find_port_listener(port: int) -> Optional[Tuple[int, str]]:
    suffix = f":{int(port)}"
    if os.name == "nt":
        try:
            flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            res = subprocess.run(
                ["netstat", "-ano", "-p", "TCP"],
                capture_output=True,
                text=True,
                timeout=5,
                creationflags=flags,
            )
            if res.returncode != 0:
                return None
            found_pid: Optional[int] = None
            for line in res.stdout.splitlines():
                parts = line.split()
                if len(parts) >= 5 and parts[0].upper() == "TCP" and parts[3].upper() == "LISTENING":
                    local_addr = parts[1]
                    if local_addr.endswith(suffix):
                        try:
                            cand_pid = int(parts[4])
                            if cand_pid > 0:
                                found_pid = cand_pid
                                break
                        except ValueError:
                            continue
            if found_pid is None:
                return None
            proc_name = ""
            try:
                tl = subprocess.run(
                    ["tasklist", "/FI", f"PID eq {found_pid}", "/FO", "CSV", "/NH"],
                    capture_output=True,
                    text=True,
                    timeout=5,
                    creationflags=flags,
                )
                if tl.returncode == 0 and tl.stdout.strip():
                    rows = list(csv.reader(io.StringIO(tl.stdout.strip())))
                    if rows and rows[0]:
                        proc_name = rows[0][0].strip()
            except Exception:
                pass
            return found_pid, proc_name
        except Exception:
            return None

    try:
        res = subprocess.run(
            ["lsof", "-nP", f"-iTCP:{int(port)}", "-sTCP:LISTEN"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode != 0:
            return None
        lines = [ln for ln in res.stdout.splitlines() if ln.strip()]
        if len(lines) < 2:
            return None
        parts = lines[1].split()
        if len(parts) >= 2:
            try:
                return int(parts[1]), parts[0]
            except ValueError:
                return None
    except Exception:
        return None
    return None


def _is_llama_process_name(name: str) -> bool:
    stem = Path((name or "").strip()).stem.lower()
    return stem.startswith("llama-server") or stem.startswith("llama_server")


def _terminate_pid_tree(pid: int) -> None:
    if not pid or pid <= 0:
        return
    if os.name == "nt":
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(int(pid))],
            capture_output=True,
            text=True,
            timeout=10,
            creationflags=flags,
        )
        return
    try:
        pgid = os.getpgid(int(pid))
        os.killpg(pgid, signal.SIGTERM)
    except Exception:
        try:
            os.kill(int(pid), signal.SIGTERM)
        except ProcessLookupError:
            return
    deadline = time.monotonic() + 3.0
    while time.monotonic() < deadline:
        if not _is_pid_alive(pid):
            return
        time.sleep(0.15)
    try:
        os.killpg(os.getpgid(int(pid)), signal.SIGKILL)
    except Exception:
        try:
            os.kill(int(pid), signal.SIGKILL)
        except ProcessLookupError:
            pass


def _derive_server_root(host: str, port: int, base_url: str = "") -> str:
    clean_host = (host or "127.0.0.1").strip()
    probe_host = "127.0.0.1" if clean_host in ("0.0.0.0", "::", "::0", "") else clean_host
    fmt_host = f"[{probe_host}]" if ":" in probe_host and not probe_host.startswith("[") else probe_host
    scheme = "http"
    if base_url:
        try:
            parsed = urlparse(base_url)
            if parsed.scheme in ("http", "https"):
                scheme = parsed.scheme
        except Exception:
            pass
    return f"{scheme}://{fmt_host}:{int(port)}"


def _probe_http_health(host: str, port: int, base_url: str = "", api_key: str = "") -> Dict[str, Any]:
    root = _derive_server_root(host, port, base_url=base_url)
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    ready = False
    loading = False
    reachable = False
    loaded_models: List[str] = []

    try:
        h_resp = requests.get(f"{root}/health", headers=headers, timeout=1.5)
        if h_resp.status_code == 200:
            ready = True
            reachable = True
        elif h_resp.status_code == 503 and "loading" in (h_resp.text or "").lower():
            loading = True
            reachable = True
    except requests.RequestException:
        pass

    try:
        m_resp = requests.get(f"{root}/v1/models", headers=headers, timeout=2.0)
        if m_resp.status_code == 200:
            data = m_resp.json() if m_resp.content else {}
            raw_list = data.get("data") or data.get("models") or []
            loaded_models = [m["id"] for m in _extract_model_meta_list(raw_list)]
            reachable = True
            if not loading:
                ready = True
    except (requests.RequestException, ValueError, json.JSONDecodeError):
        pass

    return {
        "reachable": reachable,
        "ready": ready,
        "loading": loading,
        "loaded_models": loaded_models,
    }


def _read_log_tail(max_lines: int = 30) -> List[str]:
    lf = _log_file()
    if not lf.is_file():
        return []
    try:
        with lf.open("r", encoding="utf-8", errors="replace") as fh:
            lines = [ln.rstrip("\r\n") for ln in fh.readlines()]
        return lines[-max_lines:]
    except Exception:
        return []


def _read_pid_state() -> Optional[Dict[str, Any]]:
    pf = _pid_file()
    if not pf.is_file():
        return None
    try:
        data = json.loads(pf.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("pid"):
            return data
    except Exception:
        pass
    return None


def _write_pid_state(state: Dict[str, Any]) -> None:
    RUN_DIR.mkdir(parents=True, exist_ok=True)
    _pid_file().write_text(json.dumps(state, indent=2), encoding="utf-8")


def _remove_pid_state() -> None:
    try:
        pf = _pid_file()
        if pf.exists():
            pf.unlink()
    except Exception:
        pass


def _load_server_cfg(overrides: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    conn = get_connection()
    try:
        cfg = dict(get_core_settings(conn))
    finally:
        conn.close()
    if overrides:
        for k, v in overrides.items():
            if v is not None:
                cfg[k] = v

    raw_host = str(cfg.get("local_llm_server_host") or "127.0.0.1").strip() or "127.0.0.1"
    raw_port = cfg.get("local_llm_server_port", 8080)
    try:
        port_int = int(raw_port)
    except (TypeError, ValueError):
        port_int = 8080
    base_url = str(cfg.get("local_llm_base_url") or DEFAULT_LOCAL_LLM_BASE_URL).strip() or DEFAULT_LOCAL_LLM_BASE_URL
    command = str(cfg.get("local_llm_server_command") or "llama-server").strip() or "llama-server"
    model_path = str(cfg.get("local_llm_server_model_path") or "").strip()
    extra_args = str(cfg.get("local_llm_server_extra_args") or "").strip()
    api_key = str(cfg.get("local_llm_api_key") or "").strip()
    return {
        "command": command,
        "model_path": model_path,
        "host": raw_host,
        "port": port_int,
        "extra_args": extra_args,
        "base_url": base_url,
        "api_key": api_key,
    }


def _collect_status(
    scfg: Dict[str, Any],
    *,
    message: str = "",
    error: str = "",
) -> Dict[str, Any]:
    global _MANAGED_PROC

    command = scfg["command"]
    command_resolved = resolve_server_command(command) or ""
    command_found = bool(command_resolved)
    host = scfg["host"]
    port = scfg["port"]
    base_url = scfg["base_url"]

    pid_state = _read_pid_state()
    managed_pid: Optional[int] = None
    started_at: Optional[float] = None
    if pid_state:
        try:
            cand_pid = int(pid_state["pid"])
            if _is_pid_alive(cand_pid):
                managed_pid = cand_pid
                if isinstance(pid_state.get("started_at"), (int, float)):
                    started_at = float(pid_state["started_at"])
            else:
                _remove_pid_state()
                _MANAGED_PROC = None
        except (TypeError, ValueError):
            _remove_pid_state()
            _MANAGED_PROC = None
    elif _MANAGED_PROC is not None:
        if _MANAGED_PROC.poll() is None:
            managed_pid = _MANAGED_PROC.pid
        else:
            _MANAGED_PROC = None

    health = _probe_http_health(host, port, base_url=base_url, api_key=scfg.get("api_key", ""))
    listener = _find_port_listener(port) if managed_pid is None else None
    ext_pid: Optional[int] = listener[0] if listener else None
    ext_name: str = listener[1] if listener else ""

    managed = managed_pid is not None
    if managed:
        pid = managed_pid
        process_name = Path(command_resolved or command).name
        stoppable = True
        if health["ready"]:
            status = "running"
            running = True
        else:
            status = "starting"
            running = True
    elif health["reachable"] or listener is not None:
        pid = ext_pid
        process_name = ext_name
        if health["loading"] and not health["ready"]:
            status = "starting"
            running = True
        else:
            status = "external"
            running = True
        stoppable = bool(ext_pid and _is_llama_process_name(ext_name))
    else:
        pid = None
        process_name = ""
        status = "stopped"
        running = False
        stoppable = False

    uptime_seconds = round(max(0.0, time.time() - started_at), 1) if (managed and started_at) else None

    if not message:
        if status == "running":
            message = f"Managed llama-server running on {host}:{port} (PID {pid})."
        elif status == "starting":
            message = f"Local server starting on {host}:{port} (weights loading...)."
        elif status == "external":
            who = f"{process_name} (PID {pid})" if process_name and pid else f"PID {pid}" if pid else "external server"
            message = f"Detected external server ({who}) responding on port {port}."
        else:
            message = f"Local llama-server is stopped (port {port})."

    return {
        "status": status,
        "running": running,
        "managed": managed,
        "stoppable": stoppable,
        "pid": pid,
        "process_name": process_name,
        "base_url": base_url,
        "host": host,
        "port": port,
        "command": command,
        "command_resolved": command_resolved,
        "command_found": command_found,
        "model_path": scfg["model_path"],
        "extra_args": scfg["extra_args"],
        "reachable": bool(health["reachable"]),
        "loaded_models": list(health["loaded_models"]),
        "uptime_seconds": uptime_seconds,
        "log_tail": _read_log_tail(30),
        "message": message,
        "error": error,
    }


def get_local_llm_server_status(cfg: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    scfg = _load_server_cfg(cfg)
    return _collect_status(scfg)


def start_local_llm_server(
    overrides: Optional[Dict[str, Any]] = None,
    wait_ready_sec: float = 8.0,
) -> Dict[str, Any]:
    global _MANAGED_PROC

    with _SERVER_LOCK:
        scfg = _load_server_cfg(overrides)
        current = _collect_status(scfg)
        if current["status"] in ("running", "starting"):
            return current
        if current["status"] == "external":
            current["message"] = (
                f"Port {scfg['port']} is already active ({current['process_name'] or 'external server'})."
            )
            return current

        argv, resolved = build_launch_argv(
            command=scfg["command"],
            model_path=scfg["model_path"],
            host=scfg["host"],
            port=scfg["port"],
            extra_args=scfg["extra_args"],
        )

        RUN_DIR.mkdir(parents=True, exist_ok=True)
        lf = _log_file()
        ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        log_fp = lf.open("w", encoding="utf-8", errors="replace")
        try:
            log_fp.write(f"[{ts}] Starting local LLM server: {' '.join(argv)}\n")
            log_fp.flush()

            popen_kwargs: Dict[str, Any] = {
                "stdout": log_fp,
                "stderr": subprocess.STDOUT,
                "stdin": subprocess.DEVNULL,
                "cwd": str(Path(resolved).parent) if Path(resolved).is_file() else None,
            }
            if os.name == "nt":
                popen_kwargs["creationflags"] = (
                    getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
                    | getattr(subprocess, "CREATE_NO_WINDOW", 0)
                )
            else:
                popen_kwargs["start_new_session"] = True

            proc = subprocess.Popen(argv, **popen_kwargs)
            _MANAGED_PROC = proc
        finally:
            try:
                log_fp.close()
            except Exception:
                pass

        _write_pid_state(
            {
                "pid": proc.pid,
                "started_at": time.time(),
                "host": scfg["host"],
                "port": scfg["port"],
                "command": scfg["command"],
            }
        )

        deadline = time.monotonic() + max(0.0, float(wait_ready_sec))
        while time.monotonic() < deadline:
            exit_code = proc.poll()
            if exit_code is not None:
                _remove_pid_state()
                _MANAGED_PROC = None
                tail = _read_log_tail(30)
                last_line = next((ln for ln in reversed(tail) if ln.strip()), "")
                err_msg = f"Server exited immediately with code {exit_code}."
                if last_line:
                    err_msg = f"{err_msg} Last log: {last_line}"
                return _collect_status(scfg, message="Server failed to stay running.", error=err_msg)

            health = _probe_http_health(
                scfg["host"],
                scfg["port"],
                base_url=scfg["base_url"],
                api_key=scfg.get("api_key", ""),
            )
            if health["ready"]:
                return _collect_status(
                    scfg,
                    message=f"Started llama-server (PID {proc.pid}) and verified /health readiness on :{scfg['port']}.",
                )
            time.sleep(0.4)

        exit_code = proc.poll()
        if exit_code is not None:
            _remove_pid_state()
            _MANAGED_PROC = None
            tail = _read_log_tail(30)
            last_line = next((ln for ln in reversed(tail) if ln.strip()), "")
            err_msg = f"Server exited with code {exit_code}."
            if last_line:
                err_msg = f"{err_msg} Last log: {last_line}"
            return _collect_status(scfg, message="Server failed to start.", error=err_msg)

        return _collect_status(
            scfg,
            message=f"Server started (PID {proc.pid}); model weights are still loading.",
        )


def stop_local_llm_server(allow_stop_external: bool = True) -> Dict[str, Any]:
    global _MANAGED_PROC

    with _SERVER_LOCK:
        scfg = _load_server_cfg()
        pid_state = _read_pid_state()
        target_pid: Optional[int] = None
        if pid_state:
            try:
                cand = int(pid_state["pid"])
                if _is_pid_alive(cand):
                    target_pid = cand
            except (TypeError, ValueError):
                pass
        if target_pid is None and _MANAGED_PROC is not None and _MANAGED_PROC.poll() is None:
            target_pid = _MANAGED_PROC.pid

        if target_pid is not None:
            _terminate_pid_tree(target_pid)
            deadline = time.monotonic() + 3.0
            while time.monotonic() < deadline and _is_pid_alive(target_pid):
                time.sleep(0.15)
            _MANAGED_PROC = None
            _remove_pid_state()
            return _collect_status(scfg, message=f"Stopped managed llama-server (PID {target_pid}).")

        _remove_pid_state()
        _MANAGED_PROC = None

        if allow_stop_external:
            listener = _find_port_listener(scfg["port"])
            if listener is not None:
                ext_pid, ext_name = listener
                if _is_llama_process_name(ext_name):
                    _terminate_pid_tree(ext_pid)
                    deadline = time.monotonic() + 3.0
                    while time.monotonic() < deadline and _is_pid_alive(ext_pid):
                        time.sleep(0.15)
                    return _collect_status(
                        scfg,
                        message=f"Stopped external {ext_name} (PID {ext_pid}) on port {scfg['port']}.",
                    )
                return _collect_status(
                    scfg,
                    error=(
                        f"Refused to stop port {scfg['port']} owner '{ext_name or 'unknown'}' (PID {ext_pid}) "
                        "because it is not a llama-server process."
                    ),
                )

        return _collect_status(scfg, message=f"Local llama-server is already stopped (port {scfg['port']}).")


def restart_local_llm_server(
    overrides: Optional[Dict[str, Any]] = None,
    wait_ready_sec: float = 8.0,
) -> Dict[str, Any]:
    stop_res = stop_local_llm_server(allow_stop_external=True)
    if stop_res.get("error"):
        return stop_res
    return start_local_llm_server(overrides=overrides, wait_ready_sec=wait_ready_sec)
