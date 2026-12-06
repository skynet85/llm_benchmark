import { ArrowRight, Check, Link2, Link2Off, Minus, X } from 'lucide-react';
import { ALL_TEST_KEYS } from '../benchmarks';
import { paramDifferences } from '../lib/params';
import { qualityScore, type TestAggregate } from '../lib/stats';
import { buildVerdict, headlineMetrics, metricCaption, type HeadlineMetric } from '../lib/verdict';
import type {
  BenchmarkTest,
  ModelSummary,
  RigInfo,
  RunConfig,
  RuntimeInfo,
  TestResult,
} from '../types';

/**
 * The one-pager.
 *
 * Everything else in this app is a working surface: dense, scrollable, meant to
 * be read while you are running things. This is the opposite — a single fixed
 * 1200px landscape card built to be exported as one image and dropped into an
 * article, where it will be looked at for about four seconds.
 *
 * Three constraints follow from that, and they drive the whole layout:
 *
 *  1. **Fixed width, not responsive.** LinkedIn renders in-article images at
 *     1200px. Designing at that exact width means the export is 1:1 and nothing
 *     is resampled; a fluid card would look different in every screenshot.
 *  2. **Landscape.** A tall infographic gets scaled down to fit the column and
 *     becomes unreadable. Staying under ~900px keeps the type legible.
 *  3. **No claim without its caveat.** A gap smaller than the run-to-run noise
 *     is drawn, but explicitly labelled as noise rather than dressed up as a
 *     result. That rule is the only reason this card is worth publishing.
 */

interface Props {
  config: RunConfig;
  /** The tests this run covered, in suite order. */
  tests: BenchmarkTest[];
  /** The tests it left out — named on the card, never silently omitted. */
  skipped: BenchmarkTest[];
  results: TestResult[];
  aggregates: TestAggregate[];
  summaryA: ModelSummary;
  summaryB: ModelSummary;
  finishedAt: Date | null;
  rig: RigInfo | null;
  runtimeA?: RuntimeInfo;
  runtimeB?: RuntimeInfo;
  /** A stopped run: the card says so instead of declaring a winner. */
  interrupted?: { done: number; total: number };
  /** Only the A model ran: one column, no „vs”. */
  single?: boolean;
}

/* ------------------------------------------------------------------ bits - */

function MetricTile({
  metric,
  names,
  single,
}: {
  metric: HeadlineMetric;
  names: { A: string; B: string };
  single?: boolean;
}) {
  const aWins = metric.winner === 'A';
  const bWins = metric.winner === 'B';

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
        {metric.label}
      </p>
      <p className="mt-0.5 text-[11px] leading-tight text-muted">{metric.hint}</p>

      <div className="mt-4 space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-400" />
          <span
            className={`font-mono text-2xl leading-none ${
              aWins || single ? 'font-bold text-indigo-300' : 'text-muted'
            }`}
          >
            {metric.a}
          </span>
          {metric.aNote && <span className="text-[11px] text-muted">{metric.aNote}</span>}
        </div>
        {!single && (
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
            <span
              className={`font-mono text-2xl leading-none ${
                bWins ? 'font-bold text-emerald-300' : 'text-muted'
              }`}
            >
              {metric.b}
            </span>
            {metric.bNote && <span className="text-[11px] text-muted">{metric.bNote}</span>}
          </div>
        )}
      </div>

      <div className="mt-auto pt-4">
        {single ? null : metric.winner === 'tie' ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-800/70 px-2 py-1 text-[11px] text-muted">
            <Minus className="h-3 w-3" />
            {/*
              Two different reasons for a draw, and they are not interchangeable:
              the gap can be drowned in the run-to-run spread, or it can simply
              be too small to assert regardless of how quiet the runs were.
            */}
            {metricCaption(metric, names)}
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium ${
              aWins
                ? 'bg-indigo-500/15 text-indigo-300'
                : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            <ArrowRight className="h-3 w-3" />
            {metricCaption(metric, names)}
          </span>
        )}
      </div>
    </div>
  );
}

function ScorePill({ agg }: { agg?: TestAggregate }) {
  if (!agg || agg.successes === 0) {
    return (
      <span className="inline-flex w-14 items-center justify-center gap-1 rounded-md bg-red-500/15 px-1.5 py-0.5 font-mono text-[11px] text-red-300">
        <X className="h-3 w-3" />
        {agg?.maxScore ? `0/${agg.maxScore}` : '—'}
      </span>
    );
  }

  const full = agg.maxScore > 0 && agg.medianScore === agg.maxScore;
  const partial = agg.medianScore > 0;
  const tone = full
    ? 'bg-emerald-500/15 text-emerald-300'
    : partial
      ? 'bg-amber-500/15 text-amber-300'
      : 'bg-red-500/15 text-red-300';

  return (
    <span
      className={`inline-flex w-14 items-center justify-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] ${tone}`}
    >
      {full ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
      {agg.medianScore}/{agg.maxScore}
    </span>
  );
}

function TestRow({
  testId,
  title,
  aggregates,
  single,
}: {
  testId: number;
  title: string;
  aggregates: TestAggregate[];
  single?: boolean;
}) {
  const a = aggregates.find((x) => x.testId === testId && x.slot === 'A');
  const b = aggregates.find((x) => x.testId === testId && x.slot === 'B');
  const inconsistent = (a && !a.consistent) || (b && !b.consistent);

  return (
    <div className="flex items-center gap-2 border-b border-slate-800/50 py-[7px] last:border-0">
      <span className="min-w-0 flex-1 truncate text-xs text-slate-300">
        {title}
        {inconsistent && <span className="ml-1.5 text-[10px] text-amber-400/80">ingadozó</span>}
      </span>
      <ScorePill agg={a} />
      {!single && <ScorePill agg={b} />}
    </div>
  );
}

/* ------------------------------------------------------------------ card - */

export default function SummaryCard({
  config,
  tests,
  skipped,
  results,
  aggregates,
  summaryA,
  summaryB,
  finishedAt,
  rig,
  runtimeA,
  runtimeB,
  interrupted,
  single,
}: Props) {
  const input = {
    results,
    aggregates,
    summaryA,
    summaryB,
    repeats: Math.max(1, config.repeats),
    testCount: tests.length,
    interrupted,
    single,
  };
  const metrics = headlineMetrics(input);
  const verdict = buildVerdict(metrics, { A: summaryA.model, B: summaryB.model }, input);

  const scoreA = qualityScore(aggregates, 'A');
  const differences = single ? [] : paramDifferences(config.A, config.B);
  const controlled = differences.length === 0;

  const requests = tests.length * (single ? 1 : 2) * Math.max(1, config.repeats);
  const half = Math.ceil(tests.length / 2);
  const columns = [tests.slice(0, half), tests.slice(half)];

  // Provenance, in one line, from whatever the run could actually observe.
  const quant = runtimeA?.quant ?? runtimeB?.quant;
  const engine = runtimeA?.name ?? runtimeB?.name;
  const hardware = [rig?.gpus?.[0]?.name, rig?.cpu, rig?.ramGb ? `${rig.ramGb} GB RAM` : undefined]
    .filter(Boolean)
    .join(' · ');
  const settings = [
    `temp ${config.A.temperature}`,
    `top_p ${config.A.topP}`,
    `seed ${config.A.seed ?? 'véletlen'}`,
    `max ${config.A.maxTokens}`,
    `ctx ${config.A.loadConfig.contextLength}`,
  ].join(' · ');

  return (
    <div className="w-[1200px] shrink-0 rounded-2xl border border-slate-800 bg-slate-950 p-10 text-slate-200">
      {/* ---- header ---- */}
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
            LM Studio · helyi benchmark
          </p>
          <div className="mt-3 flex items-center gap-3">
            <span className="h-3 w-3 rounded-full bg-indigo-400" />
            <span className="font-mono text-[26px] font-semibold leading-none text-slate-100">
              {summaryA.model}
            </span>
            {single ? (
              <span className="text-sm text-muted">egymodelles mérés</span>
            ) : (
              <>
                <span className="text-sm text-muted">vs</span>
                <span className="h-3 w-3 rounded-full bg-emerald-400" />
                <span className="font-mono text-[26px] font-semibold leading-none text-slate-100">
                  {summaryB.model}
                </span>
              </>
            )}
          </div>
          <p className="mt-3 text-xs text-muted">
            {tests.length}
            {skipped.length > 0 && `/${ALL_TEST_KEYS.length}`} zárt formájú feladat ·{' '}
            {config.repeats} ismétlés · {requests} kérés · minden futás külön pontozva
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {!single && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
              controlled
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
          >
            {controlled ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
            {controlled ? 'Azonos paraméterek' : `${differences.length} paraméter eltér`}
          </span>
          )}
          {/*
            A partial run is stated on the card itself, not just in the app.
            The card is the thing that leaves the building — and leaving out the
            one task a model fails is the easiest way to publish a flattering
            number by accident.
          */}
          {skipped.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
              Részleges futás — {skipped.length} feladat kihagyva
            </span>
          )}
          <p className="font-mono text-[11px] text-muted">
            {finishedAt ? finishedAt.toLocaleString('hu-HU') : '—'}
          </p>
        </div>
      </div>

      {/* ---- the headline numbers ---- */}
      <div className="mt-7 grid grid-cols-5 gap-3">
        {metrics.map((m) => (
          <MetricTile key={m.key} metric={m} names={{ A: summaryA.model, B: summaryB.model }} single={single} />
        ))}
      </div>

      {/* ---- the test matrix ---- */}
      <div className="mt-6 grid grid-cols-2 gap-x-8">
        {columns.map((group, i) => (
          <div key={i}>
            <div className="flex items-center gap-2 border-b border-slate-800 pb-1.5">
              <span className="min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-widest text-muted">
                {i === 0 ? 'Feladatonkénti pontszám' : ' '}
              </span>
              <span className="w-14 text-center text-[10px] font-semibold uppercase tracking-wide text-indigo-400/70">
                A
              </span>
              {!single && (
                <span className="w-14 text-center text-[10px] font-semibold uppercase tracking-wide text-emerald-400/70">
                  B
                </span>
              )}
            </div>
            {group.map((test) => (
              <TestRow
                key={test.id}
                testId={test.id}
                title={test.title}
                aggregates={aggregates}
                single={single}
              />
            ))}
          </div>
        ))}
      </div>

      {/* ---- verdict ---- */}
      <div className="mt-6 flex gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <span className="w-1.5 shrink-0 rounded-full bg-amber-400" />
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug text-slate-50">{verdict.headline}</p>
          {verdict.warning && (
            <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm leading-snug text-amber-200">
              {verdict.warning}
            </p>
          )}
          <p className="mt-1.5 text-xs leading-snug text-muted">{verdict.caveat}</p>
        </div>
      </div>

      {/* ---- provenance ---- */}
      <div className="mt-5 flex items-end justify-between gap-6 border-t border-slate-800 pt-4">
        <p className="min-w-0 font-mono text-[11px] leading-relaxed text-muted">
          {[engine, quant, hardware].filter(Boolean).join(' · ') || 'gépadat nem elérhető'}
          <br />
          {settings}
          {rig?.approximate && ' · a gépadat böngészőbecslés'}
        </p>
        <p className="shrink-0 text-right text-[11px] leading-relaxed text-muted">
          Pontozás: {scoreA.scoredTests} tesztből, futásonkénti medián.
          <br />
          {skipped.length > 0 ? (
            <span className="text-amber-400/80">
              Kihagyva: {skipped.map((t) => t.title).join(', ')}
            </span>
          ) : (
            'Minden feladatnak egy szabály szerint van helyes válasza.'
          )}
        </p>
      </div>
    </div>
  );
}
