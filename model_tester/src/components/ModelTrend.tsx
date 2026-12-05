import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { LineChart as LineChartIcon, TriangleAlert } from 'lucide-react';
import { modelsInHistory, trendFor, type RunMeta } from '../lib/history';
import { num } from '../lib/verdict';

interface Props {
  metas: RunMeta[];
}

const axisProps = {
  stroke: '#475569',
  tick: { fill: '#94a3b8', fontSize: 10 },
  tickLine: false,
  axisLine: { stroke: '#1e293b' },
};

const tooltipStyle = {
  contentStyle: {
    background: '#0f172a',
    border: '1px solid #1e293b',
    borderRadius: 10,
    fontSize: 11,
  },
  labelStyle: { color: '#e2e8f0' },
};

function MiniChart({
  title,
  hint,
  data,
  dataKey,
  colour,
  digits,
  unit,
}: {
  title: string;
  hint: string;
  data: Array<Record<string, unknown>>;
  dataKey: string;
  colour: string;
  digits: number;
  unit: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
      <p className="text-[0.72rem] font-semibold uppercase tracking-wide text-muted">{title}</p>
      <p className="mb-2 text-[0.72rem] leading-tight text-muted">{hint}</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          {/* No negative left margin: it cut the first digit of four-digit
              values, and „1950” read as „l950”. */}
          <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={58} tickFormatter={(v: number) => num(v, digits)} />
            <Tooltip
              {...tooltipStyle}
              formatter={(value: number) => [`${num(value, digits)} ${unit}`, title]}
            />
            <Line
              type="monotone"
              dataKey={dataKey}
              stroke={colour}
              strokeWidth={2}
              dot={{ r: 3, fill: colour }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * How one model moved across the stored runs.
 *
 * A model does not always sit in the same slot, so the series is built from
 * whichever side it happened to occupy. The suite fingerprint travels with each
 * point: if the test set changed partway through the history, the line crosses a
 * boundary where the y axis stopped meaning the same thing, and that has to be
 * said rather than drawn as a smooth trend.
 */
export default function ModelTrend({ metas }: Props) {
  const models = useMemo(() => modelsInHistory(metas), [metas]);
  const [model, setModel] = useState<string>('');
  const chosen = model || models[0] || '';
  const points = useMemo(() => trendFor(metas, chosen), [metas, chosen]);

  const suites = new Set(points.map((p) => p.suiteFingerprint));
  const mixedSuites = suites.size > 1;

  if (models.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <LineChartIcon className="h-4 w-4 text-indigo-400" />
          Időbeli alakulás
        </h3>
        <select
          aria-label="Modell az időbeli alakuláshoz"
          value={chosen}
          onChange={(e) => setModel(e.target.value)}
          className="cursor-pointer rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 font-mono text-xs text-slate-200 outline-none transition focus:border-indigo-500/70"
        >
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <span className="font-mono text-xs text-muted">
          {points.length} futás
        </span>
      </div>

      {points.length < 2 ? (
        // The old message said only "this model has one run", which left the
        // actual rule unsaid: a trend needs the *same model name* in at least
        // two runs. Two runs of two different model pairs produce no chart at
        // all, and without the per-model counts that looks like a broken page.
        <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
          <p className="text-xs text-muted">
            Ehhez a modellhez {points.length === 0 ? 'nincs' : 'egyetlen'} tárolt futás
            {points.length === 0 ? '' : ' van'}. A trendhez{' '}
            <span className="font-medium text-slate-300">
              ugyanannak a modellnévnek legalább két futásban
            </span>{' '}
            szerepelnie kell — a vonal futásokat köt össze, nem modelleket.
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {models.map((m) => {
              const n = trendFor(metas, m).length;
              return (
                <li
                  key={m}
                  className={`font-mono text-xs ${n >= 2 ? 'text-emerald-300' : 'text-muted'}`}
                >
                  {m}: {n} futás
                </li>
              );
            })}
          </ul>
          {models.some((m) => trendFor(metas, m).length >= 2) && (
            <p className="mt-2 text-xs text-muted">
              A zölddel jelölt modellhez már van trend — válaszd ki fent a legördülőben.
            </p>
          )}
        </div>
      ) : (
        <>
          {mixedSuites && (
            <div className="mb-3 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-snug text-amber-200/90">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <span className="font-medium">A vonal két különböző feladatkészletet fog össze</span>{' '}
                ({[...suites].join(', ')}). A minőség-görbe töréspontja ilyenkor lehet a tesztek
                változása is, nem a modellé — a sebesség és a token-számok viszont továbbra is
                összevethetők.
              </span>
            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-3">
            <MiniChart
              title="Minőség"
              hint="A pontszám százaléka futásonként"
              data={points as unknown as Array<Record<string, unknown>>}
              dataKey="qualityPct"
              colour="#818cf8"
              digits={0}
              unit="%"
            />
            <MiniChart
              title="Sebesség"
              hint="Feladatonkénti mediánok mediánja"
              data={points as unknown as Array<Record<string, unknown>>}
              dataKey="tokensPerSecond"
              colour="#34d399"
              digits={1}
              unit="t/mp"
            />
            <MiniChart
              title="Generált token"
              hint="A teljes futás alatt, gondolkodással"
              data={points as unknown as Array<Record<string, unknown>>}
              dataKey="completionTokens"
              colour="#fbbf24"
              digits={0}
              unit="db"
            />
          </div>

          <p className="mt-3 text-xs leading-snug text-muted">
            A pontok a tárolt futások időrendjében állnak, nem egyenletes időskálán — két szomszédos
            pont között eltelhetett egy óra vagy egy hónap. Ez a nézet arra jó, hogy egy változtatás
            hatását lásd, nem arra, hogy sebességet jósolj belőle.
          </p>
        </>
      )}
    </section>
  );
}
