import { useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Link2,
  Link2Off,
  ListChecks,
  Loader2,
  MemoryStick,
  Play,
  PlugZap,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  ALL_TEST_KEYS,
  BENCHMARK_TESTS,
  GENERAL_TEST_KEYS,
  QA_TEST_KEYS,
  promptTokens,
  selectTests,
} from '../benchmarks';
import { CATEGORIES } from '../lib/categories';
import type { LoadedInstance } from '../lib/modelManager';
import { sameModelBothSlots, slotOf } from '../lib/params';
import type { BenchmarkTest, LoadConfig, RunConfig, RunOrder, RunStatus, Slot, SlotConfig } from '../types';
import { withArticle } from '../lib/hungarian';

const TEST_COUNT = BENCHMARK_TESTS.length;

/** Rough token cost of one prompt (4 chars ≈ 1 token). */
const tokensOf = (test: BenchmarkTest) => Math.round(test.prompt.length / 4);

interface Props {
  config: RunConfig;
  onChange: (patch: Partial<RunConfig>) => void;
  onSlotChange: (slot: Slot, patch: Partial<SlotConfig>) => void;
  onLoadChange: (slot: Slot, patch: Partial<LoadConfig>) => void;
  onCopyParams: (from: Slot) => void;
  onToggleTest: (key: string) => void;
  onSelectTests: (keys: string[]) => void;
  status: RunStatus;
  onRun: () => void;
  onReset: () => void;
  onProbe: () => void;
  probing: boolean;
  availableModels: string[];
  connectionError: string | null;
  hasResults: boolean;
  loadedInstances: LoadedInstance[];
  /** null = not checked yet, false = LM Studio too old for /api/v1. */
  managementSupported: boolean | null;
  onFreeVram: () => void;
  busyUnloading: boolean;
  /** Outcome of the last connection attempt: shown right next to the button that made it. */
  probeResult: { ok: boolean; message: string } | null;
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
  label: string;
  hint: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-2.5 ${disabled ? 'opacity-50' : ''}`}
      title={hint}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-700 bg-slate-900 accent-indigo-500"
      />
      <span>
        <span className="block text-xs font-medium text-slate-300">{label}</span>
        <span className="block text-xs leading-snug text-muted">{hint}</span>
      </span>
    </label>
  );
}

const inputClass =
  'w-full rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 ' +
  'placeholder:text-muted outline-none transition focus:border-indigo-500/70 ' +
  'focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50';

const labelClass = 'mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted';

/**
 * A number field that survives being emptied.
 *
 * `Number('')` is 0, so a plain `onChange={Number(e.target.value)}` writes a
 * zero into the config the moment you select-all and start retyping — and a
 * `max_tokens: 0` request comes back empty, which then looks like a model
 * failure rather than a typo. The text is kept locally while editing and only
 * committed as a number when it parses.
 */
function NumberField({
  label,
  title,
  value,
  onCommit,
  min,
  max,
  step,
  disabled,
  allowEmpty = false,
  emptyPlaceholder,
  integer = false,
}: {
  label: string;
  title?: string;
  value: number | null;
  onCommit: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled: boolean;
  allowEmpty?: boolean;
  emptyPlaceholder?: string;
  /**
   * Whole numbers only. A number input happily takes „4096.5”, which then went
   * out as `max_tokens: 4096.5` — LM Studio refuses it, every request fails,
   * and the run looks like a model problem. Rounded on commit.
   */
  integer?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === null ? '' : String(value));
  // Label and field tied together: without it a screen reader announced only
  // „szerkesztőmező, 0”, and clicking the label did nothing.
  const id = useId();

  const commit = (raw: string) => {
    if (raw.trim() === '') {
      // Empty is a real value only where null means something (the seed).
      onCommit(allowEmpty ? null : value);
      setDraft(null);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    let next = integer ? Math.round(parsed) : parsed;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onCommit(next);
    setDraft(null);
  };

  return (
    <div>
      <label className={labelClass} title={title} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        className={inputClass}
        value={shown}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        placeholder={emptyPlaceholder}
        onChange={(e) => {
          setDraft(e.target.value);
          // Keep the config in step while typing, but never with a bogus value.
          const parsed = Number(e.target.value);
          if (e.target.value.trim() !== '' && Number.isFinite(parsed) && (!integer || Number.isInteger(parsed))) {
            if ((min === undefined || parsed >= min) && (max === undefined || parsed <= max)) {
              onCommit(parsed);
            }
          } else if (allowEmpty && e.target.value.trim() === '') {
            onCommit(null);
          }
        }}
        onBlur={(e) => commit(e.target.value)}
      />
    </div>
  );
}

const MANUAL = '__manual__';

/**
 * Picks one model for one slot, independently of the other.
 *
 * A dropdown when LM Studio has told us what it has, a free-text field when it
 * has not — and a way back to free text either way, because the model you want
 * to benchmark is not always one the server has already indexed.
 */
function ModelPicker({
  id,
  value,
  onChange,
  options,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  disabled: boolean;
}) {
  const [manual, setManual] = useState(false);
  const listed = options.length > 0;
  // A value typed by hand, or one that has since disappeared from the server,
  // still has to be visible in the dropdown — otherwise selecting the field
  // would silently change what is about to run.
  const items = value && !options.includes(value) ? [value, ...options] : options;

  if (!listed || manual) {
    return (
      <div>
        <input
          id={id}
          className={inputClass}
          value={value}
          disabled={disabled}
          placeholder="pl. qwen2.5-7b-instruct"
          onChange={(e) => onChange(e.target.value)}
        />
        {listed && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setManual(false)}
            className="mt-1 text-xs text-muted underline-offset-2 transition hover:text-slate-300 hover:underline disabled:opacity-50"
          >
            vissza a listához
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <select
        id={id}
        className={`${inputClass} cursor-pointer`}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value === MANUAL) setManual(true);
          else onChange(e.target.value);
        }}
      >
        {!value && <option value="">— válassz modellt —</option>}
        {items.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
        <option value={MANUAL}>— kézi megadás —</option>
      </select>
    </div>
  );
}

/**
 * One side of the comparison, configured on its own.
 *
 * When the slots are linked, B's fields mirror A's and are disabled: the form
 * then cannot show one number while the run uses another.
 */
function SlotCard({
  slot,
  slotConfig,
  onSlotChange,
  onLoadChange,
  options,
  disabled,
  mirrored,
  showLoadConfig,
  longestPrompt,
  paramsOpenByDefault,
  alone,
}: {
  /** The only slot of a single-model run: no letter, it is simply „the model”. */
  alone?: boolean;
  slot: Slot;
  slotConfig: SlotConfig;
  onSlotChange: (patch: Partial<SlotConfig>) => void;
  onLoadChange: (patch: Partial<LoadConfig>) => void;
  options: string[];
  disabled: boolean;
  mirrored: boolean;
  showLoadConfig: boolean;
  /** Longest prompt among the *selected* tests — deselecting the long-context
   *  test really does free up the budget, so the warning has to follow. */
  longestPrompt: number;
  /** Open the parameters without a click: they differ between the slots. */
  paramsOpenByDefault: boolean;
}) {
  // Written out in full rather than interpolated: Tailwind resolves classes by
  // scanning the source text, so `bg-${accent}-400` compiles to nothing.
  const dotClass = slot === 'A' ? 'bg-indigo-400' : 'bg-emerald-400';
  const titleClass = slot === 'A' ? 'text-indigo-300' : 'text-emerald-300';
  const budgetNeeded = longestPrompt + slotConfig.maxTokens;
  const overflow = budgetNeeded > slotConfig.loadConfig.contextLength;
  const usable = Math.max(0, slotConfig.loadConfig.contextLength - longestPrompt);
  const paramsDisabled = disabled || mirrored;
  const modelId = useId();
  const paramsId = useId();
  const [paramsOpen, setParamsOpen] = useState(paramsOpenByDefault);
  const showParams = paramsOpen || paramsOpenByDefault;
  // One line that says everything the 8 fields would: most runs never touch
  // them, and 18 inputs on the first screen asked for decisions nobody had.
  const summary = [
    `temp ${slotConfig.temperature}`,
    `top_p ${slotConfig.topP}`,
    `max ${slotConfig.maxTokens} token`,
    `seed ${slotConfig.seed ?? 'véletlen'}`,
    ...(showLoadConfig ? [`ctx ${slotConfig.loadConfig.contextLength}`] : []),
  ].join(' · ');

  return (
    <div
      className={`rounded-xl border p-4 ${
        slot === 'A'
          ? 'border-indigo-500/25 bg-indigo-500/[0.04]'
          : 'border-emerald-500/25 bg-emerald-500/[0.04]'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} aria-hidden />
          <span className={`text-xs font-semibold ${titleClass}`}>{alone ? 'A mért modell' : `${slot} modell`}</span>
        </span>
        {mirrored && (
          <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[0.72rem] text-muted">
            paraméterek A-hoz kötve
          </span>
        )}
      </div>

      <label className={labelClass} htmlFor={modelId}>
        Modell
      </label>
      <ModelPicker
        id={modelId}
        value={slotConfig.model}
        onChange={(model) => onSlotChange({ model })}
        options={options}
        disabled={disabled}
      />

      <button
        type="button"
        onClick={() => setParamsOpen((v) => !v)}
        aria-expanded={showParams}
        aria-controls={paramsId}
        data-params-toggle={slot}
        className="mt-3 flex w-full items-start gap-1.5 text-left text-xs text-slate-300 transition hover:text-white"
      >
        {showParams ? (
          <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
        ) : (
          <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
        )}
        <span>
          <span className="font-medium">Haladó beállítások</span>{' '}
          <span className="font-mono text-muted">{summary}</span>
        </span>
      </button>

      {showParams && (
      <div id={paramsId}>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField
          label="Hőmérs."
          value={slotConfig.temperature}
          onCommit={(v) => onSlotChange({ temperature: v ?? 0 })}
          min={0}
          max={2}
          step={0.1}
          disabled={paramsDisabled}
        />
        <NumberField
          label="top_p"
          value={slotConfig.topP}
          onCommit={(v) => onSlotChange({ topP: v ?? slotConfig.topP })}
          min={0}
          max={1}
          step={0.05}
          disabled={paramsDisabled}
        />
        <NumberField
          label="Max token"
          integer
          title="A válaszra szánt tokenek felső határa"
          value={slotConfig.maxTokens}
          onCommit={(v) => onSlotChange({ maxTokens: v ?? slotConfig.maxTokens })}
          min={64}
          max={131072}
          step={128}
          disabled={paramsDisabled}
        />
        <NumberField
          label="Seed"
          integer
          title="Üresen hagyva a szerver választ véletlen magot"
          value={slotConfig.seed}
          onCommit={(v) => onSlotChange({ seed: v })}
          disabled={paramsDisabled}
          allowEmpty
          emptyPlaceholder="véletlen"
        />
      </div>

      {showLoadConfig && (
        <div className="mt-3 border-t border-slate-800/60 pt-3">
          <div className="mb-2 flex items-center gap-1.5">
            <SlidersHorizontal className="h-3 w-3 text-muted" aria-hidden />
            <span className="text-xs font-medium text-muted">Betöltési paraméterek</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Kontextus"
              integer
              title="A prompt és a válasz együtt ennyi tokenbe kell férjen"
              value={slotConfig.loadConfig.contextLength}
              onCommit={(v) =>
                onLoadChange({ contextLength: v ?? slotConfig.loadConfig.contextLength })
              }
              min={512}
              max={1048576}
              step={512}
              disabled={paramsDisabled}
            />
            <NumberField
              label="Eval batch"
              integer
              value={slotConfig.loadConfig.evalBatchSize}
              onCommit={(v) =>
                onLoadChange({ evalBatchSize: v ?? slotConfig.loadConfig.evalBatchSize })
              }
              min={32}
              max={8192}
              step={64}
              disabled={paramsDisabled}
            />
          </div>
          <div className="mt-3 space-y-2">
            <Toggle
              checked={slotConfig.loadConfig.flashAttention}
              onChange={(v) => onLoadChange({ flashAttention: v })}
              disabled={paramsDisabled}
              label="Flash attention"
              hint="Csak a llama.cpp motorral."
            />
            <Toggle
              checked={slotConfig.loadConfig.offloadKvCacheToGpu}
              onChange={(v) => onLoadChange({ offloadKvCacheToGpu: v })}
              disabled={paramsDisabled}
              label="KV gyorsítótár a GPU-n"
              hint="Kikapcsolva a rendszermemóriába kerül."
            />
          </div>
        </div>
      )}
      </div>
      )}

      {overflow && (
        <div className="mt-3 flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs leading-snug text-amber-200/90">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>
            A <span className="font-medium">max token nem fér a kontextusba</span>: a kiválasztott
            feladatok leghosszabb promptja kb. {longestPrompt} token, a {slotConfig.maxTokens} tokenes válaszkerettel
            együtt {budgetNeeded} — a kontextus viszont {slotConfig.loadConfig.contextLength}. A max
            token további emelése itt nem változtat semmin; vidd {usable} alá, vagy emeld a
            kontextust.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * The task profiles: the four selections people actually make, by name.
 *
 * The 27 checkboxes used to be the first thing in this step, in suite order,
 * with the presets as small buttons at their far end. Most runs are one of
 * these four; the checkboxes are for the rest.
 */
const PROFILES: Array<{ id: string; label: string; hint: string; keys: string[] }> = [
  { id: 'all', label: 'Teljes készlet', hint: 'Mind a 27 feladat — összevethető minden korábbi teljes futással.', keys: ALL_TEST_KEYS },
  {
    id: 'general',
    label: 'Általános',
    hint: 'A QA-blokk nélkül — általános célú modell kiválasztásához, a QA-tesztek súlya nélkül.',
    keys: GENERAL_TEST_KEYS,
  },
  { id: 'qa', label: 'Csak QA', hint: 'A QA szaktudás feladatai — tesztelőt támogató modell kiválasztásához.', keys: QA_TEST_KEYS },
  {
    id: 'quick',
    label: 'Gyors',
    hint: 'Minden feladat a hosszú kontextusú kivételével — próbafutáshoz, szűk kontextushoz.',
    keys: BENCHMARK_TESTS.filter((t) => !t.longContext).map((t) => t.key),
  },
];

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/**
 * Which tests to run.
 *
 * Deliberately not hidden. Skipping a test is a legitimate thing to want — a
 * quick smoke run, or leaving out the long-context task when the context
 * budget is tight — but it is also the easiest way to make a model look good,
 * so the choice is made in the open and the report repeats it.
 */
function TestSelector({
  config,
  disabled,
  onToggleTest,
  onSelectTests,
}: {
  config: RunConfig;
  disabled: boolean;
  onToggleTest: (key: string) => void;
  onSelectTests: (keys: string[]) => void;
}) {
  const enabled = new Set(config.enabledTests);
  const selected = selectTests(config.enabledTests);
  const tokens = promptTokens(selected);
  const requests = selected.length * (config.singleModel ? 1 : 2) * Math.max(1, config.repeats);
  const partial = selected.length < BENCHMARK_TESTS.length;
  const profile = PROFILES.find((p) => sameSet(p.keys, config.enabledTests));
  const [customOpen, setCustomOpen] = useState(false);
  const showCustom = customOpen || !profile;
  const listId = useId();
  const categories = [...new Set(BENCHMARK_TESTS.map((t) => t.category))];

  return (
    <div className="rounded-xl border border-slate-800/60 bg-slate-950/30 p-4">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Feladatprofil">
        {PROFILES.map((p) => {
          const on = profile?.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onSelectTests(p.keys)}
              data-profile={p.id}
              title={p.hint}
              className={`rounded-lg border px-3 py-2 text-left transition disabled:opacity-50 ${
                on
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-100'
                  : 'border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="block text-xs font-semibold">{p.label}</span>
              <span className="block font-mono text-[0.72rem] text-muted">{p.keys.length} feladat</span>
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={!profile}
          disabled={disabled}
          onClick={() => setCustomOpen(true)}
          data-profile="custom"
          className={`rounded-lg border px-3 py-2 text-left transition disabled:opacity-50 ${
            !profile
              ? 'border-amber-500/50 bg-amber-500/10 text-amber-100'
              : 'border-slate-800 text-slate-300 hover:border-slate-700'
          }`}
        >
          <span className="block text-xs font-semibold">Saját</span>
          <span className="block font-mono text-[0.72rem] text-muted">
            {profile ? 'kézi válogatás' : `${selected.length} feladat`}
          </span>
        </button>
      </div>

      <p className="mt-2 text-xs text-muted">
        {profile ? profile.hint : 'Kézi válogatás — a riport és az összegző kártya kiírja, mi maradt ki.'}{' '}
        <span className="font-mono">
          ~{tokens.toLocaleString('hu-HU')} prompt-token · {requests} kérés
        </span>
      </p>

      <button
        type="button"
        onClick={() => setCustomOpen((v) => !v)}
        aria-expanded={showCustom}
        aria-controls={listId}
        className="mt-3 flex items-center gap-1.5 text-xs font-medium text-slate-300 transition hover:text-white"
      >
        {showCustom ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
        <ListChecks className="h-3.5 w-3.5 text-muted" aria-hidden />
        Feladatok testreszabása
        <span
          className={`rounded-md px-2 py-0.5 font-mono font-normal ${
            partial ? 'bg-amber-500/15 text-amber-300' : 'bg-slate-800/70 text-muted'
          }`}
        >
          {selected.length}/{BENCHMARK_TESTS.length}
        </span>
      </button>

      {showCustom && (
        <div id={listId} className="mt-3 space-y-3">
          {categories.map((cat) => {
            const inCat = BENCHMARK_TESTS.filter((t) => t.category === cat);
            const onCount = inCat.filter((t) => enabled.has(t.key)).length;
            const all = onCount === inCat.length;
            const keysWithout = config.enabledTests.filter((k) => !inCat.some((t) => t.key === k));
            return (
              <fieldset key={cat} data-category-group={cat}>
                <legend className="mb-1.5 flex items-center gap-2 text-xs">
                  {/* One click per group: the decision is usually „this kind of
                      task matters for my job”, not „test 14 does”. */}
                  <input
                    type="checkbox"
                    checked={all}
                    ref={(el) => {
                      if (el) el.indeterminate = onCount > 0 && !all;
                    }}
                    disabled={disabled}
                    onChange={() =>
                      onSelectTests(all ? keysWithout : [...keysWithout, ...inCat.map((t) => t.key)])
                    }
                    aria-label={`${CATEGORIES[cat].label} — az egész csoport`}
                    className="h-3.5 w-3.5 cursor-pointer rounded border-slate-700 bg-slate-900 accent-indigo-500"
                  />
                  <span className={`rounded px-1.5 py-0.5 text-[0.72rem] ${CATEGORIES[cat].chip}`}>{CATEGORIES[cat].label}</span>
                  <span className="font-mono text-muted">
                    {onCount}/{inCat.length}
                  </span>
                  <span className="hidden text-muted md:inline">{CATEGORIES[cat].hint}</span>
                </legend>
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {inCat.map((test) => {
                    const on = enabled.has(test.key);
                    const max = test.validate?.('').maxScore ?? 0;
                    return (
                      <label
                        key={test.key}
                        title={`${test.description}\n\n${test.explainer}`}
                        className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition ${
                          on ? 'border-slate-700 bg-slate-900/60' : 'border-slate-800/60 bg-transparent opacity-60'
                        } ${disabled ? 'cursor-not-allowed opacity-40' : 'hover:border-slate-600'}`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={disabled}
                          onChange={() => onToggleTest(test.key)}
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-slate-700 bg-slate-900 accent-indigo-500"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium text-slate-300">
                            {test.id}. {test.title}
                          </span>
                          <span className="block font-mono text-[0.72rem] text-muted">
                            {max} pont · ~{tokensOf(test).toLocaleString('hu-HU')} token
                            {test.longContext && (
                              <span title="~3000 tokenes prompt — szűk kontextusnál ez fér be legnehezebben"> · hosszú</span>
                            )}
                            {test.executable && (
                              <span title="A válasz a verify-python.bat-tal ténylegesen le is futtatható"> · futtatható</span>
                            )}
                            {test.variant && (
                              <span title="Metamorf ismétlésnél a 2. körtől átírt promptot kap, amelyen a helyes válasz nem változhat">
                                {' '}
                                · metamorf
                              </span>
                            )}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectTests([])}
            className="rounded-md border border-slate-800 px-2 py-1 text-xs text-slate-300 transition hover:border-slate-700 hover:text-slate-100 disabled:opacity-50"
          >
            Egyik sem
          </button>
        </div>
      )}

      {partial && (
        <p className="mt-3 flex gap-2 text-xs leading-snug text-amber-200/80">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            Részleges futás. Ez teljesen jogos — próbafutáshoz vagy szűk kontextus-kerethez —, de a
            pontszám ilyenkor nem hasonlítható össze egy teljes futáséval. A riport és az összegző
            kártya ki is írja, mi maradt ki.
          </span>
        </p>
      )}
    </div>
  );
}

/**
 * A numbered step. The panel used to open on ~60 controls at once with nothing
 * saying where to begin; the order of the steps is the order of the work.
 */
function Step({
  n,
  title,
  done,
  aside,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6 border-t border-slate-800/60 pt-5 first:mt-0 first:border-0 first:pt-0" data-step={n}>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
            done
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
              : 'bg-slate-800 text-slate-300'
          }`}
          aria-hidden
        >
          {done ? <Check className="h-3.5 w-3.5" /> : n}
        </span>
        <h2 className="text-sm font-semibold text-slate-100">
          {n}. {title}
          {done && <span className="sr-only"> — kész</span>}
        </h2>
        {aside}
      </div>
      {children}
    </div>
  );
}

export default function ConfigPanel({
  config,
  onChange,
  onSlotChange,
  onLoadChange,
  onCopyParams,
  onToggleTest,
  onSelectTests,
  status,
  onRun,
  onReset,
  onProbe,
  probing,
  availableModels,
  connectionError,
  hasResults,
  loadedInstances,
  managementSupported,
  onFreeVram,
  busyUnloading,
  probeResult,
}: Props) {
  const running = status === 'running';
  const urlId = useId();
  const selectedTests = selectTests(config.enabledTests);
  // What still stands between the user and a run, in their words. A greyed-out
  // button that does not say why is the most common dead end on a form.
  const single = config.singleModel === true;
  const blockers = [
    config.A.model.trim() === '' && (single ? 'válassz modellt' : 'válassz A modellt'),
    !single && config.B.model.trim() === '' && 'válassz B modellt',
    selectedTests.length === 0 && 'jelölj ki legalább egy feladatot',
  ].filter((b): b is string => Boolean(b));
  const canRun = !running && blockers.length === 0;
  const duplicateModel = !single && sameModelBothSlots(config);
  const showLoadConfig = config.enforceLoadConfig && managementSupported !== false;
  const longestPrompt = selectedTests.length
    ? Math.max(...selectedTests.map(tokensOf))
    : 0;
  const requests = selectedTests.length * (single ? 1 : 2) * Math.max(1, config.repeats);
  const connected = probeResult?.ok === true;

  const runButtons = (
    <>
      <button
        type="button"
        onClick={onRun}
        disabled={!canRun}
        aria-describedby={blockers.length ? 'run-blockers' : undefined}
        className="flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Play className="h-4 w-4" aria-hidden /> {hasResults ? 'Újrafuttatás' : 'Benchmark indítása'}
      </button>
      {hasResults && (
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-2 rounded-lg border border-slate-800 px-4 py-2.5 text-sm text-slate-300 transition hover:border-slate-700 hover:text-slate-100"
        >
          <RotateCcw className="h-4 w-4" aria-hidden /> Eredmények törlése
        </button>
      )}
    </>
  );

  const errorBox = connectionError && (
    <div role="alert" className="mt-4 flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <p className="font-medium">Valami nem sikerült</p>
        <p className="mt-1 text-amber-200/80">{connectionError}</p>
      </div>
    </div>
  );

  return (
    <section
      aria-label="Beállítások"
      className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 shadow-xl shadow-black/20 backdrop-blur"
    >
      {/* ---- 1. connection ---- */}
      <Step n={1} title="Kapcsolat" done={connected}>
        <label className={labelClass} htmlFor={urlId}>
          LM Studio alap URL
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={urlId}
            className={`${inputClass} min-w-[16rem] flex-1 sm:max-w-md`}
            value={config.baseUrl}
            disabled={running}
            placeholder="http://localhost:1234/v1"
            onChange={(e) => onChange({ baseUrl: e.target.value })}
          />
          <button
            type="button"
            onClick={onProbe}
            disabled={running || probing}
            title="Kapcsolódás az LM Studio-hoz és a modell-lista betöltése"
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 transition hover:border-slate-600 hover:text-white disabled:opacity-50"
          >
            {probing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <PlugZap className="h-4 w-4" aria-hidden />
            )}
            Kapcsolódás
          </button>
          {/* The outcome sits next to the button that asked for it — it used to
              appear ~1700px further down, and the click looked like it did nothing. */}
          <div
            className="flex min-h-[2.25rem] min-w-0 items-center text-xs"
            data-testid="probe-status"
            role={probeResult && !probeResult.ok ? 'alert' : 'status'}
            aria-live="polite"
          >
            {probing ? (
              <span className="text-slate-300">Kapcsolódás…</span>
            ) : probeResult ? (
              probeResult.ok ? (
                <span className="flex items-center gap-1.5 text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {probeResult.message}
                </span>
              ) : (
                <span className="flex items-start gap-1.5 text-amber-200">
                  <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {probeResult.message}
                </span>
              )
            ) : (
              <span className="text-muted">Még nincs kapcsolat.</span>
            )}
          </div>
        </div>
      </Step>

      {/* ---- 2. models ---- */}
      <Step
        n={2}
        title="Modellek"
        done={config.A.model.trim() !== '' && (single || config.B.model.trim() !== '')}
      >
        {/* Two models side by side, or one on its own against the gates. */}
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-slate-800 p-0.5" role="radiogroup" aria-label="Mérés módja">
            {(
              [
                [false, 'Két modell összevetése'],
                [true, 'Egy modell mérése'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={single === value}
                disabled={running}
                onClick={() => onChange({ singleModel: value })}
                data-mode={value ? 'single' : 'pair'}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                  single === value ? 'bg-slate-800 text-slate-100' : 'text-muted hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="min-w-0 flex-1 text-xs text-muted">
            {single
              ? 'Egy modell, viszonyítási pont nélkül: azt méri, megfelel-e a felhasználási esetek minőségkapuinak.'
              : 'Két modell ugyanazokon a feladatokon, egymás után — melyik a jobb, és mennyivel.'}
          </p>
        </div>

        {!single && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800/60 bg-slate-950/30 px-4 py-3">
          <button
            type="button"
            disabled={running}
            aria-pressed={config.linkedParams}
            onClick={() => onChange({ linkedParams: !config.linkedParams })}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
              config.linkedParams
                ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            {config.linkedParams ? (
              <Link2 className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Link2Off className="h-3.5 w-3.5" aria-hidden />
            )}
            {config.linkedParams ? 'Azonos paraméterek' : 'Független paraméterek'}
          </button>

          <p className="min-w-0 flex-1 text-xs leading-snug text-muted">
            {config.linkedParams
              ? 'Mindkét modell ugyanazokkal a beállításokkal fut — ez a kontrollált összehasonlítás, ' +
                'ugyanannak a családnak két verziójához ez a helyes.'
              : 'A két slot külön beállításokkal fut. Két különböző modellnél ez gyakran elkerülhetetlen ' +
                '(más kontextus-korlát, más token-igény), de az összehasonlítás ettől nem kontrollált — ' +
                'a riport ki is írja, mi tért el.'}
          </p>

          {!config.linkedParams && (
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={running}
                onClick={() => onCopyParams('A')}
                title="A slot paramétereit átmásolja B-re"
                className="flex items-center gap-1 rounded-md border border-slate-800 px-2 py-1 text-xs text-slate-300 transition hover:border-slate-700 hover:text-slate-100 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden /> A → B
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => onCopyParams('B')}
                title="B slot paramétereit átmásolja A-ra"
                className="flex items-center gap-1 rounded-md border border-slate-800 px-2 py-1 text-xs text-slate-300 transition hover:border-slate-700 hover:text-slate-100 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden /> B → A
              </button>
            </div>
          )}
        </div>
        )}

        <div className={`mt-3 grid gap-3 ${single ? 'lg:max-w-2xl' : 'lg:grid-cols-2'}`}>
          {(single ? (['A'] as const) : (['A', 'B'] as const)).map((slot) => (
            <SlotCard
              key={slot}
              slot={slot}
              slotConfig={slotOf(config, slot)}
              onSlotChange={(patch) => onSlotChange(slot, patch)}
              onLoadChange={(patch) => onLoadChange(slot, patch)}
              options={availableModels}
              disabled={running}
              mirrored={config.linkedParams && slot === 'B'}
              showLoadConfig={showLoadConfig}
              longestPrompt={longestPrompt}
              paramsOpenByDefault={!single && !config.linkedParams}
              alone={single}
            />
          ))}
        </div>

        {duplicateModel && (
          <div className="mt-3 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200/90">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p>
              <span className="font-medium">Mindkét slotban ugyanaz a modell van.</span> Ez érvényes
              futás — így a készlet saját ismételhetőségét méred —, de nem összehasonlítás. Ha két
              modellt akartál összevetni, az egyik slotot még át kell állítani.
            </p>
          </div>
        )}
      </Step>

      {/* ---- 3. tests ---- */}
      <Step n={3} title="Feladatok" done={selectedTests.length > 0}>
        <TestSelector
          config={config}
          disabled={running}
          onToggleTest={onToggleTest}
          onSelectTests={onSelectTests}
        />
      </Step>

      {/* ---- 4. run ---- */}
      <Step n={4} title="Futtatás" done={false}>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-2">
            <NumberField
              label="Ismétlés"
              integer
              title="Minden teszt ennyiszer fut le modellenként"
              value={config.repeats}
              onCommit={(v) => onChange({ repeats: v ?? config.repeats })}
              min={1}
              max={10}
              disabled={running}
            />
          </div>
          {!single && (
            <div className="lg:col-span-3">
              <label className={labelClass} htmlFor="run-order">
                Sorrend
              </label>
              <select
                id="run-order"
                data-testid="run-order"
                className={`${inputClass} cursor-pointer`}
                value={config.order ?? 'AB'}
                disabled={running}
                onChange={(e) => onChange({ order: e.target.value as RunOrder })}
              >
                <option value="AB">A, majd B</option>
                <option value="BA">B, majd A</option>
                <option value="ABBA">Váltakozó (A-B-B-A…)</option>
              </select>
              <p className="mt-1 text-[0.72rem] leading-snug text-muted">
                {(config.order ?? 'AB') === 'ABBA'
                  ? config.repeats < 2
                    ? 'Egyetlen ismétlésnél nincs mit váltogatni: ez A, majd B.'
                    : 'Körönként cserél, így a GPU melegedése mindkét modellt egyformán éri. Több modellbetöltéssel jár.'
                  : 'A második modell mindig a felmelegedett GPU-n fut. Szoros sebességkülönbségnél fordítsd meg, vagy válaszd a váltakozót.'}
              </p>
            </div>
          )}
          <div className={`flex flex-col gap-2 lg:flex-row lg:gap-6 ${single ? 'lg:col-span-10' : 'lg:col-span-7'}`}>
            <Toggle
              checked={config.useServerStats}
              onChange={(v) => onChange({ useServerStats: v })}
              disabled={running}
              label="Az LM Studio saját méréseit használd (/api/v0)"
              hint="Első token ideje és szerveroldali token/mp, HTTP-overhead nélkül. Ha nem érhető el, magától visszaesik."
            />
            <Toggle
              checked={config.metamorphic === true}
              onChange={(v) => onChange({ metamorphic: v })}
              disabled={running}
              label="Metamorf ismétlés"
              hint={
                `A 2. ismétléstől ${withArticle(BENCHMARK_TESTS.filter((t) => t.variant).length)} „metamorf” jelű teszt átírt promptot kap, ` +
                'amelyen a helyes válasz nem változhat: más sorrend, más mélység, más tárgynevek. Ha a pontszám így ' +
                'mozog, a modell a felszínre válaszolt, nem a feladatra.' +
                (config.repeats < 2 ? ' Egyetlen ismétlésnél nincs hatása.' : '')
              }
            />
          </div>
        </div>

        {/* ---- VRAM / model lifecycle ---- */}
        <div className="mt-4 grid gap-4 rounded-xl border border-slate-800/60 bg-slate-950/30 p-4 lg:grid-cols-2">
          <div className="space-y-3">
            <Toggle
              checked={config.exclusiveMode}
              onChange={(v) => onChange({ exclusiveMode: v })}
              disabled={running || managementSupported === false}
              label="Kizárólagos VRAM — minden más modell kidobása"
              hint="Minden modell tesztje előtt kidob mindent mást, és csak a tesztelendőt tölti be. Bármi más a memóriában VRAM-ot vesz el, és rétegeket tol a CPU-ra."
            />
            <Toggle
              checked={config.enforceLoadConfig}
              onChange={(v) => onChange({ enforceLoadConfig: v })}
              disabled={running || managementSupported === false || !config.exclusiveMode}
              label="A betöltési paraméterek kikényszerítése"
              hint={`Újratölti ${single ? 'a modellt a' : 'mindkét modellt a saját slotjában'} megadott kontextussal és batch-mérettel — a már bent lévő modell egyébként a régi beállításait tartaná meg, és a riport olyan értékeket írna ki, amik sosem érvényesültek.`}
            />
            <Toggle
              checked={config.unloadAfterRun}
              onChange={(v) => onChange({ unloadAfterRun: v })}
              disabled={running || managementSupported === false}
              label="Futás végén mindent dobjon ki"
              hint="A benchmark után felszabadítja a GPU-t ahelyett, hogy bent hagyná az utolsó modellt."
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <MemoryStick className="h-3.5 w-3.5" aria-hidden />
                Jelenleg a memóriában
              </span>
              <button
                type="button"
                onClick={onFreeVram}
                disabled={running || busyUnloading || loadedInstances.length === 0}
                className="flex items-center gap-1.5 rounded-md border border-slate-800 px-2 py-1 text-xs text-slate-300 transition hover:border-red-500/40 hover:text-red-300 disabled:opacity-40 disabled:hover:border-slate-800 disabled:hover:text-slate-300"
              >
                {busyUnloading ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="h-3 w-3" aria-hidden />
                )}
                Mindet kidob
              </button>
            </div>

            {managementSupported === false ? (
              <p className="text-xs leading-snug text-amber-300">
                Ebben az LM Studio verzióban nincs <span className="font-mono">/api/v1</span>{' '}
                modell-API, így innen nem lehet modellt be- vagy kitölteni. Frissíts 0.4.0-ra, vagy
                használd az <span className="font-mono">unload-models.bat</span>-ot.
              </p>
            ) : loadedInstances.length === 0 ? (
              <p className="text-xs text-muted">
                {managementSupported === null
                  ? 'A Kapcsolódás után itt látszik, mi van betöltve.'
                  : 'Nincs betöltve semmi — a benchmark menet közben tölti be a modelleket.'}
              </p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {loadedInstances.map((inst) => (
                  <li
                    key={inst.instanceId}
                    title={`${inst.instanceId}${inst.contextLength ? ` · ctx ${inst.contextLength}` : ''}`}
                    className="max-w-full truncate rounded-md bg-slate-800/70 px-2 py-1 font-mono text-xs text-slate-300"
                  >
                    {inst.displayName}
                  </li>
                ))}
              </ul>
            )}

            {showLoadConfig && (
              <p className="mt-3 text-xs leading-snug text-muted">
                {single
                  ? 'A kontextus a modell saját felső korlátjára van vágva, ha többet kérsz, és a napló ki is írja. '
                  : 'A kontextus modellenként a saját felső korlátjára van vágva — ha az egyik kevesebbet tud, csak az kap ' +
                    'alacsonyabb értéket, és a napló ki is írja. Összekötött paramétereknél mindkettő a közös minimumra ' +
                    'kerül, hogy tényleg azonosak legyenek. '}
                A GPU-ra töltött
                rétegek aránya nem érhető el a load API-n; teljes kontrollhoz:{' '}
                <span className="font-mono">lms load --gpu max</span>.
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {runButtons}
          <p className="text-xs text-muted">
            {requests} kérés — {selectedTests.length}
            {selectedTests.length < TEST_COUNT && `/${TEST_COUNT}`} teszt × {single ? 1 : 2} modell ×{' '}
            {Math.max(1, config.repeats)} futás, egymás után
            {config.exclusiveMode && managementSupported !== false
              ? ', modellenként a teljes GPU-val.'
              : '.'}
          </p>
          {blockers.length > 0 && (
            <p id="run-blockers" className="flex items-center gap-1.5 text-xs font-medium text-amber-300" data-testid="run-blockers">
              <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Az indításhoz {blockers.join(', ')}.
            </p>
          )}
        </div>
      </Step>

      {errorBox}
    </section>
  );
}
