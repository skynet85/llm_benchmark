import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ErrorBar,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Gauge, Timer, Trophy, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { isDifferenceMeaningful, winner, type TestAggregate } from '../lib/stats';
import { factorText, num } from '../lib/verdict';
import type { BenchmarkTest, ModelSummary, TestResult } from '../types';

const A_COLOR = '#818cf8'; // indigo-400
const B_COLOR = '#34d399'; // emerald-400

interface Props {
  /** The tests this run covered, in suite order. */
  tests: BenchmarkTest[];
  summaryA: ModelSummary;
  summaryB: ModelSummary;
  results: TestResult[];
  aggregates: TestAggregate[];
  repeats: number;
  /** Only the A model ran: one series, no head-to-head. */
  single?: boolean;
}

const axisProps = {
  stroke: '#475569',
  tick: { fill: '#94a3b8', fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: '#1e293b' },
};

const tooltipStyle = {
  contentStyle: {
    background: '#0f172a',
    border: '1px solid #1e293b',
    borderRadius: 12,
    fontSize: 12,
    color: '#e2e8f0',
  },
  cursor: { fill: 'rgba(148,163,184,0.06)' },
  labelStyle: { color: '#94a3b8' },
};

function ChartCard({
  title,
  hint,
  icon,
  children,
}: {
  title: string;
  hint: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            {icon}
            {title}
          </h3>
          <p className="mt-0.5 text-xs text-muted">{hint}</p>
        </div>
      </div>
      <div className="h-56">{children}</div>
    </div>
  );
}

function VerdictRow({
  label,
  a,
  b,
  unit,
  higherIsBetter,
}: {
  label: string;
  a: number;
  b: number;
  unit: string;
  higherIsBetter: boolean;
}) {
  const w = winner(a, b, higherIsBetter);
  // One base for every row: the better value against the worse one. The table
  // used to say +136,7% on one row and +89,7% on the next with the base
  // silently swapped between them.
  const lo = Math.min(a, b);
  const factor = lo > 0 ? Math.max(a, b) / lo : 0;
  const digits = unit === 's' ? 2 : 1;
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-800/60 py-2 last:border-0">
      <span className="text-xs text-muted">{label}</span>
      <div className="flex items-center gap-3 font-mono text-xs">
        <span className={w === 'A' ? 'font-semibold text-indigo-300' : 'text-muted'}>
          {num(a, digits)}
          {unit && ` ${unit === 's' ? 'mp' : unit}`}
        </span>
        <span className="text-muted">vs</span>
        <span className={w === 'B' ? 'font-semibold text-emerald-300' : 'text-muted'}>
          {num(b, digits)}
          {unit && ` ${unit === 's' ? 'mp' : unit}`}
        </span>
        <span
          className={`min-w-[6.5rem] whitespace-nowrap rounded-md px-1.5 py-0.5 text-center text-[0.72rem] ${
            w === 'tie'
              ? 'bg-slate-800 text-muted'
              : w === 'A'
                ? 'bg-indigo-500/15 text-indigo-300'
                : 'bg-emerald-500/15 text-emerald-300'
          }`}
        >
          {w === 'tie' || factor === 0 ? 'döntetlen' : `${w} ${factorText(factor)} jobb`}
        </span>
      </div>
    </div>
  );
}

export default function PerformanceCharts({
  tests,
  summaryA,
  summaryB,
  results,
  aggregates,
  repeats,
  single,
}: Props) {
  // The axis says which model, not which slot: „A modell” meant nothing to
  // anyone who had not set the run up.
  const short = (name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name);
  const keep = <T,>(rows: T[]) => (single ? rows.slice(0, 1) : rows);
  // Error bars carry the run-to-run standard deviation, so a difference that is
  // smaller than the bars can be read as "not a difference".
  const spreadFor = (slot: 'A' | 'B') => {
    const tps = results.filter((r) => r.slot === slot && r.success).map((r) => r.tokensPerSecond);
    const s = summaryFor(slot);
    return (s.tpsSpreadPct / 100) * s.avgTokensPerSecond * (tps.length > 1 ? 1 : 0);
  };
  function summaryFor(slot: 'A' | 'B') {
    return slot === 'A' ? summaryA : summaryB;
  }

  const speedData = keep([
    { name: short(summaryA.model), value: summaryA.avgTokensPerSecond, err: spreadFor('A'), fill: A_COLOR },
    { name: short(summaryB.model), value: summaryB.avgTokensPerSecond, err: spreadFor('B'), fill: B_COLOR },
  ]);
  const latencyData = keep([
    { name: short(summaryA.model), value: summaryA.avgDurationSec, fill: A_COLOR },
    { name: short(summaryB.model), value: summaryB.avgDurationSec, fill: B_COLOR },
  ]);

  const hasTtft = summaryA.medianTtft !== undefined || (!single && summaryB.medianTtft !== undefined);
  const ttftData = keep([
    { name: short(summaryA.model), value: summaryA.medianTtft ?? 0, fill: A_COLOR },
    { name: short(summaryB.model), value: summaryB.medianTtft ?? 0, fill: B_COLOR },
  ]);

  const perTest = tests.map((test) => {
    const a = aggregates.find((x) => x.testId === test.id && x.slot === 'A');
    const b = aggregates.find((x) => x.testId === test.id && x.slot === 'B');
    // The axis carries the test number: 27 titles side by side ran together
    // into one unreadable line. The full title is in the tooltip.
    return {
      name: String(test.id),
      title: `${test.id}. ${test.title}`,
      'A modell': a ? Number(a.medianDurationSec.toFixed(2)) : 0,
      'B modell': b ? Number(b.medianDurationSec.toFixed(2)) : 0,
    };
  });

  const verdict = isDifferenceMeaningful(
    results.filter((r) => r.slot === 'A' && r.success).map((r) => r.tokensPerSecond),
    results.filter((r) => r.slot === 'B' && r.success).map((r) => r.tokensPerSecond),
  );

  return (
    <div className="space-y-4">
      {repeats > 1 && !single && (
        <div
          className={`flex gap-2 rounded-xl border p-3 text-xs ${
            verdict.meaningful
              ? 'border-slate-800 bg-slate-900/40 text-slate-300'
              : 'border-amber-500/25 bg-amber-500/5 text-amber-200/90'
          }`}
        >
          <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          {verdict.meaningful ? (
            <span>
              A {num(verdict.gapPct, 1)}%-os sebességkülönbség nagyobb, mint a futások közti{' '}
              {num(verdict.noisePct, 1)}%-os szórás ({repeats} futás tesztenként) — ez valódi
              különbségnek tűnik.
            </span>
          ) : (
            <span>
              A sebességkülönbség {num(verdict.gapPct, 1)}%, miközben ugyanaz a modell{' '}
              {num(verdict.noisePct, 1)}%-ot ingadozik futásról futásra. Ez a zajon belül van — ne
              olvass ki belőle győztest. Több ismétlés vagy csendesebb gép eldöntené.
            </span>
          )}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Generálási sebesség"
          hint={
            repeats > 1
              ? `Medián token/mp ${repeats} futásból tesztenként. A hibasáv a futások közti szórás. Több a jobb.`
              : 'Medián token per másodperc a teszteken. Több a jobb.'
          }
          icon={<Gauge className="h-4 w-4 text-indigo-400" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={speedData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis dataKey="name" {...axisProps} />
              <YAxis {...axisProps} unit=" t/mp" width={64} />
              <Tooltip
                {...tooltipStyle}
                formatter={(v: number) => [`${num(v, 1)} t/mp`, 'Medián sebesség']}
              />
              <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={90}>
                {speedData.map((d) => (
                  <Cell key={d.name} fill={d.fill} />
                ))}
                {repeats > 1 && (
                  <ErrorBar dataKey="err" width={6} strokeWidth={1.5} stroke="#cbd5e1" />
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Válaszidő"
          hint="Medián válaszidő másodpercben. Kevesebb a jobb."
          icon={<Timer className="h-4 w-4 text-emerald-400" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={latencyData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis dataKey="name" {...axisProps} />
              <YAxis {...axisProps} unit=" mp" width={64} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${num(v, 2)} mp`, 'Medián idő']} />
              <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={90}>
                {latencyData.map((d) => (
                  <Cell key={d.name} fill={d.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {hasTtft && (
        <ChartCard
          title="Első token ideje"
          hint="A prompt feldolgozásának sebessége az LM Studio saját méréséből. Ezt érzed, mielőtt bármi megjelenne — és hosszú promptnál ez dominál. Kevesebb a jobb."
          icon={<Zap className="h-4 w-4 text-amber-400" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={ttftData}
              layout="vertical"
              margin={{ top: 8, right: 24, left: 8, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
              <XAxis type="number" {...axisProps} unit=" mp" />
              <YAxis type="category" dataKey="name" {...axisProps} width={70} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${num(v, 3)} mp`, 'Medián TTFT']} />
              <Bar dataKey="value" radius={[0, 8, 8, 0]} maxBarSize={40}>
                {ttftData.map((d) => (
                  <Cell key={d.name} fill={d.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard
            title="Válaszidő tesztenként"
            hint="Medián másodperc tesztenként — hol ment el az idő. A tengelyen a teszt sorszáma, a neve az egér alatt."
            icon={<Timer className="h-4 w-4 text-muted" />}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perTest} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} unit=" mp" width={64} tickFormatter={(v: number) => num(v, v < 10 ? 1 : 0)} />
                <Tooltip
                  {...tooltipStyle}
                  labelFormatter={(_: unknown, payload: Array<{ payload?: { title?: string } }>) =>
                    payload?.[0]?.payload?.title ?? ''
                  }
                  formatter={(v: number, name: string) => [`${num(v, 2)} mp`, name]}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                <Bar dataKey="A modell" name={`A · ${summaryA.model}`} fill={A_COLOR} radius={[6, 6, 0, 0]} maxBarSize={38} />
                {!single && (
                  <Bar dataKey="B modell" name={`B · ${summaryB.model}`} fill={B_COLOR} radius={[6, 6, 0, 0]} maxBarSize={38} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        {single ? (
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5" data-testid="single-summary">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Trophy className="h-4 w-4 text-amber-400" aria-hidden />
              Összesítés
            </h3>
            <p className="mb-3 truncate font-mono text-xs text-indigo-300" title={summaryA.model}>
              {summaryA.model}
            </p>
            <dl className="space-y-2 text-xs">
              {[
                ['Medián sebesség', `${num(summaryA.avgTokensPerSecond, 1)} t/mp`],
                ['Medián válaszidő', `${num(summaryA.avgDurationSec, 2)} mp`],
                ...(summaryA.medianTtft !== undefined ? [['Első token ideje', `${num(summaryA.medianTtft, 2)} mp`]] : []),
                ...(repeats > 1 ? [['Futások közti szórás', `${num(summaryA.tpsSpreadPct, 1)}%`]] : []),
                ['Teljes futásidő', `${num(summaryA.totalDurationSec, 1)} mp`],
                ['Generált tokenek', num(summaryA.totalCompletionTokens)],
                ['Sikeres kérés', `${summaryA.successes}/${summaryA.runs}`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 border-b border-slate-800/60 pb-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-mono text-slate-200">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Trophy className="h-4 w-4 text-amber-400" aria-hidden />
            Fej-fej mellett
          </h3>
          <p className="mb-3 truncate text-xs text-muted" title={`${summaryA.model} vs ${summaryB.model}`}>
            {summaryA.model} vs {summaryB.model}
          </p>
          <VerdictRow
            label="Medián sebesség (t/mp)"
            a={summaryA.avgTokensPerSecond}
            b={summaryB.avgTokensPerSecond}
            unit=""
            higherIsBetter
          />
          <VerdictRow
            label="Medián válaszidő"
            a={summaryA.avgDurationSec}
            b={summaryB.avgDurationSec}
            unit="s"
            higherIsBetter={false}
          />
          {hasTtft && (
            <VerdictRow
              label="Első token ideje"
              a={summaryA.medianTtft ?? 0}
              b={summaryB.medianTtft ?? 0}
              unit="s"
              higherIsBetter={false}
            />
          )}
          {repeats > 1 && (
            <VerdictRow
              label="Futások közti szórás"
              a={summaryA.tpsSpreadPct}
              b={summaryB.tpsSpreadPct}
              unit="%"
              higherIsBetter={false}
            />
          )}
          <VerdictRow
            label="Teljes futásidő"
            a={summaryA.totalDurationSec}
            b={summaryB.totalDurationSec}
            unit="s"
            higherIsBetter={false}
          />
          <VerdictRow
            label="Generált tokenek"
            a={summaryA.totalCompletionTokens}
            b={summaryB.totalCompletionTokens}
            unit=""
            higherIsBetter
          />
          <div className="mt-3 flex items-center justify-between text-xs text-muted">
            <span>Sikeres</span>
            <span className="font-mono">
              <span className="text-indigo-300">
                {summaryA.successes}/{summaryA.runs}
              </span>
              <span className="mx-2 text-muted">vs</span>
              <span className="text-emerald-300">
                {summaryB.successes}/{summaryB.runs}
              </span>
            </span>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
