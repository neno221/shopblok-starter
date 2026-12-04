#!/usr/bin/env python3
"""Stop hook: catch threshold crossings at turn end without ever causing an infinite loop."""

from __future__ import annotations

import sys

from common import (
    configure_stdio,
    emit_json,
    evaluate_handoff_guard,
    read_stdin_json,
)


def main() -> int:
    configure_stdio()
    try:
        payload = read_stdin_json()

        # Never loop when a Stop hook already forced continuation in this turn.
        if payload.get("continuationActive"):
            emit_json({"decision": "allow"})
            return 0

        # Only prompt a handoff on normal turn completion (never on cancel, error, or hard limits).
        if payload.get("terminationReason") != "NO_TOOL_CALL":
            emit_json({"decision": "allow"})
            return 0

        # Do not interrupt if background tasks are still running.
        if payload.get("fullyIdle") is False:
            emit_json({"decision": "allow"})
            return 0

        triggered, message = evaluate_handoff_guard(payload, event_name="Stop")
        if not triggered:
            emit_json({"decision": "allow"})
            return 0

        emit_json(
            {
                "decision": "continue",
                "reason": message,
            }
        )
        return 0
    except Exception:
        emit_json({"decision": "allow"})
        return 0


if __name__ == "__main__":
    sys.exit(main())
