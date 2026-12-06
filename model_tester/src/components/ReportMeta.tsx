import { Cpu, Link2, Link2Off, ListX } from 'lucide-react';
import { paramDifferences } from '../lib/params';
import { describeMetamorphic, type MetamorphicReport } from '../lib/stats';
import { num } from '../lib/verdict';
import { describeOrder } from '../lib/schedule';
import { describeRepro, type Reproducibility } from '../lib/repro';
import type { ModelSummary, RunConfig, SlotConfig } from '../types';

interface Props {
  config: RunConfig;
  summaryA: ModelSummary;
  summaryB: ModelSummary;
  finishedAt: Date | null;
  /** Tests this run covered. */
  testCount: number;
  /** Tests it left out, by title — named rather than merely counted. */
  skipped: string[];
  /** Present on a metamorphic run: whether each slot's scores held across the variants. */
  metamorphic?: { A: MetamorphicReport; B?: MetamorphicReport };
  /** Present when tests were repeated: how often each model repeated itself. */
  repro?: { A?: Reproducibility; B?: Reproducibility };
}

function Field({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.72rem] uppercase tracking-wide text-muted">{label}</dt>
      <dd
        className={`truncate font-mono text-xs ${highlight ? 'text-amber-300' : 'text-slate-300'}`}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}

function SlotColumn({
  slot,
  summary,
  slotConfig,
  differing,
}: {
  slot: 'A' | 'B';
  summary: ModelSummary;
  slotConfig: SlotConfig;
  /** Keys that differ from the other slot, so they can be marked. */
  differing: Set<string>;
}) {
  const isA = slot === 'A';
  return (
    <div
      className={`rounded-xl border p-3 ${
        isA
          ? 'border-indigo-500/20 bg-indigo-500/5'
          : 'border-emerald-500/20 bg-emerald-500/5'
      }`}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${isA ? 'bg-indigo-400' : 'bg-emerald-400'}`} />
        <span className={`text-xs font-semibold ${isA ? 'text-indigo-300' : 'text-emerald-300'}`}>
          {slot} modell
        </span>
      </div>
      <p className="break-all font-mono text-xs text-slate-200">{summary.model}</p>
      <p className="mt-1 font-mono text-xs text-muted">
        {num(summary.avgTokensPerSecond, 1)} t/mp medián · {summary.successes}/{summary.runs} sikeres
        {summary.medianTtft !== undefined && ` · TTFT ${num(summary.medianTtft, 2)} mp`}
      </p>

      <dl className="mt-3 grid grid-cols-4 gap-2 border-t border-slate-800/60 pt-2">
        <Field
          label="Hőmérs."
          value={String(slotConfig.temperature)}
          highlight={differing.has('temperature')}
        />
        <Field label="top_p" value={String(slotConfig.topP)} highlight={differing.has('topP')} />
        <Field
          label="Max token"
          value={String(slotConfig.maxTokens)}
          highlight={differing.has('maxTokens')}
        />
        <Field
          label="Seed"
          value={slotConfig.seed === null ? 'véletlen' : String(slotConfig.seed)}
          highlight={differing.has('seed')}
        />
        <Field
          label="Kontextus"
          value={String(slotConfig.loadConfig.contextLength)}
          highlight={differing.has('contextLength')}
        />
        <Field
          label="Eval batch"
          value={String(slotConfig.loadConfig.evalBatchSize)}
          highlight={differing.has('evalBatchSize')}
        />
        <Field
          label="Flash attn"
          value={slotConfig.loadConfig.flashAttention ? 'be' : 'ki'}
          highlight={differing.has('flashAttention')}
        />
        <Field
          label="KV cache"
          value={slotConfig.loadConfig.offloadKvCacheToGpu ? 'GPU' : 'RAM'}
          highlight={differing.has('offloadKvCacheToGpu')}
        />
      </dl>
    </div>
  );
}

/**
 * The run's provenance, rendered into the page so it is captured by the image
 * export too. A screenshot of numbers without the settings that produced them
 * is not evidence of anything.
 *
 * Since the two slots can now be configured independently, the single most
 * important thing on this card is no longer any individual number — it is
 * whether the two columns are the same. A comparison run on different settings
 * is still useful, but it is a weaker claim, and it must not be possible to
 * mistake one for the other at a glance.
 */
export default function ReportMeta({
  config,
  summaryA,
  summaryB,
  finishedAt,
  testCount,
  skipped,
  metamorphic,
  repro,
}: Props) {
  const totalRequests = testCount * 2 * Math.max(1, config.repeats);
  const wall = summaryA.totalDurationSec + summaryB.totalDurationSec;
  const differences = paramDifferences(config.A, config.B);
  const controlled = differences.length === 0;
  const differing = new Set(differences.map((d) => d.key as string));
  const deterministic = config.A.temperature === 0 && config.B.temperature === 0;

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Cpu className="h-4 w-4 text-indigo-400" />
        <h3 className="text-sm font-semibold text-slate-200">Futási jelentés</h3>
        <span className="text-xs text-muted">
          {finishedAt ? finishedAt.toLocaleString('hu-HU') : '—'}
        </span>
        <span
          className={`ml-auto flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
            controlled
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }`}
        >
          {controlled ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
          {controlled ? 'Kontrollált: azonos paraméterek' : `Eltérő paraméterek (${differences.length})`}
        </span>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <SlotColumn slot="A" summary={summaryA} slotConfig={config.A} differing={differing} />
        <SlotColumn slot="B" summary={summaryB} slotConfig={config.B} differing={differing} />
      </div>

      {!controlled && (
        <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <p className="text-xs font-medium text-amber-200">
            A két modell nem azonos feltételek mellett futott. Ami eltért:
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {differences.map((d) => (
              <li key={d.key} className="font-mono text-xs text-amber-200/80">
                {d.label}: <span className="text-indigo-300">{d.a}</span>
                <span className="text-amber-200/40"> vs </span>
                <span className="text-emerald-300">{d.b}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-snug text-amber-200/70">
            Ez érvényes mérés — két különböző modellnél sokszor nincs is más választás —, de a
            különbségek egy része ezekből is fakadhat, nem csak a modellekből. Ugyanannak a
            családnak két verziójánál kösd össze a paramétereket.
          </p>
        </div>
      )}

      {skipped.length > 0 && (
        <div className="mb-4 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-snug text-amber-200/90">
          <ListX className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <span className="font-medium">
              Részleges futás: {testCount} feladat futott, {skipped.length} kihagyva.
            </span>{' '}
            Kimaradt: {skipped.join(', ')}. A pontszám csak a lefutott feladatokra vonatkozik, és nem
            hasonlítható össze egy teljes futáséval — a nevező is más.
          </span>
        </div>
      )}

      {deterministic && config.repeats > 1 && (
        <p className="mb-4 rounded-xl border border-slate-800/60 bg-slate-950/40 p-3 text-xs leading-snug text-muted">
          <span className="font-medium text-muted">Determinisztikus dekódolás</span> (temp 0,
          top_p 1). Ez a helyes beállítás olyan feladatokhoz, amiknek egy helyes válasza van — de
          ilyenkor a {config.repeats} ismétlés <span className="font-medium">nem</span> a mintavételi
          szórást méri, hanem a szerveroldali nemdeterminizmust: a batch-elés, a KV-gyorsítótár és a
          kernelek sorrendjének hatását. Ez is valós szám, csak más szám.
          {config.metamorphic &&
            ' A metamorf jelű teszteknél viszont a 2. ismétléstől más prompt ment ki — ott a szórás a modellé.'}
        </p>
      )}

      {(repro?.A || repro?.B) && (
        <div
          data-testid="repro-note"
          className="mb-4 rounded-xl border border-slate-800/60 bg-slate-950/40 p-3 text-xs leading-snug text-muted"
        >
          <p>
            <span className="font-medium text-slate-300">Ismételhetőség</span> — ugyanaz a prompt, ugyanaz a
            gép és beállítás, {Math.max(repro.A?.repeats ?? 0, repro.B?.repeats ?? 0)} kör:
          </p>
          <ul className="mt-1.5 space-y-0.5 font-mono">
            {(['A', 'B'] as const).map((s) => {
              const r = repro[s];
              if (!r) return null;
              const name = s === 'A' ? summaryA.model : summaryB.model;
              return (
                <li key={s}>
                  <span className={s === 'A' ? 'text-indigo-300' : 'text-emerald-300'}>{name}</span>: {describeRepro(r)}
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5">
            Bájtra azonos: a válasz és a gondolatmenet minden körben karakterre ugyanaz. Azonos pontszám: a szöveg
            eltérhet, a döntés nem. Auditált folyamatnál előbb azt kell eldönteni, melyik a követelmény.
          </p>
        </div>
      )}

      {config.B.model.trim() !== '' && (
        <p
          data-testid="run-order-note"
          className="mb-4 rounded-xl border border-slate-800/60 bg-slate-950/40 p-3 text-xs leading-snug text-muted"
        >
          <span className="font-medium text-slate-300">Sorrend: {describeOrder(config.order)}.</span>{' '}
          {config.order === 'ABBA' && config.repeats > 1
            ? 'A modellek körönként cseréltek helyet, így a GPU melegedése mindkettőt egyformán érte.'
            : 'A második modell a már felmelegedett GPU-n futott. Ez rendszeres torzítás, nem zaj, ezért a ' +
              'statisztikai próba nem szűri ki: szoros sebességkülönbségnél érdemes fordított vagy váltakozó ' +
              'sorrendben megismételni.'}
        </p>
      )}

      {config.metamorphic && config.repeats > 1 && (
        <div
          data-testid="metamorphic-note"
          className="mb-4 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-xs leading-snug text-muted"
        >
          <span className="font-medium text-sky-200">Metamorf ismétlés.</span> A 2. ismétléstől a
          metamorf jelű tesztek átírt promptot kaptak — más sorrend, más mélység, más tárgynevek —,
          amelyen a helyes válasz nem változhat. Ha a pontszám mégis mozdul, a modell a felszínre
          válaszolt, nem a feladatra.
          {metamorphic && (
            <ul className="mt-1.5 space-y-0.5">
              <li data-metamorphic-slot="A">
                <span className="font-medium text-indigo-300">A:</span> {describeMetamorphic(metamorphic.A)}
              </li>
              {metamorphic.B && (
                <li data-metamorphic-slot="B">
                  <span className="font-medium text-emerald-300">B:</span> {describeMetamorphic(metamorphic.B)}
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        <Field label="Végpont" value={config.baseUrl} />
        <Field label="Kérések" value={`${totalRequests} (${config.repeats}× tesztenként)`} />
        <Field label="Futásidő" value={`${num(wall, 1)} mp`} />
        <Field label="Paraméterek" value={controlled ? 'azonos' : 'slotonként külön'} />
        <Field
          label="Mód"
          value={
            [
              config.exclusiveMode && 'kizárólagos VRAM',
              config.enforceLoadConfig && 'kikényszerített betöltés',
              config.useServerStats && 'szerver statisztika',
            ]
              .filter(Boolean)
              .join(', ') || 'alap'
          }
        />
      </dl>
    </section>
  );
}
