import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, ListChecks, Minus, Play, X } from 'lucide-react';
import { useExportMode } from '../lib/exportContext';
import { BENCHMARK_TESTS } from '../benchmarks';
import type { TestAggregate } from '../lib/stats';
import type { BenchmarkTest, Criterion } from '../types';

interface Props {
  test: BenchmarkTest;
  a?: TestAggregate;
  b?: TestAggregate;
  modelA: string;
  modelB: string;
  /** Only the A model ran: one answer column. */
  single?: boolean;
}

/**
 * One model's answer to one criterion: passed or not, in how many of the runs,
 * and — when it failed — what the answer actually contained.
 *
 * „2/3” and „3/3” are different facts about a model; „12 lett” next to
 * „1. kérdés = 18” is the evidence a reader can check without opening the raw
 * answer.
 */
function Cell({ agg, index }: { agg?: TestAggregate; index: number }) {
  if (!agg || agg.successes === 0 || agg.validations.length === 0) {
    return (
      <td className="px-3 py-1.5 align-top text-xs text-muted">
        <Minus className="inline h-3 w-3" aria-hidden /> nincs értékelhető válasz
      </td>
    );
  }

  const total = agg.validations.length;
  const passed = agg.criterionPassCounts[index] ?? 0;
  // The finding of the run on screen (the one closest to the median speed),
  // else of the first run that failed this criterion.
  const failedRun: Criterion | undefined =
    (agg.validation?.criteria?.[index]?.passed === false ? agg.validation.criteria[index] : undefined) ??
    // A finding from an answer says more than „sikertelen kérés”, so a failed
    // request is only quoted when no answered run failed the criterion.
    agg.validations.map((v) => v.criteria?.[index]).find((c) => c && !c.passed && !c.found?.startsWith('sikertelen kérés')) ??
    agg.validations.map((v) => v.criteria?.[index]).find((c) => c && !c.passed);
  const all = passed === total;
  const none = passed === 0;

  return (
    <td className="px-3 py-1.5 align-top">
      <span
        className={`flex items-start gap-1.5 text-xs ${
          all ? 'text-emerald-300' : none ? 'text-red-300' : 'text-amber-300'
        }`}
      >
        {all ? (
          <Check className="mt-0.5 h-3 w-3 shrink-0" aria-label="teljesült" />
        ) : (
          <X className="mt-0.5 h-3 w-3 shrink-0" aria-label={none ? 'nem teljesült' : 'nem minden futásban teljesült'} />
        )}
        <span className="shrink-0 font-mono">
          {passed}/{total}
        </span>
        {!all && failedRun?.found && <span className="min-w-0 text-slate-200">{failedRun.found}</span>}
      </span>
    </td>
  );
}

/** „4 · 3 (metamorf) · 4” — every run's score, so a variant that broke the model shows. */
function RunScores({ agg, name, tone }: { agg?: TestAggregate; name: string; tone: string }) {
  if (!agg || agg.runs.length < 2) return null;
  const test = BENCHMARK_TESTS.find((t) => t.id === agg.testId);
  const ordered = [...agg.runs].sort((x, y) => x.runIndex - y.runIndex);
  return (
    <p className="text-[0.72rem] text-muted">
      <span className={`font-mono ${tone}`}>{name}</span> futásonként:{' '}
      {ordered.map((r, i) => {
        const score = r.success && test?.validate ? test.validate(r.content).score ?? 0 : null;
        return (
          <span key={r.runIndex}>
            {i > 0 && ' · '}
            <span className="font-mono text-slate-200">{score === null ? 'hiba' : score}</span>
            {r.variant ? ' (metamorf)' : ''}
          </span>
        );
      })}
      <span> / {agg.maxScore}</span>
    </p>
  );
}

/**
 * The evidence behind a test's score: what was expected, what each model gave.
 *
 * It used to hide behind a „Mi alapján pontoz” fold under two long raw answers,
 * so the one table that says *why* a model lost points was the last thing on
 * the page. Now it leads the test; the scoring rules fold out of it, and the
 * raw answers sit below.
 */
export default function EvaluationDetails({ test, a, b, modelA, modelB, single }: Props) {
  const exportMode = useExportMode();
  const [rulesOpen, setRulesOpen] = useState(false);
  const showRules = rulesOpen || exportMode !== 'none';

  const template =
    a?.validations[0]?.criteria ?? b?.validations[0]?.criteria ?? test.validate?.('').criteria;
  if (!template) return null;

  const totalPoints = template.reduce((sum, c) => sum + c.points, 0);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-800/70 bg-slate-950/40" data-testid="expected-actual">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
        <ListChecks className="h-3.5 w-3.5 text-amber-400" aria-hidden />
        <span className="font-semibold text-slate-200">Várt és kapott</span>
        <span className="text-muted">
          {template.length} szempont, összesen {totalPoints} pont · minden futás külön pontozva
        </span>
        {test.executable && (
          <span className="flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
            <Play className="h-2.5 w-2.5" aria-hidden />
            futtatással is ellenőrizhető
          </span>
        )}
        <button
          type="button"
          onClick={() => setRulesOpen((v) => !v)}
          aria-expanded={showRules}
          className="ml-auto flex items-center gap-1 text-muted transition hover:text-slate-200"
          data-export-hide
        >
          {showRules ? <ChevronDown className="h-3 w-3" aria-hidden /> : <ChevronRight className="h-3 w-3" aria-hidden />}
          Pontozási szabályok
        </button>
      </div>

      <div className="overflow-x-auto border-t border-slate-800/60">
        <table className="w-full min-w-[34rem] text-left">
          <thead>
            <tr className="text-[0.72rem] uppercase tracking-wide text-muted">
              <th scope="col" className="w-[34%] px-3 py-1.5 font-medium">
                Várt
              </th>
              {showRules && (
                <th scope="col" className="px-3 py-1.5 font-medium">
                  Mi alapján dől el
                </th>
              )}
              <th scope="col" className="px-3 py-1.5 font-medium normal-case">
                <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-indigo-400 align-middle" aria-hidden />
                <span className="font-mono">{modelA}</span> — kapott
              </th>
              {!single && (
                <th scope="col" className="px-3 py-1.5 font-medium normal-case">
                  <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle" aria-hidden />
                  <span className="font-mono">{modelB}</span> — kapott
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {template.map((c, i) => (
              <tr key={`${c.label}-${i}`} className="border-t border-slate-800/40 align-top" data-criterion={i}>
                <th scope="row" className="px-3 py-1.5 text-left text-xs font-medium text-slate-300">
                  {c.label}
                  <span className="ml-1.5 font-mono text-[0.72rem] font-normal text-muted">{c.points} p</span>
                </th>
                {showRules && <td className="px-3 py-1.5 text-xs leading-snug text-muted">{c.rule}</td>}
                <Cell agg={a} index={i} />
                {!single && <Cell agg={b} index={i} />}
              </tr>
            ))}
            <tr className="border-t border-slate-800 bg-slate-900/40">
              <th scope="row" className="px-3 py-1.5 text-left text-xs font-semibold text-slate-300" colSpan={showRules ? 2 : 1}>
                Medián pontszám
              </th>
              <td className="px-3 py-1.5 font-mono text-xs text-indigo-300">
                {a ? `${a.medianScore}/${a.maxScore}` : '—'}
                {a && !a.consistent && <span className="ml-1.5 text-[0.72rem] text-amber-300">ingadozó</span>}
              </td>
              {!single && (
                <td className="px-3 py-1.5 font-mono text-xs text-emerald-300">
                  {b ? `${b.medianScore}/${b.maxScore}` : '—'}
                  {b && !b.consistent && <span className="ml-1.5 text-[0.72rem] text-amber-300">ingadozó</span>}
                </td>
              )}
            </tr>
          </tbody>
        </table>
      </div>

      {((a?.runs.length ?? 0) > 1 || (b?.runs.length ?? 0) > 1) && (
        <div className="space-y-0.5 border-t border-slate-800/40 px-3 py-2">
          <RunScores agg={a} name={modelA} tone="text-indigo-300" />
          {!single && <RunScores agg={b} name={modelB} tone="text-emerald-300" />}
        </div>
      )}

      {showRules && (
        <p className="border-t border-slate-800/40 px-3 py-2 text-[0.72rem] leading-snug text-muted">
          Minden ismétlés külön pontozódik, a teszt pontszáma a futások mediánja. Ha egy szempont nem
          minden futásban teljesül, a modell nem megbízhatóan teljesíti — ez éppolyan fontos, mint maga a
          pontszám. Az ellenőrzés karakteres illesztéssel dolgozik, nem érti a szöveget.
          {test.executable &&
            ' Ennél a tesztnél a kód valódi futtatással is ellenőrizhető: exportálj JSON-t, és futtasd a verify-python.bat-ot.'}
        </p>
      )}
    </div>
  );
}
