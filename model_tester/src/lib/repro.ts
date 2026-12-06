import type { Slot, TestResult } from '../types';
import type { TestAggregate } from './stats';

/**
 * How well a model repeated itself within one run: the same prompt, the same
 * machine, the same settings, minutes apart.
 *
 * Two different things, both counted per task:
 * - byte-identical: every repeat returned exactly the same answer and the same
 *   reasoning. This is what "reproducible" means in an audit, and on a GPU it
 *   is not a given even at temperature 0 with a fixed seed — batching, the KV
 *   cache and kernel order can all change the arithmetic.
 * - same score: the text may differ, the decision does not. For most business
 *   processes this is the requirement that can actually be met, and it has to
 *   be measured, not assumed.
 *
 * Tasks whose later repeats got a metamorphic prompt are left out: their
 * outputs are supposed to differ.
 */
export interface Reproducibility {
  /** Most repeats any compared task had. */
  repeats: number;
  /** Tasks compared: at least two repeats of the same prompt. */
  tasks: number;
  /** Tasks whose every repeat returned byte-identical output. */
  identical: number;
  /** Tasks whose every repeat scored the same (a failed request scores 0). */
  sameScore: number;
  /** Tasks left out because their repeats were metamorphic variants. */
  skippedMetamorphic: number;
}

const signature = (r: TestResult) => JSON.stringify([r.success, r.content, r.reasoningContent ?? '']);

export function reproducibility(
  results: TestResult[],
  aggregates: TestAggregate[],
  slot: Slot,
): Reproducibility | undefined {
  const byTest = new Map<number, TestResult[]>();
  for (const r of results) {
    if (r.slot === slot) byTest.set(r.testId, [...(byTest.get(r.testId) ?? []), r]);
  }
  const out: Reproducibility = { repeats: 0, tasks: 0, identical: 0, sameScore: 0, skippedMetamorphic: 0 };
  for (const [id, runs] of byTest) {
    if (runs.length < 2) continue;
    if (runs.some((r) => r.variant !== undefined)) {
      out.skippedMetamorphic += 1;
      continue;
    }
    out.tasks += 1;
    out.repeats = Math.max(out.repeats, runs.length);
    if (new Set(runs.map(signature)).size === 1) out.identical += 1;
    if (aggregates.find((a) => a.testId === id && a.slot === slot)?.consistent) out.sameScore += 1;
  }
  return out.tasks > 0 || out.skippedMetamorphic > 0 ? out : undefined;
}

/** „bájtra azonos 0/9 feladat · azonos pontszám 7/9” */
export function describeRepro(r: Reproducibility): string {
  if (r.tasks === 0) return 'nincs összevethető feladat (minden ismétlés metamorf volt)';
  return (
    `bájtra azonos ${r.identical}/${r.tasks} feladat · azonos pontszám ${r.sameScore}/${r.tasks}` +
    (r.skippedMetamorphic ? ` · ${r.skippedMetamorphic} metamorf feladat kimarad` : '')
  );
}
