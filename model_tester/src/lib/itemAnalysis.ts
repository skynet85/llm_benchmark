import { BENCHMARK_TESTS } from '../benchmarks';
import { aggregate } from './stats';
import type { RunPayload } from './history';
import type { Slot, TestCategory } from '../types';

/**
 * Item analysis: how every scoring criterion behaved across the stored history.
 *
 * A criterion every model passes in every run measures nothing — it is a free
 * point that dilutes the ones that do discriminate. A criterion no model passes,
 * strong ones included, is either genuinely hard or has a wrong key; the review
 * that found test 16's key would have been prompted by exactly this signal.
 * And the criteria that split the two models of a run are the ones carrying the
 * comparison.
 *
 * Only comparable evidence is used. A stored run contributes to a test only when
 * the prompt it answered is the prompt the test has today — the payload keeps
 * the prompts as they were — and its answers are re-scored by today's validators,
 * the same rule the history applies everywhere else.
 */

export type ItemFlag = 'plafon' | 'padló';

export interface ItemStat {
  testKey: string;
  testId: number;
  testTitle: string;
  category: TestCategory;
  criterion: string;
  /** Slot-runs that scored this criterion (one per model per stored run). */
  observations: number;
  passed: number;
  rate: number;
  /** Runs with both slots scored, and how many of them the criterion split. */
  pairedRuns: number;
  splitRuns: number;
  models: string[];
  flag: ItemFlag | null;
}

export interface ItemAnalysis {
  items: ItemStat[];
  /** Runs that contributed at least one comparable test. */
  usedRuns: number;
  /** Stored test results left out because the prompt has changed since. */
  staleTests: number;
}

/** Below this many observations an item is reported, but never flagged. */
export const MIN_OBSERVATIONS_FOR_FLAG = 4;

export function itemAnalysis(payloads: RunPayload[]): ItemAnalysis {
  const byKey = new Map<string, ItemStat[]>();
  let usedRuns = 0;
  let staleTests = 0;

  for (const p of payloads) {
    let used = false;
    for (const test of BENCHMARK_TESTS) {
      if (!test.validate) continue;
      const stored = p.tests.find((t) => t.key === test.key);
      if (!stored) continue;
      if (stored.prompt !== test.prompt) {
        staleTests += 1;
        continue;
      }
      // Ids can shift between suite versions; keys do not.
      const results = p.results
        .filter((r) => r.testId === stored.id)
        .map((r) => ({ ...r, testId: test.id }));
      const perSlot = (['A', 'B'] as Slot[]).map((slot) => ({ slot, agg: aggregate(results, test.id, slot) }));
      const scored = perSlot.filter((s) => s.agg.runs.length > 0);
      if (scored.length === 0) continue;
      used = true;

      const labels = test.validate('').criteria?.map((c) => c.label) ?? [];
      const stats =
        byKey.get(test.key) ??
        labels.map((criterion) => ({
          testKey: test.key,
          testId: test.id,
          testTitle: test.title,
          category: test.category,
          criterion,
          observations: 0,
          passed: 0,
          rate: 0,
          pairedRuns: 0,
          splitRuns: 0,
          models: [] as string[],
          flag: null as ItemFlag | null,
        }));
      byKey.set(test.key, stats);

      labels.forEach((_, i) => {
        const outcome = scored.map(({ slot, agg }) => {
          // Majority of the scored repeats; a slot whose every run failed passes nothing.
          const ok =
            agg.successes > 0 && agg.validations.length > 0 && (agg.criterionPassCounts[i] ?? 0) * 2 > agg.validations.length;
          const model = slot === 'A' ? p.config.A.model : p.config.B.model;
          return { ok, model };
        });
        const s = stats[i];
        for (const o of outcome) {
          s.observations += 1;
          if (o.ok) s.passed += 1;
          if (o.model && !s.models.includes(o.model)) s.models.push(o.model);
        }
        if (outcome.length === 2) {
          s.pairedRuns += 1;
          if (outcome[0].ok !== outcome[1].ok) s.splitRuns += 1;
        }
      });
    }
    if (used) usedRuns += 1;
  }

  const items = [...byKey.values()].flat().map((s) => {
    const rate = s.observations ? s.passed / s.observations : 0;
    const flag: ItemFlag | null =
      s.observations < MIN_OBSERVATIONS_FOR_FLAG ? null : rate === 1 ? 'plafon' : rate === 0 ? 'padló' : null;
    return { ...s, rate, flag };
  });
  return { items, usedRuns, staleTests };
}
