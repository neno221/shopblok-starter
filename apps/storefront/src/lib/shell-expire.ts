/**
 * The market map's `expire` (`cached-market-map.ts`), which is every page's under `[market]`: the
 * shortest `expire` under a layout is its pages' (`next build`'s table shows 1h for each). An hour,
 * unless `E2E_SHELL_EXPIRE_SECONDS` names 300 to 3600, which only M7 T118's remote proof sets (on
 * its build and its `next start` alike), so ADR 0004's expiry check (a page left alone past its
 * `expire` during an outage) runs in five minutes instead of an hour. Anything else is the hour.
 * In a module of its own, with no import, so `outage.spec.ts` waits out the same number.
 */
export function shellExpireSeconds(env: Record<string, string | undefined> = process.env): number {
  const value = Number(env["E2E_SHELL_EXPIRE_SECONDS"]);
  return Number.isInteger(value) && value >= 300 && value <= 3600 ? value : 3600;
}
