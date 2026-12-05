import type { BenchmarkTest } from '../types';

/**
 * The order requests are sent in, for one model.
 *
 * The naive order — test 1 three times, then test 2 three times — has a
 * measurement bug baked in: llama.cpp reuses the KV cache for a shared prompt
 * prefix, and two *identical* prompts back to back share everything. The 2nd
 * and 3rd repeat then skip most of the prompt processing, their TTFT collapses,
 * and the three "independent" samples are nothing of the sort. The first repeat
 * pays full price, the other two ride the cache.
 *
 * Round-based interleaving fixes it structurally rather than statistically:
 *
 *   round 1: test 1, 2, … 12   round 2: test 1, 2, … 12   round 3: …
 *
 * Between two repeats of the same prompt, eleven other prompts have gone
 * through the single inference slot and evicted its cache. This is the same
 * reasoning MLPerf applies to steady-state measurement: fix the conditions in
 * the runner, do not clean the numbers up afterwards.
 */
export interface ScheduledRun {
  test: BenchmarkTest;
  runIndex: number;
  round: number;
}

export function buildSchedule(tests: BenchmarkTest[], repeats: number, metamorphic = false): ScheduledRun[] {
  const rounds = Math.max(1, Math.round(repeats));
  const out: ScheduledRun[] = [];
  for (let round = 0; round < rounds; round++) {
    for (const test of tests) {
      out.push({ test: forRun(test, round, metamorphic), runIndex: round, round: round + 1 });
    }
  }
  return out;
}

/**
 * The test as repeat `runIndex` sends it.
 *
 * The first repeat is always the canonical prompt, so a metamorphic run's
 * first round is directly comparable with any ordinary run. Later repeats of a
 * test that has a variant send the variant, marked with `variantIndex` so the
 * result can say which one it answered. Tests without a variant, and runs that
 * did not ask for variants, are returned unchanged.
 */
export function forRun(test: BenchmarkTest, runIndex: number, metamorphic: boolean): BenchmarkTest {
  if (!metamorphic || runIndex <= 0 || !test.variant) return test;
  return { ...test, prompt: test.variant(runIndex), variantIndex: runIndex };
}

/**
 * The smallest gap between two runs of the same test, in requests.
 *
 * Exists so a test can assert the property the schedule is *for* — with more
 * than one test selected, no prompt may ever follow itself.
 */
export function minRepeatGap(schedule: ScheduledRun[]): number {
  let min = Number.POSITIVE_INFINITY;
  const lastSeen = new Map<number, number>();
  schedule.forEach((run, i) => {
    const prev = lastSeen.get(run.test.id);
    if (prev !== undefined) min = Math.min(min, i - prev);
    lastSeen.set(run.test.id, i);
  });
  return min;
}
