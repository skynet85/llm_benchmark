import { CATEGORIES } from '../lib/categories';
import { categoryProfile, type CategoryScore, type TestAggregate } from '../lib/stats';
import { num } from '../lib/verdict';

/**
 * Points per category, side by side — the profile behind the total.
 *
 * The total answers „which one scored more”, and that is rarely the question.
 * A model for a tester's desk is chosen on the QA row, a ticket router on Safety
 * and Data, a document pipeline on Grounding. With the QA block at 102 of 170
 * points, the total can be decided by a speciality the reader does not need.
 */
interface Props {
  aggregates: TestAggregate[];
  modelA: string;
  modelB: string;
  /** Only the A model ran: one column of bars. */
  single?: boolean;
}

function Bar({ score, tone }: { score: CategoryScore | undefined; tone: 'A' | 'B' }) {
  if (!score || score.possible === 0) return <span className="text-xs text-muted">nem futott</span>;
  const pct = (100 * score.earned) / score.possible;
  return (
    <div className="relative h-5 overflow-hidden rounded bg-slate-950/60" title={`${score.tests} feladat`}>
      <div
        className={`absolute inset-y-0 left-0 rounded ${tone === 'A' ? 'bg-indigo-500/35' : 'bg-emerald-500/35'}`}
        style={{ width: `${pct.toFixed(1)}%` }}
      />
      {/* block, not inline: an inline label sat on the parent's taller line box and
          its lower edge was clipped by the 20px bar. */}
      <span className="relative block truncate pl-2 font-mono text-[0.72rem] leading-5 text-slate-200">
        {num(pct, 0)}% · {num(score.earned)}/{num(score.possible)}
      </span>
    </div>
  );
}

export default function CategoryProfile({ aggregates, modelA, modelB, single }: Props) {
  const a = categoryProfile(aggregates, 'A');
  const b = categoryProfile(aggregates, 'B');
  const keys = [...new Set([...a, ...b].map((c) => c.category))];
  if (keys.length === 0) return null;

  return (
    <section
      className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5"
      aria-labelledby="category-profile-title"
    >
      <h2 id="category-profile-title" className="text-sm font-semibold text-slate-200">
        Kategóriaprofil
      </h2>
      <p className="mt-1 text-xs leading-snug text-muted">
        Melyik feladatcsoportban mennyit hozott {single ? 'a modell' : 'a két modell'}. Egy tesztelőt támogató modellnél a QA-sor,
        egy ügyfélszolgálati routernél a Biztonság és az Adatfeldolgozás számít — az összpontszám ezt
        elfedi.
      </p>
      {/* On a phone the category name takes its own line above the two bars:
          three columns at 390px cut both the model names and the figures. */}
      <div
        className={`mt-3 grid items-center gap-x-3 gap-y-1.5 ${
          single
            ? 'grid-cols-1 sm:grid-cols-[minmax(8rem,10rem)_1fr]'
            : 'grid-cols-2 sm:grid-cols-[minmax(8rem,10rem)_1fr_1fr]'
        }`}
      >
        <span className="hidden sm:block" />
        <span className="truncate font-mono text-xs text-indigo-300" title={modelA}>{modelA}</span>
        {!single && (
          <span className="truncate font-mono text-xs text-emerald-300" title={modelB}>{modelB}</span>
        )}
        {keys.map((key) => (
          <div key={key} className="contents" data-category={key}>
            <span
              className={`${single ? '' : 'col-span-2'} mt-1.5 w-fit rounded px-1.5 py-0.5 text-[0.72rem] sm:col-span-1 sm:mt-0 ${CATEGORIES[key].chip}`}
              title={CATEGORIES[key].hint}
            >
              {CATEGORIES[key].label}
            </span>
            <Bar score={a.find((c) => c.category === key)} tone="A" />
            {!single && <Bar score={b.find((c) => c.category === key)} tone="B" />}
          </div>
        ))}
      </div>
    </section>
  );
}
