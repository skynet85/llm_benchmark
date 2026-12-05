import { forwardRef, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Square, XCircle } from 'lucide-react';
import { mean } from '../lib/stats';
import type { BenchmarkTest, Progress, TestResult } from '../types';

interface Props {
  progress: Progress;
  results: TestResult[];
  /** Only the selected tests — a skipped one must not sit here forever pending. */
  tests: BenchmarkTest[];
  repeats: number;
  /** Compact description of what is running, shown while the config is hidden. */
  summary: string;
  onCancel: () => void;
}

/**
 * The screen the user stares at for twenty-five minutes.
 *
 * Three things earned their place here the hard way:
 *
 * - **The cancel button lives here now**, not in the config panel. While a run
 *   is in progress the config collapses away entirely — a page of disabled
 *   inputs communicated nothing except "you cannot touch this".
 * - **Tiles count rounds** (`2/3`) instead of showing a checkmark after the
 *   first result. With interleaved rounds a test's first repeat finishes early,
 *   and the old tick made a third-done test look complete.
 * - **The remaining time is estimated** from the mean duration of the requests
 *   already completed. It is labelled as an estimate; on a run this long, a
 *   rough number beats no number.
 * - **Stopping past 10% asks first.** One stray click used to throw away
 *   twenty minutes of measurement without a word.
 */
const CONFIRM_FROM_PCT = 10;

const ProgressPanel = forwardRef<HTMLElement, Props>(function ProgressPanel(
  { progress, results, tests, repeats, summary, onCancel },
  ref,
) {
  const pct = progress.total ? (progress.completed / progress.total) * 100 : 0;
  const [confirming, setConfirming] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  const askCancel = () => {
    if (pct < CONFIRM_FROM_PCT) onCancel();
    else setConfirming(true);
  };

  const remaining = Math.max(0, progress.total - progress.completed);
  const avgMs = results.length ? mean(results.map((r) => r.durationMs)) : 0;
  const etaMin = results.length >= 2 ? (remaining * avgMs) / 60_000 : null;

  return (
    <section
      ref={ref}
      id="halad"
      tabIndex={-1}
      aria-label="Futás folyamatban"
      data-testid="progress-panel"
      className="animate-fade-in scroll-mt-4 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 outline-none motion-reduce:animate-none"
    >
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-200">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-400 motion-reduce:animate-none" aria-hidden />
          <span className="truncate">{progress.currentLabel}</span>
        </span>
        <span className="ml-auto font-mono text-xs text-muted">
          {progress.completed} / {progress.total}
          {etaMin !== null && (
            <span className="ml-2 text-muted">
              · még kb. {etaMin < 1 ? '1 percnél kevesebb' : `${Math.ceil(etaMin)} perc`}
            </span>
          )}
        </span>
        {!confirming && (
          <button
            type="button"
            onClick={askCancel}
            className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <Square className="h-3.5 w-3.5" aria-hidden /> Leállítás
          </button>
        )}
      </div>

      {confirming && (
        <div
          role="alertdialog"
          aria-labelledby="cancel-q"
          data-testid="cancel-confirm"
          className="my-3 flex flex-wrap items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-100"
        >
          <p id="cancel-q" className="min-w-0 flex-1">
            <span className="font-semibold">Biztosan leállítod?</span> {progress.completed}/
            {progress.total} kérés kész. A félkész futásból nem lesz verdikt, és a Történetbe sem
            kerül be.
          </p>
          <button
            ref={keepRef}
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-lg border border-slate-600 px-3 py-1.5 font-medium text-slate-100 transition hover:border-slate-400"
          >
            Folytatás
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onCancel();
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white transition hover:bg-red-500"
          >
            Igen, leállítom
          </button>
        </div>
      )}

      <p className="mb-3 truncate font-mono text-[0.72rem] text-muted" title={summary}>
        {summary}
      </p>

      <div
        className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
        role="progressbar"
        aria-label="Elkészült kérések"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.completed}
        aria-valuetext={`${progress.completed} / ${progress.total} kérés`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {tests.map((test) =>
          (['A', 'B'] as const).map((slot) => {
            const done = results.filter((r) => r.testId === test.id && r.slot === slot);
            const failed = done.filter((r) => !r.success).length;
            const complete = done.length >= repeats;
            return (
              <div
                key={`${test.id}-${slot}`}
                className="flex items-center gap-2 rounded-lg border border-slate-800/60 bg-slate-950/40 px-3 py-2 text-xs"
              >
                {complete ? (
                  failed === 0 ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden />
                  )
                ) : (
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-700"
                    aria-hidden
                  />
                )}
                <span className={done.length ? 'text-slate-300' : 'text-muted'}>
                  {test.title} · {slot} modell
                </span>
                <span className="ml-auto font-mono text-muted">
                  {/* Round counter, not a premature tick: with interleaved
                      rounds the first repeat lands long before the test is
                      actually finished. */}
                  {done.length}/{repeats}
                  {failed > 0 && <span className="ml-1 text-red-400">({failed} hiba)</span>}
                </span>
              </div>
            );
          }),
        )}
      </div>
    </section>
  );
});

export default ProgressPanel;
