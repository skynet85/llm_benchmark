import { BENCHMARK_TESTS, selectTests, skippedTests } from '../benchmarks';
import {
  aggregateAll,
  categoryProfile,
  describeMetamorphic,
  metamorphicReport,
  pairedTasks,
  qualityScore,
  summarise,
  type MetamorphicReport,
} from './stats';
import { metricCaption, qualityDecision, usableMetric } from './verdict';
import { thinkingProfile, thinkingWarning, type ThinkingProfile } from './thinking';
import { describeRepro, reproducibility, type Reproducibility } from './repro';
import { CATEGORIES } from './categories';
import { GATE_PROFILES, evaluateProfile, type GateProfile, type GateStatus, type ProfileStatus } from './gates';
import { buildRunMeta, suiteFingerprint, type RunPayload, type StoredRun } from './history';
import { paramDifferences } from './params';
import type { Criterion, PrepEntry, RigInfo, RunConfig, RuntimeInfo, TestResult, Slot } from '../types';

/**
 * The flat, self-describing view of a finished run.
 *
 * Two things consume this: the single-run JSON export and the published
 * dashboard. They used to build their own shapes, which is how an export and a
 * report end up disagreeing about the same run — so there is now exactly one
 * function that decides what a run *is*, and both read from it.
 *
 * Everything is precomputed here rather than left to the reader. The published
 * dashboard is plain HTML with no TypeScript and no validators: it cannot
 * re-score anything, so every criterion, rule and pass count has to be in the
 * data already.
 */

export const RUN_FORMAT = 'lmstudio-benchmark-run';

/* ----------------------------------------------------------------- types --- */

export interface CriterionView {
  label: string;
  rule: string;
  points: number;
  earned: number;
  passed: boolean;
  found?: string;
  /** How many of the scored repeats satisfied it. */
  passedRuns: number;
}

export interface TestSlotView {
  runs: number;
  successes: number;
  medianScore: number;
  maxScore: number;
  /** False when the repeats did not all score the same. */
  consistent: boolean;
  medianTokensPerSecond: number;
  medianDurationSec: number;
  medianTtft?: number;
  criteria: CriterionView[];
  /** Headline label from the representative run, e.g. what failed. */
  label?: string;
}

export interface TestView {
  testId: number;
  key: string;
  title: string;
  description: string;
  /** Plain-language explanation, carried into the published page verbatim. */
  explainer: string;
  category: string;
  industryRef: string;
  prompt: string;
  maxScore: number;
  longContext?: boolean;
  executable?: boolean;
  A?: TestSlotView;
  B?: TestSlotView;
}

export interface ResponseView {
  testId: number;
  slot: Slot;
  runIndex: number;
  success: boolean;
  content: string;
  reasoningContent?: string;
  error?: string;
  durationMs: number;
  promptTokens: number;
  completionTokens: number;
  tokensPerSecond: number;
  ttftSeconds?: number;
  finishReason?: string;
  estimated: boolean;
  /** Which metamorphic variant this answer was given; absent for the canonical prompt. */
  variant?: number;
}

export interface SlotSummaryView {
  model: string;
  runs: number;
  successes: number;
  failures: number;
  tokensPerSecond: number;
  medianDurationSec: number;
  totalCompletionTokens: number;
  totalDurationSec: number;
  tpsSpreadPct: number;
  medianTtft?: number;
  /**
   * Seconds per usable answer: all request time, failed requests included,
   * over the successful answers. Null when nothing succeeded. Absent on runs
   * exported before it was recorded — the page then works it out itself.
   */
  usableSec?: number | null;
  score: { earned: number; possible: number; pct: number; scoredTests: number; inconsistent: number };
  runtime?: RuntimeInfo;
}

export interface RunView {
  id: string;
  finishedAt: string;
  suiteFingerprint: string;
  /** Suite size at export time, so a partial run is visible without the app. */
  suiteSize: number;
  skipped: string[];
  controlled: boolean;
  deterministic: boolean;
  paramDifferences: Array<{ label: string; a: string; b: string }>;
  config: RunConfig;
  rig: RigInfo | null;
  A: SlotSummaryView;
  B: SlotSummaryView;
  tests: TestView[];
  responses: ResponseView[];
  prepLog: PrepEntry[];
  note?: string;
  /**
   * The comparison behind the quality headline. The published page has no
   * statistics of its own, so whether a quality gap is a result or noise has
   * to arrive decided — otherwise the page highlights a one-point „win” the
   * app itself refuses to claim. `unit: 'task'` since 2026-12: aOnly/bOnly
   * count tasks. Older views counted criteria and carry no unit.
   */
  quality?: {
    aOnly: number;
    bOnly: number;
    p: number;
    winner: 'A' | 'B' | 'tie';
    note?: string;
    unit?: 'task';
  };
  /**
   * How each side used thinking, and the warning the app shows when the two
   * ran in different modes or a model reasoned its token budget away.
   */
  thinking?: { A: ThinkingProfile; B?: ThinkingProfile; warning?: string };
  /**
   * How often each model repeated itself: byte-identical tasks and tasks with
   * the same score across the repeats. `text` is the sentence the app shows.
   */
  repro?: {
    A?: Reproducibility & { text: string };
    B?: Reproducibility & { text: string };
  };
  /**
   * Time to a usable answer, decided the way the app decides it (paired by
   * task, sign test, 5% floor) — the page has no statistics of its own.
   */
  usable?: { winner: 'A' | 'B' | 'tie'; caption: string };
  /**
   * Only the A model ran (B's model is empty). There is no quality comparison,
   * and the published page shows one column — set so the page needs no rule of
   * its own to tell.
   */
  single?: boolean;
  /** Present when repeats 2, 3, … sent metamorphic variants: did the scores hold? */
  metamorphic?: {
    A: MetamorphicReport;
    B?: MetamorphicReport;
    /** The same verdict in words — the published page has no logic of its own. */
    text: { A: string; B?: string };
  };
  /** Each quality-gate profile, decided per slot — GO / NO-GO with the gates behind it. */
  gates?: Array<{
    id: string;
    name: string;
    A?: GateSlotView;
    B?: GateSlotView;
  }>;
  /** Points per category and slot, in suite order — the profile behind the total. */
  categories?: Array<{
    key: string;
    label: string;
    colour: string;
    A: { earned: number; possible: number };
    B: { earned: number; possible: number };
  }>;
}

export interface GateSlotView {
  status: ProfileStatus;
  results: Array<{ label: string; status: GateStatus; actual: string }>;
}

/* ----------------------------------------------------------------- build --- */

function slotView(
  agg: ReturnType<typeof aggregateAll>[number] | undefined,
  template: Criterion[],
): TestSlotView | undefined {
  if (!agg) return undefined;

  // Criteria come from the representative run when there is one; from the
  // validator's own template when every repeat failed, so the rules are still
  // visible rather than the test appearing to have no criteria at all.
  const source = agg.validation?.criteria ?? template;
  const criteria: CriterionView[] = source.map((c, i) => ({
    label: c.label,
    rule: c.rule,
    points: c.points,
    earned: agg.validation?.criteria?.[i]?.earned ?? 0,
    passed: agg.validation?.criteria?.[i]?.passed ?? false,
    found: agg.validation?.criteria?.[i]?.found,
    passedRuns: agg.criterionPassCounts[i] ?? 0,
  }));

  return {
    runs: agg.runs.length,
    successes: agg.successes,
    medianScore: agg.medianScore,
    maxScore: agg.maxScore,
    consistent: agg.consistent,
    medianTokensPerSecond: agg.medianTokensPerSecond,
    medianDurationSec: agg.medianDurationSec,
    medianTtft: agg.medianTtft,
    criteria,
    label: agg.validation?.label,
  };
}

export function buildRunView(args: {
  id: string;
  finishedAt: Date;
  config: RunConfig;
  results: TestResult[];
  prepLog: PrepEntry[];
  rig: RigInfo | null;
  note?: string;
  /** Defaults to the built-in profiles; the command-line runner can pass its own. */
  gateProfiles?: GateProfile[];
  /**
   * The fingerprint recorded when the run was made. A stored run exported
   * later must keep it: recomputed from today's suite it would claim the run
   * answered today's prompts, and the comparison views would then subtract
   * scores across two suites without a word. Omitted for a fresh run.
   */
  suiteFingerprint?: string;
}): RunView {
  const { config, results } = args;
  const tests = selectTests(config.enabledTests);
  const aggregates = aggregateAll(results);
  const single = !config.B.model.trim();

  const summaryA = summarise(results, 'A', config.A.model || 'Model A');
  // A single-model run keeps B's name empty — in the history, the trend and
  // the published page alike. „Model B” would read as a model that ran, and
  // after an export → import round trip it did: it showed up in the history
  // list and as a line of its own in the dashboard's trend picker.
  const summaryB = summarise(results, 'B', single ? '' : config.B.model || 'Model B');
  const scoreA = qualityScore(aggregates, 'A');
  const scoreB = qualityScore(aggregates, 'B');

  const runtimeOf = (slot: Slot) => results.find((r) => r.slot === slot && r.runtime)?.runtime;

  const slotSummary = (
    slot: Slot,
    summary: typeof summaryA,
    score: typeof scoreA,
  ): SlotSummaryView => ({
    model: summary.model,
    runs: summary.runs,
    successes: summary.successes,
    failures: summary.failures,
    tokensPerSecond: summary.avgTokensPerSecond,
    medianDurationSec: summary.avgDurationSec,
    totalCompletionTokens: summary.totalCompletionTokens,
    totalDurationSec: summary.totalDurationSec,
    tpsSpreadPct: summary.tpsSpreadPct,
    medianTtft: summary.medianTtft,
    usableSec: summary.successes > 0 ? summary.totalDurationSec / summary.successes : null,
    score: {
      earned: score.earned,
      possible: score.possible,
      pct: score.pct,
      scoredTests: score.scoredTests,
      inconsistent: score.inconsistent,
    },
    runtime: runtimeOf(slot),
  });

  const testViews: TestView[] = tests.map((test) => {
    const template = test.validate?.('').criteria ?? [];
    return {
      testId: test.id,
      key: test.key,
      title: test.title,
      description: test.description,
      explainer: test.explainer,
      category: test.category,
      industryRef: test.industryRef,
      prompt: test.prompt,
      maxScore: test.validate?.('').maxScore ?? 0,
      longContext: test.longContext,
      executable: test.executable,
      A: slotView(
        aggregates.find((a) => a.testId === test.id && a.slot === 'A'),
        template,
      ),
      B: slotView(
        aggregates.find((a) => a.testId === test.id && a.slot === 'B'),
        template,
      ),
    };
  });

  const differences = single ? [] : paramDifferences(config.A, config.B);
  const pairs = pairedTasks(aggregates);
  const thinkingA = thinkingProfile(results, 'A');
  const thinkingB = single ? undefined : thinkingProfile(results, 'B');
  const thinkingNote = thinkingWarning(thinkingA, thinkingB, { A: summaryA.model, B: summaryB.model });
  const decided = qualityDecision(scoreA.earned, scoreB.earned, pairs);
  const profileA = categoryProfile(aggregates, 'A');
  const profileB = categoryProfile(aggregates, 'B');
  const categoryKeys = [...new Set([...profileA, ...profileB].map((c) => c.category))];

  return {
    id: args.id,
    finishedAt: args.finishedAt.toISOString(),
    suiteFingerprint: args.suiteFingerprint ?? suiteFingerprint(tests, config.metamorphic === true),
    suiteSize: BENCHMARK_TESTS.length,
    skipped: skippedTests(config.enabledTests).map((t) => t.title),
    controlled: differences.length === 0,
    deterministic: config.A.temperature === 0 && config.B.temperature === 0,
    paramDifferences: differences.map((d) => ({ label: d.label, a: d.a, b: d.b })),
    // The key is never useful to a reader and should never leave the machine.
    config: { ...config, apiKey: '' },
    rig: args.rig,
    A: slotSummary('A', summaryA, scoreA),
    B: slotSummary('B', summaryB, scoreB),
    tests: testViews,
    responses: results.map((r) => ({
      testId: r.testId,
      slot: r.slot,
      runIndex: r.runIndex,
      success: r.success,
      content: r.content,
      reasoningContent: r.reasoningContent,
      error: r.error,
      durationMs: r.durationMs,
      promptTokens: r.promptTokens,
      completionTokens: r.completionTokens,
      tokensPerSecond: r.tokensPerSecond,
      ttftSeconds: r.ttftSeconds,
      finishReason: r.finishReason,
      estimated: r.estimated,
      ...(r.variant ? { variant: r.variant } : {}),
    })),
    ...(config.metamorphic ? { metamorphic: metamorphicView(results) } : {}),
    prepLog: args.prepLog,
    note: args.note,
    gates: (args.gateProfiles ?? GATE_PROFILES).map((profile) => {
      const forSlot = (slot: Slot): GateSlotView | undefined => {
        if (!results.some((r) => r.slot === slot)) return undefined;
        const res = evaluateProfile(profile, aggregates, slot);
        return {
          status: res.status,
          results: res.results.map((r) => ({ label: r.gate.label, status: r.status, actual: r.actual })),
        };
      };
      return { id: profile.id, name: profile.name, A: forSlot('A'), B: forSlot('B') };
    }),
    ...(single
      ? { single: true }
      : {
          quality: {
            aOnly: pairs.aOnly,
            bOnly: pairs.bOnly,
            p: decided.discordant?.p ?? 1,
            winner: decided.winner,
            note: decided.note,
            unit: 'task' as const,
          },
          usable: (() => {
            const m = usableMetric(results, summaryA, summaryB);
            return { winner: m.winner, caption: metricCaption(m, { A: summaryA.model, B: summaryB.model }) };
          })(),
        }),
    repro: (() => {
      const withText = (r: Reproducibility | undefined) => (r ? { ...r, text: describeRepro(r) } : undefined);
      const a = withText(reproducibility(results, aggregates, 'A'));
      const b = single ? undefined : withText(reproducibility(results, aggregates, 'B'));
      return { ...(a ? { A: a } : {}), ...(b ? { B: b } : {}) };
    })(),
    thinking: {
      A: thinkingA,
      ...(thinkingB ? { B: thinkingB } : {}),
      ...(thinkingNote ? { warning: thinkingNote } : {}),
    },
    categories: categoryKeys.map((key) => {
      const a = profileA.find((c) => c.category === key);
      const b = profileB.find((c) => c.category === key);
      return {
        key,
        label: CATEGORIES[key].label,
        colour: CATEGORIES[key].colour,
        A: { earned: a?.earned ?? 0, possible: a?.possible ?? 0 },
        B: { earned: b?.earned ?? 0, possible: b?.possible ?? 0 },
      };
    }),
  };
}

/* ------------------------------------------------------ single-run export --- */

export interface RunExport {
  format: typeof RUN_FORMAT;
  version: 1;
  exportedAt: string;
  /** The view every reader needs. */
  run: RunView;
  /** The raw results, so the file can be loaded straight back into the app. */
  raw: {
    config: RunConfig;
    results: TestResult[];
    prepLog: PrepEntry[];
    rig: RigInfo | null;
  };
}

function metamorphicView(results: TestResult[]): NonNullable<RunView['metamorphic']> {
  const A = metamorphicReport(results, 'A');
  const B = results.some((r) => r.slot === 'B') ? metamorphicReport(results, 'B') : undefined;
  return {
    A,
    ...(B ? { B } : {}),
    text: { A: describeMetamorphic(A), ...(B ? { B: describeMetamorphic(B) } : {}) },
  };
}

export function buildRunExport(view: RunView, raw: RunExport['raw']): RunExport {
  return {
    format: RUN_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    run: view,
    raw: { ...raw, config: { ...raw.config, apiKey: '' } },
  };
}

/**
 * Turns an exported run file back into something the history can hold.
 *
 * The point of the `raw` block: a JSON that only carried the computed view
 * would be a report, not an archive — you could read it but never reopen it,
 * re-score it with a fixed validator, or compare it with a later run.
 */
export function parseRunExport(data: unknown): StoredRun | null {
  const parsed = data as Partial<RunExport>;
  if (parsed?.format !== RUN_FORMAT || !parsed.run || !parsed.raw?.results) return null;

  const { run, raw } = parsed as RunExport;
  const finishedAt = new Date(run.finishedAt);

  const payload: RunPayload = {
    id: run.id,
    config: raw.config,
    rig: raw.rig ?? null,
    runtimeA: run.A.runtime,
    runtimeB: run.B.runtime,
    tests: run.tests.map((t) => ({ id: t.testId, key: t.key, title: t.title, prompt: t.prompt })),
    results: raw.results,
    prepLog: raw.prepLog ?? [],
  };

  const meta = buildRunMeta({
    id: run.id,
    finishedAt,
    config: raw.config,
    tests: selectTests(raw.config.enabledTests),
    suiteSize: run.suiteSize,
    skippedTitles: run.skipped,
    controlled: run.controlled,
    scoreA: run.A.score,
    scoreB: run.B.score,
    summaryA: {
      model: run.A.model,
      avgTokensPerSecond: run.A.tokensPerSecond,
      avgDurationSec: run.A.medianDurationSec,
      totalDurationSec: run.A.totalDurationSec,
      totalCompletionTokens: run.A.totalCompletionTokens,
      failures: run.A.failures,
    },
    summaryB: {
      model: run.B.model,
      avgTokensPerSecond: run.B.tokensPerSecond,
      avgDurationSec: run.B.medianDurationSec,
      totalDurationSec: run.B.totalDurationSec,
      totalCompletionTokens: run.B.totalCompletionTokens,
      failures: run.B.failures,
    },
  });

  // The file says which suite the run answered. Recomputing it here would
  // stamp today's suite onto an old run, and the history would then compare it
  // with today's runs as if nothing had changed.
  return {
    meta: { ...meta, note: run.note, ...(run.suiteFingerprint ? { suiteFingerprint: run.suiteFingerprint } : {}) },
    payload,
  };
}

/**
 * The fingerprint a stored run would have if it ran today, on the same tests.
 *
 * A run of the QA profile alone is not "another suite" just because it left
 * the general tests out: it is compared with today's version of the tests it
 * ran. Runs stored before the test keys were recorded fall back to the whole
 * suite, as they always did.
 */
export function currentFingerprintFor(meta: { testKeys?: string[]; metamorphic?: boolean }): string {
  return suiteFingerprint(meta.testKeys ? selectTests(meta.testKeys) : BENCHMARK_TESTS, meta.metamorphic === true);
}
