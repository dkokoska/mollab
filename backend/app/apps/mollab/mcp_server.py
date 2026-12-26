"""Zero-dependency Model Context Protocol (MCP) JSON-RPC 2.0 server exposing MolLab tools."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from .agent_tools import AGENT_TOOL_DECLARATIONS, _execute_agent_tool
from .db import get_mollab_connection
from .gpu_models import get_local_gpu_engines_status

MCP_PROTOCOL_VERSION = "2025-03-26"
MCP_SERVER_NAME = "mollab-mcp"
MCP_SERVER_VERSION = "2.13.0"

_TYPE_MAP = {
    "OBJECT": "object",
    "STRING": "string",
    "NUMBER": "number",
    "INTEGER": "integer",
    "BOOLEAN": "boolean",
    "ARRAY": "array",
}


def _convert_schema(schema: Any) -> Any:
    """Recursively convert Gemini uppercase JSON schema types to standard JSON Schema lowercase."""
    if isinstance(schema, list):
        return [_convert_schema(x) for x in schema]
    if not isinstance(schema, dict):
        return schema
    out: Dict[str, Any] = {}
    for k, v in schema.items():
        if k == "type" and isinstance(v, str):
            out[k] = _TYPE_MAP.get(v.upper(), v.lower())
        elif k in ("properties", "items", "additionalProperties"):
            out[k] = _convert_schema(v)
        else:
            out[k] = v
    return out


def list_mcp_tools() -> List[Dict[str, Any]]:
    """Return all MolLab Discovery Agent tools in MCP tool format."""
    tools: List[Dict[str, Any]] = []
    for decl in AGENT_TOOL_DECLARATIONS:
        name = str(decl.get("name") or "").strip()
        if not name:
            continue
        raw_params = decl.get("parameters") or {"type": "object", "properties": {}}
        input_schema = _convert_schema(raw_params)
        if not isinstance(input_schema, dict):
            input_schema = {"type": "object", "properties": {}}
        input_schema.setdefault("type", "object")
        input_schema.setdefault("properties", {})
        tools.append(
            {
                "name": name,
                "description": str(decl.get("description") or "").strip(),
                "inputSchema": input_schema,
            }
        )
    return tools


def list_mcp_resources() -> List[Dict[str, Any]]:
    """Return read-only MolLab MCP resources."""
    return [
        {
            "uri": "mollab://status",
            "name": "MolLab Runtime & GPU Status",
            "description": "Live hardware acceleration, compute engine readiness, and cache summary.",
            "mimeType": "application/json",
        },
        {
            "uri": "mollab://projects",
            "name": "MolLab Saved Projects",
            "description": "List of saved molecule projects and compound counts in SQLite.",
            "mimeType": "application/json",
        },
    ]


def _read_mcp_resource(uri: str) -> Dict[str, Any]:
    if uri == "mollab://status":
        conn = get_mollab_connection()
        try:
            cache_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_cache").fetchone()[0])
            proj_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_projects").fetchone()[0])
            cmpd_cnt = int(conn.execute("SELECT COUNT(*) FROM mollab_compounds").fetchone()[0])
        finally:
            conn.close()
        gpu = get_local_gpu_engines_status()
        payload = {
            "server": MCP_SERVER_NAME,
            "version": MCP_SERVER_VERSION,
            "cuda_available": bool(gpu.get("cuda_available")),
            "gpu_name": gpu.get("gpu_name"),
            "tool_count": len(AGENT_TOOL_DECLARATIONS),
            "projects": proj_cnt,
            "saved_compounds": cmpd_cnt,
            "cache_entries": cache_cnt,
            "ready_engines": [e["id"] for e in (gpu.get("engines") or []) if e.get("ready")],
        }
        return {
            "contents": [
                {"uri": uri, "mimeType": "application/json", "text": json.dumps(payload, indent=2)}
            ]
        }

    if uri == "mollab://projects":
        conn = get_mollab_connection()
        try:
            rows = conn.execute(
                """
                SELECT p.id, p.name, p.target_name, p.description, p.updated_at,
                       COUNT(c.id) AS compound_count
                FROM mollab_projects p
                LEFT JOIN mollab_compounds c ON c.project_id = p.id
                GROUP BY p.id
                ORDER BY p.updated_at DESC, p.id DESC
                """
            ).fetchall()
            projects = [
                {
                    "id": int(r["id"]),
                    "name": str(r["name"]),
                    "target_name": str(r["target_name"] or ""),
                    "description": str(r["description"] or ""),
                    "compound_count": int(r["compound_count"]),
                    "updated_at": str(r["updated_at"]),
                }
                for r in rows
            ]
        finally:
            conn.close()
        return {
            "contents": [
                {"uri": uri, "mimeType": "application/json", "text": json.dumps({"projects": projects}, indent=2)}
            ]
        }

    raise KeyError(f"Unknown MCP resource URI: {uri}")


def _jsonrpc_error(req_id: Any, code: int, message: str) -> Dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


def _jsonrpc_result(req_id: Any, result: Dict[str, Any]) -> Dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def handle_mcp_message(payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Process one MCP JSON-RPC 2.0 request or notification."""
    if not isinstance(payload, dict):
        return _jsonrpc_error(None, -32600, "Invalid Request: expected JSON object.")

    method = str(payload.get("method") or "")
    req_id = payload.get("id")
    params = payload.get("params") if isinstance(payload.get("params"), dict) else {}

    # Notifications have no id or explicitly start with notifications/
    if method == "notifications/initialized" or (req_id is None and method.startswith("notifications/")):
        return None

    if method == "initialize":
        return _jsonrpc_result(
            req_id,
            {
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {
                    "tools": {"listChanged": False},
                    "resources": {"subscribe": False, "listChanged": False},
                },
                "serverInfo": {
                    "name": MCP_SERVER_NAME,
                    "version": MCP_SERVER_VERSION,
                },
            },
        )

    if method == "ping":
        return _jsonrpc_result(req_id, {})

    if method == "tools/list":
        return _jsonrpc_result(req_id, {"tools": list_mcp_tools()})

    if method == "tools/call":
        tool_name = str(params.get("name") or "").strip()
        arguments = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
        if not tool_name:
            return _jsonrpc_error(req_id, -32602, "Missing tool name in tools/call.")

        known_names = {str(d.get("name")) for d in AGENT_TOOL_DECLARATIONS}
        if tool_name not in known_names:
            return _jsonrpc_error(req_id, -32601, f"Unknown MolLab tool: '{tool_name}'.")

        conn = get_mollab_connection()
        cards: Dict[str, Dict[str, Any]] = {}
        try:
            result_data, summary = _execute_agent_tool(conn, tool_name, arguments, cards)
            out_obj = {"summary": summary, "result": result_data}
            return _jsonrpc_result(
                req_id,
                {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(out_obj, default=str, ensure_ascii=False),
                        }
                    ],
                    "isError": False,
                },
            )
        except Exception as exc:
            return _jsonrpc_result(
                req_id,
                {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps({"error": str(exc), "tool": tool_name}),
                        }
                    ],
                    "isError": True,
                },
            )
        finally:
            conn.close()

    if method == "resources/list":
        return _jsonrpc_result(req_id, {"resources": list_mcp_resources()})

    if method == "resources/read":
        uri = str(params.get("uri") or "").strip()
        if not uri:
            return _jsonrpc_error(req_id, -32602, "Missing resource URI in resources/read.")
        try:
            return _jsonrpc_result(req_id, _read_mcp_resource(uri))
        except KeyError as exc:
            return _jsonrpc_error(req_id, -32002, str(exc))

    if req_id is None:
        return None
    return _jsonrpc_error(req_id, -32601, f"Method not found: '{method}'.")


def get_mcp_info(base_url: str = "http://127.0.0.1:8003") -> Dict[str, Any]:
    """Return connection metadata and ready-to-copy client config snippets for MolLab MCP."""
    clean_base = (base_url or "http://127.0.0.1:8003").rstrip("/")
    endpoint_url = f"{clean_base}/mcp"
    repo_root = Path(__file__).resolve().parents[4]
    stdio_script = str(repo_root / "backend" / "scripts" / "mollab_mcp_stdio.py")
    py_unix = str(repo_root / "backend" / ".venv" / "bin" / "python")
    tools = list_mcp_tools()
    resources = list_mcp_resources()

    http_config = {
        "mcpServers": {
            "mollab": {
                "url": endpoint_url,
                "transport": "http",
            }
        }
    }
    stdio_config = {
        "mcpServers": {
            "mollab": {
                "command": py_unix,
                "args": [stdio_script],
            }
        }
    }
    return {
        "server_name": MCP_SERVER_NAME,
        "server_version": MCP_SERVER_VERSION,
        "protocol_version": MCP_PROTOCOL_VERSION,
        "endpoint_url": endpoint_url,
        "stdio_script": stdio_script,
        "tool_count": len(tools),
        "resource_count": len(resources),
        "tool_names": [t["name"] for t in tools],
        "http_client_config": http_config,
        "stdio_client_config": stdio_config,
    }
