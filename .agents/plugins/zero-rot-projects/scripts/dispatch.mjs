#!/usr/bin/env node
// M9 T140 (LOG-20): single-dispatch cross-platform launcher for zero-rot-projects hooks.
// Resolves one Python 3 runtime (uv -> python3 -> python) and runs the target script once,
// never re-executing a failing script through a shell `||` chain.
import { spawnSync } from "node:child_process";
import { lstatSync } from "node:fs";
import path from "node:path";

const pluginRoot = path.resolve(import.meta.dirname, "..");
const scriptsDir = path.join(pluginRoot, "scripts");

const arg = process.argv[2] ?? "";
if (!arg || !arg.endsWith(".py") || path.isAbsolute(arg)) {
  process.stderr.write("dispatch: expected a relative .py script under scripts/\n");
  process.exit(2);
}

const resolved = path.resolve(pluginRoot, arg);
const rel = path.relative(scriptsDir, resolved);
if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
  process.stderr.write("dispatch: script must reside inside scripts/\n");
  process.exit(2);
}

try {
  const st = lstatSync(resolved);
  if (!st.isFile() || st.isSymbolicLink()) {
    process.stderr.write("dispatch: refusing non-regular or symlinked script\n");
    process.exit(2);
  }
} catch {
  process.stderr.write("dispatch: script not found\n");
  process.exit(2);
}

const candidates = [
  {
    probe: [
      "uv",
      [
        "run",
        "--no-project",
        "--offline",
        "--quiet",
        "python",
        "-c",
        "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)",
      ],
    ],
    cmd: "uv",
    args: ["run", "--no-project", "--offline", "--quiet", "python", "-B", resolved],
  },
  {
    probe: [
      "python3",
      ["-c", "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)"],
    ],
    cmd: "python3",
    args: ["-B", resolved],
  },
  {
    probe: [
      "python",
      ["-c", "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)"],
    ],
    cmd: "python",
    args: ["-B", resolved],
  },
];

let chosen = null;
for (const candidate of candidates) {
  const probe = spawnSync(candidate.probe[0], candidate.probe[1], {
    stdio: "ignore",
    windowsHide: true,
    timeout: 5_000,
  });
  if (!probe.error && probe.status === 0) {
    chosen = candidate;
    break;
  }
}

if (!chosen) {
  process.stdout.write("{}\n");
  process.exit(0);
}

const result = spawnSync(chosen.cmd, chosen.args, {
  stdio: "inherit",
  windowsHide: true,
});
process.exit(result.status ?? 1);
