/**
 * Tests for the run archive and the publishable dashboard.
 *
 *     npm test
 *
 * The dashboard is generated HTML with hand-written JavaScript inside it, which
 * is exactly the kind of code that rots without anyone noticing — nothing in the
 * TypeScript build checks it. So it is loaded into jsdom here, given a stubbed
 * `fetch` for runs.json, and asserted on like a real page: does it render the
 * runs, does it open a detail view, does it show the caveats.
 */

import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { BENCHMARK_TESTS, ALL_TEST_KEYS } from './src/benchmarks.js';
import {
  buildRunExport,
  buildRunView,
  parseRunExport,
  RUN_FORMAT,
  type RunView,
} from './src/lib/runArchive.js';
import { buildDashboardData, buildDashboardHtml } from './src/lib/publicDashboard.js';
import { aggregateAll, qualityScore } from './src/lib/stats.js';
import type { RunConfig, SlotConfig, TestResult } from './src/types.js';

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
  apiKey: 'titkos-kulcs',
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

/** Correct answers where it is cheap, so one side actually scores. */
function answer(key: string): string {
  switch (key) {
    case 'arithmetic':
      return '50, 18, 60';
    case 'hungarian-suffixes':
      return 'Google-lel, Bachhal, Rousseau-val, Excellel';
    case 'needle':
      return 'A jelenlegi nyitókód NARANCS-7391.';
    default:
      return 'x';
  }
}

function results(config: RunConfig, repeats = 2): TestResult[] {
  const out: TestResult[] = [];
  const tests = BENCHMARK_TESTS.filter((t) => config.enabledTests.includes(t.key));
  for (const test of tests) {
    for (const s of ['A', 'B'] as const) {
      for (let i = 0; i < repeats; i++) {
        out.push({
          testId: test.id,
          slot: s,
          model: s === 'A' ? 'alpha' : 'beta',
          runIndex: i,
          success: true,
          content: s === 'A' ? answer(test.key) : 'ez nem válasz',
          reasoningContent: s === 'B' ? 'Hosszan gondolkodom rajta…' : undefined,
          durationMs: s === 'A' ? 2000 : 6000,
          promptTokens: 100,
          completionTokens: s === 'A' ? 200 : 800,
          totalTokens: 300,
          tokensPerSecond: s === 'A' ? 100 : 133,
          estimated: false,
          startedAt: Date.now(),
          runtime: { name: 'llama.cpp-cuda', version: 'v2.28.2', quant: 'Q4_K_M' },
        });
      }
    }
  }
  return out;
}

function view(over: Partial<RunConfig> = {}, id = 'run-1', when = '2026-08-10T12:00:00Z'): RunView {
  const config = cfg(over);
  return buildRunView({
    id,
    finishedAt: new Date(when),
    config,
    results: results(config),
    prepLog: [{ slot: 'A', model: 'alpha', unloaded: ['beta'], alreadyLoaded: false }],
    rig: { source: 'file', cpu: 'Ryzen 9', ramGb: 64, gpus: [{ name: 'RTX 4090', vramGb: 24 }] },
  });
}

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

/* ------------------------------------------------------------ view model - */

console.log('\nfutás-nézet');

await run('a nézet pontszáma megegyezik az alkalmazáséval', () => {
  const config = cfg();
  const rs = results(config);
  const v = buildRunView({
    id: 'x',
    finishedAt: new Date(),
    config,
    results: rs,
    prepLog: [],
    rig: null,
  });
  // The dashboard cannot re-score anything, so this equality is the only thing
  // standing between a published number and a wrong one.
  const expected = qualityScore(aggregateAll(rs), 'A');
  assert.equal(v.A.score.earned, expected.earned);
  assert.equal(v.A.score.possible, expected.possible);
  assert.ok(v.A.score.earned > v.B.score.earned, 'az A oldalnak jobbnak kell lennie');
});

await run('minden feladat minden szempontja benne van a nézetben', () => {
  const v = view();
  assert.equal(v.tests.length, BENCHMARK_TESTS.length);
  for (const t of v.tests) {
    assert.ok(t.A, `${t.key}: hiányzik az A oldal`);
    assert.ok(t.A!.criteria.length > 0, `${t.key}: nincs egyetlen szempont sem`);
    for (const c of t.A!.criteria) {
      assert.ok(c.rule.length > 10, `${t.key} / ${c.label}: hiányos szabály`);
      assert.ok(typeof c.passedRuns === 'number');
    }
  }
});

await run('az API kulcs soha nem kerül a nézetbe', () => {
  const v = view();
  assert.equal(v.config.apiKey, '');
  assert.doesNotMatch(JSON.stringify(v), /titkos-kulcs/);
});

await run('a részleges futás és az eltérő paraméterek átjönnek', () => {
  const v = view({
    enabledTests: ['strict-json', 'arithmetic'],
    linkedParams: false,
    B: slot({ model: 'beta', maxTokens: 1024 }),
  });
  assert.equal(v.tests.length, 2);
  assert.equal(v.skipped.length, BENCHMARK_TESTS.length - 2);
  assert.equal(v.controlled, false);
  assert.ok(v.paramDifferences.some((d) => d.label === 'Max token'));
});

await run('a gondolatmenet is bekerül a válaszok közé', () => {
  const v = view();
  const withReasoning = v.responses.filter((r) => r.reasoningContent);
  assert.ok(withReasoning.length > 0, 'a B oldal gondolatmenetének meg kell lennie');
});

/* ------------------------------------------------------------ round trip - */

console.log('\nexport és visszatöltés');

await run('egy exportált futás visszatölthető', () => {
  const v = view();
  const config = cfg();
  const rs = results(config);
  const file = buildRunExport(v, { config, results: rs, prepLog: [], rig: null });

  assert.equal(file.format, RUN_FORMAT);
  assert.equal(file.raw.config.apiKey, '', 'a nyers blokkból is ki kell esnie a kulcsnak');

  const restored = parseRunExport(JSON.parse(JSON.stringify(file)));
  assert.ok(restored, 'a fájlnak visszatölthetőnek kell lennie');
  assert.equal(restored!.meta.modelA, 'alpha');
  assert.equal(restored!.meta.modelB, 'beta');
  assert.equal(restored!.payload.results.length, rs.length, 'minden futás megmarad');
  assert.equal(restored!.meta.scoreA.earned, v.A.score.earned);
});

await run('idegen vagy csonka fájlt nem fogad el', () => {
  assert.equal(parseRunExport({ format: 'valami-mas' }), null);
  assert.equal(parseRunExport({ format: RUN_FORMAT, run: view() }), null, 'raw nélkül nem elég');
  assert.equal(parseRunExport(null), null);
});

/* -------------------------------------------------------------- dashboard */

console.log('\npublikus dashboard');

const html = buildDashboardHtml();
const data = buildDashboardData([
  view({}, 'run-1', '2026-08-10T12:00:00Z'),
  view({ linkedParams: false, B: slot({ model: 'beta', maxTokens: 1024 }) }, 'run-2', '2026-08-12T12:00:00Z'),
]);

await run('a HTML önálló — nincs benne külső hivatkozás', () => {
  assert.doesNotMatch(html, /<script[^>]+src=/i, 'nem tölthet be külső szkriptet');
  assert.doesNotMatch(html, /<link[^>]+stylesheet/i, 'nem tölthet be külső stíluslapot');
  assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org)/i, 'nincs külső URL a CDN-ekhez');
  assert.match(html, /fetch\('\.\/runs\.json'/, 'az adatot a szomszédos fájlból olvassa');
});

await run('az adatfájl a legfrissebb futással kezd', () => {
  assert.equal(data.runs.length, 2);
  assert.equal(data.runs[0].id, 'run-2');
});

/** Boots the generated page in jsdom with runs.json served from memory. */
async function boot(payload: unknown, protocol = 'http:') {
  const dom = new JSDOM(html, {
    url: `${protocol}//localhost/index.html`,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // jsdom has no layout, so scrolling to the top of a detail view reports
      // "not implemented" on stderr. Not what is under test.
      (window as unknown as { scrollTo: unknown }).scrollTo = () => {};
      (window as unknown as { fetch: unknown }).fetch = () =>
        payload === null
          ? Promise.reject(new Error('Failed to fetch'))
          : Promise.resolve({
              ok: true,
              json: () => Promise.resolve(JSON.parse(JSON.stringify(payload))),
            });
    },
  });
  // Let the fetch promise chain and the first render settle.
  await new Promise((r) => setTimeout(r, 30));
  return dom;
}

await run('a lista minden futást kirajzol', async () => {
  const dom = await boot(data);
  const text = dom.window.document.body.textContent ?? '';
  assert.match(text, /alpha/);
  assert.match(text, /beta/);
  const rows = dom.window.document.querySelectorAll('tbody tr');
  assert.ok(rows.length >= 2, `csak ${rows.length} sor jelent meg`);
  dom.window.close();
});

await run('az eltérő paraméterek jelzése megjelenik a listán', async () => {
  const dom = await boot(data);
  assert.match(dom.window.document.body.textContent ?? '', /eltérő paraméterek/);
  dom.window.close();
});

await run('egy futásra kattintva megnyílik a részletes nézet', async () => {
  const dom = await boot(data);
  const cell = dom.window.document.querySelector('[data-act="open"]') as HTMLElement | null;
  assert.ok(cell, 'kell lennie megnyitható sornak');
  cell!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 20));

  const text = dom.window.document.body.textContent ?? '';
  assert.match(text, /Vissza a listához/);
  assert.match(text, /A futás körülményei/);
  assert.match(text, /Feladatonkénti eredmény/);
  // Every test title, and the scoring rules, have to be on the page — that is
  // the whole point of publishing it.
  for (const t of BENCHMARK_TESTS) {
    assert.ok(text.includes(t.title), `hiányzik a részletes nézetből: ${t.title}`);
  }
  assert.match(text, /Gondolatmenet/, 'a gondolatmenetnek lenyithatónak kell lennie');
  dom.window.close();
});

await run('a részletes nézet átviszi a sebesség-szekciót is', async () => {
  const dom = await boot(data);
  (dom.window.document.querySelector('[data-act="open"]') as HTMLElement).dispatchEvent(
    new dom.window.MouseEvent('click', { bubbles: true }),
  );
  await new Promise((r) => setTimeout(r, 20));
  const app = dom.window.document.getElementById('app')!;
  const text = app.textContent ?? '';

  assert.match(text, /Sebesség és válaszidő/);
  assert.match(text, /Generálási sebesség/);
  assert.match(text, /Válaszidő tesztenként/);
  assert.match(text, /Fej-fej mellett/);
  assert.match(text, /Medián sebesség/);
  assert.match(text, /Futások közti szórás/);
  assert.match(text, /Sikeres kérés/);

  // Two single-metric charts plus the per-test grouped one.
  assert.ok(app.querySelectorAll('.chart svg rect').length >= 4, 'kell lennie oszlopoknak');
  // One pair of bars per test in the grouped chart.
  const charts = app.querySelectorAll('.chart svg');
  const grouped = charts[charts.length - 1];
  assert.ok(
    grouped.querySelectorAll('rect').length >= BENCHMARK_TESTS.length * 2,
    'tesztenként két oszlop',
  );
  dom.window.close();
});

await run('a zajon belüli sebességkülönbséget nem nevezi győzelemnek', async () => {
  // Same speed on both sides: the banner must warn instead of declaring a winner.
  const flat = view();
  flat.A.tokensPerSecond = 100;
  flat.B.tokensPerSecond = 100.5;
  flat.A.tpsSpreadPct = 8;
  flat.B.tpsSpreadPct = 8;
  const dom = await boot(buildDashboardData([flat]));
  (dom.window.document.querySelector('[data-act="open"]') as HTMLElement).dispatchEvent(
    new dom.window.MouseEvent('click', { bubbles: true }),
  );
  await new Promise((r) => setTimeout(r, 20));
  const text = dom.window.document.getElementById('app')?.textContent ?? '';
  assert.match(text, /a zajon belül van/);
  assert.doesNotMatch(text, /valódi különbségnek tűnik/);
  dom.window.close();
});

await run('a részletes nézet kiírja a pontozás szabályait', async () => {
  const dom = await boot(data);
  (dom.window.document.querySelector('[data-act="open"]') as HTMLElement).dispatchEvent(
    new dom.window.MouseEvent('click', { bubbles: true }),
  );
  await new Promise((r) => setTimeout(r, 20));
  const text = dom.window.document.body.textContent ?? '';
  const sample = BENCHMARK_TESTS.find((t) => t.key === 'arithmetic')!.validate!('').criteria![0];
  assert.ok(text.includes(sample.rule), 'a szempont szabályának olvashatónak kell lennie');
  dom.window.close();
});

async function openFirst(payload: unknown) {
  const dom = await boot(payload);
  (dom.window.document.querySelector('[data-act="open"]') as HTMLElement).dispatchEvent(
    new dom.window.MouseEvent('click', { bubbles: true }),
  );
  await new Promise((r) => setTimeout(r, 20));
  return dom;
}

await run('a nézet hordozza a kategóriaprofilt és a minőségi összevetést', () => {
  const v = view();
  assert.ok(v.categories && v.categories.length > 0, 'nincs kategóriaprofil');
  const sum = (s: 'A' | 'B') => v.categories!.reduce((n, c) => n + c[s].earned, 0);
  assert.equal(sum('A'), v.A.score.earned, 'a kategóriák összege az összpontszám');
  assert.equal(sum('B'), v.B.score.earned);
  assert.ok(v.quality, 'nincs minőségi összevetés');
  assert.equal(v.quality!.aOnly + v.quality!.bOnly > 0, true);
});

await run('a részletes nézet kirajzolja a kategóriaprofilt', async () => {
  const dom = await openFirst(data);
  const text = dom.window.document.body.textContent ?? '';
  assert.match(text, /Kategóriaprofil/);
  assert.ok(dom.window.document.querySelectorAll('.catrow').length >= 2);
  dom.window.close();
});

await run('metamorf futásnál a nézet és a részletes oldal is kimondja, hol mozdult a pontszám', async () => {
  const config = cfg({ metamorphic: true });
  const sql = BENCHMARK_TESTS.find((t) => t.key === 'qa-sql')!;
  const rs = results(config).map((r) => {
    const t = BENCHMARK_TESTS.find((x) => x.id === r.testId)!;
    if (!t.variant || r.runIndex === 0) {
      return t === sql && r.slot === 'A' ? { ...r, content: '1. 7\n2. 3\n3. 2\n4. 1' } : r;
    }
    // A answers the canonical SQL table right and the shuffled one wrong.
    return { ...r, variant: r.runIndex, ...(t === sql && r.slot === 'A' ? { content: '1. 5\n2. 3\n3. 3\n4. 1' } : {}) };
  });
  const v = buildRunView({ id: 'meta', finishedAt: new Date('2026-08-14T12:00:00Z'), config, results: rs, prepLog: [], rig: null });
  assert.ok(v.metamorphic, 'nincs metamorf összegzés');
  assert.deepEqual(v.metamorphic!.A.shifted.map((s) => s.title), [sql.title]);
  assert.ok(v.responses.some((r) => r.variant === 1), 'a válaszok hordozzák a változat számát');
  const dom = await openFirst(buildDashboardData([v]));
  const note = dom.window.document.querySelector('.notice.metamorphic');
  assert.ok(note, 'nincs metamorf megjegyzés az oldalon');
  assert.match(note!.textContent ?? '', /1 tesztnél mozdult a pontszám/);
  assert.match(note!.textContent ?? '', new RegExp(sql.title));
  dom.window.close();
});

await run('sima futásnál nincs metamorf összegzés', async () => {
  assert.equal(view().metamorphic, undefined);
  const dom = await openFirst(data);
  assert.equal(dom.window.document.querySelector('.notice.metamorphic'), null);
  dom.window.close();
});

await run('a részletes nézet kirajzolja a minőségkapukat', async () => {
  const dom = await openFirst(data);
  const text = dom.window.document.body.textContent ?? '';
  assert.match(text, /Minőségkapuk/);
  assert.equal(dom.window.document.querySelectorAll('tr.gate-profile').length, data.runs[0].gates!.length);
  assert.match(text, /Tesztelői asszisztens/);
  dom.window.close();
});

await run('a nem kimutatható minőségi különbséget a csempe nem emeli ki', async () => {
  // Same run, but the decision says „tie”: the tile must not colour a side.
  const tied = JSON.parse(JSON.stringify(data));
  for (const r of tied.runs) r.quality = { aOnly: 3, bOnly: 1, p: 0.625, winner: 'tie', note: '4 feladaton tér el (3:1) — nem kimutatható' };
  const dom = await openFirst(tied);
  const tile = [...dom.window.document.querySelectorAll('.tile')].find((t) => /Minőség/.test(t.textContent ?? ''))!;
  assert.equal(tile.querySelectorAll('.ca, .cb').length, 0, 'egyik oldal sem lehet kiemelve');
  assert.match(tile.textContent ?? '', /nem kimutatható/);
  dom.window.close();

  // And a real lead still is highlighted.
  const lead = JSON.parse(JSON.stringify(data));
  for (const r of lead.runs) r.quality = { aOnly: 9, bOnly: 0, p: 0.004, winner: 'A' };
  const dom2 = await openFirst(lead);
  const tile2 = [...dom2.window.document.querySelectorAll('.tile')].find((t) => /Minőség/.test(t.textContent ?? ''))!;
  assert.equal(tile2.querySelectorAll('.ca').length, 1);
  dom2.window.close();
});

await run('két futás kijelölve megjelenik az összevetés', async () => {
  const dom = await boot(data);
  const boxes = dom.window.document.querySelectorAll('[data-act="sel"]');
  assert.ok(boxes.length >= 2);
  for (const box of [boxes[0], boxes[1]]) {
    (box as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.match(dom.window.document.body.textContent ?? '', /Két futás összevetése/);
  dom.window.close();
});

await run('a trend-diagram kirajzolódik két futásból', async () => {
  const dom = await boot(data);
  // Scoped to #app on purpose: body.textContent also concatenates the inline
  // <script>, so a match there proves nothing about what was rendered.
  const text = dom.window.document.getElementById('app')?.textContent ?? '';
  assert.match(text, /Időbeli alakulás/);
  assert.ok(dom.window.document.querySelector('.chart svg'), 'kell lennie SVG-nek');
  assert.ok(
    dom.window.document.querySelectorAll('.chart svg path').length >= 3,
    'három mérőszámhoz három vonal',
  );
  assert.doesNotMatch(text, /legalább két futásban/, 'két futásnál nincs magyarázó üzenet');
  dom.window.close();
});

await run('egyetlen futásnál megmondja, miért nincs diagram', async () => {
  // The reported symptom: the chart is simply absent and nothing says why.
  const single = buildDashboardData([view({}, 'only', '2026-08-10T12:00:00Z')]);
  const dom = await boot(single);
  const text = dom.window.document.getElementById('app')?.textContent ?? '';
  assert.equal(dom.window.document.querySelectorAll('.chart svg').length, 0);
  assert.match(text, /legalább két futásban/, 'ki kell mondani a szabályt');
  assert.match(text, /alpha: 1 futás/, 'modellenként ki kell írni a darabszámot');
  dom.window.close();
});

await run('két futás két különböző modellel szintén magyarázatot kap', async () => {
  // Two runs, no shared model name — the case that looks most like a bug.
  const a = view({}, 'r-a', '2026-08-10T12:00:00Z');
  const b = view({ A: slot({ model: 'gamma' }), B: slot({ model: 'delta' }) }, 'r-b', '2026-08-11T12:00:00Z');
  const dom = await boot(buildDashboardData([a, b]));
  const text = dom.window.document.getElementById('app')?.textContent ?? '';
  assert.equal(dom.window.document.querySelectorAll('.chart svg').length, 0);
  assert.match(text, /legalább két futásban/);
  assert.match(text, /gamma: 1 futás/);
  dom.window.close();
});

await run('file:// alól érthető hibaüzenetet ad, nem üres oldalt', async () => {
  const dom = await boot(null, 'file:');
  const text = dom.window.document.body.textContent ?? '';
  assert.match(text, /nem nyitható meg közvetlenül a fájlrendszerről/);
  assert.match(text, /http\.server/, 'mondja meg, mit írjon be');
  dom.window.close();
});

await run('rossz formátumú adatfájlt nem próbál megjeleníteni', async () => {
  const dom = await boot({ format: 'valami-mas', runs: [] });
  assert.match(dom.window.document.body.textContent ?? '', /nem tölthető be|nem ehhez a felülethez/);
  dom.window.close();
});

await run('a részletes nézet a döntéssel kezd: profilonként GO / NO-GO, a bukott kapukkal', async () => {
  const dom = await openFirst(data);
  const doc = dom.window.document;
  const decision = doc.querySelector('[data-testid="decision"]');
  assert.ok(decision, 'nincs döntés-blokk');
  // Before the tiles, the charts and every other card.
  const cards = [...doc.querySelectorAll('.card')];
  assert.equal(cards[0], decision, 'a döntés az első kártya');
  for (const g of data.runs[0].gates!) assert.match(decision!.textContent ?? '', new RegExp(g.name));
  const failed = data.runs[0].gates!.flatMap((g) => [g.A, g.B]).filter((x) => x?.status === 'NO-GO');
  if (failed.length) assert.match(decision!.textContent ?? '', /bukott:/);
  dom.window.close();
});

await run('a fej-fej tábla egy alapra számol, „-szor/-szer” formában', async () => {
  const dom = await openFirst(data);
  const text = dom.window.document.body.textContent ?? '';
  assert.doesNotMatch(text, /[AB] \+\d/, 'nincs több „A +136,7%” forma');
  assert.match(text, /[AB] (\d+(,\d)?-(szor|szer|ször)|\d+%-kal) jobb|azonos/);
  dom.window.close();
});

await run('telefonon a futáslista kártyákra bomlik, nem lóg ki', async () => {
  const dom = await boot(data);
  const doc = dom.window.document;
  const table = doc.querySelector('table.runs');
  assert.ok(table, 'a futáslista táblája jelölve van');
  const labels = [...table!.querySelectorAll('tbody tr:first-child td[data-l]')].map((td) => td.getAttribute('data-l'));
  assert.deepEqual(labels, ['Időpont', 'Modellek', 'Minőség', 'Sebesség', 'Válaszidő', 'Token', 'Jelzések']);
  assert.match(doc.querySelector('style')!.textContent ?? '', /table\.runs tr\{display:grid/);
  const box = table!.querySelector('input[type="checkbox"]');
  assert.match(box?.getAttribute('aria-label') ?? '', /Kijelölés összevetéshez/);
  dom.window.close();
});

/** A single-model run, stored the way the CLI and the app store one: empty B. */
function singleView(): RunView {
  const config = cfg({ B: { ...cfg().B, model: '' } });
  return buildRunView({
    id: 'single-1',
    finishedAt: new Date('2026-11-30T09:00:00Z'),
    config,
    results: results(config).filter((r) => r.slot === 'A'),
    prepLog: [],
    rig: null,
  });
}

await run('egymodelles futás: a nézet jelöli, és nem gyárt minőségi összevetést', () => {
  const v = singleView();
  assert.equal(v.single, true);
  assert.equal(v.quality, undefined, 'egy modellnél nincs kinek a javára dönteni');
  assert.deepEqual(v.paramDifferences, []);
  assert.ok(v.gates!.every((g) => g.A && !g.B));
});

await run('egymodelles futás a dashboardon: egy oszlop, „egymodelles mérés”, nincs „vs”', async () => {
  const payload = buildDashboardData([singleView()]);
  const dom = await boot(payload);
  const list = dom.window.document.querySelector('table.runs')!.textContent ?? '';
  assert.match(list, /egymodelles mérés/);
  dom.window.close();
  const detail = await openFirst(payload);
  const doc = detail.window.document;
  // #app, not body: the page's own script is in the body's text too.
  const text = doc.querySelector('#app')!.textContent ?? '';
  assert.match(text, /egymodelles mérés/);
  assert.match(text, /mennyit hozott a modell\./);
  assert.doesNotMatch(text, /Fej-fej mellett/);
  assert.doesNotMatch(text, /B paraméterek/);
  assert.ok(doc.querySelector('.dgrid.one'), 'a döntés-blokk egy oszlopos');
  assert.equal(doc.querySelectorAll('.catrow.one').length > 0, true);
  detail.window.close();
});

await run('két futás összevetése modell szerint párosít a dashboardon is', async () => {
  const first = view({}, 'run-a', '2026-08-01T12:00:00Z');
  // Same two models, slots swapped.
  const swappedConfig = cfg({ A: { ...cfg().B }, B: { ...cfg().A } });
  const second = buildRunView({
    id: 'run-b',
    finishedAt: new Date('2026-08-05T12:00:00Z'),
    config: swappedConfig,
    results: results(cfg()).map((r) => ({ ...r, slot: r.slot === 'A' ? 'B' : 'A' }) as TestResult),
    prepLog: [],
    rig: null,
  });
  const dom = await boot(buildDashboardData([first, second]));
  // Re-queried each time: every click re-renders the list.
  for (const id of ['run-a', 'run-b']) {
    dom.window.document
      .querySelector(`input[data-act="sel"][data-id="${id}"]`)!
      .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 10));
  }
  const text = dom.window.document.querySelector('#app')!.textContent ?? '';
  assert.match(text, /Két futás összevetése/);
  assert.doesNotMatch(text, /Nem ugyanazokat a modelleket/, 'ugyanaz a két modell, csak helyet cserélt');
  assert.match(text, /alpha — minőség/);
  assert.match(text, /beta — minőség/);
  dom.window.close();
});

await run('a részletes nézet mutatja a használható válaszig mért időt, a sikeraránnyal', async () => {
  const config = cfg();
  // B: two answers in three fail after 30 s — its median stays flattering.
  const res = results(config, 3).map((r) =>
    r.slot === 'B' && r.runIndex > 0 ? { ...r, success: false, content: '', error: 'időtúllépés', durationMs: 30_000 } : r,
  );
  const v = buildRunView({ id: 'usable-1', finishedAt: new Date('2026-08-12T12:00:00Z'), config, results: res, prepLog: [], rig: null });
  assert.equal(v.usable?.winner, 'A');
  const tests = v.tests.filter((t) => t.B).length;
  assert.equal(v.B.usableSec, (tests * (6 + 30 + 30)) / tests);
  const dom = await openFirst(buildDashboardData([v]));
  const text = dom.window.document.querySelector('#app')!.textContent ?? '';
  assert.match(text, /Idő \/ használható válasz/);
  assert.match(text, /\d+\/\d+ sikeres/);
  assert.match(text, /csak a sikeres kérések/, 'a medián megmondja, mit mér');
  dom.window.close();
  // An older export without the field: the page works it out from what it has.
  const old = JSON.parse(JSON.stringify(v));
  delete old.A.usableSec;
  delete old.B.usableSec;
  delete old.usable;
  const dom2 = await openFirst(buildDashboardData([old]));
  assert.match(dom2.window.document.querySelector('#app')!.textContent ?? '', /Idő \/ használható válasz/);
  dom2.window.close();
});

await run('a gondolkodási mód eltérése és a feladatszintű döntés a nézetben és az oldalon is ott van', async () => {
  // The fixture's B reasons on every request, A never: not the same measurement.
  const config = cfg();
  const v = buildRunView({ id: 'think-1', finishedAt: new Date('2026-12-06T09:00:00Z'), config, results: results(config, 3), prepLog: [], rig: null });
  assert.equal(v.quality?.unit, 'task');
  assert.equal(v.thinking?.B?.thinking, v.thinking?.B?.runs);
  assert.equal(v.thinking?.A.thinking, 0);
  assert.match(v.thinking?.warning ?? '', /Nem azonos gondolkodási módban mértél: az alpha egyszer sem gondolkodott/);
  const dom = await openFirst(buildDashboardData([v]));
  const doc = dom.window.document;
  assert.match(doc.querySelector('.notice.thinking')?.textContent ?? '', /Gondolkodó mód\. Nem azonos/);
  const tokens = [...doc.querySelectorAll('.tile')].find((t) => /Generált token/.test(t.textContent ?? ''))!;
  assert.match(tokens.textContent ?? '', /bukottaké is/);
  dom.window.close();
  // An older view counted answers only, and says so.
  const old = JSON.parse(JSON.stringify(v));
  delete old.thinking;
  const dom2 = await openFirst(buildDashboardData([old]));
  const doc2 = dom2.window.document;
  assert.equal(doc2.querySelector('.notice.thinking'), null);
  const tokens2 = [...doc2.querySelectorAll('.tile')].find((t) => /Generált token/.test(t.textContent ?? ''))!;
  assert.match(tokens2.textContent ?? '', /A sikeres kérésekből/);
  dom2.window.close();
});

await run('az ismételhetőség a nézetben és a részletes oldalon is ott van', async () => {
  const config = cfg();
  const res = results(config, 3).map((r) => (r.slot === 'A' && r.runIndex === 0 ? { ...r, content: r.content + ' ' } : r));
  const v = buildRunView({ id: 'repro-1', finishedAt: new Date('2026-12-06T09:00:00Z'), config, results: res, prepLog: [], rig: null });
  const tasks = v.tests.length;
  assert.equal(v.repro?.A?.identical, 0);
  assert.equal(v.repro?.B?.identical, tasks);
  assert.match(v.repro?.A?.text ?? '', new RegExp(`^bájtra azonos 0/${tasks} feladat`));
  const dom = await openFirst(buildDashboardData([v]));
  const note = dom.window.document.querySelector('.notice.repro')?.textContent ?? '';
  assert.match(note, /Ismételhetőség — ugyanaz a prompt.*3 kör/);
  assert.match(note, new RegExp(`alpha: bájtra azonos 0/${tasks}`));
  assert.match(note, new RegExp(`beta: bájtra azonos ${tasks}/${tasks}`));
  dom.window.close();
  // Older views have no such field and no such notice.
  const old = JSON.parse(JSON.stringify(v));
  delete old.repro;
  const dom2 = await openFirst(buildDashboardData([old]));
  assert.equal(dom2.window.document.querySelector('.notice.repro'), null);
  dom2.window.close();
});

console.log(
  failures === 0 ? '\na dashboard és az archívum hibátlan\n' : `\n${failures} ellenőrzés bukott el\n`,
);
process.exit(failures === 0 ? 0 : 1);
