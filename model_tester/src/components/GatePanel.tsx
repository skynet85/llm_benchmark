import { Check, Minus, X } from 'lucide-react';
import { GATE_PROFILES, evaluateProfile, type GateStatus, type ProfileStatus } from '../lib/gates';
import type { TestAggregate } from '../lib/stats';

/**
 * Quality gates — the run read as an acceptance test, per use case.
 *
 * Not collapsible on purpose: the exported images and the HTML snapshot must
 * carry the failed gates, not just the GO / NO-GO.
 */
interface Props {
  aggregates: TestAggregate[];
  modelA: string;
  modelB: string;
  /**
   * A stopped run decides nothing: every profile reads „NEM DÖNTHETŐ”. The
   * gate lines below still show what the finished requests scored — as
   * information, not as a qualification.
   */
  interrupted?: boolean;
  /** Only the A model ran: no B column, not even an empty one. */
  single?: boolean;
}

const STATUS_STYLE: Record<ProfileStatus, string> = {
  GO: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  'NO-GO': 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
  'NEM DÖNTHETŐ': 'bg-slate-700/40 text-slate-300 ring-slate-600/40',
};

function StatusChip({ status }: { status: ProfileStatus }) {
  return (
    <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

function Mark({ status, actual }: { status: GateStatus; actual: string }) {
  const Icon = status === 'pass' ? Check : status === 'fail' ? X : Minus;
  const tone = status === 'pass' ? 'text-emerald-400' : status === 'fail' ? 'text-rose-400' : 'text-muted';
  return (
    <span className={`flex items-center gap-1 font-mono text-[0.72rem] ${tone}`}>
      <Icon className="h-3 w-3 shrink-0" aria-label={status === 'pass' ? 'teljesült' : status === 'fail' ? 'bukott' : 'nem futott'} />
      {actual}
    </span>
  );
}

export default function GatePanel({ aggregates, modelA, modelB, interrupted, single }: Props) {
  const hasB = !single && (interrupted || aggregates.some((a) => a.slot === 'B'));
  const shown = (status: ProfileStatus): ProfileStatus => (interrupted ? 'NEM DÖNTHETŐ' : status);
  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5" aria-labelledby="gates-title">
      <h2 id="gates-title" className="text-sm font-semibold text-slate-200">
        Minőségkapuk
      </h2>
      <p className="mt-1 text-xs leading-snug text-muted">
        Előre rögzített elfogadási feltételek felhasználási esetenként. GO csak akkor, ha minden kapu
        teljesül; ha egy kapu tesztje nem futott, a profil nem dönthető — részleges futás nem minősíthet.
      </p>
      {interrupted && (
        <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-100" data-testid="gates-interrupted">
          <span className="font-semibold">A futás megszakadt, ezért egyik profil sem minősíthető.</span> A kapuk
          alatti értékek csak a lefutott kérésekből számolódnak — tájékoztatásul.
        </p>
      )}
      <div className="mt-3 space-y-4">
        {GATE_PROFILES.map((profile) => {
          const a = evaluateProfile(profile, aggregates, 'A');
          const b = hasB ? evaluateProfile(profile, aggregates, 'B') : null;
          return (
            <div key={profile.id} data-gate-profile={profile.id} className="rounded-xl border border-slate-800/70 p-3">
              <div className="grid grid-cols-[1fr_auto_auto] items-start gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-200">{profile.name}</p>
                  <p className="text-[0.72rem] text-muted">{profile.description}</p>
                </div>
                <div className="text-right">
                  <p className="truncate font-mono text-[0.68rem] text-indigo-300">{modelA}</p>
                  <StatusChip status={shown(a.status)} />
                </div>
                {b && (
                  <div className="text-right">
                    <p className="truncate font-mono text-[0.68rem] text-emerald-300">{modelB}</p>
                    <StatusChip status={shown(b.status)} />
                  </div>
                )}
              </div>
              <div className={`mt-2 grid gap-x-3 gap-y-1 ${b ? 'grid-cols-[1fr_auto_auto]' : 'grid-cols-[1fr_auto]'}`}>
                {profile.gates.map((gate, i) => (
                  <div key={gate.id} className="contents">
                    <span className="text-[0.75rem] text-muted">{gate.label}</span>
                    <Mark status={a.results[i].status} actual={a.results[i].actual} />
                    {b && <Mark status={b.results[i].status} actual={b.results[i].actual} />}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
