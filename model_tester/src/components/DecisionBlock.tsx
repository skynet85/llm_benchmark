import { useState } from 'react';
import { ChevronDown, ChevronRight, Scale } from 'lucide-react';
import { GATE_PROFILES, evaluateProfile, type ProfileResult, type ProfileStatus } from '../lib/gates';
import { useExportExpanded } from '../lib/exportContext';
import type { TestAggregate } from '../lib/stats';
import GatePanel from './GatePanel';
import { withArticle } from '../lib/hungarian';

/**
 * The answer, first: per use case, does each model qualify — and if not,
 * which gate stopped it.
 *
 * The gates used to be the third block of the report, under the total and the
 * category bars, although they are the one block that answers the question a
 * decision-maker actually has. The full gate table stays one click away.
 */

interface Props {
  aggregates: TestAggregate[];
  modelA: string;
  modelB: string;
  /** Only the A model ran. */
  single: boolean;
  interrupted?: boolean;
}

/** -ra / -re after a numeral, by how the number is said: „3-ra”, „2-re”, „10-re”. */
export function raRe(n: number): string {
  if (n === 0) return 'ra';
  const s = String(Math.abs(Math.round(n)));
  if (/000$/.test(s)) return 're';
  if (/00$/.test(s)) return 'ra';
  const ones: Record<string, string> = { 1: 're', 2: 're', 3: 'ra', 4: 're', 5: 're', 6: 'ra', 7: 're', 8: 'ra', 9: 're' };
  const last = s[s.length - 1];
  if (last !== '0') return ones[last];
  const tens: Record<string, string> = { 1: 're', 2: 'ra', 3: 'ra', 4: 're', 5: 're', 6: 'ra', 7: 're', 8: 'ra', 9: 're' };
  return tens[s[s.length - 2]] ?? 'ra';
}

function clause(name: string, rows: ProfileResult[]): string {
  const total = rows.length;
  const go = rows.filter((r) => r.status === 'GO').length;
  const open = rows.filter((r) => r.status === 'NEM DÖNTHETŐ').length;
  const all = total === 2 ? 'mindkettőre' : total === 3 ? 'mindháromra' : `mind ${withArticle(total)} esetre`;
  const core =
    go === total
      ? `${name} ${all} megfelel`
      : go === 0
        ? `${name} egyikre sem felel meg`
        : `${name} ${total} közül ${go}-${raRe(go)} felel meg`;
  return open > 0 ? `${core} (${open} nem dönthető)` : core;
}

/** The decision in one sentence, built from the gates and nothing else. */
export function decisionSentence(
  rows: { A: ProfileResult; B?: ProfileResult }[],
  names: { A: string; B: string },
  interrupted?: boolean,
): string {
  if (interrupted) return 'A futás megszakadt — egyik felhasználási esetre sem dönthető.';
  const a = clause(names.A, rows.map((r) => r.A));
  const bRows = rows.map((r) => r.B).filter((r): r is ProfileResult => Boolean(r));
  if (bRows.length === 0) return `Felhasználási esetenként: ${a}.`;
  return `Felhasználási esetenként: ${a}, ${clause(names.B, bRows)}.`;
}

const TONE: Record<ProfileStatus, string> = {
  GO: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
  'NO-GO': 'bg-red-500/15 text-red-300 ring-red-500/40',
  'NEM DÖNTHETŐ': 'bg-slate-700/40 text-slate-300 ring-slate-500/40',
};

function Verdict({ result, interrupted }: { result: ProfileResult; interrupted?: boolean }) {
  const status: ProfileStatus = interrupted ? 'NEM DÖNTHETŐ' : result.status;
  const failed = result.results.filter((r) => r.status === "fail").map((r) => `${r.gate.label} (${r.actual})`);
  const missing = result.results.filter((r) => r.status === "missing").map((r) => r.gate.label);
  return (
    <div className="min-w-0">
      <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ${TONE[status]}`}>
        {status}
      </span>
      {!interrupted && failed.length > 0 && (
        <p className="mt-1 text-xs leading-snug text-slate-300">
          <span className="text-muted">bukott: </span>
          {failed.join(' · ')}
        </p>
      )}
      {!interrupted && failed.length === 0 && missing.length > 0 && (
        <p className="mt-1 text-xs leading-snug text-muted">nem futott: {missing.join(' · ')}</p>
      )}
    </div>
  );
}

export default function DecisionBlock({ aggregates, modelA, modelB, single, interrupted }: Props) {
  const [open, setOpen] = useState(false);
  const expanded = useExportExpanded() || open;
  const rows = GATE_PROFILES.map((profile) => ({
    profile,
    A: evaluateProfile(profile, aggregates, 'A'),
    ...(single ? {} : { B: evaluateProfile(profile, aggregates, 'B') }),
  }));
  const sentence = decisionSentence(rows, { A: modelA, B: modelB }, interrupted);

  return (
    <section
      id="dontes"
      aria-labelledby="dontes-cim"
      data-testid="decision-block"
      className="scroll-mt-4 rounded-2xl border border-indigo-500/30 bg-slate-900/50 p-5"
    >
      <h2 id="dontes-cim" className="flex items-center gap-2 text-sm font-semibold text-slate-100">
        <Scale className="h-4 w-4 text-indigo-300" aria-hidden /> Döntés
      </h2>
      <p className="mt-2 text-base font-medium leading-snug text-slate-50" data-testid="decision-sentence">
        {sentence}
      </p>
      <p className="mt-1 text-xs text-muted">
        Előre rögzített minőségkapuk alapján; GO csak akkor, ha a profil minden kapuja teljesül.
      </p>

      <div
        // On a phone the use case takes its own line and the verdicts sit
        // below it side by side: three columns at 390 px were 100 px each.
        className={`mt-4 grid items-start gap-x-4 gap-y-3 ${
          single
            ? 'grid-cols-1 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]'
            : 'grid-cols-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]'
        }`}
        role="table"
        aria-label="Döntés felhasználási esetenként"
      >
        <div role="row" className="contents">
          <span role="columnheader" className="hidden text-[0.72rem] uppercase tracking-wide text-muted sm:block">
            Felhasználási eset
          </span>
          <span role="columnheader" className="truncate font-mono text-xs text-indigo-300" title={modelA}>
            {modelA}
          </span>
          {!single && (
            <span role="columnheader" className="truncate font-mono text-xs text-emerald-300" title={modelB}>
              {modelB}
            </span>
          )}
        </div>
        {rows.map((row) => (
          <div role="row" key={row.profile.id} className="contents" data-decision-profile={row.profile.id}>
            <div role="rowheader" className={`min-w-0 border-t border-slate-800/70 pt-3 ${single ? '' : 'col-span-2 sm:col-span-1'}`}>
              <p className="text-sm font-medium text-slate-200">{row.profile.name}</p>
              <p className="text-xs leading-snug text-muted">{row.profile.description}</p>
            </div>
            <div role="cell" className="sm:border-t sm:border-slate-800/70 sm:pt-3">
              <Verdict result={row.A} interrupted={interrupted} />
            </div>
            {row.B && (
              <div role="cell" className="sm:border-t sm:border-slate-800/70 sm:pt-3">
                <Verdict result={row.B} interrupted={interrupted} />
              </div>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={expanded}
        aria-controls="kapuk-reszletei"
        className="mt-4 flex items-center gap-1.5 text-xs font-medium text-indigo-300 transition hover:text-indigo-200"
        data-export-hide
      >
        {expanded ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
        A kapuk részletei — mért értékek kapunként
      </button>
      {expanded && (
        <div id="kapuk-reszletei" className="mt-3">
          <GatePanel aggregates={aggregates} modelA={modelA} modelB={modelB} interrupted={interrupted} single={single} />
        </div>
      )}
    </section>
  );
}
