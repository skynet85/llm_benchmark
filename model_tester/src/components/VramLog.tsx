import { ArrowDownToLine, CircleCheck, Info, ScaleIcon, TriangleAlert, Trash2 } from 'lucide-react';
import { configDifferences } from '../lib/modelManager';
import { num } from '../lib/verdict';
import type { AppliedConfig, PrepEntry } from '../types';

/** Renders an applied load config as compact chips. */
function ConfigChips({ cfg }: { cfg: AppliedConfig }) {
  const bits: string[] = [];
  if (cfg.context_length !== undefined) bits.push(`ctx ${cfg.context_length}`);
  if (cfg.eval_batch_size !== undefined) bits.push(`batch ${cfg.eval_batch_size}`);
  if (cfg.flash_attention !== undefined) bits.push(`flash ${cfg.flash_attention ? 'on' : 'off'}`);
  if (cfg.offload_kv_cache_to_gpu !== undefined)
    bits.push(`KV ${cfg.offload_kv_cache_to_gpu ? 'GPU' : 'RAM'}`);
  if (cfg.num_experts !== undefined) bits.push(`experts ${cfg.num_experts}`);
  if (bits.length === 0) return null;

  return (
    <span className="flex w-full flex-wrap gap-1 pt-1">
      {bits.map((b) => (
        <span key={b} className="rounded bg-slate-800/70 px-1.5 py-0.5 font-mono text-[0.72rem] text-muted">
          {b}
        </span>
      ))}
    </span>
  );
}

/** Stored runs from before `kind` existed are recognised by their wording. */
const isWarmup = (e: PrepEntry) =>
  e.kind === 'warmup' || (!e.failed && (e.note?.startsWith('Bemelegítő kérés:') ?? false));

/**
 * What the benchmark did to LM Studio's memory before each model's tests.
 * Worth showing: if a model was NOT given exclusive VRAM, its numbers are not
 * comparable, and the reader deserves to know that without digging.
 */
export default function VramLog({ entries }: { entries: PrepEntry[] }) {
  if (entries.length === 0) return null;

  // Did both models really end up on the same settings?
  const configA = entries.find((e) => e.slot === 'A')?.appliedConfig;
  const configB = entries.find((e) => e.slot === 'B')?.appliedConfig;
  const diffs = configDifferences(configA, configB);
  const bothReported = Boolean(configA && configB);

  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5" data-testid="vram-log">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
        <Trash2 className="h-4 w-4 text-muted" aria-hidden />
        VRAM kezelés és bemelegítés
      </h3>

      <ul className="space-y-2">
        {entries.map((e, i) => {
          const warmup = isWarmup(e);
          const label =
            e.slot === 'end'
              ? 'A futás után'
              : warmup
                ? `Bemelegítés — ${e.slot} modell`
                : `${e.slot} modell előtt`;
          return (
            <li
              key={i}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-800/60 bg-slate-950/40 px-3 py-2 text-xs"
            >
              {e.failed ? (
                <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="hiba" />
              ) : (
                <CircleCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
              )}

              <span className="font-medium text-slate-300">{label}</span>
              {e.slot !== 'end' && (
                <span className="max-w-[40%] truncate font-mono text-muted" title={e.model}>
                  {e.model}
                </span>
              )}

              <span className="ml-auto flex flex-wrap items-center gap-2 text-muted">
                {e.unloaded.length > 0 ? (
                  <span className="flex items-center gap-1 rounded-md bg-slate-800/70 px-2 py-0.5">
                    <Trash2 className="h-3 w-3" />
                    kidobva {e.unloaded.length}: <span className="font-mono">{e.unloaded.join(', ')}</span>
                  </span>
                ) : (
                  !e.failed && !warmup && <span className="text-muted">nem volt mit kidobni</span>
                )}

                {e.alreadyLoaded && (
                  <span className="rounded-md bg-slate-800/70 px-2 py-0.5">már be volt töltve</span>
                )}

                {e.loadedInstanceId && (
                  <span className="flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 text-indigo-300">
                    <ArrowDownToLine className="h-3 w-3" />
                    betöltve {num(e.loadTimeSeconds ?? 0, 1)} mp alatt
                  </span>
                )}
              </span>

              {e.appliedConfig && <ConfigChips cfg={e.appliedConfig} />}

              {e.note && (
                <span
                  className={`flex w-full items-start gap-1.5 pt-1 text-xs ${
                    warmup ? 'text-muted' : 'text-amber-300/90'
                  }`}
                >
                  <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                  {e.note}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {bothReported && (
        <div
          className={`mt-3 flex gap-2 rounded-lg border p-3 text-xs ${
            diffs.length === 0
              ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300/90'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-200/90'
          }`}
        >
          <ScaleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {diffs.length === 0 ? (
            <span>
Mindkét modell azonos paraméterekkel töltődött be — ezt az LM Studio vissza is igazolta.
              A fenti különbségek a modellekből erednek, nem a beállításokból.
            </span>
          ) : (
            <span>
              <span className="font-medium">A két modell nem azonos beállításokon fut:</span>
              <span className="mt-1 block font-mono">{diffs.join(' · ')}</span>
              <span className="mt-1 block">
Az LM Studio legalább egy értéket modellenként módosított — általában maga a modell
                korlátja miatt. A sebesség-összehasonlítást ennek fényében értelmezd.
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
