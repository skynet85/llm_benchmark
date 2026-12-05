import { useEffect, useState } from 'react';
import { ArrowRight, Check, Loader2, Minus, TrendingDown, TrendingUp, TriangleAlert, X } from 'lucide-react';
import { compareRuns, pairRunsByModel, type MetricDelta, type RunMeta, type RunPayload } from '../lib/history';
import { criterionChanges, type CriterionChange } from '../lib/stats';
import { num } from '../lib/verdict';
import { withArticle } from '../lib/hungarian';

interface Props {
  a: RunMeta;
  b: RunMeta;
  onClear: () => void;
  /** Reads a stored run's answers, for the criterion-level diff. */
  loadPayload?: (id: string) => Promise<RunPayload | undefined>;
}

/**
 * What flipped, criterion by criterion — the tester's question of a comparison.
 *
 * The point table above says how much moved; this says what broke and what got
 * fixed, which is what decides whether an LM Studio or driver update can ship.
 */
/** How many flipped criteria are listed before the rest folds away. */
const SHOWN_CHANGES = 12;

/** The runs' sides paired by model — see `pairRunsByModel`. */
function pairByModel(earlier: RunMeta, later: RunMeta) {
  return {
    pairs: pairRunsByModel(earlier, later).map((p) => ({ before: p.from, after: p.to, model: p.model })),
  };
}

function CriterionDiff({
  earlier,
  later,
  loadPayload,
}: {
  earlier: RunMeta;
  later: RunMeta;
  loadPayload: (id: string) => Promise<RunPayload | undefined>;
}) {
  const [changes, setChanges] = useState<Array<CriterionChange & { model: string }> | null>(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { pairs } = pairByModel(earlier, later);

  useEffect(() => {
    let cancelled = false;
    setChanges(null);
    setFailed(false);
    setShowAll(false);
    void Promise.all([loadPayload(earlier.id), loadPayload(later.id)])
      .then(([x, y]) => {
        if (cancelled) return;
        if (!x || !y) {
          setFailed(true);
          return;
        }
        const { pairs: matched } = pairByModel(earlier, later);
        const all = matched.flatMap(({ before, after, model }) =>
          criterionChanges(
            x.results.filter((r) => r.slot === before).map((r) => ({ ...r, slot: after })),
            y.results.filter((r) => r.slot === after),
          ).map((c) => ({ ...c, model })),
        );
        // What broke first: a regression list is what a release decision reads.
        all.sort((p, q) => Number(p.to) - Number(q.to) || p.slot.localeCompare(q.slot) || p.testId - q.testId);
        setChanges(all);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // Keyed on identity, not on the objects: the comparison above rebuilds them on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earlier.id, later.id, loadPayload]);

  if (failed) return null;
  if (!changes) {
    return (
      <p className="mt-4 flex items-center gap-2 text-xs text-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> Szempontok összevetése…
      </p>
    );
  }

  const regressions = changes.filter((c) => c.from && !c.to);
  const fixes = changes.filter((c) => !c.from && c.to);
  const shown = showAll ? changes : changes.slice(0, SHOWN_CHANGES);

  return (
    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/40 p-3" data-testid="criterion-diff">
      <p className="text-[0.72rem] uppercase tracking-wide text-muted">Mi változott szempontonként</p>
      {pairs.length === 0 ? (
        <p className="mt-2 text-xs text-slate-300">
          A két futásban nincs közös modell, így szempontonként nincs mit összevetni.
        </p>
      ) : changes.length === 0 ? (
        <p className="mt-2 text-xs text-slate-300">
          Egyetlen szempont sem fordult át — {pairs.map((p) => p.model).join(' és ')} ugyanazokat teljesíti, mint
          korábban.
        </p>
      ) : (
        <>
          <p className="mt-2 text-xs text-slate-300">
            <span className="text-red-300">{regressions.length} romlott</span> ·{' '}
            <span className="text-emerald-300">{fixes.length} javult</span> (modellenként párosítva, a
            futások többségi eredménye szerint)
          </p>
          <ul className="mt-2 space-y-1">
            {shown.map((c) => (
              <li
                key={`${c.model}-${c.slot}-${c.testId}-${c.label}`}
                data-change={c.to ? 'javult' : 'romlott'}
                className="flex flex-wrap items-baseline gap-x-2 text-xs"
              >
                {c.to ? (
                  <Check className="h-3.5 w-3.5 shrink-0 self-center text-emerald-400" aria-label="javult" />
                ) : (
                  <X className="h-3.5 w-3.5 shrink-0 self-center text-red-400" aria-label="romlott" />
                )}
                <span className={`font-mono ${c.slot === 'A' ? 'text-indigo-300' : 'text-emerald-300'}`}>
                  {c.model}
                </span>
                <span className="text-slate-300">
                  {c.testTitle} — {c.label}
                </span>
                <span className="text-muted">{c.to ? 'bukott → teljesül' : 'teljesült → bukik'}</span>
              </li>
            ))}
          </ul>
          {changes.length > SHOWN_CHANGES && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="mt-2 text-xs text-indigo-300 underline-offset-2 hover:underline"
            >
              {showAll ? 'Kevesebb' : `Mind ${withArticle(changes.length)} mutatása`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Below this the change is reported but not called an improvement or a regression. */
const NOISE_FLOOR_PCT = 2;

function DeltaRow({ metric }: { metric: MetricDelta }) {
  const meaningful = Math.abs(metric.deltaPct) >= NOISE_FLOOR_PCT;
  const better = metric.higherIsBetter ? metric.delta > 0 : metric.delta < 0;
  const tone = !meaningful
    ? 'text-muted'
    : better
      ? 'text-emerald-300'
      : 'text-red-300';

  return (
    <tr className="border-b border-slate-800/50 last:border-0">
      <td className="px-3 py-2 text-xs text-slate-300">{metric.label}</td>
      <td className="px-3 py-2 text-right font-mono text-xs text-muted">
        {num(metric.from, metric.digits)} {metric.unit}
      </td>
      <td className="px-1 py-2 text-center">
        <ArrowRight className="mx-auto h-3 w-3 text-muted" />
      </td>
      <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">
        {num(metric.to, metric.digits)} {metric.unit}
      </td>
      <td className={`px-3 py-2 text-right font-mono text-xs ${tone}`}>
        <span className="inline-flex items-center gap-1">
          {!meaningful ? (
            <Minus className="h-3 w-3" />
          ) : better ? (
            <TrendingUp className="h-3 w-3" />
          ) : (
            <TrendingDown className="h-3 w-3" />
          )}
          {metric.delta > 0 ? '+' : ''}
          {num(metric.delta, metric.digits)}
          <span className="text-muted">
            ({metric.deltaPct > 0 ? '+' : ''}
            {num(metric.deltaPct, 0)}%)
          </span>
        </span>
      </td>
    </tr>
  );
}

/**
 * Two runs, side by side.
 *
 * The header warnings matter more than the table. Subtracting a score produced
 * by one test suite from a score produced by another gives you a number, and
 * that number means nothing — so when the fingerprints differ the component says
 * so first, before showing any arithmetic.
 */
export default function RunComparison({ a, b, onClear, loadPayload }: Props) {
  const cmp = compareRuns(a, b);
  const when = (iso: string) => new Date(iso).toLocaleString('hu-HU');

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-200">Két futás összevetése</h3>
        <button
          type="button"
          onClick={onClear}
          className="rounded-md border border-slate-800 px-2 py-1 text-xs text-muted transition hover:border-slate-700 hover:text-slate-200"
        >
          Kijelölés törlése
        </button>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {[cmp.earlier, cmp.later].map((run, i) => (
          <div key={run.id} className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
            <p className="text-[0.72rem] uppercase tracking-wide text-muted">
              {i === 0 ? 'Korábbi' : 'Későbbi'}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-300">{when(run.finishedAt)}</p>
            <p className="mt-1 truncate font-mono text-xs text-indigo-300">{run.modelA}</p>
            {run.modelB ? (
              <p className="truncate font-mono text-xs text-emerald-300">{run.modelB}</p>
            ) : (
              <p className="text-xs text-muted">egymodelles mérés</p>
            )}
            {run.note && <p className="mt-1 text-xs italic text-muted">{run.note}</p>}
          </div>
        ))}
      </div>

      {!cmp.sameSuite && (
        <div className="mb-4 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-snug text-amber-200/90">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <span className="font-medium">A két futás nem ugyanazzal a feladatkészlettel készült</span>{' '}
            ({cmp.earlier.suiteFingerprint} vs {cmp.later.suiteFingerprint}). A pontszámok
            különbsége ilyenkor nem a modellekről szól, hanem a tesztekről is. Az alábbi számok
            tájékoztatásul állnak itt, következtetést ne vonj le belőlük.
          </span>
        </div>
      )}

      {!cmp.sameModels && (
        <div className="mb-4 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-snug text-amber-200/90">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">Nem ugyanazokat a modelleket mérte a két futás.</span>{' '}
            {cmp.pairs.length > 0
              ? 'Az alábbi sorok csak a mindkettőben szereplő modell(eke)t vetik össze; '
              : 'Közös modell nélkül nincs mit összevetni; '}
            csak az egyikben szerepel: <span className="font-mono">{cmp.unmatched.join(', ')}</span>.
          </span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px]">
          <thead>
            <tr className="border-b border-slate-800 text-[0.72rem] uppercase tracking-wide text-muted">
              <th className="px-3 py-2 text-left font-medium">Mérőszám</th>
              <th className="px-3 py-2 text-right font-medium">Korábbi</th>
              <th />
              <th className="px-3 py-2 text-right font-medium">Későbbi</th>
              <th className="px-3 py-2 text-right font-medium">Változás</th>
            </tr>
          </thead>
          <tbody>
            {cmp.metrics.map((m) => (
              <DeltaRow key={m.label} metric={m} />
            ))}
          </tbody>
        </table>
      </div>

      {cmp.settingChanges.length > 0 ? (
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
          <p className="text-[0.72rem] uppercase tracking-wide text-muted">
            Ami a két futás beállításai között eltért
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {cmp.settingChanges.map((change) => (
              <li key={change} className="font-mono text-xs text-amber-200/80">
                {change}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 text-xs text-muted">
          A két futás beállításai megegyeznek — a különbség tehát nem onnan jön.
        </p>
      )}

      <p className="mt-3 text-xs leading-snug text-muted">
        A {NOISE_FLOOR_PCT}%-nál kisebb elmozdulás szürkén marad: két futás között ennyi ingadozás
        akkor is előfordul, ha semmi nem változott.
      </p>

      {loadPayload && <CriterionDiff earlier={cmp.earlier} later={cmp.later} loadPayload={loadPayload} />}
    </section>
  );
}
