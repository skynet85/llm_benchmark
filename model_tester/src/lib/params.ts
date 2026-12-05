import type { LoadConfig, RunConfig, Slot, SlotConfig, SlotParamKey } from '../types';

/**
 * Slot parameters: reading them, keeping them in step, and — the part that
 * actually matters — being able to say precisely where the two sides differ.
 *
 * Once each slot can be configured on its own, "we compared A with B" stops
 * being a complete sentence. A comparison run on different token budgets or
 * different context lengths can still be worth doing, but it is a different
 * claim from a controlled one, and the report has to be able to tell them
 * apart without the reader taking anything on trust.
 */

export function slotOf(config: RunConfig, slot: Slot): SlotConfig {
  return slot === 'A' ? config.A : config.B;
}

export function withSlot(config: RunConfig, slot: Slot, patch: Partial<SlotConfig>): RunConfig {
  const next: SlotConfig = { ...slotOf(config, slot), ...patch };
  const updated: RunConfig = { ...config, [slot]: next } as RunConfig;

  // While linked, editing either side edits both. Mirroring only on save would
  // let the form show two different numbers that the run then ignores.
  if (config.linkedParams) {
    const other: Slot = slot === 'A' ? 'B' : 'A';
    updated[other] = { ...mirrorParams(next), model: slotOf(config, other).model };
  }
  return updated;
}

export function withLoadConfig(
  config: RunConfig,
  slot: Slot,
  patch: Partial<LoadConfig>,
): RunConfig {
  return withSlot(config, slot, { loadConfig: { ...slotOf(config, slot).loadConfig, ...patch } });
}

/** Everything except the model name — what "linked" actually copies. */
export function mirrorParams(source: SlotConfig): Omit<SlotConfig, 'model'> {
  return {
    temperature: source.temperature,
    topP: source.topP,
    seed: source.seed,
    maxTokens: source.maxTokens,
    loadConfig: { ...source.loadConfig },
  };
}

/** Copies A's parameters onto B (or the reverse), leaving both model names alone. */
export function copyParams(config: RunConfig, from: Slot): RunConfig {
  const to: Slot = from === 'A' ? 'B' : 'A';
  return {
    ...config,
    [to]: { ...mirrorParams(slotOf(config, from)), model: slotOf(config, to).model },
  } as RunConfig;
}

/* --------------------------------------------------------------- diffing --- */

export interface ParamDifference {
  key: SlotParamKey;
  label: string;
  a: string;
  b: string;
}

const seedText = (seed: number | null) => (seed === null ? 'véletlen' : String(seed));
const onOff = (on: boolean) => (on ? 'be' : 'ki');

/**
 * Every setting that is not the same on both sides.
 *
 * Deliberately exhaustive rather than clever: a difference that is not listed
 * here is a difference the reader will never learn about, and the whole reason
 * for allowing independent slots is that the report stays honest when they are
 * used.
 */
export function paramDifferences(a: SlotConfig, b: SlotConfig): ParamDifference[] {
  const rows: Array<{ key: SlotParamKey; label: string; a: string; b: string; same: boolean }> = [
    {
      key: 'temperature',
      label: 'Hőmérséklet',
      a: String(a.temperature),
      b: String(b.temperature),
      same: a.temperature === b.temperature,
    },
    { key: 'topP', label: 'top_p', a: String(a.topP), b: String(b.topP), same: a.topP === b.topP },
    { key: 'seed', label: 'Seed', a: seedText(a.seed), b: seedText(b.seed), same: a.seed === b.seed },
    {
      key: 'maxTokens',
      label: 'Max token',
      a: String(a.maxTokens),
      b: String(b.maxTokens),
      same: a.maxTokens === b.maxTokens,
    },
    {
      key: 'contextLength',
      label: 'Kontextus',
      a: String(a.loadConfig.contextLength),
      b: String(b.loadConfig.contextLength),
      same: a.loadConfig.contextLength === b.loadConfig.contextLength,
    },
    {
      key: 'evalBatchSize',
      label: 'Eval batch',
      a: String(a.loadConfig.evalBatchSize),
      b: String(b.loadConfig.evalBatchSize),
      same: a.loadConfig.evalBatchSize === b.loadConfig.evalBatchSize,
    },
    {
      key: 'flashAttention',
      label: 'Flash attention',
      a: onOff(a.loadConfig.flashAttention),
      b: onOff(b.loadConfig.flashAttention),
      same: a.loadConfig.flashAttention === b.loadConfig.flashAttention,
    },
    {
      key: 'offloadKvCacheToGpu',
      label: 'KV gyorsítótár',
      a: a.loadConfig.offloadKvCacheToGpu ? 'GPU' : 'RAM',
      b: b.loadConfig.offloadKvCacheToGpu ? 'GPU' : 'RAM',
      same: a.loadConfig.offloadKvCacheToGpu === b.loadConfig.offloadKvCacheToGpu,
    },
  ];

  return rows.filter((r) => !r.same).map(({ same: _same, ...rest }) => rest);
}

/** True when both slots would run under exactly the same conditions. */
export function parametersIdentical(config: RunConfig): boolean {
  return paramDifferences(config.A, config.B).length === 0;
}

/** The same model on both sides is almost always a mistake worth naming. */
export function sameModelBothSlots(config: RunConfig): boolean {
  const a = config.A.model.trim().toLowerCase();
  const b = config.B.model.trim().toLowerCase();
  return a !== '' && a === b;
}
