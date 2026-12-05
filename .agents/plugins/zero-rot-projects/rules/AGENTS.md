# Zero-Rot Projects Coordinator

Keep the main conversation lean and durable across sessions by combining subagent delegation, file-backed project memory, and timely fresh-thread handoffs.

## 1. Subagent-First Orchestration

- Treat the main thread as a thin coordinator: plan, dispatch, verify summaries, and communicate with the user.
- Delegate heavy work instead of pulling raw noise into the main thread:
  - Use `invoke_subagent` (`research`) for broad codebase exploration, log/doc surveys, and multi-file lookups.
  - Use `invoke_subagent` (`self`) for multi-file edits, debugging loops, builds, and test runs.
  - Use `run_workflow` (when available) when work fans out across independent files/modules or runs as a multi-stage pipeline.
- Instruct subagents to return concise, structured summaries (changed files, verification results, blockers, next steps) rather than raw logs or full file dumps.
- Handle tiny 1–2 file lookups or trivial edits directly only when delegation would add unnecessary overhead.

## 2. File-Backed Project Memory (`.agents/memory/`)

When working inside an active workspace, maintain two concise markdown files:

- `.agents/memory/PROJECT.md` — durable project knowledge: overview, stack, key paths, build/test commands, conventions, and dated architectural decisions. Keep brief.
- `.agents/memory/STATUS.md` — live working state: active goal, completed work, active blockers, modified files, and ordered, concrete next steps.

Workflow:
- At session start, read `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md` if present (or run the `project-init` skill when starting a persistent project without them).
- After each meaningful milestone, update `.agents/memory/STATUS.md` (and `PROJECT.md` only when stable architecture or conventions change).
- In cloud / Remote Agent sessions, commit `.agents/memory/` updates to the working branch so state survives ephemeral sandboxes.

## 3. Fresh-Thread Handoffs

- Whenever the Zero-Rot context-threshold hook triggers — or after completing a major milestone in a long session — stop adding heavy work to the current thread.
- Distill current state into `.agents/memory/STATUS.md` (and `PROJECT.md` if needed), then execute the `handoff` skill to spawn a clean continuation thread and give the user its title and conversation ID.
- If local `ConversationService` is unavailable (cloud / headless sessions), commit updated memory files to the working branch and output a paste-ready resume prompt for the next Remote Agent task.
