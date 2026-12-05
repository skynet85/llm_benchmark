import type {
  BenchmarkTest,
  PrepEntry,
  RigInfo,
  RunConfig,
  RuntimeInfo,
  TestResult,
} from '../types';

/**
 * Run history, stored in IndexedDB.
 *
 * Three decisions shape this file.
 *
 * **IndexedDB, not localStorage.** A single run carries every answer and every
 * chain of thought — a reasoning model on nine tasks with three repeats runs to
 * megabytes. localStorage caps out around 5 MB for the whole origin and throws
 * when it fills, which would mean losing runs silently at exactly the point the
 * history became useful.
 *
 * **Metadata and payload in separate stores.** The list view needs a date, two
 * model names and a handful of numbers. Reading whole payloads to render a table
 * would mean deserialising tens of megabytes to show twenty rows.
 *
 * **Every run records a fingerprint of the suite it ran.** Tests get reworked —
 * this one has been reworked twice — and a score from an older suite is not
 * comparable with a newer one even for the same model. Storing the fingerprint
 * means the comparison view can say so instead of quietly subtracting two
 * numbers that mean different things.
 *
 * One limitation worth stating plainly, because it will surprise someone:
 * IndexedDB is scoped to the origin. Runs made in the Docker image
 * (`localhost:8080`) and runs made under `npm run dev` (`localhost:5173`) live in
 * two separate histories. The export/import buttons exist partly for that.
 */

const DB_NAME = 'lmstudio-benchmark';
const DB_VERSION = 1;
const META_STORE = 'runMeta';
const PAYLOAD_STORE = 'runPayload';

/* ----------------------------------------------------------------- types --- */

export interface ScoreSnapshot {
  earned: number;
  possible: number;
  pct: number;
}

/** Everything the history list and the trend chart need, and nothing more. */
export interface RunMeta {
  id: string;
  /** ISO timestamp of when the run finished. */
  finishedAt: string;
  modelA: string;
  modelB: string;
  /** Tests actually run, and how many the suite had at the time. */
  testCount: number;
  suiteSize: number;
  /** Titles of the tests left out, so a partial run is visible in the list. */
  skipped: string[];
  /** Keys of the tests run — absent on runs stored before it was recorded. */
  testKeys?: string[];
  repeats: number;
  /** Repeats 2, 3, … sent metamorphic variants. Absent on older runs: no. */
  metamorphic?: boolean;
  /** Run order when it was not the default A-then-B. */
  order?: 'BA' | 'ABBA';
  /** Both slots ran on identical parameters. */
  controlled: boolean;
  /** temperature 0 on both slots. */
  deterministic: boolean;
  scoreA: ScoreSnapshot;
  scoreB: ScoreSnapshot;
  tokensPerSecondA: number;
  tokensPerSecondB: number;
  medianDurationA: number;
  medianDurationB: number;
  completionTokensA: number;
  completionTokensB: number;
  wallSeconds: number;
  failuresA: number;
  failuresB: number;
  /** Fingerprint of the test suite this run used — see the note at the top. */
  suiteFingerprint: string;
  /** Optional label the user typed. */
  note?: string;
}

/** The full run: enough to rebuild the entire report from scratch. */
export interface RunPayload {
  id: string;
  config: RunConfig;
  rig: RigInfo | null;
  runtimeA?: RuntimeInfo;
  runtimeB?: RuntimeInfo;
  /** The prompts as they were at the time — the suite may have changed since. */
  tests: Array<{ id: number; key: string; title: string; prompt: string }>;
  results: TestResult[];
  prepLog: PrepEntry[];
}

export interface StoredRun {
  meta: RunMeta;
  payload: RunPayload;
}

/** The shape written by "export history" and accepted by "import history". */
export interface HistoryExport {
  format: 'lmstudio-benchmark-history';
  version: 1;
  exportedAt: string;
  runs: StoredRun[];
}

/* ----------------------------------------------------------- fingerprint --- */

/** FNV-1a, 32 bit. Short, stable, and good enough to spot "not the same suite". */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** How many variants the fingerprint covers — more than anyone repeats a test. */
const VARIANTS_FINGERPRINTED = 8;

/**
 * Identifies the test suite a run used.
 *
 * Covers the key, the prompt and the point total of every test: a reworded
 * prompt, a re-weighted criterion or a dropped test all change the fingerprint,
 * because all three change what a score means.
 *
 * A metamorphic run also asked the variants, so for it the variant prompts are
 * part of the suite too. An ordinary run's fingerprint does not depend on them:
 * adding a variant to a test does not make the old ordinary runs stale.
 */
export function suiteFingerprint(tests: BenchmarkTest[], metamorphic = false): string {
  const parts = tests.map((t) => {
    const base = `${t.key}:${t.validate?.('').maxScore ?? 0}:${fnv1a(t.prompt)}`;
    if (!metamorphic || !t.variant) return base;
    const variants = Array.from({ length: VARIANTS_FINGERPRINTED }, (_, i) => t.variant!(i + 1));
    return `${base}:${fnv1a(variants.join('\u0000'))}`;
  });
  return fnv1a(parts.join('|'));
}


/* ----------------------------------------------------------- meta build --- */

/**
 * Condenses a finished run into the row the history list shows.
 *
 * Kept here rather than in the app so the mapping is testable on its own: this
 * is the only place where "what the run was" turns into "what the list claims
 * about it", and a wrong field here is a wrong number in every later comparison.
 */
export function buildRunMeta(args: {
  id: string;
  finishedAt: Date;
  config: RunConfig;
  tests: BenchmarkTest[];
  suiteSize: number;
  skippedTitles: string[];
  controlled: boolean;
  scoreA: { earned: number; possible: number; pct: number };
  scoreB: { earned: number; possible: number; pct: number };
  summaryA: {
    model: string;
    avgTokensPerSecond: number;
    avgDurationSec: number;
    totalDurationSec: number;
    totalCompletionTokens: number;
    failures: number;
  };
  summaryB: {
    model: string;
    avgTokensPerSecond: number;
    avgDurationSec: number;
    totalDurationSec: number;
    totalCompletionTokens: number;
    failures: number;
  };
}): RunMeta {
  const { config, summaryA, summaryB } = args;
  return {
    id: args.id,
    finishedAt: args.finishedAt.toISOString(),
    modelA: summaryA.model,
    modelB: summaryB.model,
    testCount: args.tests.length,
    suiteSize: args.suiteSize,
    skipped: args.skippedTitles,
    testKeys: args.tests.map((t) => t.key),
    repeats: config.repeats,
    ...(config.metamorphic ? { metamorphic: true } : {}),
    ...(config.order === 'BA' || config.order === 'ABBA' ? { order: config.order } : {}),
    controlled: args.controlled,
    deterministic: config.A.temperature === 0 && config.B.temperature === 0,
    scoreA: { earned: args.scoreA.earned, possible: args.scoreA.possible, pct: args.scoreA.pct },
    scoreB: { earned: args.scoreB.earned, possible: args.scoreB.possible, pct: args.scoreB.pct },
    tokensPerSecondA: summaryA.avgTokensPerSecond,
    tokensPerSecondB: summaryB.avgTokensPerSecond,
    medianDurationA: summaryA.avgDurationSec,
    medianDurationB: summaryB.avgDurationSec,
    completionTokensA: summaryA.totalCompletionTokens,
    completionTokensB: summaryB.totalCompletionTokens,
    wallSeconds: summaryA.totalDurationSec + summaryB.totalDurationSec,
    failuresA: summaryA.failures,
    failuresB: summaryB.failures,
    suiteFingerprint: suiteFingerprint(args.tests, config.metamorphic === true),
  };
}

/* -------------------------------------------------------------- plumbing --- */

export function historySupported(): boolean {
  return typeof indexedDB !== 'undefined';
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!historySupported()) {
    return Promise.reject(new Error('Ez a böngésző nem támogatja az IndexedDB-t.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        const store = db.createObjectStore(META_STORE, { keyPath: 'id' });
        store.createIndex('finishedAt', 'finishedAt');
      }
      if (!db.objectStoreNames.contains(PAYLOAD_STORE)) {
        db.createObjectStore(PAYLOAD_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Az adatbázis nem nyitható meg.'));
    request.onblocked = () =>
      reject(new Error('Az adatbázis zárolva — zárd be a másik megnyitott lapot.'));
  });

  // A failed open must not be cached, or every later call fails too.
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function runTx<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(stores, mode);
        let outcome: T;
        tx.oncomplete = () => resolve(outcome);
        tx.onerror = () => reject(tx.error ?? new Error('Az adatbázis-művelet nem sikerült.'));
        tx.onabort = () => reject(tx.error ?? new Error('Az adatbázis-művelet megszakadt.'));
        Promise.resolve(work(tx)).then(
          (value) => {
            outcome = value;
          },
          (err) => {
            reject(err);
            try {
              tx.abort();
            } catch {
              /* already finished */
            }
          },
        );
      }),
  );
}

function wrap<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Az adatbázis kérése nem sikerült.'));
  });
}

/* ------------------------------------------------------------ operations --- */

export async function saveRun(run: StoredRun): Promise<void> {
  await runTx([META_STORE, PAYLOAD_STORE], 'readwrite', async (tx) => {
    await wrap(tx.objectStore(META_STORE).put(run.meta));
    await wrap(tx.objectStore(PAYLOAD_STORE).put(run.payload));
  });
}

/** Newest first — the order the list is always read in. */
export async function listRuns(): Promise<RunMeta[]> {
  const metas = await runTx([META_STORE], 'readonly', (tx) =>
    wrap(tx.objectStore(META_STORE).getAll() as IDBRequest<RunMeta[]>),
  );
  return metas.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}

export async function loadRun(id: string): Promise<RunPayload | undefined> {
  return runTx([PAYLOAD_STORE], 'readonly', (tx) =>
    wrap(tx.objectStore(PAYLOAD_STORE).get(id) as IDBRequest<RunPayload | undefined>),
  );
}

export async function deleteRun(id: string): Promise<void> {
  await runTx([META_STORE, PAYLOAD_STORE], 'readwrite', async (tx) => {
    await wrap(tx.objectStore(META_STORE).delete(id));
    await wrap(tx.objectStore(PAYLOAD_STORE).delete(id));
  });
}

export async function clearHistory(): Promise<void> {
  await runTx([META_STORE, PAYLOAD_STORE], 'readwrite', async (tx) => {
    await wrap(tx.objectStore(META_STORE).clear());
    await wrap(tx.objectStore(PAYLOAD_STORE).clear());
  });
}

export async function updateNote(id: string, note: string): Promise<void> {
  await runTx([META_STORE], 'readwrite', async (tx) => {
    const store = tx.objectStore(META_STORE);
    const meta = await wrap(store.get(id) as IDBRequest<RunMeta | undefined>);
    if (!meta) return;
    await wrap(store.put({ ...meta, note: note.trim() || undefined }));
  });
}

/* ------------------------------------------------------- export / import --- */

export async function exportHistory(): Promise<HistoryExport> {
  const metas = await listRuns();
  const runs: StoredRun[] = [];
  for (const meta of metas) {
    const payload = await loadRun(meta.id);
    if (payload) runs.push({ meta, payload });
  }
  return {
    format: 'lmstudio-benchmark-history',
    version: 1,
    exportedAt: new Date().toISOString(),
    runs,
  };
}

export interface ImportOutcome {
  added: number;
  skipped: number;
}

/**
 * Merges an exported history into this one.
 *
 * Existing ids are left alone rather than overwritten: an import is additive by
 * definition, and silently replacing a local run with an older copy of itself
 * would be the kind of data loss nobody notices until they need the run.
 */
export async function importHistory(data: unknown): Promise<ImportOutcome> {
  const parsed = data as Partial<HistoryExport>;
  if (parsed?.format !== 'lmstudio-benchmark-history' || !Array.isArray(parsed.runs)) {
    throw new Error('Ez a fájl nem egy exportált benchmark-történet.');
  }

  const existing = new Set((await listRuns()).map((m) => m.id));
  let added = 0;
  let skipped = 0;

  for (const run of parsed.runs) {
    if (!run?.meta?.id || !run.payload) {
      skipped += 1;
      continue;
    }
    if (existing.has(run.meta.id)) {
      skipped += 1;
      continue;
    }
    await saveRun(run);
    existing.add(run.meta.id);
    added += 1;
  }

  return { added, skipped };
}

/* ---------------------------------------------------------------- usage --- */

export interface StorageUsage {
  usedBytes?: number;
  quotaBytes?: number;
}

export async function storageUsage(): Promise<StorageUsage> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return { usedBytes: estimate?.usage, quotaBytes: estimate?.quota };
  } catch {
    return {};
  }
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '—';
  const units = ['B', 'kB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString('hu-HU', { maximumFractionDigits: value >= 100 ? 0 : 1 })} ${units[unit]}`;
}

/* ------------------------------------------------------------ comparison --- */

export interface MetricDelta {
  label: string;
  /** Value on the earlier run, then the later one. */
  from: number;
  to: number;
  /** Signed change, later minus earlier. */
  delta: number;
  deltaPct: number;
  higherIsBetter: boolean;
  unit: string;
  digits: number;
}

export interface RunComparison {
  earlier: RunMeta;
  later: RunMeta;
  /** True when both runs used the same test suite — otherwise nothing lines up. */
  sameSuite: boolean;
  /** True when both runs measured the same set of models, in whichever slots. */
  sameModels: boolean;
  /**
   * Each model measured in both runs, with the slot it held in each. The rows
   * below pair by model: when A and B swapped places between the runs, the old
   * slot-by-slot table compared two different models and called it a change.
   */
  pairs: Array<{ model: string; from: 'A' | 'B'; to: 'A' | 'B' }>;
  /** Models measured in only one of the two runs — nothing to compare them with. */
  unmatched: string[];
  metrics: MetricDelta[];
  /** Settings that differ between the two runs, as "label: from → to". */
  settingChanges: string[];
}

const pct = (from: number, to: number) => (from === 0 ? 0 : ((to - from) / from) * 100);

/**
 * What changed between two runs.
 *
 * Deliberately refuses to imply more than it knows: if the suites differ, or the
 * models differ, the flags say so and the caller shows a warning instead of a
 * verdict. Subtracting a score from one suite from a score from another produces
 * a number, not a fact.
 */
export function compareRuns(a: RunMeta, b: RunMeta): RunComparison {
  const [earlier, later] = a.finishedAt <= b.finishedAt ? [a, b] : [b, a];

  const metric = (
    label: string,
    from: number,
    to: number,
    higherIsBetter: boolean,
    unit: string,
    digits: number,
  ): MetricDelta => ({
    label,
    from,
    to,
    delta: to - from,
    deltaPct: pct(from, to),
    higherIsBetter,
    unit,
    digits,
  });

  const pairs = pairRunsByModel(earlier, later);
  const side = (m: RunMeta, slot: 'A' | 'B') =>
    slot === 'A'
      ? { q: m.scoreA.pct, tps: m.tokensPerSecondA, dur: m.medianDurationA, tok: m.completionTokensA }
      : { q: m.scoreB.pct, tps: m.tokensPerSecondB, dur: m.medianDurationB, tok: m.completionTokensB };
  const metrics: MetricDelta[] = pairs.flatMap(({ model, from, to }) => {
    const x = side(earlier, from);
    const y = side(later, to);
    return [
      metric(`${model} — minőség`, x.q, y.q, true, '%', 0),
      metric(`${model} — sebesség`, x.tps, y.tps, true, 't/mp', 1),
      metric(`${model} — válaszidő`, x.dur, y.dur, false, 'mp', 2),
      metric(`${model} — token`, x.tok, y.tok, false, 'db', 0),
    ];
  });
  const names = (m: RunMeta) => [m.modelA, m.modelB].filter(Boolean);
  const unmatched = [...new Set([...names(earlier), ...names(later)])].filter(
    (n) => !pairs.some((p) => p.model === n),
  );

  const settingChanges: string[] = [];
  const note = (label: string, from: unknown, to: unknown) => {
    if (String(from) !== String(to)) settingChanges.push(`${label}: ${from} → ${to}`);
  };
  note('A modell', earlier.modelA, later.modelA);
  note('B modell', earlier.modelB, later.modelB);
  note('Ismétlés', earlier.repeats, later.repeats);
  note('Metamorf ismétlés', earlier.metamorphic ? 'igen' : 'nem', later.metamorphic ? 'igen' : 'nem');
  note('Feladatszám', earlier.testCount, later.testCount);
  note('Sorrend', earlier.order ?? 'AB', later.order ?? 'AB');
  note('Determinisztikus', earlier.deterministic ? 'igen' : 'nem', later.deterministic ? 'igen' : 'nem');
  note('Kontrollált', earlier.controlled ? 'igen' : 'nem', later.controlled ? 'igen' : 'nem');

  return {
    earlier,
    later,
    sameSuite: earlier.suiteFingerprint === later.suiteFingerprint,
    sameModels: unmatched.length === 0,
    pairs,
    unmatched,
    metrics,
    settingChanges,
  };
}

/**
 * The models two runs have in common, with the slot each held in either run.
 * Same slot first when a model sits in both slots of a run (a repeatability
 * run of one model against itself).
 */
export function pairRunsByModel(
  earlier: RunMeta,
  later: RunMeta,
): Array<{ model: string; from: 'A' | 'B'; to: 'A' | 'B' }> {
  const modelOf = (m: RunMeta, slot: 'A' | 'B') => (slot === 'A' ? m.modelA : m.modelB);
  const out: Array<{ model: string; from: 'A' | 'B'; to: 'A' | 'B' }> = [];
  for (const to of ['A', 'B'] as const) {
    const model = modelOf(later, to);
    if (!model) continue;
    const other = to === 'A' ? 'B' : 'A';
    const from = modelOf(earlier, to) === model ? to : modelOf(earlier, other) === model ? other : null;
    if (from && !out.some((p) => p.from === from)) out.push({ model, from, to });
  }
  return out;
}

/* ----------------------------------------------------------------- trend --- */

export interface TrendPoint {
  /** ISO date, used as the x axis label. */
  finishedAt: string;
  label: string;
  qualityPct: number;
  tokensPerSecond: number;
  completionTokens: number;
  /** Which slot this model occupied in that run. */
  slot: 'A' | 'B';
  runId: string;
  suiteFingerprint: string;
}

/** Every model name that appears in the history, most-measured first. */
export function modelsInHistory(metas: RunMeta[]): string[] {
  const counts = new Map<string, number>();
  for (const m of metas) {
    for (const name of [m.modelA, m.modelB]) {
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/**
 * One model's numbers across the history, oldest first.
 *
 * A model can sit in either slot from run to run, so this reads whichever side
 * it happened to be on rather than assuming it is always A.
 */
export function trendFor(metas: RunMeta[], model: string): TrendPoint[] {
  const points: TrendPoint[] = [];

  for (const m of metas) {
    const slot: 'A' | 'B' | null =
      m.modelA === model ? 'A' : m.modelB === model ? 'B' : null;
    if (!slot) continue;
    points.push({
      finishedAt: m.finishedAt,
      label: new Date(m.finishedAt).toLocaleDateString('hu-HU', {
        month: 'short',
        day: 'numeric',
      }),
      qualityPct: slot === 'A' ? m.scoreA.pct : m.scoreB.pct,
      tokensPerSecond: slot === 'A' ? m.tokensPerSecondA : m.tokensPerSecondB,
      completionTokens: slot === 'A' ? m.completionTokensA : m.completionTokensB,
      slot,
      runId: m.id,
      suiteFingerprint: m.suiteFingerprint,
    });
  }

  return points.sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
}
