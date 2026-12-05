import { Cpu, HardDrive, Info, MemoryStick, Monitor, Server } from 'lucide-react';
import type { ReactNode } from 'react';
import type { RigInfo, RuntimeInfo } from '../types';

interface Props {
  rig: RigInfo | null;
  runtimeA?: RuntimeInfo;
  runtimeB?: RuntimeInfo;
  modelA: string;
  modelB: string;
}

function Row({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div className="min-w-0">
        <div className="text-[0.72rem] uppercase tracking-wide text-muted">{label}</div>
        <div className="break-words font-mono text-xs text-slate-300">{value}</div>
      </div>
    </div>
  );
}

/**
 * Decodes an LM Studio runtime identifier such as
 * "llama.cpp-win-x86_64-nvidia-cuda12-avx2" into something readable. This
 * string is the most reliable signal on the page about how the model actually
 * ran — it names the accelerator and the CPU instruction set in use.
 */
export function describeRuntime(name?: string): string | undefined {
  if (!name) return undefined;
  const lower = name.toLowerCase();
  const accelerator =
    (lower.includes('cuda') && 'NVIDIA CUDA') ||
    (lower.includes('rocm') && 'AMD ROCm') ||
    (lower.includes('vulkan') && 'Vulkan') ||
    (lower.includes('metal') && 'Apple Metal') ||
    (lower.includes('cpu') && 'CPU only') ||
    undefined;
  const isa = lower.match(/avx512|avx2|avx|neon|advsimd/)?.[0];
  return [accelerator, isa?.toUpperCase()].filter(Boolean).join(' · ') || undefined;
}

function RuntimeLine({ slot, model, runtime }: { slot: 'A' | 'B'; model: string; runtime?: RuntimeInfo }) {
  const dot = slot === 'A' ? 'bg-indigo-400' : 'bg-emerald-400';
  if (!runtime?.name) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        <span className="font-mono">{model}</span>
        <span>— nincs runtime adat (kapcsold be az /api/v0 méréseket)</span>
      </div>
    );
  }
  const decoded = describeRuntime(runtime.name);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      <span className="font-mono text-slate-300">{model}</span>
      <span className="rounded bg-slate-800/70 px-1.5 py-0.5 font-mono text-muted">
        {runtime.name}
        {runtime.version ? ` v${runtime.version}` : ''}
      </span>
      {decoded && (
        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">{decoded}</span>
      )}
      {runtime.quant && (
        <span className="rounded bg-slate-800/70 px-1.5 py-0.5 font-mono text-muted">
          {runtime.quant}
        </span>
      )}
      {runtime.arch && (
        <span className="rounded bg-slate-800/70 px-1.5 py-0.5 font-mono text-muted">
          {runtime.arch}
        </span>
      )}
      {runtime.format && (
        <span className="rounded bg-slate-800/70 px-1.5 py-0.5 font-mono text-muted">
          {runtime.format}
        </span>
      )}
    </div>
  );
}

export default function RigCard({ rig, runtimeA, runtimeB, modelA, modelB }: Props) {
  const fromFile = rig?.source === 'file';

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Server className="h-4 w-4 text-indigo-400" />
        <h3 className="text-sm font-semibold text-slate-200">Gép</h3>
        <span
          className={`rounded px-1.5 py-0.5 text-[0.72rem] ${
            fromFile
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-amber-500/15 text-amber-300'
          }`}
        >
          {fromFile ? 'mért · rig.json' : 'böngésző becslés'}
        </span>
      </div>

      {rig ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {rig.cpu && (
            <Row
              icon={<Cpu className="h-3.5 w-3.5" />}
              label="CPU"
              value={
                rig.cpu +
                (rig.cpuCores ? ` · ${rig.cpuCores}C/${rig.cpuThreads ?? '?'}T` : '')
              }
            />
          )}
          {!rig.cpu && rig.cpuThreads && (
            <Row
              icon={<Cpu className="h-3.5 w-3.5" />}
              label="CPU szálak"
              value={String(rig.cpuThreads)}
            />
          )}
          {rig.ramGb !== undefined && (
            <Row
              icon={<MemoryStick className="h-3.5 w-3.5" />}
              label="Memória"
              value={`${rig.approximate ? '≥ ' : ''}${rig.ramGb} GB`}
            />
          )}
          {(rig.gpus ?? []).map((gpu) => (
            <Row
              key={gpu.name}
              icon={<HardDrive className="h-3.5 w-3.5" />}
              label={gpu.vramGb ? 'GPU' : 'GPU (megjelenítő)'}
              value={gpu.name + (gpu.vramGb ? ` · ${gpu.vramGb} GB VRAM` : '')}
            />
          ))}
          {rig.os && (
            <Row icon={<Monitor className="h-3.5 w-3.5" />} label="Op. rendszer" value={rig.os} />
          )}
          {rig.lmStudioVersion && (
            <Row
              icon={<Server className="h-3.5 w-3.5" />}
              label="LM Studio"
              value={rig.lmStudioVersion}
            />
          )}
        </div>
      ) : (
        <p className="text-xs text-muted">A hardver nem volt meghatározható.</p>
      )}

      <div className="mt-4 space-y-1.5 border-t border-slate-800/60 pt-3">
        <div className="mb-1 text-[0.72rem] uppercase tracking-wide text-muted">
          Futtatókörnyezet — ami ténylegesen futtatta a modelleket
        </div>
        <RuntimeLine slot="A" model={modelA} runtime={runtimeA} />
        <RuntimeLine slot="B" model={modelB} runtime={runtimeB} />
      </div>

      {rig?.note && (
        <p className="mt-3 flex items-start gap-1.5 text-xs leading-snug text-amber-300/70">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          {rig.note}
        </p>
      )}
    </section>
  );
}
