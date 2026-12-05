import type { TestAggregate } from '../lib/stats';
import type { BenchmarkTest } from '../types';
import { withArticle } from '../lib/hungarian';

/**
 * Sticky in-page navigation for the report.
 *
 * Twelve test sections in one scroll is where "how did it do on Kalibráció?"
 * turns into scanning. One chip per test, tinted by outcome, jumping to the
 * section — the chip row doubles as a miniature result summary, so the shape of
 * the run (mostly green, one red) is visible before any scrolling at all.
 */
interface Props {
  tests: BenchmarkTest[];
  aggregates: TestAggregate[];
  /** Only the A model ran: „A 3 / 4”, no B half. */
  single?: boolean;
}

type Outcome = 'full' | 'partial' | 'failed' | 'none';

function outcomeFor(test: BenchmarkTest, aggregates: TestAggregate[]): Outcome {
  const slots = aggregates.filter((a) => a.testId === test.id);
  if (slots.length === 0) return 'none';
  if (slots.some((a) => a.successes === 0 || a.medianScore === 0)) return 'failed';
  if (slots.every((a) => a.medianScore === a.maxScore)) return 'full';
  return 'partial';
}

/** Said in words too: the chip colour alone is not information for everyone. */
const OUTCOME_TEXT: Record<Outcome, string> = {
  full: 'hibátlan',
  partial: 'részpontszám',
  failed: 'legalább az egyik modell 0 pontos',
  none: 'nem futott',
};

const TONE: Record<Outcome, string> = {
  full: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20',
  partial: 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
  failed: 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20',
  none: 'border-slate-800 bg-slate-900/60 text-muted hover:bg-slate-800/60',
};

export default function TestNav({ tests, aggregates, single }: Props) {
  if (tests.length === 0) return null;

  return (
    <nav
      aria-label="Ugrás tesztre"
      // data-export-hide: a navigation strip frozen into a PNG would be a row
      // of dead buttons.
      data-export-hide
      className="sticky top-0 z-10 -mx-1 flex gap-1.5 overflow-x-auto scroll-slim bg-slate-950/90 px-1 py-2 backdrop-blur"
    >
      {tests.map((test) => {
        const outcome = outcomeFor(test, aggregates);
        const a = aggregates.find((x) => x.testId === test.id && x.slot === 'A');
        const b = aggregates.find((x) => x.testId === test.id && x.slot === 'B');
        const max = a?.maxScore ?? b?.maxScore ?? 0;
        // „A 3 · B 4 / 4” — the old „3·4/4” could not be read without a key.
        const score = single
          ? a
            ? `${a.medianScore} / ${max}`
            : ''
          : a || b
            ? `A ${a?.medianScore ?? '–'} · B ${b?.medianScore ?? '–'} / ${max}`
            : '';
        return (
          <button
            key={test.id}
            type="button"
            title={`${test.title} — A: ${a?.medianScore ?? '–'}, B: ${b?.medianScore ?? '–'} ${withArticle(max)} pontból`}
            aria-label={`Ugrás: ${test.title} — A ${a?.medianScore ?? 'nincs'}, B ${b?.medianScore ?? 'nincs'} ${withArticle(max)} pontból, ${OUTCOME_TEXT[outcome]}`}
            onClick={() => {
              const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
              document
                .getElementById(`test-${test.id}`)
                ?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
            }}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 font-mono text-[0.72rem] transition ${TONE[outcome]}`}
          >
            <span className="max-w-[11rem] truncate">
              {test.id}. {test.title}
            </span>
            {score && <span className="opacity-80">{score}</span>}
          </button>
        );
      })}
    </nav>
  );
}
