import { ArrowRight, Minus } from 'lucide-react';
import { forwardRef } from 'react';
import { buildVerdict, headlineMetrics, metricCaption, type HeadlineInput } from '../lib/verdict';

/**
 * The verdict, on screen, first.
 *
 * The sentence this component shows used to exist only on the export card — a
 * fixed 1200px artefact whose first impression on a laptop was a horizontal
 * scrollbar. But "so which one?" is the question the whole run was for, and the
 * person reading the screen deserves the answer before the data. Same numbers,
 * same caveats as the card, laid out natively so it fits whatever screen it is
 * read on.
 */
interface Props {
  input: HeadlineInput;
  modelA: string;
  modelB: string;
  /** Anchor of the section; the result view links to it from its contents. */
  id?: string;
}

const VerdictHero = forwardRef<HTMLElement, Props>(function VerdictHero(
  { input, modelA, modelB, id = 'kulonbseg' },
  ref,
) {
  const single = input.single === true;
  const metrics = headlineMetrics(input);
  const names = { A: modelA, B: modelB };
  const verdict = buildVerdict(metrics, names, input);

  return (
    <section
      ref={ref}
      id={id}
      tabIndex={-1}
      aria-labelledby="verdict-headline"
      className="scroll-mt-4 rounded-2xl border border-slate-800/80 bg-gradient-to-b from-slate-900/70 to-slate-900/30 p-5 outline-none sm:p-6"
    >
      <div className="flex gap-4">
        <span
          className={`w-1.5 shrink-0 rounded-full ${input.interrupted ? 'bg-red-400' : 'bg-amber-400'}`}
          aria-hidden
        />
        <div className="min-w-0">
          <p id="verdict-headline" className="text-lg font-semibold leading-snug text-slate-50 sm:text-xl">
            {verdict.headline}
          </p>
          {verdict.warning && (
            <p
              data-testid="verdict-warning"
              className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm leading-snug text-amber-200"
            >
              {verdict.warning}
            </p>
          )}
          <p className="mt-1.5 text-xs leading-snug text-muted">{verdict.caveat}</p>
        </div>
      </div>

      {/* An interrupted run compares totals over different tasks: no tiles. */}
      {!input.interrupted && (
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {metrics.map((m) => {
          const aWins = m.winner === 'A';
          const bWins = m.winner === 'B';
          return (
            <div
              key={m.key}
              className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5"
            >
              <p className="text-[0.72rem] font-semibold uppercase tracking-wider text-muted">
                {m.label}
              </p>
              <div className="mt-2.5 space-y-1.5">
                <div className="flex items-baseline gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-400" aria-hidden />
                  <span className="sr-only">{modelA}:</span>
                  <span
                    className={`truncate font-mono text-base sm:text-lg ${
                      aWins || single ? 'font-bold text-indigo-300' : 'text-muted'
                    }`}
                    title={modelA}
                  >
                    {m.a}
                  </span>
                  {m.aNote && <span className="shrink-0 text-[0.72rem] text-muted">{m.aNote}</span>}
                </div>
                {!single && (
                <div className="flex items-baseline gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" aria-hidden />
                  <span className="sr-only">{modelB}:</span>
                  <span
                    className={`truncate font-mono text-base sm:text-lg ${
                      bWins ? 'font-bold text-emerald-300' : 'text-muted'
                    }`}
                    title={modelB}
                  >
                    {m.b}
                  </span>
                  {m.bNote && <span className="shrink-0 text-[0.72rem] text-muted">{m.bNote}</span>}
                </div>
                )}
              </div>
              <p className="mt-2.5 flex items-start gap-1 text-[0.72rem] leading-snug text-muted" data-metric-caption={m.key}>
                {single ? (
                  // No other model, no comparison: say what the number is.
                  <span>{m.hint}</span>
                ) : m.winner === 'tie' ? (
                  <>
                    <Minus className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                    {metricCaption(m, names)}
                  </>
                ) : (
                  <span
                    className={`flex items-start gap-1 font-medium ${
                      aWins ? 'text-indigo-300' : 'text-emerald-300'
                    }`}
                  >
                    <ArrowRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                    <span className="break-words">{metricCaption(m, names)}</span>
                  </span>
                )}
              </p>
            </div>
          );
        })}
      </div>
      )}
    </section>
  );
});

export default VerdictHero;
