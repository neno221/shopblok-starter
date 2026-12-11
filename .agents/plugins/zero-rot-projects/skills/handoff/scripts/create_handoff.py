#!/usr/bin/env python3
"""Create a fresh Antigravity continuation thread via ConversationService/CreateConversation."""

from __future__ import annotations

import argparse
import ipaddress
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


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


def build_prompt(
    next_step: str,
    workspace: str,
    summary: str,
    prev_conv_id: str,
    branch: str = "",
    cloud_fallback: bool = False,
) -> str:
    lines: list[str] = [
        "This is a fresh zero-rot continuation thread.",
    ]
    if branch:
        lines.append(f"Git branch: {branch}")
    if workspace:
        lines.append(f"Active workspace: {workspace}")
        lines.extend(
            [
                "",
                "Start by reading:",
                "1. `.agents/memory/PROJECT.md` (if present)",
                "2. `.agents/memory/STATUS.md`",
                "",
                "Do NOT read the full previous conversation transcript unless a specific detail is missing from memory files.",
            ]
        )
    elif cloud_fallback:
        lines.extend(
            [
                "",
                "Start by reading `.agents/memory/PROJECT.md` (if present) and `.agents/memory/STATUS.md` in the repository.",
            ]
        )
    if summary:
        lines.extend(["", "Handoff summary:", summary])
    if next_step:
        lines.extend(["", f"Immediate next step: {next_step}"])
    if prev_conv_id and not cloud_fallback:
        lines.extend(["", f"Previous thread reference (optional): conversation://{prev_conv_id}"])
    lines.extend(
        [
            "",
            "Keep this main thread lean by delegating heavy exploration, multi-file edits, and test runs to subagents (`invoke_subagent`, or `run_workflow` when available). Update `.agents/memory/STATUS.md` as milestones complete.",
        ]
    )
    return "\n".join(lines).strip()


def fetch_environment_id(addr: str, csrf: str, conv_id: str) -> str:
    """Best-effort lookup of metadata.environmentId from the current conversation (loopback-only, no proxies)."""
    safe_addr = validate_loopback_address(addr)
    if not safe_addr or not csrf or not conv_id:
        return ""
    try:
        req = urllib.request.Request(
            f"http://{safe_addr}/product.v1.ConversationService/GetConversation",
            data=json.dumps({"conversationId": conv_id}).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Connect-Protocol-Version": "1",
                "x-antigravity-csrf-token": csrf,
            },
            method="POST",
        )
        opener = build_direct_opener()
        with opener.open(req, timeout=1.5) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw) if raw.strip() else {}
        if not isinstance(data, dict):
            return ""
        conv = data.get("conversation") if isinstance(data.get("conversation"), dict) else data
        meta = conv.get("metadata") if isinstance(conv, dict) else {}
        if isinstance(meta, dict):
            return str(meta.get("environmentId") or "").strip()
    except Exception:
        pass
    return ""


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass

    parser = argparse.ArgumentParser(
        description="Spawn a fresh Antigravity continuation conversation."
    )
    parser.add_argument("--title", required=True, help="Title for the new conversation.")
    parser.add_argument(
        "--next-step",
        default="",
        help="Concise description of the immediate next step from STATUS.md.",
    )
    parser.add_argument(
        "--workspace",
        default="",
        help="Active workspace path containing .agents/memory/.",
    )
    parser.add_argument(
        "--branch",
        default="",
        help="Optional Git branch name (helpful in cloud/Remote Agent resume prompts).",
    )
    parser.add_argument(
        "--summary",
        default="",
        help="Optional inline summary (especially useful when no workspace is active).",
    )
    parser.add_argument(
        "--tags",
        default="handoff",
        help="Comma-separated conversation tags (default: handoff).",
    )
    parser.add_argument(
        "--model",
        default="",
        help="Optional model tier alias (flash_lite, flash, pro) or model ID.",
    )
    parser.add_argument(
        "--environment-id",
        default="",
        help="Optional environment ID to preserve when projectId is present (auto-fetched if omitted).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print the JSON payload without calling ConversationService.",
    )
    args = parser.parse_args()

    raw_addr = os.environ.get("ANTIGRAVITY_LS_ADDRESS", "").strip()
    csrf = os.environ.get("ANTIGRAVITY_CSRF_TOKEN", "").strip()
    project_id = os.environ.get("ANTIGRAVITY_PROJECT_ID", "").strip()
    prev_conv_id = os.environ.get("ANTIGRAVITY_CONVERSATION_ID", "").strip()

    safe_addr: str | None = None
    if raw_addr:
        safe_addr = validate_loopback_address(raw_addr)
        if safe_addr is None and not args.dry_run:
            print(
                json.dumps(
                    {
                        "created": False,
                        "fallback": False,
                        "error": "Refusing non-loopback or invalid ANTIGRAVITY_LS_ADDRESS.",
                    },
                    ensure_ascii=False,
                )
            )
            return 1

    tags = [t.strip() for t in args.tags.split(",") if t.strip()]
    if "handoff" not in tags:
        tags.insert(0, "handoff")

    is_cloud_fallback = not (safe_addr and csrf)
    prompt_text = build_prompt(
        next_step=args.next_step.strip(),
        workspace=args.workspace.strip(),
        summary=args.summary.strip(),
        prev_conv_id=prev_conv_id,
        branch=args.branch.strip(),
        cloud_fallback=is_cloud_fallback and not args.dry_run,
    )

    body: dict[str, object] = {
        "title": args.title.strip(),
        "tags": tags,
        "prompt": [{"text": prompt_text}],
    }
    has_project_id = bool(project_id and project_id != "outside-of-project")
    if has_project_id:
        body["projectId"] = project_id
        env_id = args.environment_id.strip() or os.environ.get("ANTIGRAVITY_ENVIRONMENT_ID", "").strip()
        if not env_id and not args.dry_run and safe_addr and csrf and prev_conv_id:
            env_id = fetch_environment_id(safe_addr, csrf, prev_conv_id)
        if env_id:
            body["environmentId"] = env_id
    if args.model.strip():
        body["model"] = args.model.strip()

    if args.dry_run:
        print(json.dumps({"dryRun": True, "request": body}, indent=2, ensure_ascii=False))
        return 0

    if is_cloud_fallback:
        fallback_out = {
            "created": False,
            "fallback": True,
            "mode": "manual-cloud-fallback",
            "reason": "Missing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN in environment (cloud sandbox or headless session).",
            "title": args.title.strip(),
            "tags": tags,
            "resumePrompt": prompt_text,
            "hint": (
                "Commit updated .agents/memory/ files to the active Git branch if working in a cloud repo, "
                "then share resumePrompt with the user to start the next Remote Agent task."
            ),
        }
        print(json.dumps(fallback_out, indent=2, ensure_ascii=False))
        return 0

    url = f"http://{safe_addr}/product.v1.ConversationService/CreateConversation"
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
            "x-antigravity-csrf-token": csrf,
        },
        method="POST",
    )

    try:
        opener = build_direct_opener()
        with opener.open(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace") if exc.fp else ""
        print(
            json.dumps(
                {
                    "created": False,
                    "fallback": False,
                    "error": f"HTTP {exc.code}: {exc.reason}",
                    "details": err_body[:500],
                    "hint": "If blocked by sandbox (HTTP 403 / port not allowed), rerun outside the sandbox.",
                },
                ensure_ascii=False,
            )
        )
        return 1
    except Exception as exc:
        print(
            json.dumps(
                {
                    "created": False,
                    "fallback": False,
                    "error": str(exc),
                    "hint": "If localhost was blocked by the terminal sandbox, rerun outside the sandbox.",
                },
                ensure_ascii=False,
            )
        )
        return 1

    conv = data.get("conversation") if isinstance(data, dict) else None
    if not isinstance(conv, dict):
        conv = data if isinstance(data, dict) else {}

    meta = conv.get("metadata") or {}
    out: dict[str, object] = {
        "created": True,
        "fallback": False,
        "id": conv.get("id", ""),
        "title": (conv.get("annotations") or {}).get("title") or args.title.strip(),
        "projectId": meta.get("projectId", ""),
        "tags": meta.get("tags", tags),
    }
    if meta.get("environmentId"):
        out["environmentId"] = meta.get("environmentId")
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
