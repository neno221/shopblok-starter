#!/usr/bin/env python3
"""PreInvocation hook: guard against context rot by prompting a clean handoff once per threshold crossing."""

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
        triggered, message = evaluate_handoff_guard(payload, event_name="PreInvocation")
        if not triggered:
            emit_json({})
            return 0

        emit_json(
            {
                "injectSteps": [
                    {
                        "systemMessage": {
                            "systemMessage": message,
                        }
                    }
                ],
                "terminationBehavior": "",
            }
        )
        return 0
    except Exception:
        emit_json({})
        return 0


if __name__ == "__main__":
    sys.exit(main())
