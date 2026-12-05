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


def clip_text(text: str, path: Path, max_chars: int) -> str:
    if not text or max_chars <= 0:
        return ""
    if len(text) <= max_chars:
        return text
    suffix = f"\n[... truncated to stay lean; read full file at {path} ...]"
    if max_chars <= len(suffix):
        return suffix.lstrip("\n")[:max_chars]
    limit = max_chars - len(suffix)
    cutoff = text.rfind("\n", 0, limit)
    if cutoff < limit // 2:
        cutoff = limit
    clipped = text[:cutoff].rstrip()
    return f"{clipped}{suffix}"


def allocate_budgets(lengths: list[int], total_budget: int, min_per_file: int = 300) -> list[int]:
    """Distribute total_budget across files without wasting smaller files' unused quota."""
    n = len(lengths)
    if n == 0:
        return []
    budgets = [0] * n
    unassigned = set(range(n))
    remaining = max(total_budget, min_per_file * n)
    while unassigned:
        share = max(min_per_file, remaining // len(unassigned))
        settled = [i for i in unassigned if lengths[i] <= share]
        if not settled:
            even = remaining // len(unassigned)
            rem = remaining % len(unassigned)
            for idx, i in enumerate(sorted(unassigned)):
                budgets[i] = max(min_per_file, even + (1 if idx < rem else 0))
            break
        for i in settled:
            budgets[i] = lengths[i]
            remaining = max(0, remaining - lengths[i])
            unassigned.remove(i)
    return budgets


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
        total_budget = max(800, int(cfg.get("sessionMaxChars", 10000)))
        header = (
            "[Zero-Rot Project Memory Loaded]\n"
            "Persistent workspace memory was found under `.agents/memory/`. "
            "Use this as your starting state, delegate heavy work to subagents "
            "(`invoke_subagent`, or `run_workflow` when available), and keep `STATUS.md` updated.\n"
        )

        loaded: list[tuple[str, Path, str, str]] = []
        overhead = len(header)
        for label, path in found_files:
            try:
                raw = path.read_text(encoding="utf-8", errors="replace").strip()
            except Exception:
                raw = ""
            heading = f"## {label} ({path})\n"
            overhead += len(heading) + 2  # +2 for "\n\n" join separator
            loaded.append((label, path, heading, raw))

        available = max(0, total_budget - overhead)
        min_per_file = min(300, available // len(loaded))
        lengths = [len(raw) if raw else len("(file is currently empty)") for _, _, _, raw in loaded]
        budgets = allocate_budgets(lengths, available, min_per_file=min_per_file)

        sections: list[str] = [header]
        for (_, path, heading, raw), file_budget in zip(loaded, budgets):
            if not raw:
                sections.append(f"{heading}(file is currently empty)")
            elif file_budget <= 0:
                sections.append(f"{heading}[... omitted to stay lean; read full file at {path} ...]")
            else:
                sections.append(f"{heading}{clip_text(raw, path, file_budget)}")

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
