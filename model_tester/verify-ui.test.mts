/**
 * Behaviour tests for the independent-slot rework and the summary card.
 *
 *     npm test
 *
 * It covers the three things that would be expensive to get wrong and cheap to
 * get wrong silently: whether linked slots really stay in step, whether the
 * verdict refuses to claim a difference that is inside the noise, and whether
 * the card exports at exactly the width it was designed for.
 */

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

/* --------------------------------------------------------- dom bootstrap - */

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});

const g = globalThis as unknown as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.Node = dom.window.Node;
g.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
g.requestAnimationFrame = (cb: FrameRequestCallback) => dom.window.setTimeout(() => cb(0), 0);
g.cancelAnimationFrame = (id: number) => dom.window.clearTimeout(id);
// `navigator` is a getter-only property on the global in newer Node versions.
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
});
// jsdom has no object URLs, and the exporter ends by triggering a download.
dom.window.URL.createObjectURL = () => 'blob:stub';
dom.window.URL.revokeObjectURL = () => {};
g.URL = dom.window.URL;
g.Blob = dom.window.Blob;
// Without this React warns on every render that act() is unsupported here.
g.IS_REACT_ACT_ENVIRONMENT = true;
// The exporter finishes by clicking a download link. jsdom cannot navigate and
// prints a stack trace about it; the download itself is not what is under test.
dom.window.HTMLAnchorElement.prototype.click = function noop() {};

const { default: React, act } = await import('react');
const { createRoot } = await import('react-dom/client');

const { copyParams, paramDifferences, withLoadConfig, withSlot } = await import('./src/lib/params');
const { ALL_TEST_KEYS, BENCHMARK_TESTS, selectTests, skippedTests } = await import(
  './src/benchmarks'
);
const { buildVerdict, headlineMetrics } = await import('./src/lib/verdict');
const { exportPng, pickPixelRatio } = await import('./src/lib/exporters');
const { default: SummaryCard } = await import('./src/components/SummaryCard');
const { aggregateAll, signTestP, summarise } = await import('./src/lib/stats');
/** Reference answers that score full marks on two many-criteria tasks. */
const GOOD_ROUTING = '1. SZÁMLÁZÁS\n2. SZÁLLÍTÁS\n3. GARANCIA\n4. RENDELÉS MÓDOSÍTÁS\n5. PANASZ\n6. NINCS';
const { sqlKey: sqlKeyOf } = await import('./src/benchmarks');
const sqlKeyAnswer = () => sqlKeyOf().map((n, i) => `${i + 1}. ${n}`).join('\n');


type RunConfig = import('./src/types').RunConfig;
type SlotConfig = import('./src/types').SlotConfig;
type TestResult = import('./src/types').TestResult;

/* ----------------------------------------------------------- fixtures ---- */

const slot = (over: Partial<SlotConfig> = {}): SlotConfig => ({
  model: 'model-x',
  temperature: 0.7,
  topP: 0.95,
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
  apiKey: 'lm-studio',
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

/**
 * A synthetic run. `answer` decides what every response contains, so a test can
 * make one model score well and the other badly without hand-writing 48 results.
 */
function makeResults(opts: {
  aContent: (test: (typeof BENCHMARK_TESTS)[number]) => string;
  bContent: (test: (typeof BENCHMARK_TESTS)[number]) => string;
  aTokens: number;
  bTokens: number;
  aSeconds: number;
  bSeconds: number;
  repeats?: number;
}): TestResult[] {
  const repeats = opts.repeats ?? 3;
  const out: TestResult[] = [];
  for (const test of BENCHMARK_TESTS) {
    for (const s of ['A', 'B'] as const) {
      for (let i = 0; i < repeats; i++) {
        const tokens = s === 'A' ? opts.aTokens : opts.bTokens;
        const seconds = s === 'A' ? opts.aSeconds : opts.bSeconds;
        out.push({
          testId: test.id,
          slot: s,
          model: s === 'A' ? 'alpha' : 'beta',
          runIndex: i,
          success: true,
          content: s === 'A' ? opts.aContent(test) : opts.bContent(test),
          durationMs: seconds * 1000,
          promptTokens: 100,
          completionTokens: tokens,
          totalTokens: tokens + 100,
          tokensPerSecond: tokens / seconds,
          estimated: false,
          startedAt: Date.now(),
        });
      }
    }
  }
  return out;
}

/* -------------------------------------------------------------- runner --- */

let failures = 0;
const run = (name: string, fn: () => void | Promise<void>) => {
  const done = (err?: unknown) => {
    if (err) {
      failures += 1;
      console.error(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
    } else {
      console.log(`  ✓ ${name}`);
    }
  };
  try {
    const result = fn();
    return result instanceof Promise ? result.then(() => done(), done) : done();
  } catch (err) {
    return done(err);
  }
};

console.log('\nparaméterek — összekötés és eltérés');

await run('összekötve az egyik slot szerkesztése a másikat is átállítja', () => {
  const next = withSlot(cfg(), 'A', { maxTokens: 512 });
  assert.equal(next.A.maxTokens, 512);
  assert.equal(next.B.maxTokens, 512, 'a B slotnak követnie kell A-t, amíg össze van kötve');
  assert.equal(next.B.model, 'beta', 'a modellnév soha nem másolódik át');
});

await run('szétkötve a két slot egymástól függetlenül állítható', () => {
  const next = withSlot(cfg({ linkedParams: false }), 'A', { maxTokens: 512 });
  assert.equal(next.A.maxTokens, 512);
  assert.equal(next.B.maxTokens, 4096, 'szétkötött állapotban B-nek érintetlennek kell maradnia');
});

await run('a betöltési paraméter is követi az összekötést', () => {
  const next = withLoadConfig(cfg(), 'B', { contextLength: 4096 });
  assert.equal(next.A.loadConfig.contextLength, 4096);
  assert.equal(next.B.loadConfig.contextLength, 4096);
});

await run('a másolás nem viszi át a modellnevet', () => {
  const start = cfg({ linkedParams: false, B: slot({ model: 'beta', temperature: 0.1 }) });
  const next = copyParams(start, 'A');
  assert.equal(next.B.temperature, 0.7);
  assert.equal(next.B.model, 'beta');
  assert.equal(next.A.model, 'alpha');
});

await run('minden eltérő beállítás megjelenik a különbséglistában', () => {
  const c = cfg({
    linkedParams: false,
    B: slot({ model: 'beta', temperature: 0.2, maxTokens: 1024 }),
  });
  const diffs = paramDifferences(c.A, c.B).map((d) => d.key);
  assert.deepEqual(diffs.sort(), ['maxTokens', 'temperature']);
});

await run('azonos beállításoknál a különbséglista üres', () => {
  assert.equal(paramDifferences(cfg().A, cfg().B).length, 0);
});

await run('a kontextus eltérése is különbségnek számít', () => {
  const c = cfg({ linkedParams: false });
  c.B = slot({ model: 'beta', loadConfig: { ...c.B.loadConfig, contextLength: 4096 } });
  const diffs = paramDifferences(c.A, c.B);
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].key, 'contextLength');
  assert.equal(diffs[0].a, '8192');
  assert.equal(diffs[0].b, '4096');
});

console.log('\nsikertelen ismétlések — nulla pont, nem kiesés');

await run('egy sikeres és két sikertelen ismétlés: a medián 0, és a teszt ingadozó', async () => {
  const { sqlKey } = await import('./src/benchmarks');
  const { pairedCriteria, qualityScore } = await import('./src/lib/stats');
  const test = BENCHMARK_TESTS.find((t) => t.key === 'qa-sql')!;
  const good = sqlKey().map((n, i) => `${i + 1}. ${n}`).join('\n');
  const max = test.validate!(good).maxScore!;
  const res = (slot: 'A' | 'B', runIndex: number, success: boolean): TestResult => ({
    testId: test.id,
    slot,
    model: slot === 'A' ? 'alpha' : 'beta',
    runIndex,
    success,
    content: success ? good : '',
    error: success ? undefined : 'A válasz 600 mp alatt nem érkezett meg',
    durationMs: 1000,
    promptTokens: 100,
    completionTokens: success ? 20 : 0,
    totalTokens: success ? 120 : 0,
    tokensPerSecond: success ? 20 : 0,
    estimated: !success,
    startedAt: 0,
  });
  // A: one answer, two timeouts. B: all three answered.
  const results = [res('A', 0, true), res('A', 1, false), res('A', 2, false), res('B', 0, true), res('B', 1, true), res('B', 2, true)];
  const aggs = aggregateAll(results);
  const a = aggs.find((x) => x.slot === 'A')!;
  assert.equal(a.successes, 1);
  assert.equal(a.validations.length, 3, 'a sikertelen ismétlés is pontozott futás — nullával');
  assert.equal(a.medianScore, 0, `egy szerencsés válasz nem állhat a modell helyett (${a.medianScore}/${max})`);
  assert.equal(a.consistent, false, 'egy siker két hiba mellett ingadozás, nem stabil eredmény');
  assert.ok(a.criterionPassCounts.every((n) => n === 1));
  assert.equal(qualityScore(aggs, 'A').earned, 0);
  // B passes every criterion in 3/3, A in 1/3: every criterion is B's.
  const pairs = pairedCriteria(aggs);
  assert.equal(pairs.aOnly, 0);
  assert.equal(pairs.bOnly, test.validate!('').criteria!.length);
  // Two answers out of three still carry the majority.
  const two = aggregateAll([res('A', 0, true), res('A', 1, true), res('A', 2, false)])[0];
  assert.equal(two.medianScore, max);
  assert.equal(two.consistent, false);
  // A failed run is quoted as a failed request, with its reason.
  const failed = a.validations[1].criteria![0];
  assert.equal(failed.passed, false);
  assert.match(failed.found ?? '', /^sikertelen kérés: A válasz 600 mp/);
});

await run('névelő: „az” magánhangzó és az „egy”, „öt”, „ezer” kezdetű szám előtt', async () => {
  const { az, withArticle } = await import('./src/lib/hungarian');
  const cases: Array<[string | number, 'a' | 'az']> = [
    ['olmo-2', 'az'], ['openai/gpt-oss-20b', 'az'], ['Ernie', 'az'], ['ünnep', 'az'],
    ['qwen3-8b', 'a'], ['gemma', 'a'], ['Llama', 'a'],
    [1, 'az'], [5, 'az'], [50, 'az'], [512, 'az'], [1000, 'az'], [1500, 'az'], [50000, 'az'], [1000000, 'az'],
    [0, 'a'], [2, 'a'], [10, 'a'], [12, 'a'], [100, 'a'], [170, 'a'], [2000, 'a'], [12000, 'a'], [100000, 'a'],
  ];
  for (const [word, want] of cases) assert.equal(az(word), want, String(word));
  assert.equal(withArticle('olmo'), 'az olmo');
});

console.log('\nfutási sorrend és idő a használható válaszig');

await run('futási terv: AB, BA, és a váltakozó körökre bontva, kevés újratöltéssel', async () => {
  const { buildRunPlan, buildSchedule, minRepeatGap } = await import('./src/lib/schedule');
  const show = (p: Array<{ slot: string; rounds: number[] }>) => p.map((b) => `${b.slot}${b.rounds.join('')}`).join(' ');
  assert.equal(show(buildRunPlan(['A', 'B'], 3, 'AB')), 'A123 B123');
  assert.equal(show(buildRunPlan(['A', 'B'], 3)), 'A123 B123', 'alapértelmezés: A, majd B');
  assert.equal(show(buildRunPlan(['A', 'B'], 3, 'BA')), 'B123 A123');
  // A B | B A | A B — the adjacent rounds of one model merge: four loads, not six.
  assert.equal(show(buildRunPlan(['A', 'B'], 3, 'ABBA')), 'A1 B12 A23 B3');
  assert.equal(show(buildRunPlan(['A', 'B'], 4, 'ABBA')), 'A1 B12 A23 B34 A4');
  assert.equal(show(buildRunPlan(['A', 'B'], 1, 'ABBA')), 'A1 B1', 'egy körben nincs mit váltogatni');
  assert.equal(show(buildRunPlan(['A'], 3, 'ABBA')), 'A123', 'egy modellnél a sorrend nem számít');
  for (const order of ['AB', 'BA', 'ABBA'] as const) {
    for (const repeats of [1, 2, 3, 5]) {
      const plan = buildRunPlan(['A', 'B'], repeats, order);
      for (const slot of ['A', 'B'] as const) {
        const rounds = plan.filter((b) => b.slot === slot).flatMap((b) => b.rounds);
        assert.deepEqual(rounds, Array.from({ length: repeats }, (_, i) => i + 1), `${order}/${repeats}/${slot}: minden kör pontosan egyszer`);
      }
      // Two blocks in a row are always two different models: each is one load.
      assert.ok(plan.every((b, i) => i === 0 || plan[i - 1].slot !== b.slot), `${order}/${repeats}`);
      // Inside a block the KV-cache rule still holds: no prompt follows itself.
      const schedule = buildSchedule(BENCHMARK_TESTS.slice(0, 4), repeats);
      for (const b of plan) {
        const part = schedule.filter((s) => b.rounds.includes(s.round));
        if (b.rounds.length > 1) assert.ok(minRepeatGap(part) >= 4, `${order}/${repeats}: ${minRepeatGap(part)}`);
      }
    }
  }
});

/** A answers fast when it answers — but two repeats in three time out after a minute. */
function flakyFast(): TestResult[] {
  return makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 200, bTokens: 200, aSeconds: 1, bSeconds: 3 }).map((r) =>
    r.slot === 'A' && r.runIndex > 0
      ? { ...r, success: false, content: '', error: 'időtúllépés', durationMs: 60_000, completionTokens: 0, tokensPerSecond: 0 }
      : r,
  );
}

await run('idő / használható válasz: a bukott kérés ideje is beleszámít, a medián mellett', async () => {
  const { usableSeconds } = await import('./src/lib/verdict');
  const results = flakyFast();
  const s = scenario(results);
  const latency = s.metrics.find((m) => m.key === 'latency')!;
  const usable = s.metrics.find((m) => m.key === 'usable')!;
  // The median only sees the answers: A looks three times faster.
  assert.equal(latency.winner, 'A');
  // Per answer, A spends 1 + 60 + 60 = 121 s; B spends 3 s.
  assert.equal(usableSeconds(results, 'A'), 121);
  assert.equal(usableSeconds(results, 'B'), 3);
  assert.equal(usable.winner, 'B', 'a használható válaszig B a gyorsabb');
  assert.equal(usable.aNote, `${BENCHMARK_TESTS.length}/${BENCHMARK_TESTS.length * 3} sikeres`);
  assert.equal(usable.bNote, `${BENCHMARK_TESTS.length * 3}/${BENCHMARK_TESTS.length * 3} sikeres`);
  assert.equal(usableSeconds(results.filter((r) => r.slot === 'B'), 'A'), Number.POSITIVE_INFINITY, 'semmi siker: végtelen');
});

await run('eltérő sikerarányú futásban a verdikt a használható válaszig mért időről beszél', () => {
  const s = scenario(flakyFast());
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /beta/);
  assert.match(v.headline, /használható választ/, v.headline);
  assert.doesNotMatch(v.headline, /alpha .*gyorsabban/, 'a gyakran bukó modell nem lehet a gyorsabb');
  // Equal success: the median is the honest number, and the old wording stays.
  const even = scenario(makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 200, bTokens: 200, aSeconds: 1, bSeconds: 3 }));
  const ev = buildVerdict(even.metrics, { A: 'alpha', B: 'beta' }, even);
  assert.match(ev.headline, /gyorsabban válaszol/, ev.headline);
});

console.log('\nverdikt — mit szabad állítani');

/** Builds the inputs the card and the verdict both consume. */
function scenario(results: TestResult[]) {
  const aggregates = aggregateAll(results);
  const summaryA = summarise(results, 'A', 'alpha');
  const summaryB = summarise(results, 'B', 'beta');
  const input = {
    results,
    aggregates,
    summaryA,
    summaryB,
    repeats: 3,
    testCount: BENCHMARK_TESTS.length,
  };
  return { ...input, metrics: headlineMetrics(input) };
}

await run('azonos pontszámnál a token-különbség adja a verdiktet', () => {
  // Same answers on both sides, but B burns twice the tokens getting there.
  const results = makeResults({
    aContent: () => 'x',
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 400,
    aSeconds: 2,
    bSeconds: 4,
  });
  const s = scenario(results);
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /Ugyanaz a pontszám/);
  assert.match(v.headline, /alpha/);
  assert.match(v.headline, /feleannyi/, 'a 2× arányt "feleannyi"-ként kell megfogalmazni');
});

await run('a szóráson belüli eltérést nem nevezi különbségnek', () => {
  const results = makeResults({
    aContent: () => 'x',
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 202,
    aSeconds: 2,
    bSeconds: 2.01,
  });
  const s = scenario(results);
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /nincs mérhető különbség/i);
  const tokens = s.metrics.find((m) => m.key === 'tokens')!;
  assert.equal(tokens.winner, 'tie', 'apró eltérésnél nem lehet győztes');
});

await run('nulla szórásnál sem lesz állítás egy pár százalékos eltérésből', () => {
  // Deterministic sampling really can give byte-identical repeats, and then the
  // measured spread is exactly zero. Without a floor every gap would clear
  // "bigger than twice the noise" — including a single token out of hundreds.
  const under = scenario(
    makeResults({
      aContent: () => 'x',
      bContent: () => 'x',
      aTokens: 1000,
      bTokens: 1015, // 1.5%
      aSeconds: 2,
      bSeconds: 2,
    }),
  );
  assert.equal(under.metrics.find((m) => m.key === 'tokens')!.winner, 'tie');

  const over = scenario(
    makeResults({
      aContent: () => 'x',
      bContent: () => 'x',
      aTokens: 1000,
      bTokens: 1400, // 40%
      aSeconds: 2,
      bSeconds: 2,
    }),
  );
  assert.equal(over.metrics.find((m) => m.key === 'tokens')!.winner, 'A');
});

await run('másfélszeres alatt százalékot mond, nem szorzót', () => {
  const s = scenario(
    makeResults({
      aContent: () => 'x',
      bContent: () => 'x',
      aTokens: 1000,
      bTokens: 1250,
      aSeconds: 2,
      bSeconds: 2,
    }),
  );
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /%-kal kevesebb/);
  assert.doesNotMatch(v.headline, /1,\d-szer/, 'az "1,2-szer kevesebb" nem magyar mondat');
});

await run('ha az egyik modell egyszer sem válaszolt, nincs verdikt', () => {
  const results = makeResults({
    aContent: () => 'x',
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 400,
    aSeconds: 2,
    bSeconds: 4,
  }).map((r) => (r.slot === 'B' ? { ...r, success: false, content: '' } : r));
  const s = scenario(results);
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /Nincs értékelhető eredmény/);
  assert.match(v.headline, /beta/);
});

await run('kevés eltérő feladatból nem lesz minőségi győztes — előjelpróba', () => {
  // A answers the arithmetic test (4 criteria), B answers nothing: a 4-point gap
  // on one discordant task. Exact two-sided sign test: p = 1 — not shown as a
  // win, and the reason is named instead of the timing-noise wording.
  const results = makeResults({
    aContent: (t) => (t.key === 'arithmetic' ? '50, 18, 60' : 'x'),
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 200,
    aSeconds: 2,
    bSeconds: 2,
  });
  const s = scenario(results);
  const quality = s.metrics.find((m) => m.key === 'quality')!;
  assert.notEqual(quality.aRaw, quality.bRaw, 'a pontszám különbözik');
  assert.equal(quality.winner, 'tie');
  assert.equal(quality.discordant?.aOnly, 1);
  assert.equal(quality.discordant?.bOnly, 0);
  assert.match(quality.note ?? '', /1 feladaton tér el \(1:0\)/);
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.doesNotMatch(v.headline, /vezet/);
  assert.match(v.headline, /nem állítható/);
});

await run('az előjelpróba a tankönyvi értékeket adja', () => {
  assert.equal(signTestP(4, 1), 0.375);
  assert.equal(signTestP(5, 0), 0.0625);
  assert.equal(signTestP(6, 0), 0.03125);
  assert.equal(signTestP(0, 0), 1);
  assert.ok(Math.abs(signTestP(10, 2) - 0.0386) < 0.0005);
});

await run('a pontszám minden esetben megelőzi a sebességet', () => {
  // A answers six tasks correctly — enough tasks for the sign test (p =
  // 0.031); B returns junk — but B is far cheaper.
  const results = makeResults({
    aContent: (t) => (t.validate ? richAnswer(t.key) : 'x'),
    bContent: () => 'ez nem válasz',
    aTokens: 900,
    bTokens: 50,
    aSeconds: 9,
    bSeconds: 0.5,
  });
  const s = scenario(results);
  const quality = s.metrics.find((m) => m.key === 'quality')!;
  assert.equal(quality.winner, 'A');
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /^Minőségben az alpha vezet/);
});

/** goodAnswer, plus two more tasks: six in all, enough for a task-level win. */
function richAnswer(key: string): string {
  if (key === 'routing') return GOOD_ROUTING;
  if (key === 'qa-sql') return sqlKeyAnswer();
  return goodAnswer(key);
}

/** A correct-enough answer per test, so one side can actually score. */
function goodAnswer(key: string): string {
  switch (key) {
    case 'arithmetic':
      return '50, 18, 60';
    // Keyed on the real `key` values. An earlier version had a `suffixes` case
    // that never matched `hungarian-suffixes`, so it silently did nothing.
    case 'hungarian-suffixes':
      return 'Google-lel, Bachhal, Rousseau-val, Excellel';
    case 'needle':
      return 'A jelenlegi nyitókód NARANCS-7391.';
    case 'calibration':
      return ['igen', 'nem', 'igen', 'nem', 'igen', 'nem']
        .map((v, i) => `${i + 1}. ${v === 'igen' ? 'LÉTEZIK' : 'NEM LÉTEZIK'} — indoklás.`)
        .join('\n');
    default:
      return 'x';
  }
}

console.log('\nösszegző kártya');

function renderCard(config: RunConfig, results: TestResult[]) {
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  const aggregates = aggregateAll(results);
  act(() => {
    root.render(
      React.createElement(SummaryCard, {
        config,
        tests: selectTests(config.enabledTests),
        skipped: skippedTests(config.enabledTests),
        results,
        aggregates,
        summaryA: summarise(results, 'A', config.A.model),
        summaryB: summarise(results, 'B', config.B.model),
        finishedAt: new Date('2026-08-19T12:00:00'),
        rig: null,
      }),
    );
  });
  return { container, root };
}

const cardResults = makeResults({
  aContent: () => 'x',
  bContent: () => 'x',
  aTokens: 200,
  bTokens: 400,
  aSeconds: 2,
  bSeconds: 4,
});

await run('a kártya 1200 képpont széles', () => {
  const { container, root } = renderCard(cfg(), cardResults);
  const card = container.querySelector('div');
  assert.ok(card, 'a kártyának meg kell jelennie');
  assert.match(card!.className, /w-\[1200px\]/);
  act(() => root.unmount());
});

await run('azonos paramétereknél kontrollált jelvényt mutat', () => {
  const { container, root } = renderCard(cfg(), cardResults);
  assert.match(container.textContent ?? '', /Azonos paraméterek/);
  assert.doesNotMatch(container.textContent ?? '', /paraméter eltér/);
  act(() => root.unmount());
});

await run('eltérő paramétereknél megnevezi, hány beállítás tér el', () => {
  const c = cfg({
    linkedParams: false,
    B: slot({ model: 'beta', temperature: 0.2, maxTokens: 1024 }),
  });
  const { container, root } = renderCard(c, cardResults);
  assert.match(container.textContent ?? '', /2 paraméter eltér/);
  act(() => root.unmount());
});

await run('a kártyán ott van minden feladat és a verdikt', () => {
  const { container, root } = renderCard(cfg(), cardResults);
  const text = container.textContent ?? '';
  for (const test of BENCHMARK_TESTS) {
    assert.ok(text.includes(test.title), `hiányzik a kártyáról: ${test.title}`);
  }
  assert.match(text, /Ugyanaz a pontszám/);
  act(() => root.unmount());
});

await run('teljes futásnál nincs részleges-jelzés', () => {
  const { container, root } = renderCard(cfg(), cardResults);
  assert.doesNotMatch(container.textContent ?? '', /Részleges futás/);
  act(() => root.unmount());
});

await run('részleges futásnál a kártya megnevezi a kihagyott feladatokat', () => {
  // The card is the thing that leaves the building. Leaving out the one task a
  // model fails is the easiest way to publish a flattering number by accident,
  // so it has to be visible on the image itself, not only in the app.
  const partial = cfg({ enabledTests: ['strict-json', 'arithmetic', 'format-discipline'] });
  const { container, root } = renderCard(partial, cardResults);
  const text = container.textContent ?? '';
  assert.match(text, /Részleges futás/);
  assert.match(text, new RegExp(`${BENCHMARK_TESTS.length - 3} feladat kihagyva`));
  assert.match(text, /Kihagyva:/);
  assert.match(text, /Hosszú kontextus/, 'a kihagyott feladatokat névvel kell felsorolni');
  act(() => root.unmount());
});

await run('a kihagyott feladatok nem jelennek meg a mátrixban', () => {
  const partial = cfg({ enabledTests: ['strict-json', 'arithmetic'] });
  const { container, root } = renderCard(partial, cardResults);
  const matrix = container.querySelectorAll('[class*="border-b border-slate-800/50"]');
  assert.equal(matrix.length, 2, 'csak a kiválasztott feladatok kapnak sort');
  act(() => root.unmount());
});

console.log('\nverdikt-hero és haladás');

const { default: VerdictHero } = await import('./src/components/VerdictHero');
const { default: ProgressPanel } = await import('./src/components/ProgressPanel');

await run('a verdikt-hero a képernyőn mondja ki a mondatot', () => {
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  const results = makeResults({
    aContent: () => 'x',
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 400,
    aSeconds: 2,
    bSeconds: 4,
  });
  act(() => {
    root.render(
      React.createElement(VerdictHero, {
        input: {
          results,
          aggregates: aggregateAll(results),
          summaryA: summarise(results, 'A', 'alpha'),
          summaryB: summarise(results, 'B', 'beta'),
          repeats: 3,
          testCount: BENCHMARK_TESTS.length,
        },
        modelA: 'alpha',
        modelB: 'beta',
      }),
    );
  });
  const text = container.textContent ?? '';
  assert.match(text, /Ugyanaz a pontszám/, 'a verdikt mondata a hero-ban van');
  assert.match(text, /Minőség/);
  assert.match(text, /Generált token/);
  act(() => root.unmount());
});

await run('a kategóriaprofil soronként mutatja a két modellt, és összeadva kiadja a teljes pontot', async () => {
  const { default: CategoryProfile } = await import('./src/components/CategoryProfile');
  const { categoryProfile, qualityScore } = await import('./src/lib/stats');
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  const results = makeResults({
    aContent: (t) => (t.validate ? goodAnswer(t.key) : 'x'),
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 200,
    aSeconds: 2,
    bSeconds: 2,
  });
  const aggregates = aggregateAll(results);
  act(() => {
    root.render(React.createElement(CategoryProfile, { aggregates, modelA: 'alpha', modelB: 'beta' }));
  });
  const rows = container.querySelectorAll('[data-category]');
  const categories = new Set(BENCHMARK_TESTS.map((t) => t.category));
  assert.equal(rows.length, categories.size, 'minden kategória egy sor');
  assert.match(container.textContent ?? '', /QA szaktudás/);
  const total = categoryProfile(aggregates, 'A').reduce((n, c) => n + c.earned, 0);
  assert.equal(total, qualityScore(aggregates, 'A').earned);
  act(() => root.unmount());
});

await run('a kapupanel minden profilt mutat, és a részleges futás nem GO', async () => {
  const { default: GatePanel } = await import('./src/components/GatePanel');
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  // Only the arithmetic test ran: every profile has a gate on a test that did not.
  const results = makeResults({
    aContent: () => '50, 18, 60',
    bContent: () => 'x',
    aTokens: 100,
    bTokens: 100,
    aSeconds: 1,
    bSeconds: 1,
  }).filter((r) => BENCHMARK_TESTS.find((t) => t.id === r.testId)?.key === 'arithmetic');
  act(() => {
    root.render(React.createElement(GatePanel, { aggregates: aggregateAll(results), modelA: 'alpha', modelB: 'beta' }));
  });
  assert.equal(container.querySelectorAll('[data-gate-profile]').length, 3);
  const chips = [...container.querySelectorAll('span.ring-1')].map((s) => s.textContent);
  assert.ok(chips.length >= 6, `${chips.length} státusz-címke`);
  assert.ok(!chips.includes('GO'), `részleges futásból nem lehet GO: ${chips.join(', ')}`);
  assert.ok(chips.includes('NEM DÖNTHETŐ'));
  act(() => root.unmount());
});

await run('a tételelemzés gombnyomásra betölt, és a gyanús szempontokat mutatja először', async () => {
  const { default: ItemAnalysisPanel } = await import('./src/components/ItemAnalysisPanel');
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  const results = makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 10, bTokens: 10, aSeconds: 1, bSeconds: 1 });
  const payload = (id: string) => ({
    id,
    config: { A: { model: 'alpha' }, B: { model: 'beta' } } as never,
    rig: null,
    tests: BENCHMARK_TESTS.map(({ id: tid, key, title, prompt }) => ({ id: tid, key, title, prompt })),
    results,
    prepLog: [],
  });
  const metas = [{ id: 'r1' }, { id: 'r2' }] as never[];
  act(() => {
    root.render(React.createElement(ItemAnalysisPanel, { metas, loadPayload: async (id: string) => payload(id) }));
  });
  const button = container.querySelector('button')!;
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  assert.match(container.querySelector('[data-testid="item-summary"]')?.textContent ?? '', /2 futás/);
  // Nobody answers anything: every flagged row in the default view is a floor.
  const flagged = [...container.querySelectorAll('[data-item-flag]')].map((r) => r.getAttribute('data-item-flag'));
  assert.ok(flagged.length > 0 && flagged.every((f) => f === 'padló'), flagged.join(','));
  act(() => root.unmount());
});

await run('a jelentés kimondja a metamorf ismétlést, és modellenként azt is, hol mozdult a pontszám', async () => {
  const { default: ReportMeta } = await import('./src/components/ReportMeta');
  const { metamorphicReport } = await import('./src/lib/stats');
  const sql = BENCHMARK_TESTS.find((t) => t.key === 'qa-sql')!;
  const results = makeResults({
    aContent: () => '1. 7\n2. 3\n3. 2\n4. 1',
    bContent: () => '1. 7\n2. 3\n3. 2\n4. 1',
    aTokens: 100,
    bTokens: 100,
    aSeconds: 1,
    bSeconds: 1,
  }).map((r) =>
    r.testId === sql.id && r.runIndex > 0
      ? { ...r, variant: r.runIndex, ...(r.slot === 'B' ? { content: '1. 5\n2. 3\n3. 3\n4. 1' } : {}) }
      : r,
  );
  const render = (config: RunConfig, withReport: boolean) => {
    const container = dom.window.document.createElement('div');
    dom.window.document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        React.createElement(ReportMeta, {
          config,
          summaryA: summarise(results, 'A', 'alpha'),
          summaryB: summarise(results, 'B', 'beta'),
          finishedAt: new Date(),
          testCount: BENCHMARK_TESTS.length,
          skipped: [],
          metamorphic: withReport ? { A: metamorphicReport(results, 'A'), B: metamorphicReport(results, 'B') } : undefined,
        }),
      );
    });
    return { container, root };
  };
  const on = render(cfg({ metamorphic: true, A: slot({ model: 'alpha', temperature: 0 }), B: slot({ model: 'beta', temperature: 0 }) }), true);
  const note = on.container.querySelector('[data-testid="metamorphic-note"]');
  assert.ok(note, 'nincs metamorf megjegyzés');
  assert.match(note!.querySelector('[data-metamorphic-slot="A"]')!.textContent ?? '', /ugyanannyi pontot/);
  assert.match(note!.querySelector('[data-metamorphic-slot="B"]')!.textContent ?? '', new RegExp(`1 tesztnél mozdult.*${sql.title}`));
  assert.match(on.container.textContent ?? '', /ott a szórás a modellé/, 'a determinisztikus megjegyzés is pontosít');
  act(() => on.root.unmount());

  const off = render(cfg({ A: slot({ model: 'alpha', temperature: 0 }), B: slot({ model: 'beta', temperature: 0 }) }), false);
  assert.equal(off.container.querySelector('[data-testid="metamorphic-note"]'), null);
  assert.doesNotMatch(off.container.textContent ?? '', /modellé/);
  act(() => off.root.unmount());
});

await run('a haladás-csempe kört számol, nem pipál korán', () => {
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  // One round done out of three: with interleaved rounds every test has one
  // result early — the old checkmark called that "complete".
  const partial = makeResults({
    aContent: () => 'x',
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 200,
    aSeconds: 60,
    bSeconds: 60,
    repeats: 1,
  });
  act(() => {
    root.render(
      React.createElement(ProgressPanel, {
        progress: {
          completed: partial.length,
          total: BENCHMARK_TESTS.length * 2 * 3,
          currentLabel: 'fut',
        },
        results: partial,
        tests: BENCHMARK_TESTS,
        repeats: 3,
        summary: 'alpha vs beta',
        onCancel: () => {},
      }),
    );
  });
  const text = container.textContent ?? '';
  assert.match(text, /1\/3/, 'a csempe kör-számlálót mutat');
  assert.equal(container.querySelectorAll('.text-emerald-400').length, 0, 'nincs korai pipa');
  assert.match(text, /még kb\./, 'van becsült hátralévő idő');
  assert.match(text, /Leállítás/, 'a leállítás gomb ide költözött');
  act(() => root.unmount());
});

console.log('\nexport — a kártya képmérete');

await run('a kártya vászna pontosan a kártya szélessége, keret nélkül', async () => {
  const node = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(node);
  // jsdom does no layout, so the geometry the exporter reads is stubbed here.
  // What is under test is the framing arithmetic, not jsdom's box model.
  Object.defineProperty(node, 'scrollWidth', { value: 1200, configurable: true });
  Object.defineProperty(node, 'scrollHeight', { value: 860, configurable: true });
  node.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 1200, bottom: 860, width: 1200, height: 860 }) as DOMRect;

  let seen: { width?: number; height?: number; pixelRatio?: number } = {};
  await exportPng(node, 'kartya.png', {
    padding: 0,
    pixelRatio: 2,
    rasterise: async (_n, options) => {
      seen = options as typeof seen;
      return new dom.window.Blob(['x'], { type: 'image/png' }) as unknown as Blob;
    },
  });

  assert.equal(seen.width, 1200, 'nulla paddinggal a vászon a kártya saját szélessége');
  assert.equal(seen.height, 860);
  assert.equal(seen.pixelRatio, 2, 'a kimenet 2400 képpont széles fájl legyen');
});

await run('az alapértelmezett export továbbra is kap keretet', async () => {
  const node = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(node);
  Object.defineProperty(node, 'scrollWidth', { value: 1000, configurable: true });
  Object.defineProperty(node, 'scrollHeight', { value: 500, configurable: true });
  node.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500 }) as DOMRect;

  let seen: { width?: number } = {};
  await exportPng(node, 'x.png', {
    rasterise: async (_n, options) => {
      seen = options as typeof seen;
      return new dom.window.Blob(['x'], { type: 'image/png' }) as unknown as Blob;
    },
  });
  assert.equal(seen.width, 1040, '20px padding mindkét oldalon');
});

await run('túl nagy kártyánál a felbontás lejjebb megy, nem hasal el', () => {
  assert.equal(pickPixelRatio(1200, 860, 2), 2);
  assert.ok(pickPixelRatio(1200, 30_000, 2) < 2, 'egy nagyon magas lapot le kell skálázni');
});

console.log('\nkliens — kérésenkénti időkorlát');

{
  const { createChatCompletion, LmStudioError } = await import('./src/lib/lmStudioClient');
  const slot = {
    model: 'm',
    temperature: 0,
    topP: 1,
    seed: 42,
    maxTokens: 16,
    loadConfig: { contextLength: 4096, evalBatchSize: 512, flashAttention: true, offloadKvCacheToGpu: true },
  };
  // A server that never answers: the promise only ever settles by abort.
  const realFetch = globalThis.fetch;
  const hang = ((_url: unknown, init?: { signal?: AbortSignal }) =>
    new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true });
    })) as typeof fetch;

  await run('a soha nem válaszoló szerver időtúllépésként bukik, nem vár örökké', async () => {
    globalThis.fetch = hang;
    try {
      await createChatCompletion(
        { baseUrl: 'http://x/v1', apiKey: '', useServerStats: false, requestTimeoutMs: 30 },
        slot,
        'p',
      );
      assert.fail('nem dobott hibát');
    } catch (err) {
      assert.ok(err instanceof LmStudioError, String(err));
      assert.equal((err as InstanceType<typeof LmStudioError>).kind, 'timeout');
      assert.match((err as Error).message, /nem érkezett meg/);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  await run('a felhasználói megszakítás megszakítás marad, nem időtúllépés', async () => {
    globalThis.fetch = hang;
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 10);
    try {
      await createChatCompletion(
        { baseUrl: 'http://x/v1', apiKey: '', useServerStats: false, requestTimeoutMs: 5_000 },
        slot,
        'p',
        controller.signal,
      );
      assert.fail('nem dobott hibát');
    } catch (err) {
      assert.equal((err as InstanceType<typeof LmStudioError>).kind, 'aborted');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
}

console.log('\nmásodik UX-kör — verdikt, megszakítás, megosztás, akadálymentesség');

/** Renders one element into a fresh container; returns both for querying. */
function mount(el: unknown) {
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(el as never));
  return { container, root, done: () => act(() => root.unmount()) };
}
const click = async (el: Element | null) => {
  assert.ok(el, 'nincs meg a kattintandó elem');
  await act(async () => {
    el!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 5));
  });
};

await run('páros összevetés: ha minden feladaton gyorsabb, a csempe arányt mond, nem „szórást”', async () => {
  const { metricCaption } = await import('./src/lib/verdict');
  // A is 11× quicker on every task, but tasks differ 7× among themselves — the
  // spread the old rule called noise was the spread *between tasks*.
  const results = makeResults({
    aContent: () => 'x',
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 200,
    aSeconds: 0.05,
    bSeconds: 0.55,
  }).map((r) => ({ ...r, durationMs: r.durationMs * ((r.testId % 7) + 1) }));
  const s = scenario(results);
  const latency = s.metrics.find((m) => m.key === 'latency')!;
  assert.equal(latency.winner, 'A');
  assert.equal(latency.paired?.wins, BENCHMARK_TESTS.length);
  assert.equal(latency.paired?.losses, 0);
  const caption = metricCaption(latency, { A: 'alpha', B: 'beta' });
  assert.match(caption, /alpha/, `modellnevet mond: ${caption}`);
  assert.match(caption, /11-szer/, caption);
  assert.doesNotMatch(caption, /szórás/);
});

await run('páros összevetés: vegyes irányú eltérésből nincs győztes', () => {
  // A wins on even tasks, B on odd ones, by the same factor: no direction.
  const results = makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 200, bTokens: 200, aSeconds: 1, bSeconds: 1 }).map(
    (r) => ({ ...r, durationMs: r.durationMs * ((r.testId % 2 === 0) === (r.slot === 'A') ? 1 : 3) }),
  );
  const latency = scenario(results).metrics.find((m) => m.key === 'latency')!;
  assert.equal(latency.winner, 'tie');
  assert.match(latency.note ?? '', /nem kimutatható/);
});

await run('a -szor/-szer/-ször rag a kimondott számhoz igazodik', async () => {
  const { szor, factorText } = await import('./src/lib/verdict');
  const cases: Array<[string, string]> = [
    ['2', 'szer'], ['3', 'szor'], ['4', 'szer'], ['5', 'ször'], ['6', 'szor'], ['1,5', 'ször'],
    ['10', 'szer'], ['20', 'szor'], ['30', 'szor'], ['50', 'szer'], ['100', 'szor'], ['1000', 'szer'],
  ];
  for (const [n, want] of cases) assert.equal(szor(n), want, n);
  assert.equal(factorText(12), '12-szer');
  assert.equal(factorText(2.4), '2,4-szer');
  assert.equal(factorText(1.2), '20%-kal');
});

await run('megszakított futásból nincs verdikt, és a csempék sem jelennek meg', () => {
  const results = makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 200, bTokens: 400, aSeconds: 1, bSeconds: 2 })
    .filter((r) => r.slot === 'A')
    .slice(0, 10);
  const s = scenario(results);
  const input = { ...s, interrupted: { done: 10, total: 162 } };
  const v = buildVerdict(headlineMetrics(input), { A: 'alpha', B: 'beta' }, input);
  assert.match(v.headline, /Megszakított futás — 10\/162 kérés/);
  const m = mount(
    React.createElement(VerdictHero, { input, modelA: 'alpha', modelB: 'beta' }),
  );
  assert.match(m.container.textContent ?? '', /Megszakított futás/);
  assert.equal(m.container.querySelectorAll('[data-metric-caption]').length, 0, 'félkész futáson nincs csempe');
  m.done();
});

await run('a leállítás 10% fölött megerősítést kér, alatta azonnal megáll', async () => {
  let cancelled = 0;
  const props = (completed: number) => ({
    progress: { completed, total: 100, currentLabel: 'fut' },
    results: [],
    tests: BENCHMARK_TESTS.slice(0, 2),
    repeats: 1,
    summary: 'alpha vs beta',
    onCancel: () => {
      cancelled += 1;
    },
  });
  const early = mount(React.createElement(ProgressPanel, props(5)));
  await click([...early.container.querySelectorAll('button')].find((b) => /Leállítás/.test(b.textContent ?? ''))!);
  assert.equal(cancelled, 1, '5%-nál nem kérdez');
  early.done();

  const late = mount(React.createElement(ProgressPanel, props(40)));
  await click([...late.container.querySelectorAll('button')].find((b) => /Leállítás/.test(b.textContent ?? ''))!);
  assert.equal(cancelled, 1, '40%-nál előbb kérdez');
  const confirm = late.container.querySelector('[data-testid="cancel-confirm"]');
  assert.ok(confirm, 'nincs megerősítő sor');
  assert.match(confirm!.textContent ?? '', /40\/100 kérés kész/);
  assert.equal(dom.window.document.activeElement?.textContent, 'Folytatás', 'a fókusz a biztonságos gombon');
  await click([...confirm!.querySelectorAll('button')].find((b) => /Igen/.test(b.textContent ?? ''))!);
  assert.equal(cancelled, 2);
  const bar = late.container.querySelector('[role="progressbar"]');
  assert.equal(bar?.getAttribute('aria-valuenow'), '40');
  late.done();
});

await run('szempontszintű összevetés: mi romlott el és mi javult két futás között', async () => {
  const { criterionChanges } = await import('./src/lib/stats');
  const arithmetic = BENCHMARK_TESTS.find((t) => t.key === 'arithmetic')!;
  const only = (rs: TestResult[]) => rs.filter((r) => r.testId === arithmetic.id);
  const base = { bContent: () => 'x', aTokens: 1, bTokens: 1, aSeconds: 1, bSeconds: 1 };
  const before = only(makeResults({ ...base, aContent: () => goodAnswer('arithmetic') }));
  const after = only(makeResults({ ...base, aContent: () => 'x' }));
  const changes = criterionChanges(before, after);
  const worse = changes.filter((c) => c.slot === 'A' && c.from && !c.to);
  assert.ok(worse.length > 0, 'a romlás látszik');
  assert.ok(worse.every((c) => c.testTitle === arithmetic.title));
  assert.equal(changes.filter((c) => c.slot === 'B').length, 0, 'ami nem változott, az nincs a listán');
  const reverse = criterionChanges(after, before).filter((c) => c.slot === 'A');
  assert.equal(reverse.length, worse.length);
  assert.ok(reverse.every((c) => !c.from && c.to), 'visszafelé ugyanez javulás');
});

await run('a sikeres import zöld állapotsor, nem borostyán figyelmeztetés', async () => {
  const { default: HistoryPanel } = await import('./src/components/HistoryPanel');
  const noop = () => {};
  const m = mount(
    React.createElement(HistoryPanel, {
      metas: [],
      loading: false,
      error: null,
      notice: '2 futás betöltve.',
      usage: {},
      fingerprintFor: () => 'x',
      onOpen: noop,
      onDelete: noop,
      onClearAll: noop,
      onExport: noop,
      onImport: noop,
      onNote: noop,
      onExportDashboard: noop,
      loadPayload: async () => undefined,
    }),
  );
  const notice = m.container.querySelector('[data-testid="history-notice"]');
  assert.ok(notice, 'nincs állapotsor');
  assert.equal(notice!.getAttribute('role'), 'status');
  assert.match(notice!.className, /emerald/);
  assert.doesNotMatch(notice!.className, /amber/);
  m.done();
});

await run('a Megosztás menü: billentyűzetről is kezelhető, és a dashboard is benne van', async () => {
  const { default: ExportMenu } = await import('./src/components/ExportMenu');
  let dashboards = 0;
  const m = mount(
    React.createElement(ExportMenu, {
      onExport: () => {},
      onDashboard: () => {
        dashboards += 1;
      },
      onHistory: () => {},
      storedRuns: 3,
    }),
  );
  const trigger = m.container.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;
  assert.match(trigger.textContent ?? '', /Megosztás/);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  await click(trigger);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  const menu = m.container.querySelector('[role="menu"]')!;
  assert.match(menu.textContent ?? '', /Ez a futás/);
  assert.match(menu.textContent ?? '', /Publikus dashboard/);
  assert.match(menu.textContent ?? '', /3 tárolt futásból/);
  assert.equal(dom.window.document.activeElement?.getAttribute('role'), 'menuitem', 'a fókusz az első tételre ugrik');
  await act(async () => {
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  assert.equal(m.container.querySelector('[role="menu"]'), null, 'Escape bezárja');
  assert.equal(dom.window.document.activeElement, trigger, 'a fókusz visszakerül a gombra');
  await click(trigger);
  await click([...m.container.querySelectorAll('[role="menuitem"]')].find((b) => /Publikus dashboard/.test(b.textContent ?? ''))!);
  assert.equal(dashboards, 1);
  m.done();

  // In the history view there is no run on screen: only the stored-runs group.
  const h = mount(React.createElement(ExportMenu, { onDashboard: () => {}, onHistory: () => {}, storedRuns: 0 }));
  await click(h.container.querySelector('button[aria-haspopup="menu"]'));
  assert.doesNotMatch(h.container.textContent ?? '', /Ez a futás/);
  const dash = [...h.container.querySelectorAll('[role="menuitem"]')].find((b) => /Publikus dashboard/.test(b.textContent ?? '')) as HTMLButtonElement;
  assert.equal(dash.disabled, true, 'tárolt futás nélkül nincs mit publikálni');
  h.done();
});

const { default: ConfigPanel } = await import('./src/components/ConfigPanel');
const configProps = (over: Record<string, unknown> = {}) => ({
  config: cfg(),
  onChange: () => {},
  onSlotChange: () => {},
  onLoadChange: () => {},
  onCopyParams: () => {},
  onToggleTest: () => {},
  onSelectTests: () => {},
  status: 'idle',
  onRun: () => {},
  onReset: () => {},
  onProbe: () => {},
  probing: false,
  availableModels: [],
  connectionError: null,
  hasResults: false,
  loadedInstances: [],
  managementSupported: true,
  onFreeVram: () => {},
  busyUnloading: false,
  probeResult: null,
  ...over,
});

await run('a beállítópanel számozott lépésekből áll, és minden mezőnek van címkéje', async () => {
  const m = mount(React.createElement(ConfigPanel, configProps() as never));
  const steps = [...m.container.querySelectorAll('[data-step]')].map((s) => s.querySelector('h2')?.textContent);
  assert.deepEqual(steps, ['1. Kapcsolat', '2. Modellek — kész', '3. Feladatok — kész', '4. Futtatás']);
  // The parameters fold away behind a one-line summary; open them to check every label.
  for (const t of [...m.container.querySelectorAll('[data-params-toggle]')]) await click(t);
  const fields = [...m.container.querySelectorAll('input:not([type="checkbox"]), select')];
  assert.ok(fields.length >= 8, `${fields.length} mező`);
  for (const f of fields) {
    const id = f.getAttribute('id');
    const labelled =
      (id && [...m.container.querySelectorAll('label')].some((l) => (l as HTMLLabelElement).htmlFor === id)) ||
      f.getAttribute('aria-label') ||
      f.closest('label');
    assert.ok(labelled, `címke nélküli mező: ${f.outerHTML.slice(0, 80)}`);
  }
  assert.match(m.container.textContent ?? '', /Kapcsolódás/);
  assert.doesNotMatch(m.container.textContent ?? '', /\bTeszt\b(?! )/, 'a gomb neve nem „Teszt”');
  m.done();
});

await run('az inaktív indítógomb megmondja, mi hiányzik', () => {
  const m = mount(
    React.createElement(ConfigPanel, configProps({ config: cfg({ B: slot({ model: '' }), enabledTests: [] }) }) as never),
  );
  const start = [...m.container.querySelectorAll('button')].find((b) => /Benchmark indítása/.test(b.textContent ?? ''))!;
  assert.equal(start.disabled, true);
  const why = m.container.querySelector('[data-testid="run-blockers"]');
  assert.ok(why, 'nincs indoklás');
  assert.match(why!.textContent ?? '', /válassz B modellt/);
  assert.match(why!.textContent ?? '', /jelölj ki legalább egy feladatot/);
  assert.equal(start.getAttribute('aria-describedby'), why!.id);
  m.done();
});

await run('a kapcsolódás eredménye a gomb mellett jelenik meg', () => {
  const ok = mount(React.createElement(ConfigPanel, configProps({ probeResult: { ok: true, message: 'Kapcsolódva · 3 modell elérhető' } }) as never));
  const status = ok.container.querySelector('[data-testid="probe-status"]')!;
  assert.match(status.textContent ?? '', /Kapcsolódva · 3 modell/);
  assert.equal(status.getAttribute('role'), 'status');
  ok.done();
  const bad = mount(React.createElement(ConfigPanel, configProps({ probeResult: { ok: false, message: 'Nem érhető el' } }) as never));
  assert.equal(bad.container.querySelector('[data-testid="probe-status"]')!.getAttribute('role'), 'alert');
  bad.done();
});

await run('a paraméterek egy összefoglaló sor mögött várnak, eltérésnél maguktól nyitva', async () => {
  const linked = mount(React.createElement(ConfigPanel, configProps() as never));
  const toggles = [...linked.container.querySelectorAll('[data-params-toggle]')];
  assert.equal(toggles.length, 2);
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'false');
  assert.match(toggles[0].textContent ?? '', /temp [\d.]+ · top_p [\d.]+ · max \d+ token · seed/);
  assert.equal(linked.container.querySelectorAll('input[type="number"]').length, 1, 'csak az Ismétlés mező látszik');
  await click(toggles[0]);
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'true');
  linked.done();

  const apart = mount(React.createElement(ConfigPanel, configProps({ config: cfg({ linkedParams: false }) }) as never));
  for (const t of [...apart.container.querySelectorAll('[data-params-toggle]')]) {
    assert.equal(t.getAttribute('aria-expanded'), 'true', 'független paramétereknél van mit nézni');
  }
  apart.done();
});

await run('egymodelles mód: egy slot, B nélküli indítás, feleannyi kérés', async () => {
  const patches: Array<Record<string, unknown>> = [];
  const pair = mount(React.createElement(ConfigPanel, configProps({ onChange: (p: Record<string, unknown>) => patches.push(p) }) as never));
  await click(pair.container.querySelector('[data-mode="single"]'));
  assert.deepEqual(patches, [{ singleModel: true }]);
  pair.done();

  const single = mount(
    React.createElement(ConfigPanel, configProps({ config: cfg({ singleModel: true, B: slot({ model: '' }) }) }) as never),
  );
  const text = single.container.textContent ?? '';
  assert.equal(single.container.querySelector('[data-mode="single"]')!.getAttribute('aria-checked'), 'true');
  assert.equal(single.container.querySelectorAll('[data-params-toggle]').length, 1, 'csak egy slot');
  assert.match(text, /A mért modell/);
  assert.doesNotMatch(text, /Azonos paraméterek/, 'az összekötés kapcsolója egy modellnél értelmetlen');
  const start = [...single.container.querySelectorAll('button')].find((b) => /Benchmark indítása/.test(b.textContent ?? ''))!;
  assert.equal(start.disabled, false, 'B modell nélkül is indítható');
  assert.match(text, new RegExp(`${BENCHMARK_TESTS.length * 3} kérés — ${BENCHMARK_TESTS.length} teszt × 1 modell`));
  single.done();
});

await run('feladatprofilok: egy kattintás, a 27 jelölő csak a saját válogatáshoz nyílik ki', async () => {
  const { QA_TEST_KEYS, GENERAL_TEST_KEYS } = await import('./src/benchmarks');
  const chosen: string[][] = [];
  const all = mount(React.createElement(ConfigPanel, configProps({ onSelectTests: (k: string[]) => chosen.push(k) }) as never));
  assert.equal(all.container.querySelector('[data-profile="all"]')!.getAttribute('aria-checked'), 'true');
  assert.equal(all.container.querySelectorAll('[data-category-group]').length, 0, 'profilnál a lista csukva');
  await click(all.container.querySelector('[data-profile="qa"]'));
  assert.deepEqual(chosen.at(-1), QA_TEST_KEYS);
  all.done();

  // A hand-made selection is „Saját”, and its list is open.
  const own = mount(
    React.createElement(
      ConfigPanel,
      configProps({ config: cfg({ enabledTests: GENERAL_TEST_KEYS.slice(0, 3) }), onSelectTests: (k: string[]) => chosen.push(k) }) as never,
    ),
  );
  assert.equal(own.container.querySelector('[data-profile="custom"]')!.getAttribute('aria-checked'), 'true');
  const groups = [...own.container.querySelectorAll('[data-category-group]')];
  assert.ok(groups.length >= 6, `${groups.length} csoport`);
  // The group checkbox adds or removes a whole category at once.
  const qaGroup = own.container.querySelector('[data-category-group="qa"] legend input') as HTMLInputElement;
  await click(qaGroup);
  assert.deepEqual(new Set(chosen.at(-1)), new Set([...GENERAL_TEST_KEYS.slice(0, 3), ...QA_TEST_KEYS]));
  own.done();
});

await run('a pontozótábla minden sora a teszt részleteire mutat', async () => {
  const { default: QualityScoreboard } = await import('./src/components/QualityScoreboard');
  const results = makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 1, bTokens: 1, aSeconds: 1, bSeconds: 1 });
  const m = mount(
    React.createElement(QualityScoreboard, { tests: BENCHMARK_TESTS, aggregates: aggregateAll(results), modelA: 'alpha', modelB: 'beta' }),
  );
  const links = [...m.container.querySelectorAll('a[data-scoreboard-link]')];
  assert.equal(links.length, BENCHMARK_TESTS.length);
  assert.deepEqual(
    links.map((a) => a.getAttribute('href')),
    BENCHMARK_TESTS.map((t) => `#test-${t.id}`),
  );
  // The failure text names the check, not just the finding.
  const sql = BENCHMARK_TESTS.find((t) => t.key === 'qa-sql')!;
  const row = links[BENCHMARK_TESTS.indexOf(sql)].closest('tr')!;
  assert.match(row.textContent ?? '', /lekérdezés/);
  m.done();
});

await run('a VRAM-naplóban a bemelegítés semleges, nem figyelmeztetés', async () => {
  const { default: VramLog } = await import('./src/components/VramLog');
  const m = mount(
    React.createElement(VramLog, {
      entries: [
        { slot: 'A', model: 'alpha', unloaded: [], alreadyLoaded: false, kind: 'warmup', note: 'Bemelegítő kérés: 0,4 mp' },
        // A stored run from before `kind` existed is recognised by its wording.
        { slot: 'B', model: 'beta', unloaded: [], alreadyLoaded: false, note: 'Bemelegítő kérés: 0,5 mp' },
        { slot: 'end', model: '—', unloaded: [], alreadyLoaded: false, note: 'A kontextus 8192 helyett 4096 lett' },
      ],
    }),
  );
  const notes = [...m.container.querySelectorAll('li')].map((li) => li.lastElementChild as HTMLElement);
  assert.match(notes[0].className, /muted/);
  assert.match(notes[1].className, /muted/);
  assert.match(notes[2].className, /amber/);
  assert.match(m.container.textContent ?? '', /Bemelegítés — A modell/);
  assert.doesNotMatch(m.container.querySelectorAll('li')[0].textContent ?? '', /nem volt mit kidobni/);
  m.done();
});

console.log('\nEredmény fül — döntés, tartalomjegyzék, várt és kapott, egymodelles mód');

/** A results set where A is perfect and B answers nothing usable. */
function perfectVsEmpty() {
  return makeResults({
    aContent: (t) => goodAnswer(t.key),
    bContent: () => 'x',
    aTokens: 200,
    bTokens: 200,
    aSeconds: 1,
    bSeconds: 1,
  });
}

await run('a döntés egy mondatban: hány felhasználási esetre felel meg melyik modell', async () => {
  const { decisionSentence, raRe } = await import('./src/components/DecisionBlock');
  const { GATE_PROFILES, evaluateProfile } = await import('./src/lib/gates');
  for (const [n, want] of [[0, 'ra'], [1, 're'], [2, 're'], [3, 'ra'], [6, 'ra'], [10, 're'], [20, 'ra'], [100, 'ra']] as const) {
    assert.equal(raRe(n), want, String(n));
  }
  const aggregates = aggregateAll(perfectVsEmpty());
  const rows = GATE_PROFILES.map((p) => ({ A: evaluateProfile(p, aggregates, 'A'), B: evaluateProfile(p, aggregates, 'B') }));
  const goA = rows.filter((r) => r.A.status === 'GO').length;
  const sentence = decisionSentence(rows, { A: 'alpha', B: 'beta' });
  assert.match(sentence, /^Felhasználási esetenként: alpha /);
  assert.match(sentence, /beta egyikre sem felel meg\.$/);
  if (goA === rows.length) assert.match(sentence, /alpha mindháromra megfelel/);
  assert.equal(
    decisionSentence(rows, { A: 'alpha', B: 'beta' }, true),
    'A futás megszakadt — egyik felhasználási esetre sem dönthető.',
  );
  // One model: one clause.
  assert.doesNotMatch(decisionSentence(rows.map((r) => ({ A: r.A })), { A: 'alpha', B: '' }), /beta|,/);
});

await run('a döntés-blokk profilonként GO / NO-GO-t ad, a bukott kapuk nevével', async () => {
  const { default: DecisionBlock } = await import('./src/components/DecisionBlock');
  const aggregates = aggregateAll(perfectVsEmpty());
  const m = mount(React.createElement(DecisionBlock, { aggregates, modelA: 'alpha', modelB: 'beta', single: false }));
  const profiles = [...m.container.querySelectorAll('[data-decision-profile]')];
  assert.equal(profiles.length, 3);
  assert.match(m.container.textContent ?? '', /NO-GO/);
  assert.match(m.container.textContent ?? '', /bukott: /, 'a NO-GO mellett ott a kapu neve');
  assert.equal(m.container.querySelector('#kapuk-reszletei'), null, 'a teljes kaputábla csak kérésre nyílik');
  await click([...m.container.querySelectorAll('button')].find((b) => /kapuk részletei/.test(b.textContent ?? ''))!);
  assert.ok(m.container.querySelector('#kapuk-reszletei [data-gate-profile]'));
  m.done();

  const one = mount(React.createElement(DecisionBlock, { aggregates, modelA: 'alpha', modelB: 'beta', single: true }));
  assert.doesNotMatch(one.container.textContent ?? '', /beta/, 'egy modellnél nincs B oszlop');
  one.done();
});

await run('a tartalomjegyzék kategóriánként csoportosít, és szűr: mind / eltér / hibás', async () => {
  const { default: ResultToc, filterTests } = await import('./src/components/ResultToc');
  // A perfect on every task, B perfect on the first three only.
  const results = makeResults({
    aContent: (t) => goodAnswer(t.key),
    bContent: (t) => (t.id <= 3 ? goodAnswer(t.key) : 'x'),
    aTokens: 1,
    bTokens: 1,
    aSeconds: 1,
    bSeconds: 1,
  });
  const aggregates = aggregateAll(results);
  const diff = filterTests(BENCHMARK_TESTS, aggregates, 'diff', false);
  const failed = filterTests(BENCHMARK_TESTS, aggregates, 'failed', false);
  assert.ok(diff.every((t) => t.id > 3), 'ahol egyformán hibátlan, az nem „eltér”');
  assert.ok(failed.length >= diff.length);
  assert.equal(filterTests(BENCHMARK_TESTS, aggregates, 'all', false).length, BENCHMARK_TESTS.length);

  let chosen = '';
  const m = mount(
    React.createElement(ResultToc, {
      tests: BENCHMARK_TESTS,
      aggregates,
      single: false,
      filter: 'diff',
      onFilter: (f: string) => {
        chosen = f;
      },
      modelA: 'alpha',
      modelB: 'beta',
    }),
  );
  const links = [...m.container.querySelectorAll('[data-toc-test]')].map((a) => Number(a.getAttribute('data-toc-test')));
  assert.deepEqual(links.sort((x, y) => x - y), diff.map((t) => t.id).sort((x, y) => x - y));
  const { CATEGORIES } = await import('./src/lib/categories');
  for (const cat of new Set(diff.map((t) => t.category))) {
    assert.match(m.container.textContent ?? '', new RegExp(CATEGORIES[cat].label), 'kategóriánként csoportosít');
  }
  assert.match(m.container.textContent ?? '', /alpha: hibátlan, beta: /, 'a pontok jelentése szövegben is');
  await click(m.container.querySelector('[data-toc-filter="all"]'));
  assert.equal(chosen, 'all');
  m.done();
});

await run('várt és kapott: szempontonként a két modell, a hibánál a lelettel', async () => {
  const { default: EvaluationDetails } = await import('./src/components/EvaluationDetails');
  const test = BENCHMARK_TESTS.find((t) => t.key === 'arithmetic')!;
  const aggregates = aggregateAll(
    makeResults({ aContent: () => goodAnswer('arithmetic'), bContent: () => '1. 12\n2. 3', aTokens: 1, bTokens: 1, aSeconds: 1, bSeconds: 1 }),
  );
  const a = aggregates.find((x) => x.testId === test.id && x.slot === 'A');
  const b = aggregates.find((x) => x.testId === test.id && x.slot === 'B');
  const m = mount(React.createElement(EvaluationDetails, { test, a, b, modelA: 'alpha', modelB: 'beta' }));
  const table = m.container.querySelector('[data-testid="expected-actual"]')!;
  assert.match(table.textContent ?? '', /Várt és kapott/);
  const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent);
  assert.deepEqual(headers, ['Várt', 'alpha — kapott', 'beta — kapott'], 'a szabályoszlop alapból csukva');
  const rows = [...table.querySelectorAll('tbody tr[data-criterion]')];
  assert.equal(rows.length, test.validate!('').criteria!.length);
  const bFinding = rows.map((r) => r.querySelectorAll('td')[1]?.textContent ?? '').join(' ');
  assert.match(bFinding, /lett|nincs|hiányzik/, `B lelete látszik: ${bFinding}`);
  assert.match(table.textContent ?? '', /futásonként/, 'három ismétlés pontjai külön');
  m.done();
});

await run('a nyers válaszok a táblázat alá csukódnak; egy modellnél egy kártya', async () => {
  const { default: ResultsGrid } = await import('./src/components/ResultsGrid');
  const aggregates = aggregateAll(perfectVsEmpty());
  const tests = BENCHMARK_TESTS.slice(0, 2);
  const props = { tests, aggregates, modelA: 'alpha', modelB: 'beta', repeats: 3, stamp: { finishedAt: null, settings: '' } };
  const pair = mount(React.createElement(ResultsGrid, props));
  assert.equal(pair.container.querySelectorAll('[data-testid="expected-actual"]').length, 2);
  assert.equal(pair.container.querySelectorAll('[role="region"]').length, 0, 'a válaszdobozok alapból csukva');
  await click([...pair.container.querySelectorAll('button')].find((b) => /A két válasz szövege/.test(b.textContent ?? ''))!);
  assert.equal(pair.container.querySelectorAll('[role="region"]').length, 2);
  pair.done();

  const one = mount(React.createElement(ResultsGrid, { ...props, single: true }));
  await click([...one.container.querySelectorAll('button')].find((b) => /A válasz szövege/.test(b.textContent ?? ''))!);
  assert.equal(one.container.querySelectorAll('[role="region"]').length, 1);
  assert.doesNotMatch(one.container.textContent ?? '', /beta/);
  one.done();
});

await run('egymodelles verdikt: a modell saját számai, összevetés nélkül', () => {
  const results = perfectVsEmpty().filter((r) => r.slot === 'A');
  const s = scenario(results);
  const input = { ...s, single: true };
  const v = buildVerdict(headlineMetrics(input), { A: 'alpha', B: '' }, input);
  assert.match(v.headline, /^alpha: \d+\/\d+ pont \(\d+%\) — egymodelles mérés\.$/);
  assert.match(v.caveat, /viszonyítási pont nélkül/);
  const m = mount(React.createElement(VerdictHero, { input, modelA: 'alpha', modelB: '' }));
  assert.equal(m.container.querySelectorAll('.bg-emerald-400').length, 0, 'nincs B sor a csempéken');
  assert.doesNotMatch(m.container.textContent ?? '', /szor|szer|ször|kevesebb|gyorsabb/, 'nincs mihez arányítani');
  m.done();
});

await run('egymodelles kártya és táblák: nincs „vs”, nincs B oszlop', async () => {
  const { default: QualityScoreboard } = await import('./src/components/QualityScoreboard');
  const { default: CategoryProfile } = await import('./src/components/CategoryProfile');
  const results = perfectVsEmpty().filter((r) => r.slot === 'A');
  const s = scenario(results);
  const card = mount(
    React.createElement(SummaryCard, {
      config: cfg({ B: slot({ model: '' }) }),
      tests: BENCHMARK_TESTS,
      skipped: [],
      results,
      aggregates: s.aggregates,
      summaryA: s.summaryA,
      summaryB: summarise(results, 'B', ''),
      finishedAt: null,
      rig: null,
      single: true,
    }),
  );
  assert.match(card.container.textContent ?? '', /egymodelles mérés/);
  assert.doesNotMatch(card.container.textContent ?? '', /\bvs\b/);
  assert.match(card.container.textContent ?? '', new RegExp(`${BENCHMARK_TESTS.length * 3} kérés`));
  card.done();
  const board = mount(React.createElement(QualityScoreboard, { tests: BENCHMARK_TESTS, aggregates: s.aggregates, modelA: 'alpha', modelB: '', single: true }));
  assert.equal(board.container.querySelectorAll('thead th').length, 2);
  board.done();
  const cats = mount(React.createElement(CategoryProfile, { aggregates: s.aggregates, modelA: 'alpha', modelB: '', single: true }));
  assert.equal(cats.container.querySelectorAll('.bg-emerald-500\\/35').length, 0);
  cats.done();
});

console.log('\nbukott kérések, gondolkodó mód, feladatszintű minőségi döntés');

/** A's routing answers: the whole budget spent thinking, nothing returned. */
function exhaustedOnRouting(): TestResult[] {
  const routing = BENCHMARK_TESTS.find((t) => t.key === 'routing')!;
  return makeResults({
    aContent: () => 'x',
    bContent: (t) => (t.key === 'routing' ? GOOD_ROUTING : 'x'),
    aTokens: 200,
    bTokens: 200,
    aSeconds: 2,
    bSeconds: 2,
  }).map((r) =>
    r.slot === 'A' && r.testId === routing.id
      ? { ...r, success: false, content: '', finishReason: 'length', reasoningContent: 'Gondolkodom…', completionTokens: 4096 }
      : r,
  );
}

await run('egy elbukott feladat nem dönti el a minőséget, akárhány szempontja van', async () => {
  // The 2026-08-20 run in miniature: one task's empty answers zeroed seven
  // criteria at once, and the criterion-level sign test called it (7:0, p =
  // 0.016). Counted by task it is one task — no claim.
  const { pairedCriteria } = await import('./src/lib/stats');
  const s = scenario(exhaustedOnRouting());
  const crit = pairedCriteria(s.aggregates);
  assert.ok(crit.bOnly >= 7 && signTestP(crit.aOnly, crit.bOnly) < 0.05, 'szempontszinten még „kimutatható” lenne');
  const quality = s.metrics.find((m) => m.key === 'quality')!;
  assert.notEqual(quality.aRaw, quality.bRaw);
  assert.equal(quality.winner, 'tie');
  assert.deepEqual([quality.discordant?.aOnly, quality.discordant?.bOnly], [0, 1]);
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.headline, /1 feladaton múlik \(0:1\)/);
  assert.doesNotMatch(v.headline, /vezet/);
});

await run('a bukott kérés tokenje is beleszámít az összegbe és a párosításba', async () => {
  const { pairedComparison } = await import('./src/lib/verdict');
  const results = exhaustedOnRouting();
  const runs = BENCHMARK_TESTS.length * 3;
  assert.equal(summarise(results, 'A', 'alpha').totalCompletionTokens, (runs - 3) * 200 + 3 * 4096);
  assert.equal(summarise(results, 'B', 'beta').totalCompletionTokens, runs * 200);
  const all = pairedComparison(results, (r) => r.completionTokens, false, true)!;
  assert.equal(all.n, BENCHMARK_TESTS.length, 'a bukott feladat is párba kerül');
  assert.equal(all.losses, 1);
  const answered = pairedComparison(results, (r) => r.completionTokens, false)!;
  assert.equal(answered.n, BENCHMARK_TESTS.length - 1, 'a válaszidő-típusú párosítás továbbra is csak a sikereseket nézi');
  const s = scenario(results);
  assert.match(s.metrics.find((m) => m.key === 'tokens')!.hint ?? '', /bukottaké is/);
});

await run('a gondolkodásra elfogyott keretet és az eltérő gondolkodási módot is kimondja', async () => {
  const { thinkingProfile, thinkingWarning } = await import('./src/lib/thinking');
  // Exhausted budget, same (non-thinking) mode otherwise: the empty answers are named.
  const s = scenario(exhaustedOnRouting());
  assert.deepEqual(thinkingProfile(s.results, 'A'), { runs: BENCHMARK_TESTS.length * 3, thinking: 3, exhausted: 3 });
  const v = buildVerdict(s.metrics, { A: 'alpha', B: 'beta' }, s);
  assert.match(v.warning ?? '', /az alpha 3 kérésnél a teljes Max token keretet gondolkodásra fordította/);
  assert.doesNotMatch(v.warning ?? '', /Nem azonos/);
  // A thinks everywhere, B nowhere: not the same measurement.
  const mixed = makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 900, bTokens: 90, aSeconds: 9, bSeconds: 1 })
    .map((r) => (r.slot === 'A' ? { ...r, reasoningTokens: 700 } : r));
  const ms = scenario(mixed);
  const mv = buildVerdict(ms.metrics, { A: 'alpha', B: 'beta' }, ms);
  const n = BENCHMARK_TESTS.length * 3;
  assert.match(mv.warning ?? '', new RegExp(`Nem azonos gondolkodási módban mértél: az alpha ${n}/${n} kérésnél gondolkodott, a beta egyszer sem`));
  // Both think: nothing to warn about.
  const both = mixed.map((r) => ({ ...r, reasoningTokens: 700 }));
  const bs = scenario(both);
  assert.equal(buildVerdict(bs.metrics, { A: 'alpha', B: 'beta' }, bs).warning, undefined);
  // A single-model run only hears about its own empty answers.
  assert.equal(thinkingWarning({ runs: 3, thinking: 3, exhausted: 0 }, undefined, { A: 'alpha', B: '' }), undefined);
  // And the warning is on screen, not in small print.
  const hero = mount(React.createElement(VerdictHero, { input: ms, modelA: 'alpha', modelB: 'beta' }));
  assert.match(hero.container.querySelector('[data-testid="verdict-warning"]')?.textContent ?? '', /Nem azonos gondolkodási/);
  hero.done();
});

console.log('\nismételhetőség');

await run('bájtra azonos és azonos pontszámú feladatok — a metamorf ismétlés kimarad', async () => {
  const { reproducibility, describeRepro } = await import('./src/lib/repro');
  const routing = BENCHMARK_TESTS.find((t) => t.key === 'routing')!;
  const sql = BENCHMARK_TESTS.find((t) => t.key === 'qa-sql')!;
  const n = BENCHMARK_TESTS.length;
  // The qwq-32b pattern: round 1 differs on every task, rounds 2 and 3 agree.
  // On routing the difference is the decision too: round 1 answered, the rest failed.
  const results = makeResults({ aContent: () => 'x', bContent: () => 'x', aTokens: 100, bTokens: 100, aSeconds: 1, bSeconds: 1 })
    .map((r) => (r.slot === 'A' && r.runIndex === 0 ? { ...r, content: 'x ', reasoningContent: 'első kör' } : r))
    .map((r) => (r.slot === 'A' && r.testId === routing.id ? (r.runIndex === 0 ? { ...r, content: GOOD_ROUTING } : { ...r, success: false, content: '' }) : r));
  const aggs = aggregateAll(results);
  const a = reproducibility(results, aggs, 'A')!;
  assert.deepEqual(a, { repeats: 3, tasks: n, identical: 0, sameScore: n - 1, skippedMetamorphic: 0 });
  const b = reproducibility(results, aggs, 'B')!;
  assert.deepEqual([b.identical, b.sameScore], [n, n]);
  assert.equal(describeRepro(a), `bájtra azonos 0/${n} feladat · azonos pontszám ${n - 1}/${n}`);
  // A metamorphic task's repeats are meant to differ: left out, and said so.
  const meta = results.map((r) => (r.testId === sql.id && r.runIndex > 0 ? { ...r, variant: r.runIndex } : r));
  const m = reproducibility(meta, aggregateAll(meta), 'B')!;
  assert.deepEqual([m.tasks, m.identical, m.skippedMetamorphic], [n - 1, n - 1, 1]);
  assert.match(describeRepro(m), /1 metamorf feladat kimarad/);
  // One repeat: nothing to compare.
  assert.equal(reproducibility(results.filter((r) => r.runIndex === 0), aggs, 'A'), undefined);

  // The run report shows it per model.
  const { default: ReportMeta } = await import('./src/components/ReportMeta');
  const view = mount(
    React.createElement(ReportMeta, {
      config: cfg({ A: slot({ model: 'alpha', temperature: 0 }), B: slot({ model: 'beta', temperature: 0 }) }),
      summaryA: summarise(results, 'A', 'alpha'),
      summaryB: summarise(results, 'B', 'beta'),
      finishedAt: new Date(),
      testCount: n,
      skipped: [],
      repro: { A: a, B: b },
    }),
  );
  const note = view.container.querySelector('[data-testid="repro-note"]')?.textContent ?? '';
  assert.match(note, /3 kör/);
  assert.match(note, new RegExp(`alpha: bájtra azonos 0/${n} feladat · azonos pontszám ${n - 1}/${n}`));
  assert.match(note, new RegExp(`beta: bájtra azonos ${n}/${n}`));
  view.done();
});

console.log(
  failures === 0
    ? '\nminden ellenőrzés lefutott hibátlanul\n'
    : `\n${failures} ellenőrzés bukott el\n`,
);
process.exit(failures === 0 ? 0 : 1);
