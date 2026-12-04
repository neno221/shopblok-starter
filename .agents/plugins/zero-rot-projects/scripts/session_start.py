#!/usr/bin/env python3
"""SessionStart hook: inject concise .agents/memory/ project context if present."""

from __future__ import annotations

import sys
from pathlib import Path

from common import (
    configure_stdio,
    emit_json,
    load_config,
    normalize_path,
    read_stdin_json,
    resolve_workspace_paths,
)


def read_capped(path: Path, max_chars: int) -> str:
    try:
        text = path.read_text(encoding="utf-8", errors="replace").strip()
    except Exception:
        return ""
    if not text:
        return ""
    if len(text) <= max_chars:
        return text
    cutoff = text.rfind("\n", 0, max_chars)
    if cutoff < max_chars // 2:
        cutoff = max_chars
    clipped = text[:cutoff].rstrip()
    return f"{clipped}\n[... truncated to stay lean; read full file at {path} ...]"


def main() -> int:
    configure_stdio()
    try:
        payload = read_stdin_json()
        workspaces = [ws for ws in resolve_workspace_paths(payload) if ws.is_dir()]
        if not workspaces:
            cwd_raw = payload.get("cwd")
            cwd_path = normalize_path(cwd_raw) if isinstance(cwd_raw, str) else None
            if cwd_path is not None and cwd_path.is_dir():
                workspaces = [cwd_path]
        if not workspaces:
            emit_json({})
            return 0

        found_files: list[tuple[str, Path]] = []
        for ws in workspaces:
            mem_dir = ws / ".agents" / "memory"
            for name in ("PROJECT.md", "STATUS.md"):
                candidate = mem_dir / name
                if candidate.is_file():
                    found_files.append((name, candidate))

        if not found_files:
            emit_json({})
            return 0

        cfg = load_config()
        total_budget = max(800, int(cfg.get("sessionMaxChars", 6000)))
        header = (
            "[Zero-Rot Project Memory Loaded]\n"
            "Persistent workspace memory was found under `.agents/memory/`. "
            "Use this as your starting state, delegate heavy work to subagents "
            "(`invoke_subagent` / `run_workflow`), and keep `STATUS.md` updated.\n"
        )
        remaining = max(400, total_budget - len(header) - 200)
        per_file_budget = max(300, remaining // len(found_files))

        sections: list[str] = [header]
        for label, path in found_files:
            content = read_capped(path, per_file_budget)
            if content:
                sections.append(f"## {label} ({path})\n{content}")
            else:
                sections.append(f"## {label} ({path})\n(file is currently empty)")

        message = "\n\n".join(sections)
        if len(message) > total_budget:
            message = message[: total_budget - 40].rstrip() + "\n[... truncated for lean startup ...]"

        emit_json(
            {
                "injectSteps": [
                    {
                        "systemMessage": {
                            "systemMessage": message,
                        }
                    }
                ]
            }
        )
        return 0
    except Exception:
        emit_json({})
        return 0


if __name__ == "__main__":
    sys.exit(main())
