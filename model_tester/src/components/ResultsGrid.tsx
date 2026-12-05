import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import ResultCard from './ResultCard';
import EvaluationDetails from './EvaluationDetails';
import { CATEGORIES } from '../lib/categories';
import ExportStamp from './ExportStamp';
import { useExportMode } from '../lib/exportContext';
import type { TestAggregate } from '../lib/stats';
import type { BenchmarkTest } from '../types';

interface Props {
  /** The tests this run covered, in suite order. */
  tests: BenchmarkTest[];
  aggregates: TestAggregate[];
  modelA: string;
  modelB: string;
  repeats: number;
  /** Provenance for the per-test images, which travel on their own. */
  stamp: { finishedAt: Date | null; settings: string };
  /** Only the A model ran: one answer, full width. */
  single?: boolean;
}

/**
 * The raw answers, folded. The „várt és kapott” table above them already says
 * what each model got right and wrong; the full text is the evidence for the
 * reader who wants to check it — two 400px boxes per task made the report
 * 16 000 px long.
 */
function AnswersDisclosure({ children, count }: { children: React.ReactNode; count: number }) {
  const mode = useExportMode();
  const [localOpen, setOpen] = useState(false);
  const open = localOpen || mode !== 'none';
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1 text-xs font-medium text-slate-300 transition hover:text-white"
        data-export-hide
      >
        {open ? <ChevronDown className="h-3 w-3" aria-hidden /> : <ChevronRight className="h-3 w-3" aria-hidden />}
        {open ? 'A válaszok elrejtése' : count > 1 ? 'A két válasz szövege' : 'A válasz szövege'}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

function PromptDisclosure({ prompt, long }: { prompt: string; long?: boolean }) {
  const mode = useExportMode();
  const [localOpen, setOpen] = useState(false);
  const open = localOpen || mode !== 'none';
  // The 3000-token haystack is trimmed on screen and in images, but the HTML
  // snapshot keeps it whole — there it costs nothing.
  const shown =
    long && mode !== 'document' ? `${prompt.slice(0, 1200)}\n\n[…a megjelenítéshez rövidítve…]` : prompt;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1 text-xs text-muted transition hover:text-slate-300"
      >
        {open ? <ChevronDown className="h-3 w-3" aria-hidden /> : <ChevronRight className="h-3 w-3" aria-hidden />}
        {open ? 'Prompt elrejtése' : 'Prompt mutatása'}
        {long && <span className="text-muted">({Math.round(prompt.length / 4)} token)</span>}
      </button>
      {open && (
        <p
          tabIndex={0}
          className="scroll-slim mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800/80 bg-slate-950/60 p-3 font-mono text-xs leading-relaxed text-muted"
        >
          {shown}
        </p>
      )}
    </div>
  );
}

export default function ResultsGrid({ tests, aggregates, modelA, modelB, repeats, stamp, single }: Props) {
  return (
    <div className="space-y-6">
      {tests.map((test) => {
        const a = aggregates.find((x) => x.testId === test.id && x.slot === 'A');
        const b = aggregates.find((x) => x.testId === test.id && x.slot === 'B');
        const aSpeed = a?.medianTokensPerSecond ?? 0;
        const bSpeed = b?.medianTokensPerSecond ?? 0;
        const bothRan = (a?.successes ?? 0) > 0 && (b?.successes ?? 0) > 0;

        return (
          <section
            key={test.id}
            // Anchor for the sticky TestNav; scroll-mt clears the sticky strip.
            id={`test-${test.id}`}
            className="animate-fade-in scroll-mt-16 motion-reduce:animate-none"
            data-export-section={`test-${test.id}-${test.key}`}
          >
            <ExportStamp
              modelA={modelA}
              modelB={single ? '' : modelB}
              finishedAt={stamp.finishedAt}
              settings={stamp.settings}
            />
            <div className="mb-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-muted">
                  {test.id}. teszt
                </span>
                <h3 className="text-base font-semibold text-slate-100">{test.title}</h3>
                <span
                  className={`rounded px-1.5 py-0.5 text-[0.72rem] ${CATEGORIES[test.category].chip}`}
                  title={CATEGORIES[test.category].hint}
                >
                  {CATEGORIES[test.category].label}
                </span>
                <span className="text-xs text-muted">{test.description}</span>
              </div>
              {/*
                The plain-language paragraph is for the reader who will never
                open the validator: what the task is, and what a failure would
                cost in day-to-day use. The industry reference is for the reader
                who wants to check that the task is not home-grown arbitrariness.
              */}
              <p className="mt-2 max-w-3xl rounded-lg border border-slate-800/60 bg-slate-900/30 px-3 py-2 text-[0.85rem] leading-relaxed text-muted">
                {test.explainer}
                <span className="mt-1 block font-mono text-[0.72rem] text-muted">
                  Iparági minta: {test.industryRef}
                </span>
              </p>
            </div>

            <div className="space-y-3">
            <EvaluationDetails test={test} a={a} b={b} modelA={modelA} modelB={modelB} single={single} />

            <AnswersDisclosure count={single ? 1 : 2}>

            <div className={`grid gap-4 ${single ? '' : 'lg:grid-cols-2'}`}>
              <ResultCard
                slot="A"
                testTitle={test.title}
                model={modelA}
                aggregate={a}
                repeats={repeats}
                isSpeedWinner={bothRan && aSpeed > bSpeed}
              />
              {!single && (
              <ResultCard
                slot="B"
                testTitle={test.title}
                model={modelB}
                aggregate={b}
                repeats={repeats}
                isSpeedWinner={bothRan && bSpeed > aSpeed}
              />
              )}
            </div>
            </AnswersDisclosure>

            <PromptDisclosure prompt={test.prompt} long={test.longContext} />
            </div>
          </section>
        );
      })}
    </div>
  );
}
