/**
 * The command-line runner, end to end, against a fake LM Studio.
 *
 *     npm test
 *
 * A tiny HTTP server stands in for LM Studio: model „jo” answers the QA block
 * correctly, model „rossz” answers nothing useful. The runner is driven through
 * its real argument parser, schedule, client, validators and writers; what is
 * checked is what a CI pipeline sees — the exit code, the JUnit file, and a run
 * file the app can load back.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import {
  ACCEPTANCE_ITEMS,
  BENCHMARK_TESTS,
  NEEDLE_CODE,
  TERM_ITEMS,
  cdvDigit,
  combinatorialKey,
  executionOrderKey,
  gherkinBoundaries,
  gherkinFee,
  impactKey,
  logTriageKey,
  sqlKey,
} from './src/benchmarks.js';
import { main, parseArgs } from './bench-cli.mts';
import { buildRunExport, buildRunView, currentFingerprintFor, parseRunExport } from './src/lib/runArchive.js';
import { evaluateGate, parseGateProfile, GATE_PROFILES } from './src/lib/gates.js';
import { aggregateAll } from './src/lib/stats.js';

const LOG = logTriageKey();
const IMPACT = impactKey();
const GOOD: Record<string, string> = {
  needle: `A hűtőkamrás 47-es raktár jelenlegi kódja ${NEEDLE_CODE}.`,
  arithmetic: '50, 18, 60',
  'qa-boundary': '1. 5\n2. 0, 1, 50000, 50001, 250000, 250001, 1000000, 1000001\n3. 250000',
  'qa-decision-table': '1. 8\n2. 4\n3. 5, 2, 1',
  'qa-state-transition': '1. 8\n2. 12\n3. EGY_HIBA\n4. 5',
  'qa-coverage': '1. 1\n2. 2\n3. 3\n4. 2',
  'qa-technique':
    '1. HATÁRÉRTÉK-ELEMZÉS\n2. DÖNTÉSI TÁBLA\n3. ÁLLAPOTÁTMENET\n4. ÁGLEFEDETTSÉG\n5. EKVIVALENCIAPARTÍCIÓ\n6. FELDERÍTŐ TESZTELÉS\n7. NINCS',
  'qa-mutation': JSON.stringify([
    { kartya: 'ALAP', osszeg: 150000, vart: 0 },
    { kartya: 'ALAP', osszeg: 1000, vart: 0 },
    { kartya: 'ALAP', osszeg: 300001, vart: 'ELUTASÍT' },
    { kartya: 'PRÉMIUM', osszeg: 600000, vart: 500 },
  ]),
  'qa-log-triage': `1. ${LOG.root}\n2. ${LOG.failure}\n3. ${LOG.unrelated[0]}\n4. ${LOG.affected}`,
  'qa-impact': `1. ${IMPACT.rerun.join(', ')}\n2. ${IMPACT.uncovered[0]}`,
  'qa-acceptance': ACCEPTANCE_ITEMS.flatMap((it, i) => (it.testable ? [] : [i + 1])).join(', '),
  'qa-execution-order': executionOrderKey().join(', '),
  'qa-test-data': (() => {
    const b = (s: string) => s + cdvDigit(s);
    const w = (s: string) => s + ((cdvDigit(s) + 3) % 10);
    return JSON.stringify({
      ervenyes: [`${b('1177301')}-${b('2345678')}`, `${b('1040000')}-${b('5551234')}`, `${b('1200100')}-${b('9876543')}`],
      ervenytelen: [`${b('1177301')}-${w('3141592')}`, `${b('1040000')}-${w('2718281')}`],
    });
  })(),
  'qa-sql': sqlKey().map((n, i) => `${i + 1}. ${n}`).join('\n'),
  'qa-terminology': TERM_ITEMS.map((it, i) => `${i + 1}. ${it.want}`).join('\n'),
  'qa-combinatorial': combinatorialKey().map((n, i) => `${i + 1}. ${n}`).join('\n'),
  'qa-gherkin': [
    'Feature: Átutalási díj',
    'Scenario Outline: Díj a határértékeken',
    'Given az ügyfél átutalási űrlapot tölt ki',
    'When az összeg <osszeg> Ft',
    'Then a rendszer válasza <dij>',
    'Examples:',
    '| osszeg | dij |',
    ...gherkinBoundaries().map((v) => `| ${v} | ${gherkinFee(v)} |`),
  ].join('\n'),
};

/**
 * Answers by recognising the prompt — the way a model „sees” the test.
 *
 * „jo” solves the task in any form. „felszines” knows only the canonical
 * wording: the model a metamorphic repeat exists to catch.
 */
function answer(model: string, prompt: string): string {
  const canonical = BENCHMARK_TESTS.find((t) => prompt === t.prompt);
  const variant = BENCHMARK_TESTS.find((t) => t.variant && [1, 2, 3, 4, 5, 6].some((i) => t.variant!(i) === prompt));
  if (model === 'jo') {
    const test = canonical ?? variant;
    return (test && GOOD[test.key]) ?? 'kész';
  }
  if (model === 'felszines') return (canonical && GOOD[canonical.key]) ?? 'x';
  return 'x';
}

const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (!req.url?.startsWith('/v1/chat/completions')) {
      res.writeHead(404).end();
      return;
    }
    const payload = JSON.parse(body) as { model: string; messages: Array<{ content: string }> };
    const content = answer(payload.model, payload.messages[0].content);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
      }),
    );
  });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;
const url = `http://127.0.0.1:${port}/v1`;

let failures = 0;
const run = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
};

async function cli(args: string[]) {
  const out = await mkdtemp(path.join(tmpdir(), 'bench-cli-'));
  const lines: string[] = [];
  // The defaults go first, so a test can override --repeats.
  const code = await main(['--repeats', '1', ...args, '--url', url, '--no-exclusive', '--out', out], (l) => lines.push(l));
  const files = await readdir(out);
  const read = async (prefix: string) => {
    const f = files.find((x) => x.startsWith(prefix));
    return f ? readFile(path.join(out, f), 'utf-8') : '';
  };
  return { code, text: lines.join('\n'), json: await read('run-'), xml: await read('junit-') };
}

console.log('\nparancssori futtató — kilépési kódok');

const both = await cli(['--a', 'jo', '--b', 'rossz', '--tests', 'qa', '--gates', 'tester']);

await run('a jó modell GO, a rossz NO-GO — a kilépési kód 1', () => {
  assert.equal(both.code, 1, both.text);
  assert.match(both.text, /Tesztelői asszisztens · A: GO/);
  assert.match(both.text, /Tesztelői asszisztens · B: NO-GO/);
});

await run('egymodelles futás GO esetén 0-val lép ki', async () => {
  const single = await cli(['--a', 'jo', '--tests', 'qa', '--gates', 'tester']);
  assert.equal(single.code, 0, single.text);
});

await run('ha a profil tesztjei nem futottak, nem dönthető — 3, nem GO', async () => {
  const r = await cli(['--a', 'jo', '--tests', 'qa', '--gates', 'documents']);
  assert.equal(r.code, 3, r.text);
  assert.match(r.text, /NEM DÖNTHETŐ/);
});

await run('ismeretlen teszt vagy kapcsoló: használati hiba, 2', async () => {
  for (const bad of [['--a', 'jo', '--tests', 'nincs-ilyen'], ['--a', 'jo', '--gates', 'nincs'], ['--tests', 'qa'], ['--a', 'jo', '--valami', '1']]) {
    const lines: string[] = [];
    assert.equal(await main(bad, (l) => lines.push(l)), 2, bad.join(' '));
    assert.match(lines.join('\n'), /Használat/);
  }
});

console.log('\nparancssori futtató — kimenet');

await run('a futás fájlja az app saját formátuma, és visszatölthető', () => {
  const stored = parseRunExport(JSON.parse(both.json));
  assert.ok(stored, 'a parseRunExport nem fogadta el');
  assert.equal(stored!.meta.modelA, 'jo');
  assert.equal(stored!.payload.config.A.model, 'jo');
  const data = JSON.parse(both.json);
  assert.equal(data.run.A.score.earned, data.run.A.score.possible, 'a jó modell minden pontot visz');
});

await run('a JUnit XML jól formált, és a számok stimmelnek', () => {
  const doc = new new JSDOM('').window.DOMParser().parseFromString(both.xml, 'application/xml');
  assert.equal(doc.getElementsByTagName('parsererror').length, 0, 'nem jól formált XML');
  const root = doc.documentElement;
  const cases = doc.getElementsByTagName('testcase').length;
  assert.equal(Number(root.getAttribute('tests')), cases);
  const failed = doc.getElementsByTagName('failure').length;
  assert.equal(Number(root.getAttribute('failures')), failed);
  assert.ok(failed > 0, 'a rossz modell szempontjai buknak');
  const gateSuites = [...doc.getElementsByTagName('testsuite')].filter((s) => (s.getAttribute('name') ?? '').startsWith('Minőségkapu'));
  assert.ok(gateSuites.some((s) => /Tesztelői asszisztens · A · jo · GO/.test(s.getAttribute('name') ?? '')));
});

console.log('\nparancssori futtató — metamorf ismétlés');

const VARIANT_KEYS = BENCHMARK_TESTS.filter((t) => t.variant).map((t) => t.key);
const meta = await cli(['--a', 'jo', '--b', 'felszines', '--tests', [...VARIANT_KEYS, 'strict-json'].join(','), '--repeats', '3', '--metamorphic']);

await run('a 2. és 3. kör változatot küld, és az eredmény rögzíti, melyiket', () => {
  const data = JSON.parse(meta.json);
  const results = data.raw.results as Array<{ testId: number; runIndex: number; variant?: number }>;
  assert.equal(data.raw.config.metamorphic, true);
  assert.equal(results.filter((r) => r.variant).length, VARIANT_KEYS.length * 2 * 2, 'öt teszt × két kör × két modell');
  assert.ok(results.every((r) => (r.variant ?? 0) === (r.variant ? r.runIndex : 0)));
  const strict = BENCHMARK_TESTS.find((t) => t.key === 'strict-json')!;
  assert.ok(results.filter((r) => r.testId === strict.id).every((r) => r.variant === undefined), 'változat nélküli teszt mindig kanonikus');
  assert.match(meta.text, /metamorf ismétlés/);
});

await run('a felszínre válaszoló modellnél mozdul a pontszám, a jónál nem', () => {
  const data = JSON.parse(meta.json);
  assert.equal(data.run.metamorphic.A.checked, VARIANT_KEYS.length);
  assert.equal(data.run.metamorphic.A.shifted.length, 0, data.run.metamorphic.text.A);
  assert.equal(data.run.metamorphic.B.shifted.length, VARIANT_KEYS.length);
  assert.match(data.run.metamorphic.text.B, new RegExp(`${VARIANT_KEYS.length} tesztnél mozdult`));
});

await run('a visszatöltött futás ujjlenyomata a mostani tesztekkel egyezik — metamorfan és profilra szűkítve is', () => {
  const stored = parseRunExport(JSON.parse(meta.json))!;
  assert.equal(stored.meta.metamorphic, true);
  assert.equal(stored.meta.suiteFingerprint, currentFingerprintFor(stored.meta));
  const qaOnly = parseRunExport(JSON.parse(both.json))!;
  assert.equal(qaOnly.meta.suiteFingerprint, currentFingerprintFor(qaOnly.meta), 'a csak QA-futás nem „másik feladatkészlet”');
  assert.notEqual(qaOnly.meta.suiteFingerprint, currentFingerprintFor({}), 'a teljes készlethez mérve viszont más');
});

console.log('\nminőségkapuk');

await run('a nem futott teszt kapuja „missing”, nem „pass”', () => {
  const r = evaluateGate(GATE_PROFILES.find((p) => p.id === 'documents')!.gates[0], aggregateAll([]), 'A');
  assert.equal(r.status, 'missing');
});

await run('a saját profil ismeretlen tesztkulcsot nem fogad el', () => {
  assert.throws(() => parseGateProfile({ id: 'x', name: 'x', gates: [{ id: 'g', label: 'g', type: 'test', testKey: 'nincs', minPoints: 1 }] }));
  const ok = parseGateProfile({ id: 'x', name: 'x', gates: [{ id: 'g', label: 'g', type: 'category', category: 'qa', minPct: 50 }] });
  assert.equal(ok.gates.length, 1);
});

await run('minden beépített kapu létező tesztre és szempontra mutat', () => {
  for (const p of GATE_PROFILES) {
    for (const g of p.gates) {
      if (g.type === 'category') continue;
      const test = BENCHMARK_TESTS.find((t) => t.key === g.testKey);
      assert.ok(test, `${p.id}/${g.id}: nincs ${g.testKey}`);
      if (g.type === 'criteria') {
        const labels = test!.validate!('').criteria!.map((c) => c.label);
        assert.ok(labels.some((l) => l.startsWith(g.labelPrefix)), `${p.id}/${g.id}: nincs „${g.labelPrefix}” szempont`);
      }
    }
  }
});

console.log('\njavítások — 2026. decemberi felülvizsgálat');

await run('a --seed 0 érvényes mag, a negatív nem', async () => {
  assert.equal((await parseArgs(['--a', 'x', '--seed', '0'])).seed, 0);
  assert.equal((await parseArgs(['--a', 'x', '--seed', 'none'])).seed, null);
  const lines: string[] = [];
  assert.equal(await main(['--a', 'x', '--seed', '-1'], (l) => lines.push(l)), 2);
  assert.match(lines.join('\n'), /nemnegatív egész/);
});

await run('a beépített azonosítójú saját profil felülírja a beépítettet — az dönti el a kilépési kódot', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'gates-'));
  const file = path.join(dir, 'router.json');
  // Same id as the built-in router, but it asks only for the QA category.
  await writeFile(file, JSON.stringify({ id: 'router', name: 'Saját router', gates: [{ id: 'q', label: 'QA legalább 50%', type: 'category', category: 'qa', minPct: 50 }] }));
  const r = await cli(['--a', 'jo', '--tests', 'qa', '--gates', file]);
  // The built-in router needs the routing tests, which did not run: 3. The custom one is GO: 0.
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /Saját router · A: GO/);
  const view = JSON.parse(r.json).run;
  assert.equal(view.gates.filter((g: { id: string }) => g.id === 'router').length, 1, 'egy router profil, nem kettő');
});

await run('a hiányos saját profil már betöltéskor hiba, nem örök NO-GO', () => {
  const base = { id: 'x', name: 'x' };
  assert.throws(() => parseGateProfile({ ...base, gates: [{ id: 'g', label: 'g', type: 'category', category: 'qa' }] }), /minPct/);
  assert.throws(() => parseGateProfile({ ...base, gates: [{ id: 'g', label: 'g', type: 'criteria', testKey: 'qa-sql', labelPrefix: '1.' }] }), /minPassed/);
  assert.throws(() => parseGateProfile({ ...base, gates: [{ id: 'g', label: 'g', type: 'test', testKey: 'qa-sql', minPoints: '5' }] }), /minPoints/);
  assert.throws(() => parseGateProfile({ ...base, gates: [{ id: 'g', type: 'test', testKey: 'qa-sql', minPoints: 1 }] }), /label/);
  assert.equal(parseGateProfile({ ...base, gates: [{ id: 'g', label: 'g', type: 'test', testKey: 'qa-sql', minPoints: 'max' }] }).gates.length, 1);
});

await run('a kategóriakapu nem minősít részleges kategórián', async () => {
  const sqlOnly = await cli(['--a', 'jo', '--tests', 'qa-sql']);
  const stored = parseRunExport(JSON.parse(sqlOnly.json))!;
  const gate = GATE_PROFILES.find((p) => p.id === 'tester')!.gates.find((g) => g.type === 'category')!;
  const r = evaluateGate(gate, aggregateAll(stored.payload.results), 'A');
  assert.equal(r.status, 'missing', `egy QA-tesztből nem dönthető el a QA ≥ 80% (${r.actual})`);
  assert.match(r.actual, /csak 1\/\d+ teszt futott/);
  const full = parseRunExport(JSON.parse(both.json))!;
  assert.equal(evaluateGate(gate, aggregateAll(full.payload.results), 'A').status, 'pass', 'a teljes QA-blokkon dönt');
});

await run('egymodelles futás exportja: B neve üres marad a nézetben és visszatöltve is', async () => {
  const single = await cli(['--a', 'jo', '--tests', 'qa-sql']);
  const data = JSON.parse(single.json);
  assert.equal(data.run.B.model, '', '„Model B” egy nem létező modellnek olvasódna');
  const stored = parseRunExport(data)!;
  assert.equal(stored.meta.modelB, '');
  assert.equal(stored.meta.modelA, 'jo');
});

await run('a futás saját ujjlenyomata túléli az export → import kört', () => {
  const data = JSON.parse(both.json);
  const fresh = parseRunExport(data)!;
  assert.equal(fresh.meta.suiteFingerprint, data.run.suiteFingerprint);
  // An old run's file carries its old suite; the import must not stamp today's onto it.
  data.run.suiteFingerprint = 'deadbeef';
  assert.equal(parseRunExport(data)!.meta.suiteFingerprint, 'deadbeef');
  // And an archived run exported again keeps the fingerprint it was recorded with.
  const again = buildRunView({ id: 'x', finishedAt: new Date(), config: fresh.payload.config, results: fresh.payload.results, prepLog: [], rig: null, suiteFingerprint: 'deadbeef' });
  assert.equal(again.suiteFingerprint, 'deadbeef');
});

await run('a verify-python.py az app és a parancssori futtató exportját is olvassa', async () => {
  const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
  if (!python) {
    console.log('    (kihagyva: nincs python a PATH-on)');
    return;
  }
  const test = BENCHMARK_TESTS.find((t) => t.key === 'python-code')!;
  // Our own, known-good script — the verifier runs whatever the answer holds.
  const code = [
    '```python',
    'import os',
    'from datetime import datetime',
    'def main():',
    '    try:',
    "        names = sorted(n for n in os.listdir('bemenet') if n.endswith('.txt'))",
    '    except FileNotFoundError:',
    "        print('nincs bemeneti mappa')",
    '        return',
    "    with open('kimenet.txt', 'w', encoding='utf-8') as out:",
    '        for n in names:',
    "            with open(os.path.join('bemenet', n), encoding='utf-8') as f:",
    "                out.write(f'=== {n} === {datetime.now():%Y-%m-%d %H:%M}\\n' + f.read() + '\\n')",
    'main()',
    '```',
  ].join('\n');
  const config = { ...parseRunExport(JSON.parse(both.json))!.payload.config, enabledTests: [test.key], repeats: 1 };
  config.B = { ...config.B, model: '' };
  const results = [{ testId: test.id, slot: 'A' as const, model: 'jo', runIndex: 0, startedAt: 0, success: true, content: code, durationMs: 1, promptTokens: 1, completionTokens: 1, totalTokens: 2, tokensPerSecond: 1, estimated: false }];
  const view = buildRunView({ id: 'py', finishedAt: new Date(), config, results, prepLog: [], rig: null });
  const dir = await mkdtemp(path.join(tmpdir(), 'pyverify-'));
  const file = path.join(dir, 'run.json');
  await writeFile(file, JSON.stringify(buildRunExport(view, { config, results, prepLog: [], rig: null })));
  const out = spawnSync(python, ['verify-python.py', file], { encoding: 'utf-8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.doesNotMatch(out.stdout, /nincs 'python-code' teszt/, out.stdout);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /A · jo: 8\/8 ellenőrzés/);
});

console.log('\nfutási sorrend és idő a használható válaszig');

await run('a --order abba körönként váltogat, és minden modellváltásnál bemelegít', async () => {
  const r = await cli(['--a', 'jo', '--b', 'rossz', '--tests', 'qa-sql,qa-coverage', '--repeats', '3', '--order', 'abba']);
  assert.equal(r.code, 0, r.text);
  const data = JSON.parse(r.json);
  assert.equal(data.raw.config.order, 'ABBA');
  const seq = (data.raw.results as Array<{ slot: string; runIndex: number }>).map((x) => `${x.slot}${x.runIndex + 1}`).join(' ');
  // A1 | B1 B2 | A2 A3 | B3 — two tests a round.
  assert.equal(seq, 'A1 A1 B1 B1 B2 B2 A2 A2 A3 A3 B3 B3');
  const warmups = (data.raw.prepLog as Array<{ note?: string }>).filter((p) => /Bemelegítő/.test(p.note ?? ''));
  assert.equal(warmups.length, 4, 'négy blokk, négy bemelegítés');
  assert.match(r.text, /sorrend: váltakozó/);
  // Three rounds of a deterministic fake server: every task repeats itself.
  assert.match(r.text, /ismételhetőség: bájtra azonos 2\/2 feladat · azonos pontszám 2\/2/);
  // Every slot still answered every round exactly once per test.
  for (const s of ['A', 'B']) assert.equal(data.raw.results.filter((x: { slot: string }) => x.slot === s).length, 6);
});

await run('a --order ba előbb B-t futtatja; ismeretlen sorrend használati hiba', async () => {
  const r = await cli(['--a', 'jo', '--b', 'rossz', '--tests', 'qa-sql', '--order', 'ba']);
  const results = JSON.parse(r.json).raw.results as Array<{ slot: string }>;
  assert.equal(results[0].slot, 'B');
  assert.equal(results[results.length - 1].slot, 'A');
  assert.equal((await parseArgs(['--a', 'x'])).order, 'AB');
  const lines: string[] = [];
  assert.equal(await main(['--a', 'x', '--order', 'ab-ba'], (l) => lines.push(l)), 2);
  assert.match(lines.join('\n'), /--order/);
});

await run('a nézet és a kimenet a használható válaszig mért időt is hordozza', () => {
  const data = JSON.parse(both.json);
  // „jo” answers everything; „rossz” answers too (with nonsense): both 100% success.
  assert.equal(typeof data.run.A.usableSec, 'number');
  assert.ok(data.run.usable && ['A', 'B', 'tie'].includes(data.run.usable.winner));
  assert.match(both.text, /\/ használható válasz/);
  // The quality line counts tasks, not criteria.
  assert.match(both.text, /Minőség: .*\d+:\d+ (eltérő )?feladat/);
  assert.equal(data.run.quality.unit, 'task');
  // One repeat: nothing to compare, so no reproducibility line.
  assert.doesNotMatch(both.text, /ismételhetőség/);
});

server.close();
console.log(failures === 0 ? '\na parancssori futtató és a kapuk hibátlanok\n' : `\n${failures} ellenőrzés bukott el\n`);
process.exit(failures === 0 ? 0 : 1);
