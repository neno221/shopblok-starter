<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

## Zero-Rot Project Memory & Handoff

This repository tracks durable project context and live working state under `.agents/memory/`:

- **Session start**: Read `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md` before planning, reviewing, or writing code.
- **Keep the main thread thin**: Delegate broad codebase/doc exploration to `invoke_subagent` (`research`) and heavy multi-file edits, builds, or test runs to `invoke_subagent` (`self`), asking for concise structured summaries.
- **Update memory at milestones**: After meaningful milestones, update `.agents/memory/STATUS.md` (and `PROJECT.md` only when durable architecture, commands, or decisions change). In cloud / Remote Agent runs, commit `.agents/memory/` updates to the active working branch so state survives ephemeral sandboxes.
- **Fresh-thread handoffs**: After a major milestone or when context grows heavy, distill state into `.agents/memory/STATUS.md` and run the `handoff` skill (on Linux/cloud: `python3 -B .agents/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py --title "..." --next-step "..." --workspace "$PWD" --branch "$(git branch --show-current)"`; on Windows, use `uv run --no-project --offline --quiet python -B` per `handoff/SKILL.md`) to spawn a local continuation thread or produce a paste-ready cloud resume prompt.
