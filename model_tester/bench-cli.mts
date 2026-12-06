/**
 * The benchmark without a browser — for CI pipelines and nightly regression.
 *
 *     npm run bench -- --a qwen3-8b --b gemma-4-e4b --tests qa --gates tester
 *     npm run bench -- --a qwen3-8b --gates router,documents --out ./eredmenyek
 *
 * It is the same harness as the app, not a second implementation: the same
 * schedule (repeats in rounds), the same exclusive VRAM management and warmup,
 * the same client with its per-request timeout, the same validators, and the
 * same run view. What it writes is therefore what the app would have written:
 *
 *   run-<idő>.json    the app's own export format — „Történet → Betöltés” opens it
 *   junit-<idő>.xml   one test case per criterion, plus the quality gates
 *
 * Exit codes, so a pipeline can act on the result:
 *   0  done, and every requested gate profile is GO (or none was requested)
 *   1  a requested profile is NO-GO for at least one model
 *   2  usage error, or a model that never answered
 *   3  a requested profile cannot be decided (its tests were not run)
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ALL_TEST_KEYS,
  BENCHMARK_TESTS,
  GENERAL_TEST_KEYS,
  QA_TEST_KEYS,
  selectTests,
} from './src/benchmarks.js';
import { createChatCompletion, runSingleTest, type Endpoint } from './src/lib/lmStudioClient.js';
import { makeExclusive } from './src/lib/modelManager.js';
import { buildRunPlan, buildSchedule, describeOrder } from './src/lib/schedule.js';
import { buildRunExport, buildRunView } from './src/lib/runArchive.js';
import { buildJunitXml } from './src/lib/junit.js';
import { GATE_PROFILES, parseGateProfile, type GateProfile } from './src/lib/gates.js';
import type { PrepEntry, RigInfo, RunConfig, RunOrder, Slot, SlotConfig, TestResult } from './src/types.js';

export interface CliOptions {
  url: string;
  a: string;
  b?: string;
  tests: string[];
  repeats: number;
  /** Repeats 2, 3, … send the metamorphic variants. */
  metamorphic: boolean;
  /** Which model runs first, or alternating round by round. */
  order: RunOrder;
  maxTokens: number;
  context: number;
  temperature: number;
  seed: number | null;
  exclusive: boolean;
  /** Profiles whose verdict sets the exit code. */
  gate: GateProfile[];
  /** Every profile reported — the built-ins plus any custom one. */
  profiles: GateProfile[];
  out: string;
  timeoutMs?: number;
}

export const USAGE = `Használat: npm run bench -- --a <modell> [--b <modell>] [beállítások]

  --a <modell>            az A modell (kötelező)
  --b <modell>            a B modell; nélküle egymodelles futás
  --url <cím>             LM Studio OpenAI-kompatibilis címe (alap: http://localhost:1234/v1)
  --tests <készlet>       all | general | qa | quick | kulcs1,kulcs2 (alap: all)
  --repeats <n>           ismétlés tesztenként (alap: 3)
  --metamorphic           a 2., 3. … ismétlés a teszt metamorf változatát kapja (sorrend, mélység, nevek)
  --order <ab|ba|abba>    futási sorrend: A majd B (alap), B majd A, vagy körönként váltakozva —
                          az abba kiegyenlíti a GPU melegedését, cserébe több modellbetöltés
  --max-tokens <n>        válaszkeret (alap: 4096)
  --context <n>           kontextushossz betöltéskor (alap: 8192)
  --temperature <x>       (alap: 0)      --seed <n|none> (alap: 42)
  --no-exclusive          ne dobja ki a többi modellt, ne töltse újra a tesztelendőt
  --gates <profilok>      router,tester,documents | all | saját-profil.json — ezek döntik el a kilépési kódot
  --timeout-ms <n>        kérésenkénti időkorlát (alap: 600000)
  --out <mappa>           kimeneti mappa (alap: ./benchmark-out)`;

class UsageError extends Error {}

async function resolveGates(spec: string): Promise<{ gate: GateProfile[]; extra: GateProfile[] }> {
  if (spec.endsWith('.json')) {
    const custom = parseGateProfile(JSON.parse(await readFile(spec, 'utf-8')));
    return { gate: [custom], extra: [custom] };
  }
  if (spec === 'all') return { gate: GATE_PROFILES, extra: [] };
  const gate = spec.split(',').map((id) => {
    const p = GATE_PROFILES.find((x) => x.id === id.trim());
    if (!p) throw new UsageError(`Ismeretlen kapuprofil: ${id} (van: ${GATE_PROFILES.map((x) => x.id).join(', ')})`);
    return p;
  });
  return { gate, extra: [] };
}

function resolveTests(spec: string): string[] {
  if (spec === 'all') return ALL_TEST_KEYS;
  if (spec === 'general') return GENERAL_TEST_KEYS;
  if (spec === 'qa') return QA_TEST_KEYS;
  if (spec === 'quick') return BENCHMARK_TESTS.filter((t) => !t.longContext).map((t) => t.key);
  const keys = spec.split(',').map((k) => k.trim()).filter(Boolean);
  const unknown = keys.filter((k) => !ALL_TEST_KEYS.includes(k));
  if (unknown.length) throw new UsageError(`Ismeretlen teszt: ${unknown.join(', ')}`);
  return ALL_TEST_KEYS.filter((k) => keys.includes(k));
}

export async function parseArgs(argv: string[]): Promise<CliOptions> {
  const flags = new Map<string, string>();
  const bare = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new UsageError(`Váratlan argumentum: ${arg}`);
    const name = arg.slice(2);
    if (name === 'no-exclusive' || name === 'metamorphic' || name === 'help') {
      bare.add(name);
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new UsageError(`Hiányzó érték: --${name}`);
    flags.set(name, value);
    i += 1;
  }
  if (bare.has('help')) throw new UsageError('');
  const known = ['a', 'b', 'url', 'tests', 'repeats', 'max-tokens', 'context', 'temperature', 'seed', 'gates', 'timeout-ms', 'out', 'order'];
  for (const k of flags.keys()) if (!known.includes(k)) throw new UsageError(`Ismeretlen kapcsoló: --${k}`);
  const a = flags.get('a');
  if (!a) throw new UsageError('Az --a <modell> kötelező.');

  const int = (name: string, fallback: number, min = 1) => {
    const raw = flags.get(name);
    if (raw === undefined) return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min) {
      throw new UsageError(`--${name}: ${min === 0 ? 'nemnegatív' : 'pozitív'} egész kell, nem „${raw}”`);
    }
    return n;
  };
  const seedRaw = flags.get('seed');
  const gates = flags.get('gates') ? await resolveGates(flags.get('gates')!) : { gate: [], extra: [] };
  const orderRaw = (flags.get('order') ?? 'ab').toUpperCase();
  if (orderRaw !== 'AB' && orderRaw !== 'BA' && orderRaw !== 'ABBA') {
    throw new UsageError(`--order: ab, ba vagy abba, nem „${flags.get('order')}”`);
  }
  const temperature = Number(flags.get('temperature') ?? 0);
  if (!Number.isFinite(temperature) || temperature < 0) throw new UsageError('--temperature: nemnegatív szám kell');

  return {
    url: flags.get('url') ?? 'http://localhost:1234/v1',
    a,
    b: flags.get('b'),
    tests: resolveTests(flags.get('tests') ?? 'all'),
    repeats: int('repeats', 3),
    metamorphic: bare.has('metamorphic'),
    order: orderRaw,
    maxTokens: int('max-tokens', 4096),
    context: int('context', 8192),
    temperature,
    seed: seedRaw === 'none' ? null : seedRaw === undefined ? 42 : int('seed', 42, 0),
    exclusive: !bare.has('no-exclusive'),
    gate: gates.gate,
    // A custom profile that reuses a built-in id replaces it. Listed side by
    // side, the lookup by id found the built-in first, and the exit code was
    // decided by a profile nobody had asked for.
    profiles: [...GATE_PROFILES.filter((p) => !gates.extra.some((x) => x.id === p.id)), ...gates.extra],
    out: flags.get('out') ?? 'benchmark-out',
    timeoutMs: flags.has('timeout-ms') ? int('timeout-ms', 600_000) : undefined,
  };
}

function slotConfig(model: string, o: CliOptions): SlotConfig {
  return {
    model,
    temperature: o.temperature,
    topP: 1,
    seed: o.seed,
    maxTokens: o.maxTokens,
    loadConfig: { contextLength: o.context, evalBatchSize: 512, flashAttention: true, offloadKvCacheToGpu: true },
  };
}

async function readRig(): Promise<RigInfo | null> {
  try {
    const data = JSON.parse(await readFile('rig.json', 'utf-8')) as Partial<RigInfo> & { placeholder?: boolean };
    if (data.placeholder || (!data.cpu && !data.gpus?.length)) return null;
    return { ...data, source: 'file' } as RigInfo;
  } catch {
    return null;
  }
}

export async function main(argv: string[], log: (line: string) => void = console.log): Promise<number> {
  let o: CliOptions;
  try {
    o = await parseArgs(argv);
  } catch (err) {
    if (err instanceof UsageError) {
      if (err.message) log(`Hiba: ${err.message}\n`);
      log(USAGE);
      return 2;
    }
    throw err;
  }

  const config: RunConfig = {
    baseUrl: o.url,
    apiKey: 'lm-studio',
    A: slotConfig(o.a, o),
    B: slotConfig(o.b ?? '', o),
    linkedParams: true,
    exclusiveMode: o.exclusive,
    unloadAfterRun: false,
    enforceLoadConfig: o.exclusive,
    repeats: o.repeats,
    metamorphic: o.metamorphic,
    useServerStats: true,
    enabledTests: o.tests,
    order: o.order,
  };
  const endpoint: Endpoint = {
    baseUrl: o.url,
    apiKey: config.apiKey,
    useServerStats: true,
    requestTimeoutMs: o.timeoutMs,
  };
  const tests = selectTests(o.tests);
  const schedule = buildSchedule(tests, o.repeats, o.metamorphic);
  const slots: Slot[] = o.b ? ['A', 'B'] : ['A'];
  const results: TestResult[] = [];
  const prepLog: PrepEntry[] = [];

  log(
    `${tests.length} feladat × ${o.repeats} ismétlés × ${slots.length} modell = ${schedule.length * slots.length} kérés` +
      (o.metamorphic ? ` — metamorf ismétlés (${schedule.filter((s) => s.test.variantIndex).length} változatos kérés modellenként)` : '') +
      (slots.length === 2 ? ` — sorrend: ${describeOrder(o.order)}` : ''),
  );

  // Every block of the plan is a model switch: its own load and warmup.
  const done: Record<Slot, number> = { A: 0, B: 0 };
  for (const { slot, rounds } of buildRunPlan(slots, o.repeats, o.order)) {
    const sc = slot === 'A' ? config.A : config.B;
    if (o.exclusive) {
      try {
        const out = await makeExclusive(o.url, config.apiKey, sc.model, {
          autoLoad: true,
          loadConfig: sc.loadConfig,
          forceReload: true,
        });
        prepLog.push({
          slot,
          model: sc.model,
          unloaded: out.unloaded,
          loadedInstanceId: out.loadedInstanceId,
          loadTimeSeconds: out.loadTimeSeconds,
          alreadyLoaded: out.alreadyLoaded,
          note: out.note,
          requestedConfig: sc.loadConfig,
          appliedConfig: out.appliedConfig,
        });
        log(`[${slot}] ${sc.model}: ${out.supported ? `betöltve${out.loadTimeSeconds ? ` (${out.loadTimeSeconds.toFixed(1)} mp)` : ''}` : out.note ?? 'VRAM-kezelés nem támogatott'}`);
      } catch (err) {
        prepLog.push({ slot, model: sc.model, unloaded: [], alreadyLoaded: false, failed: true, note: String(err) });
        log(`[${slot}] betöltési hiba: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    try {
      await createChatCompletion(endpoint, { ...sc, maxTokens: 32 }, 'Válaszolj egyetlen szóval: kész.');
      prepLog.push({ slot, model: sc.model, unloaded: [], alreadyLoaded: false, note: 'Bemelegítő kérés — nem számít bele az eredménybe.' });
    } catch (err) {
      prepLog.push({ slot, model: sc.model, unloaded: [], alreadyLoaded: false, failed: true, note: `A bemelegítő kérés hibára futott: ${String(err)}` });
    }

    for (const { test, runIndex, round } of schedule.filter((s) => rounds.includes(s.round))) {
      const r = await runSingleTest(endpoint, sc, test, slot, runIndex);
      results.push(r);
      done[slot] += 1;
      const v = r.success ? test.validate?.(r.content) : undefined;
      log(
        `[${slot}] ${String(done[slot]).padStart(3)}/${schedule.length} ${test.id}. ${test.title} (${round}. kör${test.variantIndex ? ', változat' : ''}) — ` +
          (r.success ? `${v?.score ?? '–'}/${v?.maxScore ?? '–'} pont, ${(r.durationMs / 1000).toFixed(1)} mp` : `HIBA: ${r.error}`),
      );
    }
  }

  const finishedAt = new Date();
  const view = buildRunView({
    id: `${finishedAt.toISOString()}-cli`,
    finishedAt,
    config,
    results,
    prepLog,
    rig: await readRig(),
    note: 'parancssori futás (bench-cli)',
    gateProfiles: o.profiles,
  });

  await mkdir(o.out, { recursive: true });
  const stamp = finishedAt.toISOString().replace(/[:.]/g, '-');
  const jsonPath = path.join(o.out, `run-${stamp}.json`);
  const xmlPath = path.join(o.out, `junit-${stamp}.xml`);
  await writeFile(jsonPath, JSON.stringify(buildRunExport(view, { config, results, prepLog, rig: view.rig }), null, 2));
  await writeFile(xmlPath, buildJunitXml(view));

  log('');
  for (const slot of slots) {
    const s = view[slot];
    const usable = s.usableSec == null ? '—' : `${s.usableSec.toFixed(1)} mp`;
    log(
      `${slot} · ${s.model}: ${s.score.earned}/${s.score.possible} pont (${s.score.pct.toFixed(0)}%), ` +
        `${s.failures} sikertelen kérés, ${usable} / használható válasz`,
    );
    const rp = view.repro?.[slot];
    if (rp) log(`    ismételhetőség: ${rp.text}`);
    for (const c of view.categories ?? []) {
      const x = c[slot];
      if (x.possible) log(`    ${c.label.padEnd(18)} ${x.earned}/${x.possible}`);
    }
  }
  if (slots.length === 2 && view.quality) {
    const q = view.quality;
    log(`Minőség: ${q.winner === 'tie' ? `nincs kimutatható különbség (${q.aOnly}:${q.bOnly} eltérő feladat, p = ${q.p.toFixed(3)})` : `${q.winner} vezet (${q.aOnly}:${q.bOnly} feladat, p = ${q.p.toFixed(3)})`}`);
  }
  if (view.thinking?.warning) log(`\nFigyelem: ${view.thinking.warning}`);
  log(`\nKimenet: ${jsonPath}\n         ${xmlPath}`);

  if (slots.some((s) => view[s].successes === 0)) {
    log('\nAz egyik modell egyetlen kérésre sem adott értékelhető választ.');
    return 2;
  }
  if (o.gate.length === 0) return 0;

  let code = 0;
  log('');
  for (const profile of o.gate) {
    const g = view.gates?.find((x) => x.id === profile.id);
    for (const slot of slots) {
      const res = g?.[slot];
      if (!res) continue;
      log(`Kapu · ${profile.name} · ${slot}: ${res.status}`);
      for (const r of res.results.filter((x) => x.status !== 'pass')) log(`    ${r.status === 'fail' ? '✗' : '–'} ${r.label}: ${r.actual}`);
      if (res.status === 'NO-GO') code = 1;
      else if (res.status === 'NEM DÖNTHETŐ' && code === 0) code = 3;
    }
  }
  return code;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(2);
    },
  );
}
