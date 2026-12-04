---
name: project-init
description: >-
  Scaffolds or carefully updates persistent workspace memory files
  (.agents/memory/PROJECT.md and .agents/memory/STATUS.md) using a research
  subagent so architectural context and working state survive across fresh
  threads. Use when initializing a project for zero-rot memory or refreshing
  stale memory files without overwriting existing notes.
---

# Project Memory Init

Create or update `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md` in
the active workspace without flooding the main thread or clobbering existing
notes.

## Steps

1. **Confirm the workspace root.**
   - Use the active workspace directory. If no workspace is active, ask the user
     which project directory to initialize before writing files.

2. **Check for existing memory files first.**
   - Inspect whether `<workspace>/.agents/memory/PROJECT.md` and
     `<workspace>/.agents/memory/STATUS.md` already exist.
   - **Never overwrite existing notes carelessly.** If either file exists, read
     it completely and preserve user-authored decisions, constraints, and active
     tasks. Merge or append verified findings rather than replacing substantive
     sections.

3. **Survey the repository in a `research` subagent.**
   - Call `invoke_subagent` with `TypeName: "research"` and a focused prompt to
     inspect:
     - Top-level directory structure and primary language/framework/tooling
     - Build, test, lint, and dev commands (from manifests, Makefile, scripts,
       or CI configs)
     - Core architectural modules and coding conventions
     - Current `git status` / recent commits (if a git repo)
   - Ask the subagent to return a concise summary (under 100 lines) with no raw
     file dumps.

4. **Create or update `.agents/memory/PROJECT.md`.**
   - Keep it durable and concise (target <= 120 lines so `SessionStart` stays
     lean):

     ```markdown
     # Project Memory

     ## Overview
     - **Purpose**: <1–2 sentence summary>
     - **Stack**: <languages, frameworks, key tools>

     ## Key Paths
     - `<dir/file>`: <role>

     ## Commands
     - **Build**: `<cmd>`
     - **Test**: `<cmd>`
     - **Lint / Format**: `<cmd>`

     ## Architecture & Conventions
     - <concise bullet points>

     ## Key Decisions
     - YYYY-MM-DD: <decision and brief rationale>
     ```

5. **Create or update `.agents/memory/STATUS.md`.**
   - Keep it focused on immediately actionable working state:

     ```markdown
     # Project Status

     - **Last Updated**: YYYY-MM-DD
     - **Active Goal**: <current objective>

     ## Completed
     - <done items>

     ## In Progress & Modified Files
     - `<path>`: <what changed / current state>

     ## Blockers & Open Questions
     - <none or concise bullets>

     ## Exact Next Steps
     1. <first concrete step for a fresh thread>
     2. <second concrete step>
     ```

6. **Verify and report.**
   - Confirm both files exist and are readable.
   - Summarize what was created or updated, and mention that the user can choose
     to commit `.agents/memory/` (shared team memory) or add it to
     `.gitignore` (local personal memory) — do not modify `.gitignore` unless
     asked.
   - Note that for **Antigravity Remote Agents (cloud sandboxes)**,
     `.agents/memory/` should be committed to the repository/branch (not
     `.gitignore`d) so memory persists across ephemeral cloud runs.
