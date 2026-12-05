---
name: handoff
description: >-
  Distills current session progress into .agents/memory/STATUS.md (and
  PROJECT.md if durable architecture or decisions changed), then creates a fresh
  continuation conversation via ConversationService/CreateConversation so work
  resumes with zero context rot. Use when the auto-handoff hook triggers, after
  a major milestone, or when the user asks to hand off to a clean thread.
---

# Fresh-Thread Handoff

Transfer active work cleanly into a brand-new conversation thread so context
stays sharp and fast.

## Steps

1. **Distill state to project memory (when in a workspace).**
   - Create `.agents/memory/` if it does not exist yet.
   - Update `.agents/memory/STATUS.md` so a fresh agent with zero prior chat
     history can resume immediately:
     - **Active Goal**: concise 1–2 sentence target
     - **Completed**: verified accomplishments from this thread
     - **In Progress & Modified Files**: exact file paths and current state
       (including whether tests/builds pass)
     - **Blockers & Open Questions**: unresolved issues or user decisions needed
     - **Exact Next Steps**: numbered, concrete, immediately executable steps
     - **Handoff Reference**: current conversation ID
       (`$ANTIGRAVITY_CONVERSATION_ID`, if available) for optional lookup only
   - Update `.agents/memory/PROJECT.md` **only** if new durable architecture,
     commands, conventions, or decisions were established.

2. **Create the fresh continuation conversation (or generate a cloud resume prompt).**
   - Run the bundled cross-platform helper script
     [create_handoff.py](./scripts/create_handoff.py) (Python 3 stdlib; handles
     JSON escaping cleanly on Windows, macOS, and Linux). Resolve its path from
     the vendored workspace plugin
     `.agents/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py`,
     the synced cloud skill directory
     `~/.gemini/skills/handoff/scripts/create_handoff.py`, or the global
     desktop install
     `~/.gemini/config/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py`.

     **Linux / macOS / Cloud Sandboxes:**
     ```bash
     python3 -B .agents/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py \
       --title "<Project/Topic> - <Next Milestone> (handoff)" \
       --next-step "<1-sentence summary of Step 1 in STATUS.md>" \
       --workspace "<active-workspace-path-or-omit>" \
       --branch "$(git branch --show-current 2>/dev/null || true)" \
       --tags "handoff"
     ```
     *(If not vendored in the workspace, use
     `~/.gemini/skills/handoff/scripts/create_handoff.py` in cloud sandboxes or
     `~/.gemini/config/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py`
     on desktop.)*

     **Windows (PowerShell):**
     ```powershell
     uv run --no-project --offline --quiet python -B "$HOME/.gemini/config/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py" `
       --title "<Project/Topic> - <Next Milestone> (handoff)" `
       --next-step "<1-sentence summary of Step 1 in STATUS.md>" `
       --workspace "<active-workspace-path-or-omit>" `
       --tags "handoff"
     ```
     *(Or point to `.agents/plugins/zero-rot-projects/skills/handoff/scripts/create_handoff.py` if vendored in the workspace; `python -B` also works directly if Python 3 is on `PATH`.)*

   - **What the helper sends to `ConversationService/CreateConversation`:**
     - Endpoint: `POST http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation`
     - Headers:
       - `Content-Type: application/json`
       - `Connect-Protocol-Version: 1`
       - `x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN`
     - Body:
       - `projectId`: `$ANTIGRAVITY_PROJECT_ID` (included automatically when set
         and not `"outside-of-project"`)
       - `environmentId`: optional `--environment-id` (or auto-preserved from
         the current conversation's `metadata.environmentId` when `projectId` is
         present)
       - `title`: clear continuation title
       - `tags`: `["handoff"]` (plus any extra `--tags`)
       - `model`: optional `--model` (`"pro"`, `"flash"`, `"flash_lite"`, or
         specific model ID; omitted by default unless requested)
       - `prompt`: `[{"text": "..."}]` instructing the fresh session to read
         `.agents/memory/PROJECT.md` and `.agents/memory/STATUS.md`, delegate
         heavy work to subagents, and resume directly from **Exact Next Steps**
         (without re-reading the old transcript).

   - **If there is no active workspace**, pass `--summary "<crisp handoff state>"`
     so the fresh thread receives all essential context directly in its initial
     prompt. (You can also pass `--branch "<branch>"` when working on a Git
     branch in cloud runs.)

   - **Sandbox / permission fallback (local desktop):** The language server runs
     locally on `localhost`. If the terminal sandbox blocks the call (connection
     refused, `"Port ... not allowed for HTTP"`, or HTTP 403), rerun **only**
     that command outside the sandbox (which may prompt the user for approval).

3. **Hand control to the user and stop.**
   - Parse the JSON output from `create_handoff.py`:
     - **Normal local handoff (`"created": true`)**: report that
       `.agents/memory/STATUS.md` (and `PROJECT.md`, if edited) is updated, and
       share the new conversation's **title**, **ID**, and clickable link
       `[<title>](conversation://<id>)` so the user can switch to it in the
       sidebar.
     - **Cloud / headless fallback (`"fallback": true`)**: follow the **Cloud /
       Remote Agents Fallback** section below and present the paste-ready resume
       prompt.
   - Do **not** start new heavy work in this old thread after completing the
     handoff.

## Cloud / Remote Agents Fallback

When running inside an **Antigravity Remote Agent (cloud sandbox)** or other
headless environment where `ANTIGRAVITY_LS_ADDRESS` / `ANTIGRAVITY_CSRF_TOKEN`
are unavailable, `create_handoff.py` exits cleanly with JSON containing
`"created": false`, `"fallback": true`, and `"resumePrompt"`:

1. If working inside a Git repository, **commit `.agents/memory/STATUS.md`**
   (and `.agents/memory/PROJECT.md` if updated) to the active working branch so
   project memory persists across ephemeral cloud containers.
2. Give the user the concise, paste-ready `resumePrompt` (including the active
   branch name and next step) so they can launch the next Remote Agent task on
   that branch with zero context rot.
3. Stop adding heavy work to the current thread.
