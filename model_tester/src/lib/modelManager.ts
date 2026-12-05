import { LmStudioError, normaliseBaseUrl } from './lmStudioClient';
import type { AppliedConfig, LoadConfig } from '../types';

/**
 * Model lifecycle management via LM Studio's *native* REST API (v1).
 *
 *   GET  /api/v1/models          -> every model, each with its loaded_instances
 *   POST /api/v1/models/load     -> { model } -> { instance_id, load_time_seconds }
 *   POST /api/v1/models/unload   -> { instance_id }
 *
 * These live under /api/v1, which is a *different* path from the
 * OpenAI-compatible /v1 used for chat completions. Requires LM Studio 0.4.0 or
 * newer; on older builds the endpoints 404 and every function here degrades to
 * "unsupported" instead of breaking the benchmark run.
 */

/* ---------------------------------------------------------------- types --- */

export interface LoadedInstance {
  instanceId: string;
  modelKey: string;
  displayName: string;
  contextLength?: number;
}

export interface LoadedSnapshot {
  /** False when this LM Studio build has no /api/v1 (pre-0.4.0). */
  supported: boolean;
  instances: LoadedInstance[];
  /** Every known model key, used to resolve the name typed in the config panel. */
  keys: string[];
  /** key -> max_context_length, needed to pick a context both models can take. */
  maxContext: Record<string, number>;
  note?: string;
}

export interface ExclusiveOutcome {
  supported: boolean;
  /** Instance ids we unloaded to free VRAM. */
  unloaded: string[];
  /** Set when we had to load the target model ourselves. */
  loadedInstanceId?: string;
  loadTimeSeconds?: number;
  /** True when the target was already in memory and we left it alone. */
  alreadyLoaded: boolean;
  note?: string;
  /** Echoed back by LM Studio: the settings the instance actually runs with. */
  appliedConfig?: AppliedConfig;
}

interface V1ModelsResponse {
  models?: Array<{
    key?: string;
    display_name?: string;
    type?: string;
    max_context_length?: number;
    loaded_instances?: Array<{ id?: string; config?: { context_length?: number } }>;
  }>;
}

/* ------------------------------------------------------------- plumbing --- */

/**
 * The native API is rooted next to the OpenAI-compatible one:
 *   http://localhost:1234/v1  ->  http://localhost:1234
 *   /lmstudio/v1              ->  /lmstudio
 */
export function apiRootFromBaseUrl(baseUrl: string): string {
  return normaliseBaseUrl(baseUrl).replace(/\/(?:api\/)?v\d+$/, '');
}

function headers(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey || 'lm-studio'}`,
  };
}

async function callApi<T>(
  root: string,
  path: string,
  apiKey: string,
  init: RequestInit,
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  let res: Response;
  try {
    res = await fetch(`${root}${path}`, { ...init, headers: headers(apiKey) });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new LmStudioError(
      `Nem sikerült elérni: ${path} (${err instanceof Error ? err.message : String(err)}).`,
      'network',
    );
  }

  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 300);
    } catch {
      /* nothing readable in the body */
    }
    return { ok: false, status: res.status, message: detail || `${res.status} ${res.statusText}` };
  }

  return { ok: true, data: (await res.json()) as T };
}

/* ------------------------------------------------------------ operations -- */

/** Everything currently sitting in memory. */
export async function getLoadedSnapshot(
  baseUrl: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<LoadedSnapshot> {
  const root = apiRootFromBaseUrl(baseUrl);
  const res = await callApi<V1ModelsResponse>(root, '/api/v1/models', apiKey, {
    method: 'GET',
    signal,
  });

  if (!res.ok) {
    if (res.status === 404 || res.status === 501) {
      return {
        supported: false,
        instances: [],
        keys: [],
        maxContext: {},
        note: 'Ebben az LM Studio verzióban nincs /api/v1 modell-API — az automatikus be- és kitöltéshez 0.4.0 vagy újabb kell.',
      };
    }
    return { supported: false, instances: [], keys: [], maxContext: {}, note: res.message };
  }

  const models = res.data.models ?? [];
  const instances: LoadedInstance[] = [];
  const maxContext: Record<string, number> = {};

  for (const m of models) {
    if (m.key && typeof m.max_context_length === 'number') {
      maxContext[m.key] = m.max_context_length;
    }
    for (const inst of m.loaded_instances ?? []) {
      if (!inst.id) continue;
      instances.push({
        instanceId: inst.id,
        modelKey: m.key ?? inst.id,
        displayName: m.display_name ?? m.key ?? inst.id,
        contextLength: inst.config?.context_length,
      });
    }
  }

  return {
    supported: true,
    instances,
    maxContext,
    keys: models.map((m) => m.key).filter((k): k is string => Boolean(k)),
  };
}

export async function unloadInstance(
  baseUrl: string,
  apiKey: string,
  instanceId: string,
  signal?: AbortSignal,
): Promise<void> {
  const root = apiRootFromBaseUrl(baseUrl);
  const res = await callApi<{ instance_id?: string }>(root, '/api/v1/models/unload', apiKey, {
    method: 'POST',
    body: JSON.stringify({ instance_id: instanceId }),
    signal,
  });
  if (!res.ok) throw new LmStudioError(`A(z) „${instanceId}” kidobása nem sikerült: ${res.message}`, 'http', res.status);
}

/**
 * Loads a model, optionally with an explicit configuration.
 *
 * `echo_load_config` is always requested: without it we would be *hoping* both
 * models got the same settings. With it, LM Studio tells us what it actually
 * applied — including values it clamped or filled in itself.
 */
export async function loadModel(
  baseUrl: string,
  apiKey: string,
  modelKey: string,
  loadConfig?: LoadConfig,
  signal?: AbortSignal,
): Promise<{ instanceId: string; loadTimeSeconds: number; appliedConfig?: AppliedConfig }> {
  const root = apiRootFromBaseUrl(baseUrl);

  const body: Record<string, unknown> = { model: modelKey, echo_load_config: true };
  if (loadConfig) {
    body.context_length = loadConfig.contextLength;
    body.eval_batch_size = loadConfig.evalBatchSize;
    body.flash_attention = loadConfig.flashAttention;
    body.offload_kv_cache_to_gpu = loadConfig.offloadKvCacheToGpu;
  }

  const res = await callApi<{
    instance_id?: string;
    load_time_seconds?: number;
    load_config?: AppliedConfig;
  }>(root, '/api/v1/models/load', apiKey, {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) throw new LmStudioError(`A(z) „${modelKey}” betöltése nem sikerült: ${res.message}`, 'http', res.status);
  return {
    instanceId: res.data.instance_id ?? modelKey,
    loadTimeSeconds: res.data.load_time_seconds ?? 0,
    appliedConfig: res.data.load_config,
  };
}

/**
 * The largest context both models can actually be loaded with.
 *
 * Asking for 32k when one of them tops out at 4k does not give you identical
 * settings — it gives you a failure or a silent per-model clamp, which is worse
 * because it looks fine. So we take the lower ceiling and tell the user.
 */
export function contextCeiling(
  snapshot: LoadedSnapshot,
  models: string[],
): { ceiling: number | null; unresolved: string[] } {
  const limits: number[] = [];
  const unresolved: string[] = [];

  for (const m of models) {
    const limit = modelContextLimit(snapshot, m);
    if (limit !== null) limits.push(limit);
    else unresolved.push(m);
  }

  return { ceiling: limits.length ? Math.min(...limits) : null, unresolved };
}

/**
 * The largest context *this one* model can be loaded with, or null when LM
 * Studio did not report a limit for it.
 *
 * With the two slots configured independently there is no longer a single
 * shared ceiling to compute: each model is clamped to its own maximum, and a
 * 4k model no longer silently drags a 128k one down with it.
 */
export function modelContextLimit(snapshot: LoadedSnapshot, model: string): number | null {
  const key = resolveKey(model, snapshot.keys);
  const limit = key ? snapshot.maxContext[key] : undefined;
  return typeof limit === 'number' && limit > 0 ? limit : null;
}

/** Frees all VRAM by unloading every loaded instance. Returns what it unloaded. */
export async function unloadAll(
  baseUrl: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<{ supported: boolean; unloaded: string[]; note?: string }> {
  const snapshot = await getLoadedSnapshot(baseUrl, apiKey, signal);
  if (!snapshot.supported) return { supported: false, unloaded: [], note: snapshot.note };

  const unloaded: string[] = [];
  for (const inst of snapshot.instances) {
    await unloadInstance(baseUrl, apiKey, inst.instanceId, signal);
    unloaded.push(inst.instanceId);
  }
  return { supported: true, unloaded };
}

/**
 * Matches the model name typed in the config panel against what LM Studio
 * reports. Exact match first, then case-insensitive, then the `key@quant`
 * variant form — so "qwen3-8b" still matches "qwen3-8b@q4_k_m".
 */
function resolveKey(target: string, candidates: string[]): string | undefined {
  const t = target.trim();
  if (!t) return undefined;
  const exact = candidates.find((c) => c === t);
  if (exact) return exact;
  const lower = t.toLowerCase();
  const ci = candidates.find((c) => c.toLowerCase() === lower);
  if (ci) return ci;
  return candidates.find(
    (c) => c.toLowerCase().startsWith(`${lower}@`) || lower.startsWith(`${c.toLowerCase()}@`),
  );
}

/**
 * Leaves exactly one model in memory: the one about to be benchmarked.
 *
 * Every other instance is unloaded first, so the model under test gets the
 * whole GPU. Without this, whatever else happens to be loaded steals VRAM and
 * pushes layers onto the CPU — which is the single biggest way to get
 * meaningless, unrepeatable benchmark numbers.
 */
export async function makeExclusive(
  baseUrl: string,
  apiKey: string,
  targetModel: string,
  options: { autoLoad: boolean; loadConfig?: LoadConfig; forceReload?: boolean } = {
    autoLoad: true,
  },
  signal?: AbortSignal,
): Promise<ExclusiveOutcome> {
  const snapshot = await getLoadedSnapshot(baseUrl, apiKey, signal);
  if (!snapshot.supported) {
    return { supported: false, unloaded: [], alreadyLoaded: false, note: snapshot.note };
  }

  const target = targetModel.trim();
  const resolved =
    resolveKey(target, snapshot.keys) ??
    resolveKey(
      target,
      snapshot.instances.map((i) => i.instanceId),
    );

  // Unknown model name: unloading now could evict the very model under test,
  // so do nothing and say why.
  if (!resolved) {
    return {
      supported: true,
      unloaded: [],
      alreadyLoaded: false,
      note: `A(z) „${target}” nincs az LM Studio által ismert modellek között — semmit nem dobtam ki. Ellenőrizd a modell nevét.`,
    };
  }

  const isTarget = (inst: LoadedInstance) =>
    inst.modelKey === resolved || inst.instanceId === resolved || inst.instanceId === target;

  // A model that is already resident is running with whatever settings it was
  // loaded with — possibly from the GUI, possibly from a previous run. If the
  // caller wants both models on identical parameters, that instance has to go
  // too and come back with our config.
  const forceReload = Boolean(options.forceReload && options.autoLoad);

  const unloaded: string[] = [];
  for (const inst of snapshot.instances) {
    if (!forceReload && isTarget(inst)) continue;
    if (signal?.aborted) break;
    await unloadInstance(baseUrl, apiKey, inst.instanceId, signal);
    unloaded.push(inst.instanceId);
  }

  const already = !forceReload && snapshot.instances.some(isTarget);
  if (already || !options.autoLoad) {
    return { supported: true, unloaded, alreadyLoaded: already };
  }

  // Load it explicitly rather than letting the first request JIT-load it —
  // that way the cold-start cost lands here instead of inside test 1's timing.
  const loaded = await loadModel(baseUrl, apiKey, resolved, options.loadConfig, signal);
  return {
    supported: true,
    unloaded,
    alreadyLoaded: false,
    loadedInstanceId: loaded.instanceId,
    loadTimeSeconds: loaded.loadTimeSeconds,
    appliedConfig: loaded.appliedConfig,
  };
}

/** Keys of an applied config that differ between the two models. */
export function configDifferences(a?: AppliedConfig, b?: AppliedConfig): string[] {
  if (!a || !b) return [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof AppliedConfig>;
  const diff: string[] = [];
  for (const k of keys) {
    if (a[k] !== b[k]) diff.push(`${k}: ${String(a[k] ?? '—')} vs ${String(b[k] ?? '—')}`);
  }
  return diff;
}
