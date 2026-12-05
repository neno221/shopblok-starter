# Zero-Rot Projects

A global Antigravity plugin for a **Claude Projects + zero-context-rot** workflow:

1. **Subagent-first coordinator rule (`rules/AGENTS.md`)** — keeps your main thread thin by delegating heavy exploration, multi-file edits, debugging, and test runs to fresh `invoke_subagent` calls (or `run_workflow` pipelines when available).
2. **File-backed workspace memory (`.agents/memory/`)** — durable project context (`PROJECT.md`) and live task state (`STATUS.md`) stored right in your workspace.
3. **Automatic lifecycle hooks (`hooks.json`)** — injects capped memory on `SessionStart` and triggers a clean fresh-thread handoff via `ConversationService/CreateConversation` when context grows heavy.

## What's Included

- `rules/AGENTS.md` — Always-on coordinator discipline (plain markdown, concise).
- `skills/project-init/SKILL.md` — Scaffolds or updates `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md` via a `research` subagent without clobbering existing notes.
- `skills/handoff/SKILL.md` (+ `scripts/create_handoff.py`) — Distills progress into `.agents/memory/STATUS.md` and spawns a fresh continuation conversation with `tags: ["handoff"]`.
- `hooks.json` + Python 3 stdlib scripts (`scripts/`):
  - `SessionStart` (`scripts/session_start.py`) — Injects a strictly size-capped summary/pointer to `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md` if present; stays silent (`{}`) otherwise.
  - `PreInvocation` (`scripts/pre_invocation.py`) & `Stop` (`scripts/stop_handoff.py`) — Monitor `initialNumSteps` and `transcriptPath` size/line count, skip subagent/child conversations, and trigger a handoff reminder **at most once per threshold crossing** using per-conversation marker files and `continuationActive` checks.

## Project Memory Files

Inside any workspace you work on, keep two lightweight markdown files:

```text
<workspace>/
└── .agents/
    └── memory/
        ├── PROJECT.md   # Stable overview, stack, commands, architecture, dated decisions
        └── STATUS.md    # Active goal, completed work, modified files, blockers, exact next steps
```

- Run the `project-init` skill in a workspace to bootstrap them cleanly.
- Commit `.agents/memory/` if you want shared team memory, or add `.agents/memory/` to `.gitignore` for personal local memory.

## Tuning Context Thresholds

Default thresholds live in `thresholds.json` at the plugin root:

```json
{
  "maxSteps": 45,
  "maxTranscriptKb": 350,
  "maxTranscriptLines": 120,
  "sessionMaxChars": 10000,
  "oncePerConversation": false
}
```

You can tune thresholds in any of three ways (in increasing order of precedence):

1. Edit `thresholds.json` in `~/.gemini/config/plugins/zero-rot-projects/thresholds.json`.
2. Create `$PLUGIN_DATA/thresholds.json` (persists across plugin updates).
3. Set environment variables:
   - `ZERO_ROT_MAX_STEPS` — `initialNumSteps` threshold (set `0` to disable this check).
   - `ZERO_ROT_MAX_TRANSCRIPT_KB` — `transcriptPath` file size threshold in KB (`0` to disable).
   - `ZERO_ROT_MAX_TRANSCRIPT_LINES` — `transcriptPath` line count threshold (`0` to disable).
   - `ZERO_ROT_SESSION_MAX_CHARS` — maximum characters injected by `SessionStart` (redistributed across memory files so smaller files don't waste budget).
   - `ZERO_ROT_ONCE_PER_CONVERSATION` — set `true`/`1` to fire only once per conversation instead of once per threshold band (`1x`, `2x`, ...).

### Anti-Loop & Subagent Safety

- **Per-conversation markers**: Stored in `$PLUGIN_DATA/handoff-markers/` (falling back to `<OS temp>/zero-rot-projects-markers/`). Both `PreInvocation` and `Stop` share the same marker and record the triggered threshold band before emitting output, so a crossing never fires twice.
- **`Stop` guardrails**: Only triggers when `terminationReason == "NO_TOOL_CALL"`, `continuationActive` is falsy, and `fullyIdle` is not `false`.
- **Child/subagent skip**: Checks payload/env markers and performs a single cached `GetConversation` check (`metadata.parentConversationId` / `metadata.rootConversationId`) with a 400ms timeout so subagent threads are not interrupted mid-task.

### Disabling Individual Hooks

In `hooks.json`, `zero-rot-session-memory` and `zero-rot-handoff-guard` are separate named hooks — add `"enabled": false` to either block if you want to disable just one without turning off the whole plugin.

## Using with Antigravity Remote Agents (Cloud Sandboxes)

Because Google-managed Remote Agent sandboxes start from a clean Linux container cloned from your repository and do not automatically load desktop plugins under `~/.gemini/config/plugins/` or `.agents/plugins/`:

1. **Add a concise Zero-Rot section to the repository's root `AGENTS.md`:**
   Root `AGENTS.md` is auto-loaded into every Remote Agent session and instructs the agent to read `.agents/memory/PROJECT.md` + `STATUS.md` at startup, delegate heavy work via `invoke_subagent`, update & commit memory at milestones, and run `create_handoff.py` when handing off.
2. **Register `handoff` and `project-init` as synced cloud skills (and keep the plugin vendored under `.agents/plugins/zero-rot-projects/`):**
   Saving both skills to your account skill library (`~/.gemini/skills/`) makes them directly discoverable via `list_skills` / `lookup_skill` in cloud runs, while the vendored plugin keeps `hooks.json` and scripts available locally and in-repo.
3. **Commit `.agents/memory/` to your working branch:**
   Keep `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md` tracked in Git (not `.gitignore`d) so project memory persists across ephemeral cloud sandboxes.
4. **Automatic cloud-aware behavior:**
   - `hooks.json` passes `-B` (no `__pycache__`) and falls back cleanly from `uv` to `python3` / `python` on Linux containers without `uv`.
   - `SessionStart` falls back to `cwd` if `workspacePaths` is empty in a cloud payload.
   - When `ANTIGRAVITY_LS_ADDRESS` is unavailable, context-guard hooks and `create_handoff.py` automatically switch to **cloud fallback mode**: prompting the agent to commit updated `.agents/memory/` files to the active branch and output a paste-ready resume prompt for your next Remote Agent task.

## Python Runner Note (Windows & Cross-Platform)

`hooks.json` invokes the Python 3 scripts via a cross-platform fallback chain with `-B` (avoiding `__pycache__` writes inside tracked repos):

```text
uv run --no-project --offline --quiet python -B scripts/<script>.py || python3 -B scripts/<script>.py || python -B scripts/<script>.py
```

- On Windows machines with `uv`, this runs first and avoids the Microsoft Store `WindowsApps\python.exe` App Execution Alias shadowing a real Python installation.
- On Linux/macOS machines and Google-managed cloud sandboxes without `uv`, it cleanly falls back to `python3` (or `python`).

## `CreateConversation` Sandbox & Permissions

The `handoff` skill calls the local Antigravity language server at:

```text
http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation
```

- Because the terminal sandbox may restrict HTTP requests to `localhost` (returning connection refused, `"Port ... not allowed for HTTP"`, or HTTP `403`), Antigravity may prompt you once to approve running `create_handoff.py` (or `curl`) outside the sandbox.
- Tip: If you hand off frequently, you can allowlist the `create_handoff.py` command prefix (or `curl` to `localhost` if you prefer raw `curl`) in your Antigravity command allowlist so handoffs run with zero friction.
