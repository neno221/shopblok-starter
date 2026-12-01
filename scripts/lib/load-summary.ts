// M7 T118 (D136 (4)): the numbers `scripts/payload-connections.ts` reports for a load run: the
// requests by status, their times, and Postgres's connection counts sampled during the run.

/** The value at quantile `q` (0 to 1) of `values`, nearest-rank; 0 for none. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(q * sorted.length)));
  return sorted[rank - 1] ?? 0;
}

export type LoadResult = { status: number; ms: number };

export type LoadSummary = {
  requests: number;
  byStatus: Record<string, number>;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  connections: { samples: number; min: number; max: number; mean: number };
};

/** One summary from the run's results and the connection samples. */
export function summarise(results: readonly LoadResult[], samples: readonly number[]): LoadSummary {
  const byStatus: Record<string, number> = {};
  for (const { status } of results) {
    const key = status === 0 ? "error" : String(status);
    byStatus[key] = (byStatus[key] ?? 0) + 1;
  }
  const times = results.map((result) => result.ms);
  const sum = samples.reduce((total, value) => total + value, 0);
  return {
    requests: results.length,
    byStatus,
    p50Ms: quantile(times, 0.5),
    p95Ms: quantile(times, 0.95),
    maxMs: times.length === 0 ? 0 : Math.max(...times),
    connections: {
      samples: samples.length,
      min: samples.length === 0 ? 0 : Math.min(...samples),
      max: samples.length === 0 ? 0 : Math.max(...samples),
      mean: samples.length === 0 ? 0 : Math.round((sum / samples.length) * 10) / 10,
    },
  };
}
