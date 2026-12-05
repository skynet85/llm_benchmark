import { CATEGORIES } from '../lib/categories';
import type { TestAggregate } from '../lib/stats';
import type { BenchmarkTest, Slot } from '../types';

/**
 * The side table of contents of the result view.
 *
 * 27 tests in one column were 16 000 px of scrolling with nothing to hold on
 * to; the horizontal chip row showed seven of them at a time, in suite order.
 * Here they are grouped the way the decision is made — by category — each
 * with one dot per model, and the list can be narrowed to the tests where the
 * two models differ: on a typical run that is the third of the page worth
 * reading.
 */

export type TestFilter = 'all' | 'diff' | 'failed';

type Outcome = 'full' | 'partial' | 'zero' | 'none';

export function outcomeOf(aggregates: TestAggregate[], testId: number, slot: Slot): Outcome {
  const agg = aggregates.find((a) => a.testId === testId && a.slot === slot);
  if (!agg) return 'none';
  if (agg.successes === 0 || agg.medianScore === 0) return 'zero';
  return agg.medianScore >= agg.maxScore ? 'full' : 'partial';
}

const scoreOf = (aggregates: TestAggregate[], testId: number, slot: Slot) =>
  aggregates.find((a) => a.testId === testId && a.slot === slot)?.medianScore;

/** Which tests a filter keeps. Single-model runs have no „diff” to show. */
export function filterTests(
  tests: BenchmarkTest[],
  aggregates: TestAggregate[],
  filter: TestFilter,
  single: boolean,
): BenchmarkTest[] {
  if (filter === 'diff' && !single) {
    return tests.filter((t) => scoreOf(aggregates, t.id, 'A') !== scoreOf(aggregates, t.id, 'B'));
  }
  if (filter === 'failed') {
    return tests.filter((t) =>
      (single ? (['A'] as const) : (['A', 'B'] as const)).some((s) => outcomeOf(aggregates, t.id, s) !== 'full'),
    );
  }
  return tests;
}

const DOT: Record<Outcome, string> = {
  full: 'bg-emerald-400',
  partial: 'bg-amber-400',
  zero: 'bg-red-400',
  none: 'bg-slate-600',
};
const SAID: Record<Outcome, string> = {
  full: 'hibátlan',
  partial: 'részpontszám',
  zero: '0 pont',
  none: 'nem futott',
};

interface Props {
  tests: BenchmarkTest[];
  aggregates: TestAggregate[];
  single: boolean;
  filter: TestFilter;
  onFilter: (f: TestFilter) => void;
  modelA: string;
  modelB: string;
}

function jump(id: string) {
  return (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    history.replaceState(null, '', `#${id}`);
  };
}

const sectionLink =
  'block rounded-md px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800/70 hover:text-white';

export default function ResultToc({ tests, aggregates, single, filter, onFilter, modelA, modelB }: Props) {
  const shown = new Set(filterTests(tests, aggregates, filter, single).map((t) => t.id));
  const counts: Record<TestFilter, number> = {
    all: tests.length,
    diff: filterTests(tests, aggregates, 'diff', single).length,
    failed: filterTests(tests, aggregates, 'failed', single).length,
  };
  const filters: Array<[TestFilter, string]> = single
    ? [
        ['all', 'Mind'],
        ['failed', 'Hibás'],
      ]
    : [
        ['all', 'Mind'],
        ['diff', 'Eltér'],
        ['failed', 'Hibás'],
      ];

  return (
    <nav aria-label="Az eredmény tartalma" data-testid="result-toc" className="space-y-3 text-xs" data-export-hide>
      <div className="space-y-0.5">
        <a href="#dontes" onClick={jump('dontes')} className={sectionLink}>
          Döntés
        </a>
        <a href="#kulonbseg" onClick={jump('kulonbseg')} className={sectionLink}>
          {single ? 'Összesítés' : 'A különbség'}
        </a>
        <a href="#kategoriak" onClick={jump('kategoriak')} className={sectionLink}>
          Kategóriák
        </a>
        <a href="#feladatok" onClick={jump('feladatok')} className={sectionLink}>
          Feladatok
        </a>
      </div>

      <div>
        <p className="px-2 text-[0.68rem] uppercase tracking-wider text-muted" id="toc-filter-label">
          Feladatok
        </p>
        <div className="mt-1.5 flex gap-1 px-2" role="group" aria-labelledby="toc-filter-label">
          {filters.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => onFilter(key)}
              data-toc-filter={key}
              className={`rounded-md border px-2 py-1 text-[0.72rem] transition ${
                filter === key
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-100'
                  : 'border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              {label} <span className="font-mono text-muted">{counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="mt-2 space-y-0.5 px-2 text-[0.68rem] leading-snug text-muted" data-testid="toc-legend">
          {!single && (
            <p className="flex min-w-0 items-baseline gap-1">
              <span className="shrink-0">bal pont:</span>
              <span className="truncate font-mono text-indigo-300" title={modelA}>{modelA}</span>
            </p>
          )}
          {!single && (
            <p className="flex min-w-0 items-baseline gap-1">
              <span className="shrink-0">jobb pont:</span>
              <span className="truncate font-mono text-emerald-300" title={modelB}>{modelB}</span>
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />hibátlan</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden />részpont</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-red-400" aria-hidden />0 pont</span>
          </p>
        </div>
      </div>

      {[...new Set(tests.map((t) => t.category))].map((cat) => {
        const inCat = tests.filter((t) => t.category === cat && shown.has(t.id));
        if (inCat.length === 0) return null;
        return (
          <div key={cat}>
            <p className="flex items-center gap-1.5 px-2 text-[0.72rem] font-medium text-slate-300">
              <span className={`h-1.5 w-1.5 rounded-full ${CATEGORIES[cat].dot}`} aria-hidden />
              {CATEGORIES[cat].label}
            </p>
            <ul className="mt-0.5">
              {inCat.map((t) => {
                const a = outcomeOf(aggregates, t.id, 'A');
                const b = outcomeOf(aggregates, t.id, 'B');
                return (
                  <li key={t.id}>
                    <a
                      href={`#test-${t.id}`}
                      onClick={jump(`test-${t.id}`)}
                      data-toc-test={t.id}
                      className="flex items-center gap-2 rounded-md px-2 py-1 text-slate-300 transition hover:bg-slate-800/70 hover:text-white"
                    >
                      <span className="flex shrink-0 gap-0.5" aria-hidden>
                        <span className={`h-2 w-2 rounded-full ${DOT[a]}`} />
                        {!single && <span className={`h-2 w-2 rounded-full ${DOT[b]}`} />}
                      </span>
                      <span className="min-w-0 truncate">
                        {t.id}. {t.title}
                      </span>
                      <span className="sr-only">
                        {' '}
                        — {modelA}: {SAID[a]}
                        {!single && `, ${modelB}: ${SAID[b]}`}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {shown.size === 0 && (
        <p className="px-2 text-muted">
          {filter === 'diff' ? 'Egyetlen feladaton sem tér el a két modell pontszáma.' : 'Minden feladat hibátlan.'}
        </p>
      )}

      <a href="#fuggelek" onClick={jump('fuggelek')} className={sectionLink}>
        Függelék
      </a>
    </nav>
  );
}
