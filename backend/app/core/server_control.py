"""In-app MolLab server runtime status, detached restart/rebuild/stop, and log tailing."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import shutil
import socket
import subprocess
import time
from typing import Any, Dict, List, Optional
import uuid

BOOT_ID = uuid.uuid4().hex[:12]
STARTED_AT = datetime.now(timezone.utc)
STARTED_MONO = time.monotonic()

REPO_ROOT = Path(__file__).resolve().parent.parent.parent.parent
RUN_DIR = REPO_ROOT / ".run"
MANAGE_PS1 = REPO_ROOT / "manage.ps1"

VALID_SERVER_ACTIONS = ("restart", "rebuild", "stop")


def get_health_payload() -> Dict[str, Any]:
    """Return lightweight server health & boot identity for live reconnect detection."""
    return {
        "status": "ok",
        "app": "mollab",
        "pid": os.getpid(),
        "boot_id": BOOT_ID,
        "started_at": STARTED_AT.isoformat(),
        "uptime_sec": round(max(0.0, time.monotonic() - STARTED_MONO), 1),
    }


def _detect_lan_ip() -> str:
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect(("192.0.2.1", 80))
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return str(ip)
        finally:
            sock.close()
    except Exception:
        pass
    return "127.0.0.1"


def _read_last_control_action() -> Optional[Dict[str, Any]]:
    meta_file = RUN_DIR / "last_control_action.json"
    if not meta_file.exists():
        return None
    try:
        data = json.loads(meta_file.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _write_last_control_action(payload: Dict[str, Any]) -> None:
    try:
        RUN_DIR.mkdir(parents=True, exist_ok=True)
        (RUN_DIR / "last_control_action.json").write_text(
            json.dumps(payload, indent=2),
            encoding="utf-8",
        )
    except Exception:
        pass


def _default_port() -> int:
    for env_key in ("MOLLAB_PORT", "PORT"):
        raw = (os.getenv(env_key) or "").strip()
        if raw.isdigit():
            val = int(raw)
            if 1024 <= val <= 65535:
                return val
    return 8090


def get_server_status(port: Optional[int] = None) -> Dict[str, Any]:
    """Return live MolLab process, LAN URL, and restart capability status."""
    lan_ip = _detect_lan_ip()
    eff_port = int(port) if port else _default_port()
    manage_ok = MANAGE_PS1.exists()
    return {
        "status": "ok",
        "app": "mollab",
        "pid": os.getpid(),
        "boot_id": BOOT_ID,
        "started_at": STARTED_AT.isoformat(),
        "uptime_sec": round(max(0.0, time.monotonic() - STARTED_MONO), 1),
        "port": eff_port,
        "lan_url": f"http://{lan_ip}:{eff_port}",
        "python_version": platform.python_version(),
        "platform": platform.system(),
        "manage_script_available": manage_ok,
        "supports_restart": bool(os.name == "nt" and manage_ok),
        "last_control_action": _read_last_control_action(),
    }


def _tail_lines(path: Path, limit: int) -> List[str]:
    if not path.exists():
        return []
    try:
        raw = path.read_text(encoding="utf-8", errors="replace").splitlines()
        return raw[-limit:]
    except Exception:
        return []


def read_server_logs(tail_lines: int = 80) -> Dict[str, Any]:
    """Read tail lines of .run/server.log, .run/server.err.log, and .run/control_action.log."""
    n = min(max(10, int(tail_lines)), 300)
    out_path = RUN_DIR / "server.log"
    err_path = RUN_DIR / "server.err.log"
    ctrl_path = RUN_DIR / "control_action.log"
    stderr_lines = _tail_lines(err_path, n)
    stderr_path_str = str(err_path)
    if os.name != "nt" and not err_path.exists() and shutil.which("journalctl"):
        try:
            proc = subprocess.run(
                ["journalctl", "-u", "mollab.service", "-n", str(n), "--no-pager"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=5,
            )
            if proc.returncode == 0 and proc.stdout and proc.stdout.strip():
                stderr_lines = proc.stdout.splitlines()[-n:]
                stderr_path_str = "journalctl -u mollab.service"
        except Exception:
            pass
    return {
        "stdout": _tail_lines(out_path, n),
        "stderr": stderr_lines,
        "control": _tail_lines(ctrl_path, n),
        "stdout_path": str(out_path),
        "stderr_path": stderr_path_str,
        "control_path": str(ctrl_path),
    }


def _spawn_manage_action(action: str, port: int) -> None:
    if os.name != "nt":
        raise RuntimeError("In-app manage.ps1 server control is currently supported on Windows hosts.")
    if not MANAGE_PS1.exists():
        raise RuntimeError(f"Server manager script not found at {MANAGE_PS1}")

    RUN_DIR.mkdir(parents=True, exist_ok=True)
    control_log = RUN_DIR / "control_action.log"
    caller_pid = os.getpid()
    try:
        control_log.write_text(
            f"[{datetime.now(timezone.utc).isoformat()}] Launching manage.ps1 -Action {action} -Port {int(port)} -CallerPid {caller_pid}\n",
            encoding="utf-8",
        )
    except Exception:
        pass

    ps_script = (
        f"Start-Sleep -Milliseconds 600; "
        f"& '{str(MANAGE_PS1)}' -Action {action} -Port {int(port)} -CallerPid {caller_pid} "
        f"*> '{str(control_log)}'"
    )
    cmd = [
        "powershell",
        "-NoProfile",
        "-NonInteractive",
        "-InputFormat",
        "None",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        ps_script,
    ]
    # Note: Windows PowerShell 5.1 exits immediately with no output when spawned with
    # DETACHED_PROCESS from a console-less hidden parent; CREATE_NO_WINDOW preserves
    # reliable execution and full child autonomy.
    creationflags = (
        getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        | getattr(subprocess, "CREATE_NO_WINDOW", 0)
    )
    subprocess.Popen(
        cmd,
        cwd=str(REPO_ROOT),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
        creationflags=creationflags,
    )


def trigger_server_action(
    action: str,
    *,
    port: Optional[int] = None,
) -> Dict[str, Any]:
    """Validate and schedule a detached restart, rebuild+restart, or stop via manage.ps1."""
    clean = (action or "").strip().lower()
    if clean not in VALID_SERVER_ACTIONS:
        raise ValueError("Invalid server action. Expected 'restart', 'rebuild', or 'stop'.")
    eff_port = int(port) if port else _default_port()
    if eff_port < 1024 or eff_port > 65535:
        raise ValueError("Invalid server port (must be between 1024 and 65535).")

    _write_last_control_action(
        {
            "action": clean,
            "port": eff_port,
            "requested_at": datetime.now(timezone.utc).isoformat(),
            "previous_pid": os.getpid(),
            "previous_boot_id": BOOT_ID,
        }
    )
    _spawn_manage_action(clean, eff_port)

    labels = {
        "restart": "Server restart initiated — reconnecting automatically...",
        "rebuild": "Frontend rebuild & server restart initiated — waiting for bundle & boot...",
        "stop": "Server shutdown initiated.",
    }
    return {
        "ok": True,
        "action": clean,
        "port": eff_port,
        "previous_boot_id": BOOT_ID,
        "previous_pid": os.getpid(),
        "message": labels[clean],
    }
