import json
import os
from pathlib import Path
import re
import signal
import sqlite3
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional
from urllib.parse import quote, urlparse

from rdkit import Chem, DataStructs
from rdkit.Chem import Crippen, Descriptors
import requests

from ...core.llm import validate_local_llm_base_url
from .alerts import evaluate_structural_alerts
from .chem import compute_full_rdkit_profile, compute_morgan_and_maccs, render_svg, standardize_smiles
from .db import load_cache, save_cache

DEFAULT_OECD_WEBAPI_URL = "http://127.0.0.1:16384"
DEFAULT_OECD_WEBAPI_PORT = 16384

# C:\mollab\backend\app\apps\mollab\oecd_toolbox.py -> parents[4] is C:\mollab
_REPO_ROOT = Path(__file__).resolve().parents[4]
_RUN_DIR = _REPO_ROOT / ".run"
_PID_FILE = _RUN_DIR / "oecd_webapi.pid"
_LOG_FILE = _RUN_DIR / "oecd_webapi.log"

_PROC_LOCK = threading.Lock()
_MANAGED_PROC: Optional[subprocess.Popen] = None
_META_CACHE: Dict[str, Any] = {"ts": 0.0, "base_url": "", "data": None}
_QSAR_CACHE: Dict[str, Any] = {"ts": 0.0, "base_url": "", "query": "", "data": None}

_NO_ALERT_RE = re.compile(
    r"^(no\s+alert|not\s+categorized|not\s+applicable|not\s+possible|no\s+relevant|"
    r"unknown|no\s+binding|out\s+of\s+domain|none|no\s+classification|"
    r"no\s+match|cannot\s+be\s+classified|no\s+data)",
    re.IGNORECASE,
)


def _resolve_base_url(base_url: Optional[str] = None) -> str:
    raw = (base_url or os.getenv("MOLLAB_OECD_TOOLBOX_URL") or DEFAULT_OECD_WEBAPI_URL).strip()
    return validate_local_llm_base_url(raw)


def find_oecd_webapi_binary() -> Optional[Path]:
    env_bin = (os.getenv("MOLLAB_OECD_TOOLBOX_BIN") or "").strip()
    if env_bin:
        p = Path(env_bin)
        if p.is_file():
            return p

    roots = [
        _REPO_ROOT / "oecdtool",
        Path("C:/Program Files/QSAR Toolbox"),
        Path("C:/Program Files (x86)/QSAR Toolbox"),
    ]
    for root in roots:
        if not root.exists():
            continue
        for cand in sorted(root.glob("**/LMC.Toolbox.WebAPI.exe")):
            if cand.is_file():
                return cand
    return None


def _read_pid_file() -> Optional[int]:
    try:
        if _PID_FILE.exists():
            val = int(_PID_FILE.read_text(encoding="utf-8").strip())
            return val if val > 0 else None
    except Exception:
        pass
    return None


def _is_pid_running(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        if os.name == "nt":
            res = subprocess.run(
                ["tasklist", "/FI", f"PID eq {pid}", "/NH"],
                capture_output=True,
                text=True,
                timeout=3,
            )
            return str(pid) in (res.stdout or "")
        os.kill(pid, 0)
        return True
    except Exception:
        return False


def _http_get_json(url: str, *, params: Optional[Dict[str, Any]] = None, timeout: float = 15.0) -> Any:
    resp = requests.get(url, params=params, timeout=timeout)
    resp.raise_for_status()
    txt = (resp.text or "").strip()
    if not txt:
        return None
    return resp.json()


def _http_get_text(url: str, *, timeout: float = 5.0) -> str:
    resp = requests.get(url, timeout=timeout)
    resp.raise_for_status()
    return (resp.text or "").strip().strip('"')


def _get_field(obj: Any, *keys: str, default: Any = None) -> Any:
    if not isinstance(obj, dict):
        return default
    for k in keys:
        if k in obj and obj[k] is not None:
            return obj[k]
    lower_map = {str(k).lower(): v for k, v in obj.items()}
    for k in keys:
        val = lower_map.get(k.lower())
        if val is not None:
            return val
    return default


def _fetch_catalog_metadata(base_url: str, force: bool = False) -> Dict[str, Any]:
    now = time.time()
    if (
        not force
        and _META_CACHE["data"] is not None
        and _META_CACHE["base_url"] == base_url
        and (now - float(_META_CACHE["ts"])) < 300.0
    ):
        return _META_CACHE["data"]

    profilers_raw = _http_get_json(f"{base_url}/api/v6/profiling", timeout=15.0) or []
    simulators_raw = _http_get_json(f"{base_url}/api/v6/metabolism", timeout=15.0) or []
    workflows_raw = _http_get_json(f"{base_url}/api/v6/workflows", timeout=15.0) or []
    calculators_raw = _http_get_json(f"{base_url}/api/v6/calculation", timeout=15.0) or []
    try:
        dbs_raw = _http_get_json(f"{base_url}/api/v6/search/databases", timeout=15.0) or []
    except Exception:
        dbs_raw = []

    profilers_list: List[Dict[str, str]] = []
    if isinstance(profilers_raw, list):
        for p in profilers_raw:
            guid = str(_get_field(p, "Guid", "guid", default="") or "")
            cap = str(_get_field(p, "Caption", "caption", "Name", default="") or "")
            ptype = str(_get_field(p, "Type", "type", default="") or "")
            if guid:
                profilers_list.append({"guid": guid, "caption": cap, "extra": ptype})

    databases_list: List[Dict[str, str]] = []
    if isinstance(dbs_raw, list):
        for db_item in dbs_raw:
            guid = str(_get_field(db_item, "Guid", "guid", default="") or "")
            cap = str(_get_field(db_item, "Caption", "caption", "Name", default="") or "")
            if guid:
                databases_list.append({"guid": guid, "caption": cap, "extra": ""})

    simulators: List[Dict[str, Any]] = []
    if isinstance(simulators_raw, list):
        for s in simulators_raw:
            guid = str(_get_field(s, "Guid", "guid", default="") or "")
            cap = str(_get_field(s, "Caption", "caption", "Name", default="") or "")
            if guid:
                simulators.append(
                    {
                        "guid": guid,
                        "caption": cap,
                        "is_observed": bool(_get_field(s, "IsObserved", "isObserved", default=False)),
                        "product_name": str(_get_field(s, "ProductName", "productName", default="metabolite") or "metabolite"),
                    }
                )

    workflows: List[Dict[str, Any]] = []
    if isinstance(workflows_raw, list):
        for w in workflows_raw:
            guid = str(_get_field(w, "Guid", "guid", default="") or "")
            cap = str(_get_field(w, "Caption", "caption", "Name", default="") or "")
            if guid:
                workflows.append(
                    {
                        "guid": guid,
                        "caption": cap,
                        "endpoint": _get_field(w, "Endpoint", "endpoint"),
                        "rigid_path": _get_field(w, "RigidPath", "rigidPath"),
                    }
                )

    calc_map: Dict[str, Dict[str, str]] = {}
    if isinstance(calculators_raw, list):
        for c in calculators_raw:
            guid = str(_get_field(c, "Guid", "guid", default="") or "")
            if guid:
                calc_map[guid.lower()] = {
                    "caption": str(_get_field(c, "Caption", "caption", default=guid) or guid),
                    "units": str(_get_field(c, "Units", "units", default="") or ""),
                }

    data = {
        "profiler_count": len(profilers_list),
        "simulator_count": len(simulators),
        "workflow_count": len(workflows),
        "calculator_count": len(calculators_raw) if isinstance(calculators_raw, list) else 0,
        "simulators": simulators,
        "workflows": workflows,
        "profilers": profilers_list,
        "databases": databases_list,
        "calc_map": calc_map,
    }
    _META_CACHE.update({"ts": now, "base_url": base_url, "data": data})
    return data


def get_oecd_toolbox_status(base_url: Optional[str] = None) -> Dict[str, Any]:
    url = _resolve_base_url(base_url)
    bin_path = find_oecd_webapi_binary()
    pid = None
    with _PROC_LOCK:
        if _MANAGED_PROC is not None and _MANAGED_PROC.poll() is None:
            pid = _MANAGED_PROC.pid
        else:
            file_pid = _read_pid_file()
            if file_pid and _is_pid_running(file_pid):
                pid = file_pid

    reachable = False
    tb_ver = ""
    api_ver = ""
    err_msg = ""
    meta: Dict[str, Any] = {
        "profiler_count": 0,
        "simulator_count": 0,
        "workflow_count": 0,
        "calculator_count": 0,
        "simulators": [],
        "workflows": [],
    }

    try:
        tb_ver = _http_get_text(f"{url}/api/v6/about/toolbox/version", timeout=2.5)
        try:
            api_ver = _http_get_text(f"{url}/api/v6/about/webapi/version", timeout=2.5)
        except Exception:
            api_ver = "6"
        reachable = True
        try:
            meta = _fetch_catalog_metadata(url)
        except Exception as exc:
            err_msg = f"Version OK but catalog fetch failed: {exc}"
    except Exception as exc:
        err_msg = str(exc)

    if reachable:
        msg = f"Connected to OECD QSAR Toolbox {tb_ver or '4.9'} (WebAPI v{api_ver or '6'})."
    elif bin_path is not None:
        msg = "Installed locally (WebAPI stopped). Start on demand to run live OECD profiling."
    else:
        msg = "OECD QSAR Toolbox WebAPI not detected locally. Using built-in open OECD fallback."

    return {
        "installed": bin_path is not None,
        "binary_path": str(bin_path) if bin_path else "",
        "base_url": url,
        "reachable": reachable,
        "managed_running": pid is not None,
        "pid": pid,
        "toolbox_version": tb_ver,
        "webapi_version": api_ver,
        "profiler_count": meta["profiler_count"],
        "simulator_count": meta["simulator_count"],
        "workflow_count": meta["workflow_count"],
        "calculator_count": meta["calculator_count"],
        "simulators": meta["simulators"],
        "workflows": meta["workflows"],
        "profilers": meta.get("profilers", []),
        "databases": meta.get("databases", []),
        "message": msg,
        "error": "" if reachable else err_msg,
    }


def start_oecd_webapi(port: int = DEFAULT_OECD_WEBAPI_PORT) -> Dict[str, Any]:
    global _MANAGED_PROC
    if port < 1024 or port > 65535:
        raise ValueError("WebAPI port must be between 1024 and 65535.")

    url = f"http://127.0.0.1:{port}"
    cur = get_oecd_toolbox_status(url)
    if cur["reachable"]:
        return cur

    bin_path = find_oecd_webapi_binary()
    if bin_path is None:
        raise ValueError(
            "LMC.Toolbox.WebAPI.exe was not found. Install OECD QSAR Toolbox 4.9 under C:\\mollab\\oecdtool or Program Files."
        )

    _RUN_DIR.mkdir(parents=True, exist_ok=True)
    with _PROC_LOCK:
        log_fp = open(_LOG_FILE, "w", encoding="utf-8", errors="replace")
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
        proc = subprocess.Popen(
            [str(bin_path), f"--urls={url}"],
            cwd=str(bin_path.parent),
            stdout=log_fp,
            stderr=subprocess.STDOUT,
            creationflags=creationflags,
        )
        _MANAGED_PROC = proc
        _PID_FILE.write_text(str(proc.pid), encoding="utf-8")

    deadline = time.time() + 20.0
    while time.time() < deadline:
        if proc.poll() is not None:
            tail = ""
            try:
                tail = _LOG_FILE.read_text(encoding="utf-8", errors="replace")[-600:]
            except Exception:
                pass
            raise ValueError(
                f"OECD WebAPI exited early (code {proc.returncode}). Ensure QSAR Toolbox database/server is running. {tail}".strip()
            )
        try:
            _http_get_text(f"{url}/api/v6/about/toolbox/version", timeout=2.0)
            return get_oecd_toolbox_status(url)
        except Exception:
            time.sleep(1.0)

    return get_oecd_toolbox_status(url)


def stop_oecd_webapi() -> Dict[str, Any]:
    global _MANAGED_PROC
    with _PROC_LOCK:
        pids: List[int] = []
        if _MANAGED_PROC is not None and _MANAGED_PROC.poll() is None:
            pids.append(_MANAGED_PROC.pid)
        file_pid = _read_pid_file()
        if file_pid and file_pid not in pids:
            pids.append(file_pid)

        for pid in pids:
            try:
                if os.name == "nt":
                    subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, timeout=5)
                else:
                    os.kill(pid, signal.SIGTERM)
            except Exception:
                pass
        _MANAGED_PROC = None
        try:
            if _PID_FILE.exists():
                _PID_FILE.unlink()
        except Exception:
            pass

    _META_CACHE.update({"ts": 0.0, "data": None})
    return get_oecd_toolbox_status()


def compute_open_oecd_fallback(profile: Dict[str, Any]) -> Dict[str, Any]:
    """Zero-install deterministic OECD-aligned Cramer TTC + Verhaar Aquatic MoA classification."""
    canon = str(profile.get("canonical_smiles") or "")
    mol = Chem.MolFromSmiles(canon) if canon else None
    desc = profile.get("descriptors") or {}
    alerts = profile.get("alerts") or []
    ion = profile.get("ionization") or {}

    rationale: List[str] = []
    ich_high = any(a.get("catalog") == "ICH M7" and a.get("severity") == "high" for a in alerts)
    agro_or_specific = any(
        any(tok in str(a.get("catalog") or "").lower() for tok in ("agro", "ecotox"))
        or any(
            tok in str(a.get("description") or "").lower()
            for tok in ("organophosphate", "neonicotinoid", "pyrethroid", "strobilurin", "carbamate", "triazole")
        )
        for a in alerts
    )
    reactive_alert = any(
        any(tok in str(a.get("catalog") or "").lower() for tok in ("ich m7", "reactive", "brenk"))
        for a in alerts
    )

    atom_symbols = {a.GetSymbol() for a in mol.GetAtoms()} if mol is not None else set()
    hetero_n = int(desc.get("heteroatoms") or 0)
    rings = int(desc.get("aromatic_rings") or 0) + int(desc.get("aliphatic_rings") or 0)
    has_halogens_sp = bool(atom_symbols & {"F", "Cl", "Br", "I", "P", "S"})

    if ich_high:
        cramer_class = "Class III (Genotoxic Alert)"
        ttc = 0.0025
        rationale.append("ICH M7 structural alert triggers cohort-level genotoxic TTC (0.0025 ug/kg bw/day).")
    elif has_halogens_sp or hetero_n >= 4 or rings >= 2 or "N" in atom_symbols:
        cramer_class = "Class III (High Toxicity)"
        ttc = 1.5
        rationale.append("Heteroatoms/halogens/polycyclic motifs map to Cramer Class III (TTC 1.5 ug/kg bw/day).")
    elif rings == 1 or int(desc.get("hbd") or 0) >= 2:
        cramer_class = "Class II (Intermediate)"
        ttc = 9.0
        rationale.append("Monocyclic or moderately functionalized C/H/O scaffold maps to Cramer Class II (9.0 ug/kg bw/day).")
    else:
        cramer_class = "Class I (Low Toxicity)"
        ttc = 30.0
        rationale.append("Simple aliphatic C/H/O structure without reactive alerts maps to Cramer Class I (30 ug/kg bw/day).")

    ion_type = str(ion.get("ionization_type") or "neutral").lower()
    hbd = int(desc.get("hbd") or 0)
    has_phenol_or_aniline = False
    if mol is not None:
        phenol_pat = Chem.MolFromSmarts("[OX2H]c")
        aniline_pat = Chem.MolFromSmarts("[NX3H2,NX3H1]c")
        has_phenol_or_aniline = bool(
            (phenol_pat and mol.HasSubstructMatch(phenol_pat))
            or (aniline_pat and mol.HasSubstructMatch(aniline_pat))
        )

    if agro_or_specific:
        verhaar = "Class 4 (Specific Acting)"
        rationale.append("Specific receptor/enzyme pharmacophore detected -> Modified Verhaar Class 4.")
    elif reactive_alert:
        verhaar = "Class 3 (Unspecific Reactivity)"
        rationale.append("Electrophilic or metabolic reactive alert -> Modified Verhaar Class 3.")
    elif has_phenol_or_aniline or ion_type in {"acid", "base"} or hbd >= 2:
        verhaar = "Class 2 (Polar Narcosis)"
        rationale.append("Polar/ionizable H-bond donor functionality -> Modified Verhaar Class 2.")
    elif rings <= 2 and hetero_n <= 2 and not has_halogens_sp:
        verhaar = "Class 1 (Baseline Narcosis)"
        rationale.append("Neutral inert/non-polar chemistry -> Modified Verhaar Class 1 baseline narcosis.")
    else:
        verhaar = "Class 5 (Not Possible to Classify)"
        rationale.append("Complex halogenated/heteroatom substitution -> Verhaar Class 5 (run Toolbox WebAPI for full QSAR rules).")

    return {
        "cramer_class": cramer_class,
        "ttc_ug_kg_day": ttc,
        "verhaar_class": verhaar,
        "rationale": rationale,
    }


def _classify_profiler_domain(name: str) -> str:
    low = (name or "").lower()
    if any(k in low for k in ("dna", "mutag", "ames", "micronucleus", "chromosom", "carcino", "genotox")):
        return "genotox_carc"
    if any(k in low for k in ("aquatic", "verhaar", "ecosar", "biodeg", "biowin", "persist", "bioaccum", "ecotox", "koc")):
        return "ecotox_aquatic"
    if any(k in low for k in ("cramer", "hess", "repeated dose", "oral", "irritation", "corros", "eye", "respiratory")):
        return "cramer_ttc"
    if any(k in low for k in ("protein", "sensiti", "keratin", "michael", "epoxid", "electrophil", "reactive", "cysteine", "lysine")):
        return "reactivity_sens"
    if any(k in low for k in ("estrogen", "androgen", "endocrine", "dart", "reprod", "develop", "rtg", "thyroid")):
        return "endocrine_dart"
    return "other"


def _is_category_alert(categories: List[str]) -> bool:
    for cat in categories:
        clean = (cat or "").strip()
        if clean and not _NO_ALERT_RE.match(clean):
            return True
    return False


def _pick_best_search_hit(search_res: Any) -> Dict[str, Any]:
    if isinstance(search_res, dict):
        return search_res
    if isinstance(search_res, list) and search_res:
        def _score(item: Any) -> tuple[int, int, int]:
            if not isinstance(item, dict):
                return (0, 0, 0)
            cas_v = str(_get_field(item, "Cas", "cas", default="") or "").strip()
            has_cas = 1 if cas_v not in ("", "0", "None", "null") else 0
            ec_v = str(_get_field(item, "ECNumber", "ecNumber", default="") or "").strip()
            has_ec = 1 if ec_v not in ("", "0", "None", "null") else 0
            names_v = _get_field(item, "Names", "names", default=[]) or []
            has_names = 1 if (isinstance(names_v, list) and any(str(n).strip() for n in names_v)) else 0
            return (has_cas, has_ec, has_names)

        dict_items = [x for x in search_res if isinstance(x, dict)]
        if dict_items:
            return max(dict_items, key=_score)
    return {}


def _format_oecd_value(qual: Any, val: Any, min_val: Any = None, min_qual: Any = None, max_val: Any = None, max_qual: Any = None) -> str:
    def _clean_num_str(raw_v: Any) -> str:
        s = str(raw_v if raw_v is not None else "").strip()
        if not s:
            return ""
        try:
            f = float(s)
            if "." in s and len(s.split(".", 1)[1]) > 4:
                return f"{f:.4g}"
        except Exception:
            pass
        return s

    q = str(qual or "").strip()
    if q.lower() in {"none", "no qualifier", "equal", "="}:
        q = ""
    v_str = _clean_num_str(val)
    if v_str:
        return f"{q} {v_str}".strip() if q else v_str
    lo = _clean_num_str(min_val)
    hi = _clean_num_str(max_val)
    if lo or hi:
        lq = str(min_qual or "").strip()
        hq = str(max_qual or "").strip()
        lo_p = f"{lq} {lo}".strip() if lo else ""
        hi_p = f"{hq} {hi}".strip() if hi else ""
        if lo_p and hi_p:
            return f"{lo_p} – {hi_p}"
        return lo_p or hi_p
    return ""


def _parse_oecd_metadata(meta_list: Any) -> Dict[str, str]:
    out: Dict[str, str] = {}
    if not isinstance(meta_list, list):
        return out
    for line in meta_list:
        s = str(line or "")
        if "=" not in s:
            continue
        k, v = s.split("=", 1)
        lk = k.strip().lower()
        lv = v.strip()
        if lk and lk not in out and lv:
            out[lk] = lv
    return out


def assess_with_oecd_toolbox(
    conn: sqlite3.Connection,
    smiles: str,
    *,
    name: Optional[str] = None,
    include_metabolism: bool = True,
    simulator_guids: Optional[List[str]] = None,
    include_experimental_data: bool = True,
    include_calculators: bool = False,
    force: bool = False,
    base_url: Optional[str] = None,
) -> Dict[str, Any]:
    _, canon, inchikey, _ = standardize_smiles(smiles)
    prof = compute_full_rdkit_profile(canon, name=name, conn=conn)
    prof.pop("mol", None)
    eff_name = name or prof.get("name") or canon[:24]
    fallback = compute_open_oecd_fallback(prof)

    cache_key = f"oecd:v2:{canon}:{int(include_metabolism)}:{int(include_experimental_data)}:{int(include_calculators)}"
    if not force:
        cached = load_cache(conn, cache_key, ttl_seconds=1209600)
        if isinstance(cached, dict) and cached.get("source") == "live_webapi":
            return {**cached, "cached": True, "open_fallback": fallback}

    url = _resolve_base_url(base_url)
    tb_ver = ""
    online = False
    try:
        tb_ver = _http_get_text(f"{url}/api/v6/about/toolbox/version", timeout=3.0)
        online = True
    except Exception:
        online = False

    if not online:
        if not force:
            latest = (
                load_cache(conn, f"oecd:v2:latest:{canon}", ttl_seconds=1209600)
                or load_cache(conn, f"oecd:v1:latest:{canon}", ttl_seconds=1209600)
            )
            if isinstance(latest, dict) and latest.get("source") == "live_webapi":
                return {**latest, "cached": True, "toolbox_online": False, "open_fallback": fallback}
        return {
            "canonical_smiles": canon,
            "name": eff_name,
            "inchikey": inchikey,
            "source": "offline_fallback",
            "toolbox_online": False,
            "toolbox_version": "",
            "cached": False,
            "chem_id": None,
            "cas": None,
            "ec_number": None,
            "registered_names": [],
            "open_fallback": fallback,
            "headline": {
                "cramer_class": fallback["cramer_class"],
                "verhaar_class": fallback["verhaar_class"],
                "dna_binding": "Toolbox WebAPI offline",
                "protein_binding": "Toolbox WebAPI offline",
                "mutagenicity": "Toolbox WebAPI offline",
                "biodegradation": "Toolbox WebAPI offline",
                "endocrine_binding": "Toolbox WebAPI offline",
                "epa_category": "Toolbox WebAPI offline",
            },
            "total_profilers": 0,
            "active_alert_count": 0,
            "profilers": [],
            "metabolites": [],
            "experimental_data": [],
            "experimental_total_count": 0,
            "experimental_databases": {},
            "calculators": [],
            "notes": [
                "OECD QSAR Toolbox WebAPI is currently stopped. Showing built-in open Cramer/TTC & Verhaar classification.",
                "Start WebAPI in Settings -> Compute (or click Start WebAPI above) to run all 70 OECD profilers, Rat S9 metabolism, and official DB lookups.",
            ],
        }

    # 1. Resolve or register chemical in OECD Toolbox (prefer CAS-registered hits via /true/true)
    search_res: Any = None
    try:
        search_res = _http_get_json(
            f"{url}/api/v6/search/smiles/true/true",
            params={"smiles": canon},
            timeout=25.0,
        )
    except Exception:
        search_res = None
    if not search_res:
        search_res = _http_get_json(
            f"{url}/api/v6/search/smiles/true/false",
            params={"smiles": canon},
            timeout=25.0,
        )
    hit = _pick_best_search_hit(search_res)
    chem_id = str(_get_field(hit, "ChemId", "chemId", default="") or "")
    if not chem_id:
        raise ValueError("OECD QSAR Toolbox could not register/resolve the provided SMILES.")

    cas_raw = _get_field(hit, "Cas", "cas")
    cas_str = str(cas_raw) if cas_raw not in (None, 0, "0", "") else None
    ec_num = _get_field(hit, "ECNumber", "ecNumber")
    reg_names = [str(x) for x in (_get_field(hit, "Names", "names", default=[]) or []) if x][:8]

    # 2. Run all official OECD profilers
    raw_prof = _http_get_json(f"{url}/api/v6/profiling/all/{quote(str(chem_id), safe='')}", timeout=75.0) or []
    profilers_out: List[Dict[str, Any]] = []
    headline: Dict[str, str] = {
        "cramer_class": fallback["cramer_class"],
        "verhaar_class": fallback["verhaar_class"],
        "dna_binding": "No alert found",
        "protein_binding": "No alert found",
        "mutagenicity": "No alert found",
        "biodegradation": "Unknown",
        "endocrine_binding": "Unknown",
        "epa_category": "Not categorized",
    }
    active_alert_count = 0

    if isinstance(raw_prof, list):
        for item in raw_prof:
            pname = str(_get_field(item, "ProfilerName", "profilerName", default="") or "")
            pguid = str(_get_field(item, "ProfilerGuid", "profilerGuid", default="") or "")
            ptype = str(_get_field(item, "ProfilerType", "profilerType", default="") or "")
            cats = [str(c) for c in (_get_field(item, "Categories", "categories", default=[]) or []) if c]
            domain = _classify_profiler_domain(pname)
            is_alert = _is_category_alert(cats)
            if is_alert:
                active_alert_count += 1
            cat_str = "; ".join(cats) if cats else "No alert found"

            low_name = pname.lower()
            if ("toxic hazard classification by cramer" in low_name or "cramer rules" in low_name) and "extension" not in low_name and cats:
                chosen_cramer = next((c for c in cats if "class" in c.lower()), cats[-1])
                headline["cramer_class"] = chosen_cramer
            elif "verhaar" in low_name and cats:
                headline["verhaar_class"] = cat_str
            elif "dna binding by oecd" in low_name and cats:
                headline["dna_binding"] = cat_str
            elif "protein binding by oecd" in low_name and cats:
                headline["protein_binding"] = cat_str
            elif "in vitro mutagenicity (ames test) alerts by iss" in low_name and cats:
                headline["mutagenicity"] = cat_str
            elif "biodegradation primary (biowin 4)" in low_name and cats:
                headline["biodegradation"] = cat_str
            elif "rtg" in low_name or ("estrogen receptor binding" in low_name and cats):
                headline["endocrine_binding"] = cat_str
            elif "us-epa new chemical categories" in low_name and cats:
                headline["epa_category"] = cat_str

            profilers_out.append(
                {
                    "profiler_guid": pguid,
                    "profiler_name": pname,
                    "profiler_type": ptype,
                    "domain": domain,
                    "categories": cats,
                    "is_alert": is_alert,
                }
            )

    profilers_out.sort(key=lambda x: (0 if x["is_alert"] else 1, x["domain"], x["profiler_name"]))

    # 3. Metabolism simulators (optional)
    metabolites_out: List[Dict[str, Any]] = []
    meta = _fetch_catalog_metadata(url)
    if include_metabolism:
        all_sims = meta.get("simulators") or []
        chosen_sims: List[Dict[str, Any]] = []
        if simulator_guids:
            want = {g.lower() for g in simulator_guids}
            chosen_sims = [s for s in all_sims if s["guid"].lower() in want][:4]
        else:
            for kw in ("rat liver s9", "microbial", "hydrolysis"):
                match = next((s for s in all_sims if kw in s["caption"].lower() and not s.get("is_observed")), None)
                if match and match not in chosen_sims:
                    chosen_sims.append(match)
            if not chosen_sims:
                chosen_sims = all_sims[:2]

        seen_met_smi: set[str] = {canon}
        for sim in chosen_sims:
            try:
                met_list = _http_get_json(
                    f"{url}/api/v6/metabolism/{quote(str(sim['guid']), safe='')}",
                    params={"smiles": canon},
                    timeout=30.0,
                )
            except Exception:
                met_list = []
            if not isinstance(met_list, list):
                continue
            added = 0
            for raw_m in met_list:
                if isinstance(raw_m, str):
                    msmi = raw_m.strip()
                elif isinstance(raw_m, dict):
                    msmi = str(_get_field(raw_m, "Smiles", "smiles", "CanonicalSmiles", default="") or "").strip()
                else:
                    continue
                if not msmi:
                    continue
                try:
                    mmol, mcanon, minchi, _ = standardize_smiles(msmi)
                except Exception:
                    continue
                if mcanon in seen_met_smi:
                    continue
                seen_met_smi.add(mcanon)
                mprof = compute_full_rdkit_profile(mcanon, conn=conn)
                mprof.pop("mol", None)
                malerts, _, _ = evaluate_structural_alerts(mmol, conn=conn, include_per_alert_svg=False)
                metabolites_out.append(
                    {
                        "simulator": sim["caption"],
                        "smiles": mcanon,
                        "inchikey": minchi,
                        "mw": mprof["descriptors"]["mw"],
                        "clogp": mprof["descriptors"]["clogp"],
                        "alert_count": len(malerts),
                        "top_alert": malerts[0]["description"] if malerts else "",
                    }
                )
                added += 1
                if added >= 8:
                    break

    # 4. Experimental DB records (optional, with full metadata & balanced section sampling)
    exp_out: List[Dict[str, Any]] = []
    exp_total_count = 0
    exp_db_counts: Dict[str, int] = {}
    if include_experimental_data:
        try:
            raw_data = _http_get_json(
                f"{url}/api/v6/data/all/{quote(str(chem_id), safe='')}",
                params={"includeMetadata": "true"},
                timeout=45.0,
            ) or []
            if isinstance(raw_data, list):
                exp_total_count = len(raw_data)
                priority_dbs = (
                    "echa reach",
                    "efsa",
                    "oasis",
                    "episuite",
                    "experimental pka",
                    "nite",
                    "toxrefdb",
                    "dart",
                    "easis",
                    "issbioc",
                    "ecetoc",
                    "ecotox",
                )
                candidates: List[tuple[int, str, Dict[str, Any]]] = []
                seen_exp: set[tuple[str, str, str, str, str]] = set()
                for rec in raw_data:
                    if not isinstance(rec, dict):
                        continue
                    md = _parse_oecd_metadata(_get_field(rec, "MetaData", "metaData", default=[]))
                    db_name = str(
                        md.get("database")
                        or _get_field(rec, "Database", "Source", "DataType", default="OECD DB")
                        or "OECD DB"
                    ).strip()
                    exp_db_counts[db_name] = exp_db_counts.get(db_name, 0) + 1

                    rigid_path = str(_get_field(rec, "RigidPath", "Position", "EndpointPath", default="") or "").strip()
                    section_raw = rigid_path.split("#", 1)[0].strip() if rigid_path else ""
                    section = section_raw or "Other"
                    ep_raw = str(_get_field(rec, "Endpoint", "EndpointName", default="") or "").strip()
                    if not ep_raw:
                        ep_raw = str(md.get("endpoint") or (rigid_path.split("#")[-1] if rigid_path else "Endpoint")).strip()

                    val_str = _format_oecd_value(
                        _get_field(rec, "Qualifier", "qualifier"),
                        _get_field(rec, "Value", "QualifierAndValue", "DisplayValue"),
                        _get_field(rec, "MinValue", "minValue"),
                        _get_field(rec, "MinQualifier", "minQualifier"),
                        _get_field(rec, "MaxValue", "maxValue"),
                        _get_field(rec, "MaxQualifier", "maxQualifier"),
                    )
                    if not val_str or val_str.endswith(":"):
                        qual_txt = (md.get("details on results") or md.get("effect") or "").strip()
                        if qual_txt and not qual_txt.endswith(":"):
                            val_str = qual_txt[:120]

                    unit_str = str(_get_field(rec, "Unit", "Units", default="") or "").strip()
                    species_str = str(
                        md.get("test organisms (species)")
                        or md.get("species")
                        or _get_field(rec, "Species", "TestOrganism", default="")
                        or ""
                    ).strip()
                    duration_str = str(md.get("duration") or md.get("exposure duration") or "").strip()
                    effect_str = str(md.get("effect") or "").strip()
                    tg = str(md.get("test guideline") or "").strip()
                    tg_other = str(md.get("test guideline other") or "").strip()
                    if tg.lower() in {"", "other test guideline", "no guideline", "other:"} and tg_other:
                        guideline_str = tg_other[:120]
                    else:
                        guideline_str = tg[:120]
                    klimisch_str = str(md.get("reliability") or md.get("klimisch") or "").strip()
                    glp_str = str(md.get("glp compliance") or md.get("glp") or "").strip()
                    purpose_str = str(md.get("purpose flag") or "").strip()
                    dtype_raw = str(_get_field(rec, "DataType", "dataType", default="") or "").strip()
                    srt = str(md.get("study result type") or dtype_raw or "").strip()
                    year_str = str(md.get("year") or md.get("publication year") or "").strip()
                    ref_str = str(md.get("reference source") or md.get("bibliographic source") or "").strip()[:180]
                    iuclid_id = str(md.get("iuclid identifier") or "").strip()

                    low_srt = f"{srt} {dtype_raw}".lower()
                    if any(tok in low_srt for tok in ("qsar", "predicted", "estimated", "calculated", "read-across")):
                        data_origin = "in_silico_predicted"
                    elif "measured" in dtype_raw.lower() or "experimental" in srt.lower():
                        data_origin = "experimental_measured"
                    else:
                        data_origin = "experimental_db"

                    dedup_key = (
                        db_name.lower(),
                        ep_raw.lower(),
                        val_str.lower(),
                        unit_str.lower(),
                        species_str.lower(),
                    )
                    if dedup_key in seen_exp:
                        continue
                    seen_exp.add(dedup_key)

                    db_low = db_name.lower()
                    prio = next((idx_p for idx_p, kw in enumerate(priority_dbs) if kw in db_low), len(priority_dbs) + 1)
                    if guideline_str or klimisch_str:
                        prio = max(0, prio - 1)
                    if not val_str:
                        prio += 10

                    candidates.append(
                        (
                            prio,
                            section,
                            {
                                "database": db_name,
                                "endpoint": ep_raw,
                                "position": rigid_path,
                                "section": section,
                                "value": val_str,
                                "unit": unit_str,
                                "species": species_str,
                                "duration": duration_str,
                                "effect": effect_str,
                                "guideline": guideline_str,
                                "klimisch": klimisch_str,
                                "glp": glp_str,
                                "purpose_flag": purpose_str,
                                "study_result_type": srt,
                                "data_origin": data_origin,
                                "year": year_str,
                                "reference": ref_str,
                                "iuclid_id": iuclid_id,
                            },
                        )
                    )

                candidates.sort(key=lambda x: (x[0], x[2]["database"], x[2]["endpoint"]))
                sec_counts: Dict[str, int] = {}
                for _, sec, item in candidates:
                    if sec_counts.get(sec, 0) >= 20:
                        continue
                    sec_counts[sec] = sec_counts.get(sec, 0) + 1
                    exp_out.append(item)
                    if len(exp_out) >= 80:
                        break
                if exp_db_counts:
                    exp_db_counts = dict(sorted(exp_db_counts.items(), key=lambda kv: kv[1], reverse=True)[:15])
        except Exception:
            pass

    # 5. EPI Suite / OASIS Calculators (optional)
    calcs_out: List[Dict[str, Any]] = []
    if include_calculators:
        try:
            calc_vals = _http_get_json(f"{url}/api/v6/calculation/all/{quote(str(chem_id), safe='')}", timeout=60.0)
            calc_map = meta.get("calc_map") or {}
            preferred_kw = (
                "kow", "logp", "solub", "bcf", "baf", "biowin", "henry", "pka",
                "ecosar", "vapor", "koc", "half-life", "boiling", "melting",
                "molecular", "diameter", "heat of formation", "lumo", "homo",
            )
            priority_kw = ("kow", "logp", "solub", "bcf", "baf", "biowin", "koc", "ecosar", "henry", "pka")

            def _extract_calc_entry(cname: str, val_obj: Any, fallback_units: str = "") -> Optional[Dict[str, str]]:
                if isinstance(val_obj, dict):
                    raw_val = _get_field(val_obj, "Value", "value", "DisplayValue")
                    qual = str(_get_field(val_obj, "Qualifier", "qualifier", default="") or "").strip()
                    unit = str(_get_field(val_obj, "Unit", "unit", "Units", default=fallback_units) or "").strip()
                    if raw_val is None or str(raw_val).strip() == "":
                        return None
                    prefix = f"{qual} " if qual and qual.lower() not in {"none", "="} else ""
                    return {"calculator": cname, "value": f"{prefix}{raw_val}", "units": unit}
                if val_obj is None or str(val_obj).strip() == "":
                    return None
                return {"calculator": cname, "value": str(val_obj), "units": fallback_units}

            raw_items: List[tuple[int, Dict[str, str]]] = []
            if isinstance(calc_vals, list):
                for idx_c, item_c in enumerate(calc_vals):
                    cname = str(_get_field(item_c, "CalculatorName", "calculatorName", "Caption", default="") or "")
                    cguid = str(_get_field(item_c, "CalculatorGuid", "calculatorGuid", default="") or "").lower()
                    if not cname:
                        cname = calc_map.get(cguid, {}).get("caption") or cguid
                    if not cname or not any(kw in cname.lower() for kw in preferred_kw):
                        continue
                    cobj = _get_field(item_c, "Calculation", "calculation", default=item_c)
                    entry = _extract_calc_entry(cname, cobj, calc_map.get(cguid, {}).get("units") or "")
                    if entry:
                        prio = 0 if any(kw in cname.lower() for kw in priority_kw) else 1
                        raw_items.append((prio, entry))
            elif isinstance(calc_vals, dict):
                for cguid, cobj in calc_vals.items():
                    cmeta = calc_map.get(str(cguid).lower(), {})
                    cname = cmeta.get("caption") or str(cguid)
                    if not any(kw in cname.lower() for kw in preferred_kw):
                        continue
                    entry = _extract_calc_entry(cname, cobj, cmeta.get("units") or "")
                    if entry:
                        prio = 0 if any(kw in cname.lower() for kw in priority_kw) else 1
                        raw_items.append((prio, entry))

            raw_items.sort(key=lambda x: (x[0], x[1]["calculator"]))
            calcs_out = [entry for _, entry in raw_items[:30]]
        except Exception:
            pass

    payload = {
        "canonical_smiles": canon,
        "name": eff_name,
        "inchikey": inchikey,
        "source": "live_webapi",
        "toolbox_online": True,
        "toolbox_version": tb_ver,
        "cached": False,
        "chem_id": chem_id,
        "cas": cas_str,
        "ec_number": str(ec_num) if ec_num else None,
        "registered_names": reg_names,
        "open_fallback": fallback,
        "headline": headline,
        "total_profilers": len(profilers_out),
        "active_alert_count": active_alert_count,
        "profilers": profilers_out,
        "metabolites": metabolites_out,
        "experimental_data": exp_out,
        "experimental_total_count": exp_total_count,
        "experimental_databases": exp_db_counts,
        "calculators": calcs_out,
        "notes": [
            f"Queried live OECD QSAR Toolbox {tb_ver or '4.9'} ({len(profilers_out)} profilers, {len(metabolites_out)} metabolites, {exp_total_count or len(exp_out)} experimental DB records across {len(exp_db_counts) or 1} databases).",
            "Result cached in mollab.db — remains viewable in MolLab even after stopping the Toolbox WebAPI.",
        ],
    }
    save_cache(conn, cache_key, payload)
    save_cache(conn, f"oecd:v2:latest:{canon}", payload)
    return payload


def run_oecd_workflow(
    smiles: str,
    workflow_guid: str,
    *,
    base_url: Optional[str] = None,
) -> Dict[str, Any]:
    _, canon, _, _ = standardize_smiles(smiles)
    url = _resolve_base_url(base_url)
    search_res = _http_get_json(f"{url}/api/v6/search/smiles/true/false", params={"smiles": canon}, timeout=25.0)
    hit = _pick_best_search_hit(search_res)
    chem_id = str(_get_field(hit, "ChemId", "chemId", default="") or "")
    if not chem_id:
        raise ValueError("OECD QSAR Toolbox could not resolve chemical ID for workflow execution.")
    wf_res = _http_get_json(f"{url}/api/v6/workflows/{quote(str(workflow_guid), safe='')}/{quote(str(chem_id), safe='')}", timeout=90.0)
    return {
        "canonical_smiles": canon,
        "chem_id": chem_id,
        "workflow_guid": workflow_guid,
        "result": wf_res,
        "report_pdf_url": f"/api/mollab/oecd/report/workflow/{chem_id}/{workflow_guid}",
    }


def fetch_oecd_workflow_report_pdf(
    chem_id: str,
    workflow_guid: str,
    *,
    comments: str = "Generated via MolLab",
    base_url: Optional[str] = None,
) -> bytes:
    url = _resolve_base_url(base_url)
    safe_comments = quote((comments or "MolLab").strip()[:180], safe="")
    resp = requests.get(
        f"{url}/api/v6/report/workflow/{quote(str(chem_id), safe='')}/{quote(str(workflow_guid), safe='')}/{safe_comments}",
        timeout=75.0,
    )
    resp.raise_for_status()
    if not resp.content:
        raise ValueError("OECD QSAR Toolbox returned an empty workflow report.")
    return resp.content


def screen_degradates_oecd_genotox(
    conn: sqlite3.Connection,
    *,
    parent_smiles: str,
    parent_name: str = "",
    degradates: List[Dict[str, str]],
    include_rat_s9: bool = True,
    base_url: Optional[str] = None,
) -> Dict[str, Any]:
    """Screen parent and predicted environmental degradates against OECD DNA/Ames/S9 genotoxicity gates."""
    _, p_canon, _, _ = standardize_smiles(parent_smiles)
    eff_parent_name = (parent_name or "").strip() or p_canon[:24]

    items: List[Dict[str, str]] = [{"name": f"{eff_parent_name} (Parent)", "smiles": p_canon, "pathway": "Parent"}]
    seen_smi: set[str] = {p_canon}
    for d in degradates[:12]:
        raw_s = str(d.get("smiles") or "").strip()
        if not raw_s:
            continue
        try:
            _, c_s, _, _ = standardize_smiles(raw_s)
        except Exception:
            continue
        if c_s in seen_smi:
            continue
        seen_smi.add(c_s)
        items.append(
            {
                "name": str(d.get("name") or c_s[:22]),
                "smiles": c_s,
                "pathway": str(d.get("pathway") or "Environmental Degradate"),
            }
        )

    url = _resolve_base_url(base_url)
    tb_ver = ""
    online = False
    try:
        tb_ver = _http_get_text(f"{url}/api/v6/about/toolbox/version", timeout=3.0)
        online = True
    except Exception:
        online = False

    rows_out: List[Dict[str, Any]] = []
    alert_count = 0

    if not online:
        for idx_i, item in enumerate(items):
            prof = compute_full_rdkit_profile(item["smiles"], name=item["name"], conn=conn)
            prof.pop("mol", None)
            fb = compute_open_oecd_fallback(prof)
            alerts = prof.get("alerts") or []
            ich_alerts = [a["description"] for a in alerts if a.get("catalog") == "ICH M7"]
            reac_alerts = [a["description"] for a in alerts if a.get("catalog") == "Reactive / DILI"]
            has_alert = bool(ich_alerts or reac_alerts)
            if has_alert and idx_i > 0:
                alert_count += 1
            rows_out.append(
                {
                    "name": item["name"],
                    "canonical_smiles": item["smiles"],
                    "pathway": item["pathway"],
                    "cramer_class": fb["cramer_class"],
                    "ttc_ug_kg_day": fb["ttc_ug_kg_day"],
                    "dna_alerts": "; ".join(ich_alerts) if ich_alerts else "No ICH M7 alert (offline)",
                    "ames_alerts": "; ".join(reac_alerts) if reac_alerts else "Toolbox offline",
                    "s9_metabolite_alerts": "Toolbox offline",
                    "genotox_verdict": "Genotox Alert" if has_alert else "No Alert Found",
                    "eu_gw_relevance": (
                        "Toxicologically Relevant (Review)"
                        if has_alert
                        else "Non-Relevant Candidate"
                    ),
                }
            )
        return {
            "parent_name": eff_parent_name,
            "canonical_parent_smiles": p_canon,
            "source": "offline_fallback",
            "toolbox_online": False,
            "toolbox_version": "",
            "total_screened": len(rows_out),
            "alert_count": alert_count,
            "rows": rows_out,
            "notes": [
                "OECD QSAR Toolbox WebAPI is offline — screened parent & degradates with RDKit ICH M7 / open Cramer TTC fallback.",
                "Start WebAPI to verify against official OECD DNA Binding, ISS Ames, and Rat Liver S9 metabolic activation.",
            ],
        }

    meta = _fetch_catalog_metadata(url)
    profs = meta.get("profilers") or []
    sims = meta.get("simulators") or []

    def _find_prof(substr: str) -> str:
        low = substr.lower()
        return next((p["guid"] for p in profs if low in p["caption"].lower()), "")

    dna_oecd_guid = _find_prof("dna binding by oecd")
    s9_guid = next(
        (s["guid"] for s in sims if "rat liver s9" in s["caption"].lower() and not s.get("is_observed")),
        "",
    ) if include_rat_s9 else ""

    for idx_i, item in enumerate(items):
        smi = item["smiles"]
        ckey = f"oecd:genotox:v1:{smi}:{int(include_rat_s9)}"
        cached_row = load_cache(conn, ckey, ttl_seconds=1209600)
        if isinstance(cached_row, dict) and "genotox_verdict" in cached_row:
            row_copy = {**cached_row, "name": item["name"], "pathway": item["pathway"]}
            if row_copy["genotox_verdict"] == "Genotox Alert" and idx_i > 0:
                alert_count += 1
            rows_out.append(row_copy)
            continue

        prof = compute_full_rdkit_profile(smi, name=item["name"], conn=conn)
        prof.pop("mol", None)
        fb = compute_open_oecd_fallback(prof)

        s_res = _http_get_json(f"{url}/api/v6/search/smiles/true/false", params={"smiles": smi}, timeout=25.0)
        hit = _pick_best_search_hit(s_res)
        cid = str(_get_field(hit, "ChemId", "chemId", default="") or "")
        all_profs = _http_get_json(f"{url}/api/v6/profiling/all/{quote(str(cid), safe='')}", timeout=75.0) if cid else []

        dna_hits: List[str] = []
        ames_hits: List[str] = []
        cramer_cls = fb["cramer_class"]
        if isinstance(all_profs, list):
            for p_entry in all_profs:
                pn = str(_get_field(p_entry, "ProfilerName", "profilerName", default="") or "")
                cats = [str(c) for c in (_get_field(p_entry, "Categories", "categories", default=[]) or []) if c]
                low_pn = pn.lower()
                if ("toxic hazard classification by cramer" in low_pn or "cramer rules" in low_pn) and "extension" not in low_pn and cats:
                    cramer_cls = next((c for c in cats if "class" in c.lower()), cats[-1])
                elif "dna binding by" in low_pn and _is_category_alert(cats):
                    dna_hits.extend([c for c in cats if not _NO_ALERT_RE.match(c)])
                elif ("mutagenicity" in low_pn or "ames" in low_pn or "carcinogenicity (genotox" in low_pn) and _is_category_alert(cats):
                    ames_hits.extend([c for c in cats if not _NO_ALERT_RE.match(c)])

        s9_hits: List[str] = []
        if cid and dna_oecd_guid and s9_guid:
            try:
                s9_raw = _http_get_json(
                    f"{url}/api/v6/profiling/{quote(str(dna_oecd_guid), safe='')}/{quote(str(cid), safe='')}/{quote(str(s9_guid), safe='')}",
                    timeout=45.0,
                )
                if isinstance(s9_raw, list):
                    for sc in s9_raw:
                        if isinstance(sc, str) and sc.strip() and not _NO_ALERT_RE.match(sc.strip()):
                            s9_hits.append(sc.strip())
                        elif isinstance(sc, dict):
                            for c in (_get_field(sc, "Categories", "categories", default=[]) or []):
                                if c and not _NO_ALERT_RE.match(str(c)):
                                    s9_hits.append(str(c))
            except Exception:
                pass

        has_alert = bool(dna_hits or ames_hits or s9_hits)
        if has_alert and idx_i > 0:
            alert_count += 1

        row = {
            "name": item["name"],
            "canonical_smiles": smi,
            "pathway": item["pathway"],
            "cramer_class": cramer_cls,
            "ttc_ug_kg_day": fb["ttc_ug_kg_day"],
            "dna_alerts": "; ".join(dict.fromkeys(dna_hits))[:160] if dna_hits else "No alert found",
            "ames_alerts": "; ".join(dict.fromkeys(ames_hits))[:160] if ames_hits else "No alert found",
            "s9_metabolite_alerts": "; ".join(dict.fromkeys(s9_hits))[:160] if s9_hits else ("No alert found" if s9_guid else "Skipped"),
            "genotox_verdict": "Genotox Alert" if has_alert else "No Alert Found",
            "eu_gw_relevance": (
                "Toxicologically Relevant (Review)"
                if has_alert
                else "Non-Relevant Candidate"
            ),
        }
        save_cache(conn, ckey, row)
        rows_out.append(row)

    return {
        "parent_name": eff_parent_name,
        "canonical_parent_smiles": p_canon,
        "source": "live_webapi",
        "toolbox_online": True,
        "toolbox_version": tb_ver,
        "total_screened": len(rows_out),
        "alert_count": alert_count,
        "rows": rows_out,
        "notes": [
            f"Screened parent + {max(0, len(rows_out) - 1)} degradates in OECD QSAR Toolbox {tb_ver or '4.9'} ({alert_count} degradates triggered genotoxicity/S9 alerts).",
        ],
    }


def run_oecd_mechanistic_grouping(
    conn: sqlite3.Connection,
    *,
    smiles: str,
    profiler_guid: Optional[str] = None,
    database_guids: Optional[List[str]] = None,
    top_k: int = 12,
    base_url: Optional[str] = None,
) -> Dict[str, Any]:
    """Retrieve mechanistic category members from OECD Toolbox databases ranked by 2D Morgan Tanimoto."""
    q_mol, canon, _, _ = standardize_smiles(smiles)
    q_fp, _ = compute_morgan_and_maccs(q_mol)
    url = _resolve_base_url(base_url)
    tb_ver = _http_get_text(f"{url}/api/v6/about/toolbox/version", timeout=3.0)
    meta = _fetch_catalog_metadata(url)
    profs = meta.get("profilers") or []
    dbs = meta.get("databases") or []

    chosen_prof_guid = (profiler_guid or "").strip()
    if not chosen_prof_guid:
        for kw in ("acute aquatic toxicity classification by verhaar", "acute aquatic toxicity moa by oasis", "dna binding by oecd"):
            m = next((p for p in profs if kw in p["caption"].lower()), None)
            if m:
                chosen_prof_guid = m["guid"]
                break
        if not chosen_prof_guid and profs:
            chosen_prof_guid = profs[0]["guid"]

    prof_name = next((p["caption"] for p in profs if p["guid"] == chosen_prof_guid), chosen_prof_guid)

    # Toolbox WebAPI /api/v6/grouping expects database Captions (not GUIDs) in databaseIds
    db_by_guid = {d["guid"].lower(): d["caption"] for d in dbs}
    db_names: List[str] = []
    for raw_db in (database_guids or []):
        clean_db = (raw_db or "").strip()
        if not clean_db:
            continue
        mapped = db_by_guid.get(clean_db.lower(), clean_db)
        if mapped not in db_names:
            db_names.append(mapped)
    if not db_names:
        for kw in ("echa reach", "ecotox", "toxrefdb"):
            m = next((d for d in dbs if kw in d["caption"].lower()), None)
            if m and m["caption"] not in db_names:
                db_names.append(m["caption"])
            if len(db_names) >= 1:
                break
        if not db_names and dbs:
            db_names = [dbs[0]["caption"]]

    s_res = _http_get_json(f"{url}/api/v6/search/smiles/true/false", params={"smiles": canon}, timeout=25.0)
    hit = _pick_best_search_hit(s_res)
    cid = str(_get_field(hit, "ChemId", "chemId", default="") or "")
    if not cid:
        raise ValueError("OECD QSAR Toolbox could not resolve target chemical ID.")

    target_cats: List[str] = []
    try:
        tprof = _http_get_json(
            f"{url}/api/v6/profiling/{quote(str(chosen_prof_guid), safe='')}/{quote(str(cid), safe='')}/{quote(str(chosen_prof_guid), safe='')}",
            timeout=20.0,
        )
        if isinstance(tprof, list):
            target_cats = [str(x) for x in tprof if x]
    except Exception:
        try:
            allp = _http_get_json(f"{url}/api/v6/profiling/all/{quote(str(cid), safe='')}", timeout=45.0) or []
            hit_p = next((p for p in allp if str(_get_field(p, "ProfilerGuid", "profilerGuid", default="")).lower() == chosen_prof_guid.lower()), None)
            if hit_p:
                target_cats = [str(x) for x in (_get_field(hit_p, "Categories", "categories", default=[]) or []) if x]
        except Exception:
            pass

    q_params = [("databaseIds", nm) for nm in db_names]
    members = _http_get_json(
        f"{url}/api/v6/grouping/{quote(str(cid), safe='')}/{quote(str(chosen_prof_guid), safe='')}",
        params=q_params if q_params else None,
        timeout=60.0,
    ) or []

    ranked: List[Dict[str, Any]] = []
    seen_analogs: set[str] = {canon}
    if isinstance(members, list):
        for item in members[:450]:
            msmi = str(_get_field(item, "Smiles", "smiles", default="") or "").strip()
            if not msmi:
                continue
            try:
                mmol = Chem.MolFromSmiles(msmi)
                if mmol is None:
                    continue
                mcanon = Chem.MolToSmiles(mmol, canonical=True)
            except Exception:
                continue
            if mcanon in seen_analogs:
                continue
            seen_analogs.add(mcanon)
            m_fp, _ = compute_morgan_and_maccs(mmol)
            sim = round(float(DataStructs.TanimotoSimilarity(q_fp, m_fp)), 3)
            names = [str(n) for n in (_get_field(item, "Names", "names", default=[]) or []) if n]
            cas_v = _get_field(item, "Cas", "cas")
            ranked.append(
                {
                    "chem_id": str(_get_field(item, "ChemId", "chemId", default="") or ""),
                    "name": names[0] if names else (f"CAS {cas_v}" if cas_v else mcanon[:24]),
                    "cas": str(cas_v) if cas_v not in (None, 0, "0", "") else None,
                    "ec_number": _get_field(item, "ECNumber", "ecNumber"),
                    "canonical_smiles": mcanon,
                    "tanimoto": sim,
                    "mol": mmol,
                }
            )

    ranked.sort(key=lambda x: x["tanimoto"], reverse=True)
    top_analogs: List[Dict[str, Any]] = []
    for entry in ranked[: max(1, min(25, top_k))]:
        mmol = entry.pop("mol")
        entry["mw"] = round(float(Descriptors.MolWt(mmol)), 2)
        entry["clogp"] = round(float(Crippen.MolLogP(mmol)), 2)
        entry["svg"] = render_svg(mmol, width=220, height=130)
        top_analogs.append(entry)

    return {
        "canonical_smiles": canon,
        "chem_id": cid,
        "toolbox_version": tb_ver,
        "profiler_guid": chosen_prof_guid,
        "profiler_name": prof_name,
        "target_categories": target_cats,
        "databases_used": db_names,
        "total_category_members": len(members) if isinstance(members, list) else 0,
        "analogs": top_analogs,
    }


def list_oecd_qsar_models(position_query: str = "", base_url: Optional[str] = None) -> List[Dict[str, Any]]:
    url = _resolve_base_url(base_url)
    clean_q = (position_query or "").strip().lower()
    now = time.time()
    if (
        _QSAR_CACHE["data"] is not None
        and _QSAR_CACHE["base_url"] == url
        and _QSAR_CACHE["query"] == clean_q
        and (now - float(_QSAR_CACHE["ts"])) < 300.0
    ):
        return _QSAR_CACHE["data"]

    tree = _http_get_json(f"{url}/api/v6/data/endpointtree", timeout=20.0) or []
    kws = (
        [clean_q]
        if clean_q
        else [
            "biodegradation#in water",
            "bioaccumulation#aquatic",
            "henry's law",
            "biodegradation#in sewage",
        ]
    )
    positions = [
        str(pos)
        for pos in tree
        if "#" in str(pos) and any(k in str(pos).lower() for k in kws)
    ][:4]
    if not positions and isinstance(tree, list):
        positions = [str(pos) for pos in tree if "#" in str(pos)][:4]

    seen_guids: set[str] = set()
    models_out: List[Dict[str, Any]] = []
    for pos in positions:
        try:
            q_list = _http_get_json(f"{url}/api/v6/qsar/list/{quote(pos, safe='')}", timeout=12.0) or []
        except Exception:
            q_list = []
        if not isinstance(q_list, list):
            continue
        for qm in q_list:
            guid = str(_get_field(qm, "Guid", "guid", default="") or "")
            if not guid or guid in seen_guids:
                continue
            seen_guids.add(guid)
            models_out.append(
                {
                    "guid": guid,
                    "caption": str(_get_field(qm, "Caption", "caption", default=guid) or guid),
                    "position": str(_get_field(qm, "Position", "position", default=pos) or pos),
                    "donator": str(_get_field(qm, "Donator", "donator", default="") or ""),
                }
            )

    models_out.sort(key=lambda x: x["caption"])
    _QSAR_CACHE.update({"ts": now, "base_url": url, "query": clean_q, "data": models_out})
    return models_out


def apply_oecd_qsar_model(
    smiles: str,
    qsar_guid: str,
    *,
    base_url: Optional[str] = None,
) -> Dict[str, Any]:
    _, canon, _, _ = standardize_smiles(smiles)
    url = _resolve_base_url(base_url)
    s_res = _http_get_json(f"{url}/api/v6/search/smiles/true/false", params={"smiles": canon}, timeout=25.0)
    hit = _pick_best_search_hit(s_res)
    cid = str(_get_field(hit, "ChemId", "chemId", default="") or "")
    if not cid:
        raise ValueError("OECD QSAR Toolbox could not resolve chemical ID for QSAR prediction.")

    pred = _http_get_json(f"{url}/api/v6/qsar/apply/{quote(str(qsar_guid), safe='')}/{quote(str(cid), safe='')}", timeout=60.0)
    try:
        dom = _http_get_text(f"{url}/api/v6/qsar/domain/{quote(str(qsar_guid), safe='')}/{quote(str(cid), safe='')}", timeout=30.0)
    except Exception:
        dom = "Unknown"

    return {
        "canonical_smiles": canon,
        "chem_id": cid,
        "qsar_guid": qsar_guid,
        "prediction": pred,
        "domain_status": dom,
        "qprf_pdf_url": f"/api/mollab/oecd/report/qsar/{cid}/{qsar_guid}",
        "qmrf_pdf_url": f"/api/mollab/oecd/report/qmrf/{qsar_guid}",
    }


def fetch_oecd_qsar_report_pdf(
    chem_id: str,
    qsar_guid: str,
    *,
    comments: str = "Generated via MolLab",
    base_url: Optional[str] = None,
) -> bytes:
    url = _resolve_base_url(base_url)
    safe_comments = quote((comments or "MolLab").strip()[:180], safe="")
    resp = requests.get(
        f"{url}/api/v6/report/qsar/{quote(str(chem_id), safe='')}/{quote(str(qsar_guid), safe='')}/{safe_comments}",
        timeout=75.0,
    )
    resp.raise_for_status()
    if not resp.content:
        raise ValueError("OECD QSAR Toolbox returned an empty QPRF report.")
    return resp.content


def fetch_oecd_qmrf_pdf(qsar_guid: str, *, base_url: Optional[str] = None) -> bytes:
    url = _resolve_base_url(base_url)
    resp = requests.get(f"{url}/api/v6/report/qmrf/{quote(str(qsar_guid), safe='')}", timeout=60.0)
    resp.raise_for_status()
    if not resp.content:
        raise ValueError("OECD QSAR Toolbox returned an empty QMRF report.")
    return resp.content
