/**
 * Tests for the run history: storage, fingerprinting, comparison and trends.
 *
 *     npm test
 *
 * IndexedDB is provided by `fake-indexeddb`, which is a real implementation of
 * the spec rather than a stub — so a transaction that would deadlock or a key
 * path that does not match fails here the same way it would in a browser.
 */

import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';

import {
  buildRunMeta,
  clearHistory,
  compareRuns,
  deleteRun,
  exportHistory,
  formatBytes,
  importHistory,
  listRuns,
  loadRun,
  modelsInHistory,
  saveRun,
  suiteFingerprint,
  trendFor,
  updateNote,
  type RunMeta,
  type RunPayload,
  type StoredRun,
} from './src/lib/history.js';
import { BENCHMARK_TESTS, ALL_TEST_KEYS } from './src/benchmarks.js';
import type { BenchmarkTest, RunConfig, SlotConfig } from './src/types.js';

/* ----------------------------------------------------------- fixtures ---- */

const slot = (over: Partial<SlotConfig> = {}): SlotConfig => ({
  model: 'model-x',
  temperature: 0,
  topP: 1,
  seed: 42,
  maxTokens: 4096,
  loadConfig: {
    contextLength: 8192,
    evalBatchSize: 512,
    flashAttention: true,
    offloadKvCacheToGpu: true,
  },
  ...over,
});

const cfg = (over: Partial<RunConfig> = {}): RunConfig => ({
  baseUrl: 'http://localhost:1234/v1',
  apiKey: '',
  A: slot({ model: 'alpha' }),
  B: slot({ model: 'beta' }),
  linkedParams: true,
  exclusiveMode: true,
  unloadAfterRun: false,
  enforceLoadConfig: true,
  repeats: 3,
  useServerStats: true,
  enabledTests: ALL_TEST_KEYS,
  ...over,
});

const summary = (over: Record<string, number | string> = {}) => ({
  model: 'alpha',
  avgTokensPerSecond: 70,
  avgDurationSec: 5,
  totalDurationSec: 300,
  totalCompletionTokens: 15000,
  failures: 0,
  ...over,
}) as Parameters<typeof buildRunMeta>[0]['summaryA'];

function makeMeta(over: Partial<Parameters<typeof buildRunMeta>[0]> = {}): RunMeta {
  return buildRunMeta({
    id: `run-${Math.random().toString(36).slice(2, 8)}`,
    finishedAt: new Date('2026-08-01T10:00:00Z'),
    config: cfg(),
    tests: BENCHMARK_TESTS,
    suiteSize: BENCHMARK_TESTS.length,
    skippedTitles: [],
    controlled: true,
    scoreA: { earned: 40, possible: 44, pct: 90.9 },
    scoreB: { earned: 36, possible: 44, pct: 81.8 },
    summaryA: summary({ model: 'alpha' }),
    summaryB: summary({ model: 'beta', avgTokensPerSecond: 65, totalCompletionTokens: 30000 }),
    ...over,
  });
}

function makePayload(id: string): RunPayload {
  return {
    id,
    config: cfg(),
    rig: null,
    tests: BENCHMARK_TESTS.map(({ id: testId, key, title, prompt }) => ({
      id: testId,
      key,
      title,
      prompt,
    })),
    results: [
      {
        testId: 1,
        slot: 'A',
        model: 'alpha',
        runIndex: 0,
        success: true,
        content: '[]',
        durationMs: 1200,
        promptTokens: 70,
        completionTokens: 30,
        totalTokens: 100,
        tokensPerSecond: 25,
        estimated: false,
        startedAt: Date.now(),
      },
    ],
    prepLog: [],
  };
}

const stored = (over: Partial<Parameters<typeof buildRunMeta>[0]> = {}): StoredRun => {
  const meta = makeMeta(over);
  return { meta, payload: makePayload(meta.id) };
};

/* -------------------------------------------------------------- runner --- */

let failures = 0;
const run = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
};

/* ------------------------------------------------------------- storage --- */

console.log('\ntárolás');

await run('egy futás oda-vissza megjárja a tárolót', async () => {
  await clearHistory();
  const item = stored();
  await saveRun(item);

  const metas = await listRuns();
  assert.equal(metas.length, 1);
  assert.equal(metas[0].modelA, 'alpha');
  assert.equal(metas[0].modelB, 'beta');

  const payload = await loadRun(item.meta.id);
  assert.ok(payload, 'a teljes futásnak elérhetőnek kell lennie');
  assert.equal(payload!.results.length, 1);
  assert.equal(payload!.results[0].content, '[]');
});

await run('a lista a legfrissebbel kezd', async () => {
  await clearHistory();
  await saveRun(stored({ finishedAt: new Date('2026-08-01T10:00:00Z') }));
  await saveRun(stored({ finishedAt: new Date('2026-08-03T10:00:00Z') }));
  await saveRun(stored({ finishedAt: new Date('2026-08-02T10:00:00Z') }));

  const metas = await listRuns();
  assert.deepEqual(
    metas.map((m) => m.finishedAt.slice(0, 10)),
    ['2026-08-03', '2026-08-02', '2026-08-01'],
  );
});

await run('a törlés mindkét tárolóból kiveszi a futást', async () => {
  await clearHistory();
  const item = stored();
  await saveRun(item);
  await deleteRun(item.meta.id);

  assert.equal((await listRuns()).length, 0);
  assert.equal(await loadRun(item.meta.id), undefined, 'a payload sem maradhat ott árván');
});

await run('a megjegyzés menthető és üresre is állítható', async () => {
  await clearHistory();
  const item = stored();
  await saveRun(item);

  await updateNote(item.meta.id, '  Q4_K_M újramérés  ');
  assert.equal((await listRuns())[0].note, 'Q4_K_M újramérés', 'a szóközöket le kell vágni');

  await updateNote(item.meta.id, '   ');
  assert.equal((await listRuns())[0].note, undefined, 'az üres megjegyzés törlődjön');
});

await run('a metaadat a fontos jelzéseket viszi magával', async () => {
  const meta = makeMeta({
    config: cfg({ A: slot({ model: 'alpha', temperature: 0.7 }) }),
    controlled: false,
    skippedTitles: ['Hosszú kontextus'],
    tests: BENCHMARK_TESTS.slice(0, 4),
  });
  assert.equal(meta.deterministic, false, 'temp > 0 esetén nem determinisztikus');
  assert.equal(meta.controlled, false);
  assert.deepEqual(meta.skipped, ['Hosszú kontextus']);
  assert.equal(meta.testCount, 4);
  assert.equal(meta.suiteSize, BENCHMARK_TESTS.length);
});

/* --------------------------------------------------------- fingerprint --- */

console.log('\nfeladatkészlet-ujjlenyomat');

await run('ugyanaz a készlet ugyanazt az ujjlenyomatot adja', () => {
  assert.equal(suiteFingerprint(BENCHMARK_TESTS), suiteFingerprint([...BENCHMARK_TESTS]));
});

await run('egy megváltozott prompt más ujjlenyomatot ad', () => {
  const tweaked: BenchmarkTest[] = BENCHMARK_TESTS.map((t, i) =>
    i === 0 ? { ...t, prompt: `${t.prompt} ` } : t,
  );
  assert.notEqual(suiteFingerprint(BENCHMARK_TESTS), suiteFingerprint(tweaked));
});

await run('egy elhagyott teszt más ujjlenyomatot ad', () => {
  assert.notEqual(suiteFingerprint(BENCHMARK_TESTS), suiteFingerprint(BENCHMARK_TESTS.slice(1)));
});

await run('átsúlyozott teszt is más ujjlenyomat', () => {
  // The prompt is untouched; only the points change. A score out of 44 is not
  // comparable with a score out of 40 even on identical questions.
  const reweighted: BenchmarkTest[] = BENCHMARK_TESTS.map((t, i) =>
    i === 0 ? { ...t, validate: () => ({ label: 'x', ok: true, score: 0, maxScore: 99 }) } : t,
  );
  assert.notEqual(suiteFingerprint(BENCHMARK_TESTS), suiteFingerprint(reweighted));
});

/* ------------------------------------------------------ export / import --- */

console.log('\nexport és import');

await run('az export mindent visz, az import nem duplikál', async () => {
  await clearHistory();
  await saveRun(stored({ finishedAt: new Date('2026-08-01T10:00:00Z') }));
  await saveRun(stored({ finishedAt: new Date('2026-08-02T10:00:00Z') }));

  const dump = await exportHistory();
  assert.equal(dump.runs.length, 2);
  assert.ok(dump.runs[0].payload, 'az export a teljes futásokat tartalmazza');

  const again = await importHistory(dump);
  assert.deepEqual(again, { added: 0, skipped: 2 }, 'a meglévő futásokat nem írja felül');
  assert.equal((await listRuns()).length, 2);
});

await run('másik gépről érkező futások hozzáadódnak', async () => {
  await clearHistory();
  const mine = stored({ finishedAt: new Date('2026-08-01T10:00:00Z') });
  await saveRun(mine);

  const theirs = stored({ finishedAt: new Date('2026-07-20T10:00:00Z') });
  const outcome = await importHistory({
    format: 'lmstudio-benchmark-history',
    version: 1,
    exportedAt: new Date().toISOString(),
    runs: [mine, theirs],
  });

  assert.deepEqual(outcome, { added: 1, skipped: 1 });
  assert.equal((await listRuns()).length, 2);
});

await run('idegen fájlt nem fogad el', async () => {
  await assert.rejects(() => importHistory({ hello: 'world' }), /nem egy exportált/);
  await assert.rejects(() => importHistory(null), /nem egy exportált/);
});

await run('hiányos bejegyzést kihagy, nem borul el', async () => {
  await clearHistory();
  const outcome = await importHistory({
    format: 'lmstudio-benchmark-history',
    version: 1,
    exportedAt: new Date().toISOString(),
    runs: [{ meta: { id: '' }, payload: null }, stored()],
  });
  assert.equal(outcome.added, 1);
  assert.equal(outcome.skipped, 1);
});

/* --------------------------------------------------------- comparison --- */

console.log('\nösszevetés');

await run('a régebbi futás kerül balra, a sorrendtől függetlenül', () => {
  const older = makeMeta({ finishedAt: new Date('2026-08-01T10:00:00Z') });
  const newer = makeMeta({ finishedAt: new Date('2026-08-05T10:00:00Z') });

  for (const [a, b] of [
    [older, newer],
    [newer, older],
  ]) {
    const cmp = compareRuns(a, b);
    assert.equal(cmp.earlier.finishedAt, older.finishedAt);
    assert.equal(cmp.later.finishedAt, newer.finishedAt);
  }
});

await run('eltérő feladatkészletet jelez, nem hallgat róla', () => {
  const a = makeMeta({ finishedAt: new Date('2026-08-01T10:00:00Z') });
  const b = makeMeta({
    finishedAt: new Date('2026-08-05T10:00:00Z'),
    tests: BENCHMARK_TESTS.slice(0, 5),
  });
  const cmp = compareRuns(a, b);
  assert.equal(cmp.sameSuite, false, 'a különböző készletnek látszania kell');
  assert.ok(cmp.settingChanges.some((c) => c.startsWith('Feladatszám')));
});

await run('eltérő modelleket is jelez', () => {
  const a = makeMeta({ finishedAt: new Date('2026-08-01T10:00:00Z') });
  const b = makeMeta({
    finishedAt: new Date('2026-08-05T10:00:00Z'),
    summaryA: summary({ model: 'gamma' }),
  });
  const cmp = compareRuns(a, b);
  assert.equal(cmp.sameModels, false);
  assert.ok(cmp.settingChanges.some((c) => c.includes('alpha → gamma')));
});

await run('a különbség előjele és iránya helyes', () => {
  const a = makeMeta({
    finishedAt: new Date('2026-08-01T10:00:00Z'),
    summaryA: summary({ model: 'alpha', totalCompletionTokens: 20000 }),
  });
  const b = makeMeta({
    finishedAt: new Date('2026-08-05T10:00:00Z'),
    summaryA: summary({ model: 'alpha', totalCompletionTokens: 10000 }),
  });
  const tokens = compareRuns(a, b).metrics.find((m) => m.label === 'alpha — token')!;
  assert.equal(tokens.from, 20000);
  assert.equal(tokens.to, 10000);
  assert.equal(tokens.delta, -10000);
  assert.equal(tokens.deltaPct, -50);
  assert.equal(tokens.higherIsBetter, false, 'kevesebb token a jobb');
});

await run('felcserélt slotoknál modell szerint párosít, nem slot szerint', () => {
  const a = makeMeta({
    finishedAt: new Date('2026-08-01T10:00:00Z'),
    summaryA: summary({ model: 'alpha', totalCompletionTokens: 20000 }),
    summaryB: summary({ model: 'beta', totalCompletionTokens: 30000 }),
  });
  const b = makeMeta({
    finishedAt: new Date('2026-08-05T10:00:00Z'),
    summaryA: summary({ model: 'beta', totalCompletionTokens: 30000 }),
    summaryB: summary({ model: 'alpha', totalCompletionTokens: 20000 }),
  });
  const cmp = compareRuns(a, b);
  assert.equal(cmp.sameModels, true, 'ugyanaz a két modell, csak helyet cseréltek');
  assert.deepEqual(
    cmp.pairs.map((p) => `${p.model}:${p.from}→${p.to}`),
    ['beta:B→A', 'alpha:A→B'],
  );
  // The old slot-wise table read this as a 50% token change for „A”.
  for (const m of cmp.metrics.filter((x) => x.label.endsWith('token'))) assert.equal(m.delta, 0, m.label);
});

await run('egymodelles futás: csak a közös modell kerül az összevetésbe', () => {
  const a = makeMeta({ finishedAt: new Date('2026-08-01T10:00:00Z') });
  const b = makeMeta({
    finishedAt: new Date('2026-08-05T10:00:00Z'),
    summaryB: summary({ model: '' }),
  });
  const cmp = compareRuns(a, b);
  assert.deepEqual(cmp.pairs.map((p) => p.model), ['alpha']);
  assert.deepEqual(cmp.unmatched, ['beta']);
  assert.equal(cmp.sameModels, false);
});

await run('azonos futásoknál nincs beállítás-eltérés', () => {
  const a = makeMeta({ finishedAt: new Date('2026-08-01T10:00:00Z') });
  const b = makeMeta({ finishedAt: new Date('2026-08-05T10:00:00Z') });
  assert.deepEqual(compareRuns(a, b).settingChanges, []);
  assert.equal(compareRuns(a, b).sameSuite, true);
});

/* -------------------------------------------------------------- trend --- */

console.log('\ntrend');

await run('a modellt bármelyik slotban megtalálja', () => {
  const metas = [
    makeMeta({
      finishedAt: new Date('2026-08-01T10:00:00Z'),
      summaryA: summary({ model: 'alpha', avgTokensPerSecond: 70 }),
      summaryB: summary({ model: 'beta' }),
      scoreA: { earned: 40, possible: 44, pct: 90 },
    }),
    // Same model, now in slot B.
    makeMeta({
      finishedAt: new Date('2026-08-05T10:00:00Z'),
      summaryA: summary({ model: 'gamma' }),
      summaryB: summary({ model: 'alpha', avgTokensPerSecond: 80 }),
      scoreB: { earned: 42, possible: 44, pct: 95 },
    }),
  ];

  const points = trendFor(metas, 'alpha');
  assert.equal(points.length, 2);
  assert.deepEqual(
    points.map((p) => p.slot),
    ['A', 'B'],
  );
  assert.deepEqual(
    points.map((p) => p.qualityPct),
    [90, 95],
  );
  assert.deepEqual(
    points.map((p) => p.tokensPerSecond),
    [70, 80],
  );
});

await run('a trend időrendben, a legrégebbivel kezd', () => {
  const metas = [
    makeMeta({ finishedAt: new Date('2026-08-05T10:00:00Z') }),
    makeMeta({ finishedAt: new Date('2026-08-01T10:00:00Z') }),
  ];
  const points = trendFor(metas, 'alpha');
  assert.ok(points[0].finishedAt < points[1].finishedAt);
});

await run('ismeretlen modellre üres a trend', () => {
  assert.deepEqual(trendFor([makeMeta()], 'nincs-ilyen'), []);
});

await run('a modellek a mérések száma szerint sorolódnak', () => {
  const metas = [
    makeMeta({ summaryA: summary({ model: 'alpha' }), summaryB: summary({ model: 'beta' }) }),
    makeMeta({ summaryA: summary({ model: 'alpha' }), summaryB: summary({ model: 'gamma' }) }),
  ];
  assert.equal(modelsInHistory(metas)[0], 'alpha', 'a legtöbbet mért modell az első');
  assert.equal(modelsInHistory(metas).length, 3);
});

/* ------------------------------------------------------------- egyebek --- */

console.log('\nsegédfüggvények');

await run('a méret olvashatóan formázódik', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1,5 kB');
  assert.equal(formatBytes(undefined), '—');
  assert.match(formatBytes(5 * 1024 * 1024), /MB$/);
});

console.log('\ntételelemzés — melyik szempont mér valamit');

{
  const { itemAnalysis } = await import('./src/lib/itemAnalysis.js');
  const arithmetic = BENCHMARK_TESTS.find((t) => t.key === 'arithmetic')!;
  const coverage = BENCHMARK_TESTS.find((t) => t.key === 'qa-coverage')!;

  /** One stored run: both slots answer the arithmetic test; A also the coverage test. */
  const payload = (id: string, over: { aArith?: string; bArith?: string; staleCoverage?: boolean; shiftIds?: boolean } = {}): RunPayload => {
    const base = makePayload(id);
    const shift = over.shiftIds ? 100 : 0;
    const tests = base.tests.map((t) => ({
      ...t,
      id: t.id + shift,
      prompt: over.staleCoverage && t.key === 'qa-coverage' ? 'régi prompt' : t.prompt,
    }));
    const result = (testId: number, slot: 'A' | 'B', content: string) => ({
      ...base.results[0],
      testId: testId + shift,
      slot,
      model: slot === 'A' ? 'alpha' : 'beta',
      content,
    });
    return {
      ...base,
      tests,
      results: [
        result(arithmetic.id, 'A', over.aArith ?? '50, 18, 60'),
        result(arithmetic.id, 'B', over.bArith ?? '50, 18, 60'),
        result(coverage.id, 'A', '1. 1\n2. 2\n3. 3\n4. 2'),
        result(coverage.id, 'B', 'x'),
      ],
    };
  };

  await run('a mindenki által teljesített szempont plafon, a senki által nem teljesített padló', () => {
    const a = itemAnalysis([payload('r1', { bArith: '50, 18, 61' }), payload('r2', { bArith: '50, 18, 61' })]);
    const item = (label: string) => a.items.find((i) => i.testKey === 'arithmetic' && i.criterion.startsWith(label))!;
    assert.equal(item('1. feladat').flag, 'plafon', '4/4 megfigyelés teljesült');
    assert.equal(item('3. feladat').flag, null, 'B elrontja — nem plafon');
    assert.equal(item('3. feladat').splitRuns, 2);
    assert.equal(a.usedRuns, 2);
    const nobody = itemAnalysis([payload('r1', { aArith: 'x', bArith: 'x' }), payload('r2', { aArith: 'x', bArith: 'x' })]);
    assert.equal(nobody.items.find((i) => i.testKey === 'arithmetic' && i.criterion.startsWith('1. feladat'))!.flag, 'padló');
  });

  await run('kevés megfigyelésből nincs jelzés', () => {
    const a = itemAnalysis([payload('r1')]);
    assert.ok(a.items.every((i) => i.flag === null), 'egy futás = 2 megfigyelés, ez kevés');
  });

  await run('a változott promptú teszt régi válaszai kimaradnak', () => {
    const a = itemAnalysis([payload('r1', { staleCoverage: true }), payload('r2')]);
    const cov = a.items.find((i) => i.testKey === 'qa-coverage')!;
    assert.equal(cov.observations, 2, 'csak a mai promptra adott válaszok számítanak');
    assert.equal(a.staleTests, 1);
  });

  await run('a régi teszt-azonosító nem zavarja: a kulcs köti össze', () => {
    const a = itemAnalysis([payload('r1', { shiftIds: true })]);
    assert.equal(a.items.find((i) => i.testKey === 'arithmetic')!.observations, 2);
  });
}

await run('a nem alapértelmezett futási sorrend a sorban és az összevetésben is látszik', () => {
  const plain = makeMeta();
  assert.equal(plain.order, undefined, 'A, majd B: nincs külön mező, mint a régi futásoknál');
  const abba = makeMeta({ config: cfg({ order: 'ABBA' }) });
  assert.equal(abba.order, 'ABBA');
  assert.ok(compareRuns(plain, abba).settingChanges.includes('Sorrend: AB → ABBA'));
});

console.log(
  failures === 0 ? '\na történet-réteg hibátlan\n' : `\n${failures} ellenőrzés bukott el\n`,
);
process.exit(failures === 0 ? 0 : 1);
