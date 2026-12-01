// M7 T118: the remote mode's notice (`remote.ts`). In the remote mode the config adds this reporter
// beside the list reporter; at the end of the run it prints each file the remote mode skipped and
// what of the local stack it needs, once per file, so a remote run says what it did not check.
import path from "node:path";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { REMOTE_PART_ANNOTATION, REMOTE_SKIP_PREFIX } from "./remote";

export default class RemoteSkipsReporter implements Reporter {
  /** File (relative to e2e/) → the reasons its skipped tests gave. */
  private readonly skipped = new Map<string, Set<string>>();
  /** "file: test" → the parts it left out (`localPart`). */
  private readonly parts = new Map<string, Set<string>>();
  /** The tests that ran (by id: a retry is the same test's next attempt). */
  private readonly ran = new Set<string>();

  printsToStdio(): boolean {
    return false;
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const left = [...test.annotations, ...result.annotations]
      .filter((annotation) => annotation.type === REMOTE_PART_ANNOTATION)
      .map((annotation) => annotation.description ?? "");
    if (left.length > 0) {
      const key = `${path.relative(path.resolve(import.meta.dirname, ".."), test.location.file)}: ${test.title}`;
      this.parts.set(key, new Set([...(this.parts.get(key) ?? []), ...left]));
    }
    const reasons = [...test.annotations, ...result.annotations]
      .filter((annotation) => annotation.type === "skip")
      .map((annotation) => annotation.description ?? "")
      .filter((reason) => reason.startsWith(REMOTE_SKIP_PREFIX));
    if (result.status !== "skipped" || reasons.length === 0) {
      if (result.status !== "skipped") this.ran.add(test.id);
      return;
    }
    const file = path.relative(path.resolve(import.meta.dirname, ".."), test.location.file);
    const set = this.skipped.get(file) ?? new Set<string>();
    for (const reason of reasons) set.add(reason.slice(REMOTE_SKIP_PREFIX.length).trim());
    this.skipped.set(file, set);
  }

  onEnd(): void {
    const files = [...this.skipped.keys()].sort();
    const lines = [
      files.length === 0
        ? `\nRemote mode (T118): ${this.ran.size} test(s) ran against the target; none was skipped for the local stack.`
        : `\nRemote mode (T118): ${this.ran.size} test(s) ran against the target; ${files.length} file(s) with tests skipped, for what only the local stack has:`,
      ...files.map((file) => `  - ${file}: ${[...(this.skipped.get(file) ?? [])].join("; ")}`),
      ...(this.parts.size === 0
        ? []
        : [
            `and ${this.parts.size} test(s) ran without a part that needs the local stack:`,
            ...[...this.parts.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, needs]) => `  - ${key}: ${[...needs].join("; ")}`),
          ]),
    ];
    process.stdout.write(`${lines.join("\n")}\n`);
  }
}
