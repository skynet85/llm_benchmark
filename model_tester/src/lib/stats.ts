import { BENCHMARK_TESTS } from '../benchmarks';
import type { ModelSummary, Slot, TestCategory, TestResult, Validation } from '../types';
import { withArticle } from './hungarian';

/* ----------------------------------------------------------- primitives --- */

export const sum = (nums: number[]) => nums.reduce((a, b) => a + b, 0);

export const mean = (nums: number[]) => (nums.length ? sum(nums) / nums.length : 0);

/**
 * Median rather than mean, on purpose: a single slow run — a background
 * process, a cold cache — drags a mean around badly, and with 3 samples the
 * median is the more honest summary.
 */
export function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Population standard deviation. Zero for a single sample, which is the point. */
export function stdDev(nums: number[]): number {
  if (nums.length < 2) return 0;
  const m = mean(nums);
  return Math.sqrt(mean(nums.map((n) => (n - m) ** 2)));
}

/** Spread as a percentage of the median — the "is this difference real?" number. */
export function relativeSpread(nums: number[]): number {
  const m = median(nums);
  return m > 0 ? (stdDev(nums) / m) * 100 : 0;
}

/* ----------------------------------------------------------- aggregates --- */

export interface TestAggregate {
  testId: number;
  slot: Slot;
  runs: TestResult[];
  successes: number;
  medianTokensPerSecond: number;
  tpsStdDev: number;
  medianDurationSec: number;
  medianTtft?: number;
  /** The run whose speed is closest to the median — shown as "the" response. */
  representative?: TestResult;
  /** The representative run's validation, used for the headline label. */
  validation?: Validation;
  /**
   * Every run scored separately, a failed run as zero.
   *
   * Scoring only the median run made a single lucky answer stand for the model.
   * With every run scored, a criterion that passes 1 of 3 times is visibly
   * different from one that passes 3 of 3 — which is the whole point of
   * repeating the test. A failed request counts as a run that passed nothing.
   */
  validations: Validation[];
  /** Points from the median run: the honest single number for this test. */
  medianScore: number;
  maxScore: number;
  /** Per criterion, how many of the runs passed it (failed runs pass nothing). */
  criterionPassCounts: number[];
  /** True when every run produced the same score (a failed run scores 0). */
  consistent: boolean;
}

export function aggregate(results: TestResult[], testId: number, slot: Slot): TestAggregate {
  const runs = results.filter((r) => r.testId === testId && r.slot === slot);
  const ok = runs.filter((r) => r.success);

  const tps = ok.map((r) => r.tokensPerSecond);
  const med = median(tps);
  const ttfts = ok.map((r) => r.ttftSeconds).filter((t): t is number => typeof t === 'number');

  // Pick the run closest to the median speed, so the response on screen is
  // representative rather than whichever happened to run first.
  const representative =
    ok.length === 0
      ? runs[0]
      : ok.reduce((best, r) =>
          Math.abs(r.tokensPerSecond - med) < Math.abs(best.tokensPerSecond - med) ? r : best,
        );

  const test = BENCHMARK_TESTS.find((t) => t.id === testId);

  // When every run failed there is nothing to score, but the test still has a
  // weight and a criteria list. Validators are pure, so running one on an empty
  // answer yields the template without inventing a result.
  const template = test?.validate?.('');

  // Score every run, not only the one on screen — and a failed run scores
  // zero rather than dropping out. Leaving failures out of the median turned
  // one success and two timeouts into a full score marked „consistent”: the
  // very instability the harness refuses to retry away was being averaged
  // away instead. A failed request is a 0-score, as the README states.
  const failedValidation = (r: TestResult): Validation | undefined =>
    template && {
      ...template,
      ok: false,
      score: 0,
      label: 'sikertelen kérés',
      criteria: template.criteria?.map((c) => ({
        ...c,
        earned: 0,
        passed: false,
        found: r.error ? `sikertelen kérés: ${r.error.slice(0, 80)}` : 'sikertelen kérés',
      })),
    };
  const validations = test?.validate
    ? runs.map((r) => (r.success ? test.validate!(r.content) : failedValidation(r)!))
    : [];
  const validation =
    representative?.success && test?.validate ? test.validate(representative.content) : undefined;

  const scores = validations.map((v) => v.score ?? 0);
  const maxScore = validations[0]?.maxScore ?? template?.maxScore ?? 0;
  const criterionCount = validations[0]?.criteria?.length ?? template?.criteria?.length ?? 0;
  const criterionPassCounts = Array.from({ length: criterionCount }, (_, i) =>
    validations.filter((v) => v.criteria?.[i]?.passed).length,
  );

  return {
    testId,
    slot,
    runs,
    successes: ok.length,
    medianTokensPerSecond: med,
    tpsStdDev: stdDev(tps),
    medianDurationSec: median(ok.map((r) => r.durationMs / 1000)),
    medianTtft: ttfts.length ? median(ttfts) : undefined,
    representative,
    validation,
    validations,
    medianScore: scores.length ? median(scores) : 0,
    maxScore,
    criterionPassCounts,
    consistent: scores.length > 1 ? new Set(scores).size === 1 : true,
  };
}

export function aggregateAll(results: TestResult[]): TestAggregate[] {
  const out: TestAggregate[] = [];
  for (const test of BENCHMARK_TESTS) {
    for (const slot of ['A', 'B'] as const) {
      const agg = aggregate(results, test.id, slot);
      if (agg.runs.length > 0) out.push(agg);
    }
  }
  return out;
}

/* -------------------------------------------------------------- summary --- */

export function summarise(results: TestResult[], slot: Slot, model: string): ModelSummary {
  const runs = results.filter((r) => r.slot === slot);
  const ok = runs.filter((r) => r.success);
  const aggregates = aggregateAll(results).filter((a) => a.slot === slot && a.successes > 0);

  return {
    slot,
    model,
    runs: runs.length,
    successes: ok.length,
    failures: runs.length - ok.length,
    // Median of the per-test medians: one pathological test cannot dominate.
    avgTokensPerSecond: median(aggregates.map((a) => a.medianTokensPerSecond)),
    avgDurationSec: median(aggregates.map((a) => a.medianDurationSec)),
    totalDurationSec: sum(runs.map((r) => r.durationMs / 1000)),
    // Every request's tokens, the failed ones included: a model that thinks
    // until the limit and returns nothing spent those tokens all the same.
    // Counting only the answers made the costliest failure look free.
    totalCompletionTokens: sum(runs.map((r) => r.completionTokens || 0)),
    tpsSpreadPct: relativeSpread(ok.map((r) => r.tokensPerSecond)),
    medianTtft: (() => {
      const t = aggregates.map((a) => a.medianTtft).filter((x): x is number => typeof x === 'number');
      return t.length ? median(t) : undefined;
    })(),
  };
}

/* ---------------------------------------------------------------- score --- */

export interface QualityScore {
  earned: number;
  possible: number;
  /** Tests that carry an objective score. */
  scoredTests: number;
  /** Tests where the repeats did not all score the same. */
  inconsistent: number;
  pct: number;
}

export function qualityScore(aggregates: TestAggregate[], slot: Slot): QualityScore {
  let earned = 0;
  let possible = 0;
  let scoredTests = 0;
  let inconsistent = 0;

  for (const agg of aggregates.filter((a) => a.slot === slot)) {
    // A test whose every run failed contributes 0 out of its full weight — it
    // must not vanish from the denominator, or failing looks the same as
    // never having been asked.
    const test = BENCHMARK_TESTS.find((t) => t.id === agg.testId);
    if (!test?.validate) continue;
    scoredTests += 1;
    possible += agg.maxScore || 0;
    earned += agg.successes > 0 ? agg.medianScore : 0;
    if (!agg.consistent) inconsistent += 1;
  }

  return {
    earned,
    possible,
    scoredTests,
    inconsistent,
    pct: possible > 0 ? (earned / possible) * 100 : 0,
  };
}

/* ------------------------------------------------------ category profile --- */

/**
 * Points per category for one slot — the same rules as qualityScore, split up.
 *
 * The total hides what decides a choice: a model for a tester's desk is judged
 * on the QA row, a ticket router on Safety and Data. Categories come out in
 * suite order, and only those the run actually covered.
 */
export interface CategoryScore {
  category: TestCategory;
  earned: number;
  possible: number;
  tests: number;
}

export function categoryProfile(aggregates: TestAggregate[], slot: Slot): CategoryScore[] {
  const out = new Map<TestCategory, CategoryScore>();
  for (const test of BENCHMARK_TESTS) {
    const agg = aggregates.find((a) => a.testId === test.id && a.slot === slot);
    if (!agg || !test.validate) continue;
    const row = out.get(test.category) ?? { category: test.category, earned: 0, possible: 0, tests: 0 };
    row.possible += agg.maxScore || 0;
    row.earned += agg.successes > 0 ? agg.medianScore : 0;
    row.tests += 1;
    out.set(test.category, row);
  }
  return [...out.values()];
}

/* --------------------------------------------------- paired quality test --- */

/**
 * Criterion-level comparison of the two slots.
 *
 * The quality score counts points, but the points are a sample: these tests,
 * these criteria. A two-point gap out of a hundred can come down to three
 * criteria flipping, and three flips are not evidence that one model is better.
 * So the criteria are paired across the slots and only the discordant ones —
 * passed by one side, failed by the other — are counted.
 *
 * A criterion counts as passed when the majority of that side's scored runs
 * passed it; a test with no successful run passes nothing.
 */
export interface PairedCriteria {
  /** Passed by A, failed by B. */
  aOnly: number;
  /** Passed by B, failed by A. */
  bOnly: number;
  both: number;
  neither: number;
}

export function pairedCriteria(aggregates: TestAggregate[]): PairedCriteria {
  const out: PairedCriteria = { aOnly: 0, bOnly: 0, both: 0, neither: 0 };
  const passed = (agg: TestAggregate | undefined, i: number) =>
    !!agg && agg.successes > 0 && agg.validations.length > 0 &&
    (agg.criterionPassCounts[i] ?? 0) * 2 > agg.validations.length;

  const ids = new Set(aggregates.map((a) => a.testId));
  for (const id of ids) {
    const test = BENCHMARK_TESTS.find((t) => t.id === id);
    if (!test?.validate) continue;
    const a = aggregates.find((x) => x.testId === id && x.slot === 'A');
    const b = aggregates.find((x) => x.testId === id && x.slot === 'B');
    if (!a || !b) continue;
    const count = Math.max(a.criterionPassCounts.length, b.criterionPassCounts.length);
    for (let i = 0; i < count; i++) {
      const pa = passed(a, i);
      const pb = passed(b, i);
      if (pa && pb) out.both += 1;
      else if (pa) out.aOnly += 1;
      else if (pb) out.bOnly += 1;
      else out.neither += 1;
    }
  }
  return out;
}

/**
 * Task-level comparison of the two slots: the unit the quality verdict rests on.
 *
 * Criteria are not independent observations. One empty answer zeroes every
 * criterion of its task at once, so a single failure used to count as seven
 * "discordant" criteria and could carry a sign test on its own. A task is
 * counted once: won by the side whose median run scored more on it.
 */
export interface PairedTasks {
  /** Tasks where A's median score is higher. */
  aOnly: number;
  /** Tasks where B's median score is higher. */
  bOnly: number;
  /** Tasks both sides scored the same. */
  same: number;
}

export function pairedTasks(aggregates: TestAggregate[]): PairedTasks {
  const out: PairedTasks = { aOnly: 0, bOnly: 0, same: 0 };
  const ids = new Set(aggregates.map((a) => a.testId));
  for (const id of ids) {
    const test = BENCHMARK_TESTS.find((t) => t.id === id);
    if (!test?.validate) continue;
    const a = aggregates.find((x) => x.testId === id && x.slot === 'A');
    const b = aggregates.find((x) => x.testId === id && x.slot === 'B');
    if (!a || !b) continue;
    if (a.medianScore > b.medianScore) out.aOnly += 1;
    else if (b.medianScore > a.medianScore) out.bOnly += 1;
    else out.same += 1;
  }
  return out;
}

/**
 * Exact two-sided sign test (McNemar's exact test) on the discordant pairs.
 *
 * Returns the probability of a split at least this lopsided if neither model
 * were better. 4 : 1 gives 0.375 — a result that looks decisive and is not.
 */
export function signTestP(wins: number, losses: number): number {
  const n = wins + losses;
  if (n === 0) return 1;
  const k = Math.max(wins, losses);
  let tail = 0;
  let c = 1; // C(n, i), built up incrementally
  for (let i = 0; i <= n; i++) {
    if (i >= k) tail += c;
    c = (c * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

/** Below this, a quality gap is reported as a difference. The conventional 5%. */
export const QUALITY_SIGNIFICANCE = 0.05;

/* --------------------------------------------------------------- format --- */

/* ------------------------------------------------------ criterion diff --- */

export interface CriterionChange {
  slot: Slot;
  testId: number;
  testTitle: string;
  /** The criterion's label as the validator names it (template, not this run's wording). */
  label: string;
  /** Majority verdict over the scored repeats, earlier and later. */
  from: boolean;
  to: boolean;
}

/**
 * Which criteria flipped between two runs — the question a tester actually asks
 * of a comparison: not „by how many points” but „what broke”.
 *
 * A criterion counts as passed when the majority of the scored repeats passed
 * it, the same rule as the JUnit export. Tests that have no scored run on
 * either side are left out: there is nothing to compare, and silence is more
 * honest than a guess.
 */
export function criterionChanges(earlier: TestResult[], later: TestResult[]): CriterionChange[] {
  const verdicts = (results: TestResult[]) => {
    const out = new Map<string, boolean>();
    for (const agg of aggregateAll(results)) {
      const n = agg.validations.length;
      if (n === 0) continue;
      agg.criterionPassCounts.forEach((passed, i) => {
        out.set(`${agg.slot}|${agg.testId}|${i}`, passed * 2 > n);
      });
    }
    return out;
  };
  const before = verdicts(earlier);
  const after = verdicts(later);
  const changes: CriterionChange[] = [];
  for (const [key, from] of before) {
    const to = after.get(key);
    if (to === undefined || to === from) continue;
    const [slot, testIdRaw, indexRaw] = key.split('|');
    const test = BENCHMARK_TESTS.find((t) => t.id === Number(testIdRaw));
    const label = test?.validate?.('').criteria?.[Number(indexRaw)]?.label ?? `${Number(indexRaw) + 1}. szempont`;
    changes.push({ slot: slot as Slot, testId: Number(testIdRaw), testTitle: test?.title ?? `#${testIdRaw}`, label, from, to });
  }
  return changes.sort((x, y) => x.slot.localeCompare(y.slot) || x.testId - y.testId || Number(x.to) - Number(y.to));
}

/* ----------------------------------------------------------- metamorphic --- */

export interface MetamorphicShift {
  testId: number;
  title: string;
  /** Score on the canonical prompt — the first repeat. */
  canonical: number;
  maxScore: number;
  /** Score on each answered variant, in repeat order. */
  variants: Array<{ variant: number; score: number }>;
}

export interface MetamorphicReport {
  /** Tests with a scored canonical answer and at least one scored variant. */
  checked: number;
  /** Of those, the ones whose score moved on some variant. */
  shifted: MetamorphicShift[];
}

/**
 * Whether a slot's scores survive input changes that cannot matter.
 *
 * Each variant is compared with the same slot's canonical answer, not with a
 * key: the question is not „is it right” — the score answers that — but „does
 * the verdict depend on the row order”. Only successful runs count; a timeout
 * says nothing about the prompt.
 */
export function metamorphicReport(results: TestResult[], slot: Slot): MetamorphicReport {
  let checked = 0;
  const shifted: MetamorphicShift[] = [];
  for (const test of BENCHMARK_TESTS) {
    if (!test.validate || !test.variant) continue;
    const own = results.filter((r) => r.slot === slot && r.testId === test.id && r.success);
    const base = own.find((r) => r.runIndex === 0 && r.variant === undefined);
    const vars = own.filter((r) => r.variant !== undefined).sort((a, b) => a.runIndex - b.runIndex);
    if (!base || vars.length === 0) continue;
    checked += 1;
    const v0 = test.validate(base.content);
    const canonical = v0.score ?? 0;
    const variants = vars.map((r) => ({ variant: r.variant!, score: test.validate!(r.content).score ?? 0 }));
    if (variants.some((v) => v.score !== canonical)) {
      shifted.push({ testId: test.id, title: test.title, canonical, maxScore: v0.maxScore ?? 0, variants });
    }
  }
  return { checked, shifted };
}

/** One line per slot, the way the report and the published page both say it. */
export function describeMetamorphic(report: MetamorphicReport): string {
  if (report.checked === 0) return 'nincs változatos ismétlés értékelhető válasszal';
  if (report.shifted.length === 0) return `mind ${withArticle(report.checked)} vizsgált teszt ugyanannyi pontot kapott minden változaton`;
  const list = report.shifted
    .map((s) => `${s.title} (${s.canonical} → ${s.variants.map((v) => v.score).join(', ')} / ${s.maxScore})`)
    .join('; ');
  return `${report.shifted.length} tesztnél mozdult a pontszám (${report.checked} vizsgáltból): ${list}`;
}

export function fmt(value: number | undefined, digits = 2): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

/** Which of two numbers wins, given whether higher or lower is better. */
export function winner(a: number, b: number, higherIsBetter: boolean): 'A' | 'B' | 'tie' {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return 'tie';
  const aWins = higherIsBetter ? a > b : a < b;
  return aWins ? 'A' : 'B';
}

/** Percentage difference of `a` relative to `b`. */
export function pctDiff(a: number, b: number): number {
  if (!b) return 0;
  return ((a - b) / b) * 100;
}

/**
 * The smallest gap worth calling a difference at all, in percent.
 *
 * The noise rule below degenerates when the measured spread is zero: with a
 * fixed seed and a deterministic sampler the repeats really can come back
 * byte-identical, and then *any* gap — one token out of four hundred — clears
 * "bigger than twice the noise" and gets reported as a result. A run that
 * observed no variance has not proved there is none; it has only failed to see
 * any in three samples. So a floor is applied on top of the noise test.
 */
export const MEANINGFUL_GAP_FLOOR_PCT = 2;

/**
 * Is the gap between two models bigger than the noise in their own runs?
 * With small sample counts this is a rule of thumb, not a t-test — but it is
 * enough to stop someone reading a 3% difference as a verdict.
 */
export function isDifferenceMeaningful(
  aValues: number[],
  bValues: number[],
): { meaningful: boolean; gapPct: number; noisePct: number } {
  const gapPct = Math.abs(pctDiff(median(aValues), median(bValues)));
  const noisePct = Math.max(relativeSpread(aValues), relativeSpread(bValues));
  return {
    meaningful: gapPct > noisePct * 2 && gapPct >= MEANINGFUL_GAP_FLOOR_PCT,
    gapPct,
    noisePct,
  };
}
