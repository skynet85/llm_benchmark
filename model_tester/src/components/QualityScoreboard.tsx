import { Check, Trophy, TriangleAlert, X } from 'lucide-react';
import { qualityScore, type TestAggregate } from '../lib/stats';
import { num } from '../lib/verdict';
import type { BenchmarkTest } from '../types';

interface Props {
  /** The tests this run covered, in suite order. */
  tests: BenchmarkTest[];
  aggregates: TestAggregate[];
  modelA: string;
  modelB: string;
  /** Only the A model ran: one score column. */
  single?: boolean;
}

function Cell({ agg }: { agg?: TestAggregate }) {
  if (!agg || agg.successes === 0) {
    return (
      <td className="px-3 py-2 align-top">
        <span className="flex items-center gap-1.5 text-xs text-red-400">
          <X className="h-3.5 w-3.5 shrink-0" aria-hidden /> 0/{agg?.maxScore ?? '?'} · egyetlen futás sem sikerült
        </span>
      </td>
    );
  }

  const ratio = agg.maxScore > 0 ? agg.medianScore / agg.maxScore : 0;
  const colour = ratio === 1 ? 'text-emerald-400' : ratio >= 0.5 ? 'text-amber-400' : 'text-red-400';

  return (
    <td className="px-3 py-2 align-top">
      <div className="flex items-start gap-2">
        <span className={`flex shrink-0 items-center gap-1.5 font-mono text-xs ${colour}`}>
          {ratio === 1 ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
          {agg.medianScore}/{agg.maxScore}
        </span>
        {!agg.consistent && (
          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[0.72rem] text-amber-300">
            ingadozó
          </span>
        )}
        {/* Wrapped to two lines rather than cut to one: the finding is the
            useful part, and „1. kérdés = 18: 12 lett” loses its point at 20
            characters. The whole text stays in the tooltip. */}
        <span className="line-clamp-2 min-w-0 text-xs leading-snug text-muted" title={agg.validation?.label}>
          {agg.validation?.label}
        </span>
      </div>
    </td>
  );
}

/**
 * Quality, kept deliberately separate from speed. A model can be twice as fast
 * and still be the wrong choice, and averaging those two things into one number
 * would hide exactly that.
 */
export default function QualityScoreboard({ tests, aggregates, modelA, modelB, single }: Props) {
  const scoreA = qualityScore(aggregates, 'A');
  const scoreB = qualityScore(aggregates, 'B');
  const lead =
    scoreA.pct === scoreB.pct ? 'tie' : scoreA.pct > scoreB.pct ? 'A' : 'B';


  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden />
          Minőségi pontozótábla
        </h3>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span className={lead === 'A' || single ? 'font-semibold text-indigo-300' : 'text-muted'}>
            <span className="inline-block max-w-[10rem] truncate align-bottom" title={modelA}>{modelA}</span>{' '}
            {num(scoreA.pct, 0)}%
          </span>
          {!single && (
            <>
              <span className="text-muted">vs</span>
              <span className={lead === 'B' ? 'font-semibold text-emerald-300' : 'text-muted'}>
                <span className="inline-block max-w-[10rem] truncate align-bottom" title={modelB}>{modelB}</span>{' '}
                {num(scoreB.pct, 0)}%
              </span>
            </>
          )}
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[0.72rem] text-muted">
            {scoreA.scoredTests} teszt · minden futás pontozva
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead>
            <tr className="border-b border-slate-800 text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="w-[30%] px-3 py-2 font-medium">Teszt</th>
              <th scope="col" className="px-3 py-2 font-medium">
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-indigo-400 align-middle" aria-hidden />
                <span className="font-mono normal-case text-slate-300">{modelA}</span>
              </th>
              {!single && (
                <th scope="col" className="px-3 py-2 font-medium">
                  <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-400 align-middle" aria-hidden />
                  <span className="font-mono normal-case text-slate-300">{modelB}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {tests.map((test) => (
              <tr key={test.id} className="border-b border-slate-800/50 last:border-0">
                <th scope="row" className="px-3 py-2 text-left align-top font-normal">
                  {/* Each row leads to its evidence — the answers and the rule
                      behind the score — instead of leaving the reader to find
                      the same test again 4000px further down. */}
                  <a
                    href={`#test-${test.id}`}
                    data-scoreboard-link={test.id}
                    onClick={(e) => {
                      const target = document.getElementById(`test-${test.id}`);
                      if (!target) return;
                      e.preventDefault();
                      const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                      target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
                      history.replaceState(null, '', `#test-${test.id}`);
                    }}
                    className="text-xs font-medium text-slate-200 underline decoration-slate-600 underline-offset-2 transition hover:text-white hover:decoration-slate-300"
                  >
                    {test.title}
                  </a>
                </th>
                <Cell agg={aggregates.find((a) => a.testId === test.id && a.slot === 'A')} />
                {!single && <Cell agg={aggregates.find((a) => a.testId === test.id && a.slot === 'B')} />}
              </tr>
            ))}
            <tr className="border-t border-slate-800 bg-slate-950/40">
              <td className="px-3 py-2 text-xs font-semibold text-slate-300">
                Összesen ({scoreA.scoredTests} teszt, futásonkénti medián)
              </td>
              <td className="px-3 py-2 font-mono text-xs text-indigo-300">
                {scoreA.earned}/{scoreA.possible} · {num(scoreA.pct, 0)}%
              </td>
              {!single && (
                <td className="px-3 py-2 font-mono text-xs text-emerald-300">
                  {scoreB.earned}/{scoreB.possible} · {num(scoreB.pct, 0)}%
                </td>
              )}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-snug text-amber-200/90">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          <span className="font-medium">Mit mér ez a szám, és mit nem.</span> Minden teszt zárt
          formájú: a válasz egy szabály szerint helyes vagy helytelen. A pontszám a{' '}
          <span className="font-medium">futásonkénti medián</span>, tehát egy szerencsés találat
          nem viszi el a tesztet. Amit továbbra sem tud: eldönteni, hogy egy szabadszöveges válasz
          értelmes-e. Ezért nincs a készletben egyetlen ízlés szerint pontozott feladat sem — az
          ilyen tesztek korábban ki lettek véve, mert számot adtak, de nem bizonyítékot.
          {(scoreA.inconsistent > 0 || scoreB.inconsistent > 0) && (
            <>
              {' '}
              <span className="font-medium">
                Ingadozó eredmény: A {scoreA.inconsistent}, B {scoreB.inconsistent} tesztnél
              </span>{' '}
              nem minden ismétlés adta ugyanazt a pontszámot — ezeknél az egy szám kevesebbet ér.
            </>
          )}
        </span>
      </div>

      <p className="mt-3 text-xs leading-snug text-muted">
        Az egyes tesztek alatt a „Mi alapján pontoz” sorra kattintva szempontonként látszik a pontos
        szabály, és hogy hány ismétlésben teljesült. A Kalibráció teszt egy valódi tételt is
        tartalmaz a kitalált mellett: aki mindenre nemet mond, ott 2/3-ot kap, nem 3/3-at.
      </p>
    </div>
  );
}
