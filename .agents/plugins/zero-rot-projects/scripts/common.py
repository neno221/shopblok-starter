#!/usr/bin/env python3
"""Shared helpers for Zero-Rot Projects lifecycle hooks."""

from __future__ import annotations

import datetime as dt
import hashlib
import ipaddress
import json
import os
import re
import secrets
import stat
import sys
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_CONFIG: dict[str, Any] = {
    "maxSteps": 45,
    "maxTranscriptKb": 350,
    "maxTranscriptLines": 120,
    "sessionMaxChars": 10000,
    "oncePerConversation": False,
}

_O_NOFOLLOW = getattr(os, "O_NOFOLLOW", 0)


def validate_loopback_address(addr: str) -> str | None:
    """Return normalized loopback `host:port` for ANTIGRAVITY_LS_ADDRESS, or None if invalid/non-loopback."""
    raw = (addr or "").strip()
    if not raw or any(ch in raw for ch in ("/", "?", "#", "@", "\r", "\n", "\x00")):
        return None
    try:
        parsed = urllib.parse.urlsplit(f"http://{raw}")
    except Exception:
        return None
    if parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
        return None
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        return None
    try:
        port = parsed.port
    except ValueError:
        return None
    if port is None or not (1 <= port <= 65535):
        return None
    if hostname == "localhost":
        return f"localhost:{port}"
    try:
        ip = ipaddress.ip_address(hostname)
    except ValueError:
        return None
    if not ip.is_loopback:
        return None
    if ip.version == 6:
        return f"[{ip.compressed}]:{port}"
    return f"{ip.compressed}:{port}"


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def build_direct_opener() -> urllib.request.OpenerDirector:
    """Build a urllib opener that bypasses all environment proxies and refuses HTTP redirects."""
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirectHandler())


def configure_stdio() -> None:
    if hasattr(sys.stdin, "reconfigure"):
        try:
            sys.stdin.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass


def read_stdin_json() -> dict[str, Any]:
    raw = sys.stdin.read()
    if not raw or not raw.strip():
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def emit_json(obj: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def plugin_root() -> Path:
    env_root = os.environ.get("PLUGIN_ROOT", "").strip()
    if env_root:
        return Path(env_root)
    return Path(__file__).resolve().parent.parent


def _parse_int(val: Any, fallback: int) -> int:
    try:
        parsed = int(val)
        return parsed if parsed >= 0 else fallback
    except Exception:
        return fallback


def _parse_bool(val: Any, fallback: bool) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("1", "true", "yes", "on"):
            return True
        if low in ("0", "false", "no", "off"):
            return False
    return fallback


def load_config() -> dict[str, Any]:
    cfg = dict(DEFAULT_CONFIG)
    candidates: list[Path] = [plugin_root() / "thresholds.json"]
    plugin_data = os.environ.get("PLUGIN_DATA", "").strip()
    if plugin_data:
        candidates.append(Path(plugin_data) / "thresholds.json")

    for path in candidates:
        try:
            if path.is_file() and not path.is_symlink():
                loaded = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    for key in DEFAULT_CONFIG:
                        if key in loaded:
                            cfg[key] = loaded[key]
        except Exception:
            pass

    if "ZERO_ROT_MAX_STEPS" in os.environ:
        cfg["maxSteps"] = _parse_int(os.environ["ZERO_ROT_MAX_STEPS"], cfg["maxSteps"])
    else:
        cfg["maxSteps"] = _parse_int(cfg["maxSteps"], DEFAULT_CONFIG["maxSteps"])

    if "ZERO_ROT_MAX_TRANSCRIPT_KB" in os.environ:
        cfg["maxTranscriptKb"] = _parse_int(
            os.environ["ZERO_ROT_MAX_TRANSCRIPT_KB"], cfg["maxTranscriptKb"]
        )
    else:
        cfg["maxTranscriptKb"] = _parse_int(
            cfg["maxTranscriptKb"], DEFAULT_CONFIG["maxTranscriptKb"]
        )

    if "ZERO_ROT_MAX_TRANSCRIPT_LINES" in os.environ:
        cfg["maxTranscriptLines"] = _parse_int(
            os.environ["ZERO_ROT_MAX_TRANSCRIPT_LINES"], cfg["maxTranscriptLines"]
        )
    else:
        cfg["maxTranscriptLines"] = _parse_int(
            cfg["maxTranscriptLines"], DEFAULT_CONFIG["maxTranscriptLines"]
        )

    if "ZERO_ROT_SESSION_MAX_CHARS" in os.environ:
        cfg["sessionMaxChars"] = _parse_int(
            os.environ["ZERO_ROT_SESSION_MAX_CHARS"], cfg["sessionMaxChars"]
        )
    else:
        cfg["sessionMaxChars"] = _parse_int(
            cfg["sessionMaxChars"], DEFAULT_CONFIG["sessionMaxChars"]
        )

    if "ZERO_ROT_ONCE_PER_CONVERSATION" in os.environ:
        cfg["oncePerConversation"] = _parse_bool(
            os.environ["ZERO_ROT_ONCE_PER_CONVERSATION"], cfg["oncePerConversation"]
        )
    else:
        cfg["oncePerConversation"] = _parse_bool(
            cfg["oncePerConversation"], DEFAULT_CONFIG["oncePerConversation"]
        )

    return cfg


def normalize_path(raw_path: str) -> Path | None:
    if not raw_path or not isinstance(raw_path, str):
        return None
    text = raw_path.strip()
    if not text:
        return None
    if text.lower().startswith("file://"):
        parsed = urllib.parse.urlparse(text)
        unquoted = urllib.parse.unquote(parsed.path)
        if os.name == "nt" and re.match(r"^/[A-Za-z]:", unquoted):
            unquoted = unquoted[1:]
        text = unquoted
    try:
        return Path(text).expanduser()
    except Exception:
        return None


def resolve_workspace_paths(payload: dict[str, Any]) -> list[Path]:
    raw_list = payload.get("workspacePaths")
    if not isinstance(raw_list, list):
        return []
    seen: set[str] = set()
    result: list[Path] = []
    for item in raw_list:
        if not isinstance(item, str):
            continue
        p = normalize_path(item)
        if p is None:
            continue
        key = str(p).lower() if os.name == "nt" else str(p)
        if key not in seen:
            seen.add(key)
            result.append(p)
    return result


def _uid_suffix() -> str:
    if hasattr(os, "getuid"):
        return str(os.getuid())
    raw = os.environ.get("USERNAME") or os.environ.get("USER") or "user"
    return re.sub(r"[^A-Za-z0-9._-]", "_", raw)[:48] or "user"


def _ensure_private_dir(base: Path) -> Path | None:
    """Create/verify `base` as a non-symlink directory owned by the current UID with 0o700 mode."""
    try:
        if base.is_symlink():
            return None
        try:
            os.makedirs(base, mode=0o700, exist_ok=True)
        except OSError:
            return None
        st = os.lstat(base)
        if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode):
            return None
        if hasattr(os, "getuid"):
            if st.st_uid != os.getuid():
                return None
            if (st.st_mode & 0o077) != 0:
                os.chmod(base, 0o700)
                st = os.lstat(base)
                if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or (st.st_mode & 0o077) != 0:
                    return None
        return base
    except Exception:
        return None


def marker_dir() -> Path | None:
    plugin_data = os.environ.get("PLUGIN_DATA", "").strip()
    if plugin_data:
        verified = _ensure_private_dir(Path(plugin_data) / "handoff-markers")
        if verified is not None:
            return verified
    return _ensure_private_dir(Path(tempfile.gettempdir()) / f"zero-rot-projects-markers-{_uid_suffix()}")


def marker_path_for(payload: dict[str, Any]) -> Path | None:
    directory = marker_dir()
    if directory is None:
        return None
    conv_id = str(payload.get("conversationId") or "").strip()
    if conv_id:
        safe = re.sub(r"[^A-Za-z0-9._-]", "_", conv_id)[:96]
        if safe and safe not in (".", ".."):
            return directory / f"{safe}.json"
    transcript = str(payload.get("transcriptPath") or "").strip()
    if transcript:
        digest = hashlib.sha256(transcript.encode("utf-8", "replace")).hexdigest()[:24]
        return directory / f"tx_{digest}.json"
    return None


def load_marker(path: Path | None) -> dict[str, Any]:
    if path is None:
        return {}
    try:
        if path.is_symlink():
            return {}
        fd = os.open(path, os.O_RDONLY | _O_NOFOLLOW)
        try:
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode):
                return {}
            if hasattr(os, "getuid") and st.st_uid != os.getuid():
                return {}
            with os.fdopen(fd, "r", encoding="utf-8") as fh:
                fd = -1
                data = json.loads(fh.read(262_144))
            return data if isinstance(data, dict) else {}
        finally:
            if fd != -1:
                os.close(fd)
    except Exception:
        return {}


def save_marker(path: Path | None, data: dict[str, Any]) -> None:
    if path is None:
        return
    if _ensure_private_dir(path.parent) is None:
        return
    try:
        if path.is_symlink():
            return
    except OSError:
        return
    tmp = path.parent / f".{path.name}.tmp.{os.getpid()}.{secrets.token_hex(8)}"
    fd = -1
    try:
        encoded = json.dumps(data, indent=2, ensure_ascii=False).encode("utf-8")
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | _O_NOFOLLOW
        fd = os.open(tmp, flags, 0o600)
        with os.fdopen(fd, "wb") as fh:
            fd = -1
            fh.write(encoded)
        if path.is_symlink():
            tmp.unlink(missing_ok=True)
            return
        os.replace(tmp, path)
    except Exception:
        if fd != -1:
            try:
                os.close(fd)
            except Exception:
                pass
        try:
            tmp.unlink(missing_ok=True)
        except Exception:
            pass


def inspect_transcript(transcript_raw: str) -> tuple[int, int]:
    """Return (size_bytes, line_count) for transcriptPath, or (0, 0) if unreadable."""
    p = normalize_path(transcript_raw)
    if p is None or not p.is_file():
        return (0, 0)
    try:
        size_bytes = p.stat().st_size
        if size_bytes == 0:
            return (0, 0)
        lines = 0
        ends_with_nl = False
        with p.open("rb") as fh:
            while True:
                chunk = fh.read(65536)
                if not chunk:
                    break
                lines += chunk.count(b"\n")
                ends_with_nl = chunk.endswith(b"\n")
        if not ends_with_nl:
            lines += 1
        return (size_bytes, lines)
    except Exception:
        return (0, 0)


def detect_child_conversation(
    payload: dict[str, Any], marker: dict[str, Any]
) -> tuple[bool, bool]:
    """Return (is_child, marker_changed)."""
    if isinstance(marker.get("isChild"), bool):
        return (marker["isChild"], False)

    # Fast local signals first (payload or environment).
    if payload.get("parentConversationId") or payload.get("isSubagent"):
        marker["isChild"] = True
        return (True, True)
    if os.environ.get("ANTIGRAVITY_PARENT_CONVERSATION_ID", "").strip():
        marker["isChild"] = True
        return (True, True)
    if os.environ.get("ANTIGRAVITY_SUBAGENT", "").strip().lower() in ("1", "true", "yes"):
        marker["isChild"] = True
        return (True, True)

    # Optional one-time cached check against local ConversationService (loopback-only, no proxies).
    conv_id = str(payload.get("conversationId") or "").strip()
    addr = validate_loopback_address(os.environ.get("ANTIGRAVITY_LS_ADDRESS", ""))
    csrf = os.environ.get("ANTIGRAVITY_CSRF_TOKEN", "").strip()
    skip_ls = os.environ.get("ZERO_ROT_SKIP_LS_CHECK", "").strip().lower() in (
        "1",
        "true",
        "yes",
    )
    if conv_id and addr and csrf and not skip_ls:
        try:
            req = urllib.request.Request(
                f"http://{addr}/product.v1.ConversationService/GetConversation",
                data=json.dumps({"conversationId": conv_id}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Connect-Protocol-Version": "1",
                    "x-antigravity-csrf-token": csrf,
                },
                method="POST",
            )
            opener = build_direct_opener()
            with opener.open(req, timeout=0.4) as resp:
                data = json.loads(resp.read().decode("utf-8", "replace"))
            conv = data.get("conversation") if isinstance(data.get("conversation"), dict) else data
            meta = conv.get("metadata") if isinstance(conv, dict) else {}
            if isinstance(meta, dict):
                parent_id = str(meta.get("parentConversationId") or "").strip()
                root_id = str(meta.get("rootConversationId") or "").strip()
                is_child = bool(parent_id) or (bool(root_id) and root_id != conv_id)
                marker["isChild"] = is_child
                return (is_child, True)
        except Exception:
            pass

    return (False, False)


def evaluate_handoff_guard(
    payload: dict[str, Any], event_name: str
) -> tuple[bool, str]:
    """Check whether this invocation crossed a new handoff threshold band.

    Returns (should_trigger, message). Persists the per-conversation marker
    immediately before returning True so repeat calls never loop.
    """
    cfg = load_config()
    m_path = marker_path_for(payload)
    marker = load_marker(m_path)

    is_child, child_changed = detect_child_conversation(payload, marker)
    if child_changed:
        save_marker(m_path, marker)
    if is_child:
        return (False, "")

    steps = _parse_int(payload.get("initialNumSteps"), 0)
    size_bytes, line_count = inspect_transcript(str(payload.get("transcriptPath") or ""))
    size_kb = size_bytes / 1024.0

    bands: list[int] = []
    reasons: list[str] = []

    max_steps = cfg["maxSteps"]
    if max_steps > 0 and steps >= max_steps:
        bands.append(steps // max_steps)
        reasons.append(f"steps={steps} (limit {max_steps})")

    max_kb = cfg["maxTranscriptKb"]
    if max_kb > 0 and size_kb >= max_kb:
        bands.append(int(size_kb // max_kb))
        reasons.append(f"transcript={size_kb:.0f}KB (limit {max_kb}KB)")

    max_lines = cfg["maxTranscriptLines"]
    if max_lines > 0 and line_count >= max_lines:
        bands.append(line_count // max_lines)
        reasons.append(f"lines={line_count} (limit {max_lines})")

    current_band = max(bands) if bands else 0
    if current_band <= 0:
        return (False, "")

    last_band = _parse_int(marker.get("lastBand"), 0)
    if cfg["oncePerConversation"] and last_band >= 1:
        return (False, "")
    if current_band <= last_band:
        return (False, "")

    # Persist marker BEFORE returning so neither PreInvocation nor Stop repeats this band.
    marker["conversationId"] = str(payload.get("conversationId") or "")
    marker["lastBand"] = current_band
    marker["lastEvent"] = event_name
    marker["lastTriggeredMetrics"] = {
        "steps": steps,
        "transcriptKb": round(size_kb, 1),
        "transcriptLines": line_count,
    }
    marker["updatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    save_marker(m_path, marker)

    workspaces = resolve_workspace_paths(payload)
    has_workspace = any(ws.is_dir() for ws in workspaces)
    if not has_workspace:
        cwd_raw = payload.get("cwd")
        cwd_path = normalize_path(cwd_raw) if isinstance(cwd_raw, str) else None
        if cwd_path is not None and cwd_path.is_dir():
            has_workspace = True

    metrics_str = ", ".join(reasons)

    if has_workspace:
        msg = (
            f"[Zero-Rot Context Guard] Context threshold crossed ({metrics_str}). "
            "To prevent context rot, pause heavy work in this thread: "
            "1) Distill the current goal, completed work, modified files, blockers, and exact next steps "
            "into `.agents/memory/STATUS.md` (and update `.agents/memory/PROJECT.md` if durable decisions changed). "
            "2) Run the `handoff` skill (`create_handoff.py`), which automatically spawns a fresh local "
            "continuation conversation when `ANTIGRAVITY_LS_ADDRESS` is available in your terminal, or returns "
            "a paste-ready cloud resume prompt when running in a cloud/Remote Agent environment. "
            "3) In cloud/Remote Agent sessions, commit updated `.agents/memory/` files to the active working "
            "branch so memory persists across ephemeral sandboxes, then share the new thread link (or resume "
            "prompt) with the user."
        )
    else:
        msg = (
            f"[Zero-Rot Context Guard] Context threshold crossed ({metrics_str}). "
            "To prevent context rot, pause heavy work in this thread and run the `handoff` skill "
            "(`create_handoff.py` with a crisp `--summary`): it automatically spawns a fresh local "
            "continuation conversation when `ANTIGRAVITY_LS_ADDRESS` is available in your terminal, or returns "
            "a paste-ready cloud resume prompt when running in a cloud/Remote Agent environment. "
            "Share the new thread link (or resume prompt) with the user."
        )

    return (True, msg)
