import {
  QUALITY_SIGNIFICANCE,
  median,
  pairedTasks,
  qualityScore,
  signTestP,
  type TestAggregate,
} from './stats';
import type { ModelSummary, Slot, TestResult } from '../types';
import { withArticle } from './hungarian';
import { thinkingProfile, thinkingWarning } from './thinking';

/**
 * The numbers the one-pager leads with, and the sentence underneath them.
 *
 * Kept out of the component on purpose. A verdict is a claim, and a claim that
 * is generated inside a JSX tree is a claim nobody can test. Everything here is
 * a pure function of the run.
 */

/* --------------------------------------------------------------- format --- */

export function num(value: number | undefined, digits = 0): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('hu-HU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/* -------------------------------------------------------------- metrics --- */

export type MetricKey = 'quality' | 'latency' | 'usable' | 'tokens' | 'speed';

export interface HeadlineMetric {
  key: MetricKey;
  label: string;
  /** One short line saying what the number actually is. */
  hint: string;
  a: string;
  b: string;
  /** A short second line under each value, e.g. the success rate. */
  aNote?: string;
  bNote?: string;
  aRaw: number;
  bRaw: number;
  higherIsBetter: boolean;
  winner: 'A' | 'B' | 'tie';
  /** Size of the gap as a percentage, always positive. */
  gapPct: number;
  /** Run-to-run noise the gap has to clear to mean anything. */
  noisePct: number;
  /** False when the gap is inside the noise — shown, but not claimed. */
  meaningful: boolean;
  /**
   * Why a non-zero gap is not claimed, when the generic noise wording would be
   * wrong. Quality has no run-to-run spread — its uncertainty is which
   * criteria happened to be asked — so it explains itself here.
   */
  note?: string;
  /** Quality only: the tasks that split the two models, and the sign test on them. */
  discordant?: { aOnly: number; bOnly: number; p: number };
  /** Speed, latency and tokens: the paired, test-by-test comparison behind the call. */
  paired?: PairedComparison;
}

/**
 * Two models compared test by test, each test its own control.
 *
 * The earlier version took the spread of *all* runs of *all* tests as the noise
 * a gap had to clear. That spread is dominated by how different the tasks are —
 * a Python script and a one-line number differ tenfold in length — so a model
 * that was faster on every single test could still be reported as "within the
 * noise". Pairing removes the task from the comparison: what is left is how
 * the two models differ on the same work.
 */
export interface PairedComparison {
  /** How many times better A is, as a geometric mean over tests (below 1: B is better). */
  ratioA: number;
  /** Tests on which A was better, and on which B was. */
  wins: number;
  losses: number;
  /** Tests with a usable value on both sides. */
  n: number;
  /** Exact two-sided sign test on wins vs losses. */
  p: number;
}

/** Below this, a paired ratio is called equal even when it is consistent. */
const MIN_PAIRED_RATIO = 1.05;

function perTestMedians(
  results: TestResult[],
  slot: Slot,
  pick: (r: TestResult) => number,
  includeFailed = false,
) {
  const byTest = new Map<number, number[]>();
  for (const r of results) {
    if (r.slot !== slot || (!r.success && !includeFailed)) continue;
    const v = pick(r);
    if (!Number.isFinite(v) || v <= 0) continue;
    byTest.set(r.testId, [...(byTest.get(r.testId) ?? []), v]);
  }
  return new Map([...byTest].map(([id, vs]) => [id, median(vs)]));
}

export function pairedComparison(
  results: TestResult[],
  pick: (r: TestResult) => number,
  higherIsBetter: boolean,
  /** Count failed requests too — for what a request cost, not what an answer took. */
  includeFailed = false,
): PairedComparison | undefined {
  const a = perTestMedians(results, 'A', pick, includeFailed);
  const b = perTestMedians(results, 'B', pick, includeFailed);
  const logs: number[] = [];
  let wins = 0;
  let losses = 0;
  for (const [id, va] of a) {
    const vb = b.get(id);
    if (vb === undefined) continue;
    const aBetterBy = higherIsBetter ? va / vb : vb / va;
    logs.push(Math.log(aBetterBy));
    if (aBetterBy > 1) wins += 1;
    else if (aBetterBy < 1) losses += 1;
  }
  if (logs.length === 0) return undefined;
  const ratioA = Math.exp(logs.reduce((s, x) => s + x, 0) / logs.length);
  return { ratioA, wins, losses, n: logs.length, p: signTestP(wins, losses) };
}

function decidePaired(
  aRaw: number,
  bRaw: number,
  paired: PairedComparison | undefined,
): Pick<HeadlineMetric, 'winner' | 'gapPct' | 'noisePct' | 'meaningful' | 'note' | 'paired'> {
  if (!paired) return { winner: 'tie', gapPct: 0, noisePct: 0, meaningful: false };
  const factor = Math.max(paired.ratioA, 1 / paired.ratioA);
  const meaningful = aRaw !== bRaw && paired.p < QUALITY_SIGNIFICANCE && factor >= MIN_PAIRED_RATIO;
  return {
    winner: meaningful ? (paired.ratioA > 1 ? 'A' : 'B') : 'tie',
    gapPct: (factor - 1) * 100,
    noisePct: 0,
    meaningful,
    paired,
    note: meaningful
      ? undefined
      : `nem kimutatható — ${paired.wins}:${paired.losses} feladat`,
  };
}

/* ------------------------------------------------- time to a usable answer --- */

/**
 * Seconds spent per usable answer: every request's time, failed ones
 * included, divided by the answers that succeeded.
 *
 * The median latency only looks at the requests that came back with an
 * answer. That says how fast a model is *when it answers*; it does not say how
 * long you wait for something you can use. A model that thinks for a minute,
 * returns nothing in two runs out of three and answers quickly in the third
 * has a fine median and a terrible afternoon. Infinity when nothing succeeded.
 */
export function usableSeconds(results: TestResult[], slot: Slot): number {
  const own = results.filter((r) => r.slot === slot);
  const ok = own.filter((r) => r.success).length;
  const total = own.reduce((sum, r) => sum + r.durationMs, 0) / 1000;
  return ok > 0 ? total / ok : Number.POSITIVE_INFINITY;
}

/**
 * The same, test by test, paired across the slots.
 *
 * A test one side never answered and the other did is a win for the side that
 * answered — it counts in the sign test — but it has no finite ratio, so it
 * stays out of the geometric mean. Tests neither side answered say nothing.
 */
export function pairedUsable(results: TestResult[]): PairedComparison | undefined {
  const per = (slot: Slot) => {
    const out = new Map<number, number>();
    const ids = new Set(results.filter((r) => r.slot === slot).map((r) => r.testId));
    for (const id of ids) out.set(id, usableSeconds(results.filter((r) => r.testId === id), slot));
    return out;
  };
  const a = per('A');
  const b = per('B');
  const logs: number[] = [];
  let wins = 0;
  let losses = 0;
  let n = 0;
  for (const [id, va] of a) {
    const vb = b.get(id);
    if (vb === undefined || (!Number.isFinite(va) && !Number.isFinite(vb))) continue;
    n += 1;
    if (va < vb) wins += 1;
    else if (vb < va) losses += 1;
    if (Number.isFinite(va) && Number.isFinite(vb) && va > 0 && vb > 0) logs.push(Math.log(vb / va));
  }
  if (n === 0) return undefined;
  const ratioA = logs.length ? Math.exp(logs.reduce((s, x) => s + x, 0) / logs.length) : 1;
  return { ratioA, wins, losses, n, p: signTestP(wins, losses) };
}

function secondsText(value: number): string {
  return Number.isFinite(value) ? `${num(value, value >= 10 ? 1 : 2)} mp` : '—';
}

/** The headline tile: time per usable answer, with the success rate under it. */
export function usableMetric(results: TestResult[], summaryA: ModelSummary, summaryB: ModelSummary): HeadlineMetric {
  const aRaw = usableSeconds(results, 'A');
  const bRaw = usableSeconds(results, 'B');
  return {
    key: 'usable',
    label: 'Idő / használható válasz',
    hint: 'Minden kérés ideje, a bukottaké is, osztva a sikeres válaszokkal',
    a: secondsText(aRaw),
    b: secondsText(bRaw),
    aNote: `${summaryA.successes}/${summaryA.runs} sikeres`,
    bNote: `${summaryB.successes}/${summaryB.runs} sikeres`,
    aRaw,
    bRaw,
    higherIsBetter: false,
    ...decidePaired(aRaw, bRaw, pairedUsable(results)),
  };
}

/* --------------------------------------------------------------- wording --- */

/**
 * The multiplying suffix for a number as it is read out: 2,4-szer, 1,5-ször,
 * 3-szor. Hungarian picks it by the last spoken word — the last non-zero digit,
 * or the round tens and hundreds — and "1,5-szer" reads as a mistake.
 */
export function szor(value: string): string {
  const digits = value.replace(/\D/g, '');
  const last = digits[digits.length - 1] ?? '0';
  if (last !== '0') {
    return { '1': 'szer', '2': 'szer', '3': 'szor', '4': 'szer', '5': 'ször', '6': 'szor', '7': 'szer', '8': 'szor', '9': 'szer' }[last]!;
  }
  const trimmed = digits.replace(/^0+/, '');
  if (/000$/.test(trimmed)) return 'szer'; // ezer
  if (/00$/.test(trimmed)) return 'szor'; // száz
  const tens = trimmed[trimmed.length - 2] ?? '0';
  return { '1': 'szer', '2': 'szor', '3': 'szor', '4': 'szer', '5': 'szer', '6': 'szor', '7': 'szer', '8': 'szor', '9': 'szer' }[tens] ?? 'szor';
}

/** "2,4-szer" above 1,5×; "18%-kal" below, where a multiplier reads oddly. */
export function factorText(factor: number): string {
  if (factor >= 1.5) {
    const shown = num(factor, factor >= 10 ? 0 : 1);
    return `${shown}-${szor(shown)}`;
  }
  return `${num((factor - 1) * 100, 0)}%-kal`;
}

const PHRASE: Record<Exclude<MetricKey, 'quality'>, string> = {
  latency: 'rövidebb válaszidő',
  usable: 'kevesebb idő egy használható válaszig',
  tokens: 'kevesebb token',
  speed: 'gyorsabb generálás',
};

/**
 * The line under each headline tile.
 *
 * One function for the screen and the export card, so the two can never say
 * different things about the same run.
 */
export function metricCaption(m: HeadlineMetric, names: { A: string; B: string }): string {
  if (m.winner === 'tie') {
    if (m.aRaw === m.bRaw) return 'azonos';
    return m.note ?? 'nem kimutatható különbség';
  }
  const name = m.winner === 'A' ? names.A : names.B;
  if (m.key === 'quality') {
    const d = m.discordant;
    return d
      ? `${name}: ${m.winner === 'A' ? d.aOnly : d.bOnly}:${m.winner === 'A' ? d.bOnly : d.aOnly} eltérő feladat`
      : `${name} javára`;
  }
  const p = m.paired!;
  const factor = Math.max(p.ratioA, 1 / p.ratioA);
  const better = m.winner === 'A' ? p.wins : p.losses;
  return `${name}: ${factorText(factor)} ${PHRASE[m.key]} · ${better}/${p.n} feladaton`;
}

export interface HeadlineInput {
  results: TestResult[];
  aggregates: TestAggregate[];
  summaryA: ModelSummary;
  summaryB: ModelSummary;
  repeats: number;
  /** How many tests this run actually covered — the suite is selectable. */
  testCount: number;
  /**
   * Set when the run was stopped before it finished. The two sides then did not
   * answer the same tasks, and a comparison of their totals is not a result.
   */
  interrupted?: { done: number; total: number };
  /**
   * Only the A model ran. There is nothing to compare against, so the verdict
   * reports the model's own numbers and leaves the decision to the gates.
   */
  single?: boolean;
}

export function qualityDecision(
  earnedA: number,
  earnedB: number,
  pairs: { aOnly: number; bOnly: number },
): Pick<HeadlineMetric, 'winner' | 'meaningful' | 'note' | 'discordant'> {
  const p = signTestP(pairs.aOnly, pairs.bOnly);
  const discordant = { aOnly: pairs.aOnly, bOnly: pairs.bOnly, p };
  if (earnedA === earnedB) return { winner: 'tie', meaningful: false, discordant };
  const pointsSay = earnedA > earnedB ? 'A' : 'B';
  const criteriaSay = pairs.aOnly > pairs.bOnly ? 'A' : pairs.bOnly > pairs.aOnly ? 'B' : 'tie';
  const meaningful = p < QUALITY_SIGNIFICANCE && criteriaSay === pointsSay;
  const n = pairs.aOnly + pairs.bOnly;
  return {
    winner: meaningful ? pointsSay : 'tie',
    meaningful,
    discordant,
    note: meaningful
      ? undefined
      : `${n} feladaton tér el (${pairs.aOnly}:${pairs.bOnly}) — nem kimutatható`,
  };
}

export function headlineMetrics(input: HeadlineInput): HeadlineMetric[] {
  const { results, aggregates, summaryA, summaryB } = input;

  const okA = results.filter((r) => r.slot === 'A' && r.success);
  const okB = results.filter((r) => r.slot === 'B' && r.success);

  const scoreA = qualityScore(aggregates, 'A');
  const scoreB = qualityScore(aggregates, 'B');
  const pairs = pairedTasks(aggregates);

  const durA = okA.map((r) => r.durationMs / 1000);
  const durB = okB.map((r) => r.durationMs / 1000);

  return [
    {
      key: 'quality',
      label: 'Minőség',
      hint: `${scoreA.scoredTests} zárt formájú feladat, futásonkénti medián`,
      a: `${num(scoreA.earned)}/${num(scoreA.possible)}`,
      b: `${num(scoreB.earned)}/${num(scoreB.possible)}`,
      aRaw: scoreA.pct,
      bRaw: scoreB.pct,
      higherIsBetter: true,
      // Points are counted, not sampled — but the tasks they come from are a
      // sample of what could have been asked. A gap is claimed only when the
      // tasks that split the two models lean one way beyond chance (exact
      // sign test) and in the same direction as the points. Before the
      // 2026-11 QA review any one-point gap was printed as a win; until
      // 2026-12 the test ran on criteria, and one empty answer — which zeroes
      // every criterion of its task at once — could carry it alone.
      ...qualityDecision(scoreA.earned, scoreB.earned, pairs),
      gapPct: scoreB.pct > 0 ? Math.abs(((scoreA.pct - scoreB.pct) / scoreB.pct) * 100) : 0,
      noisePct: 0,
    },
    {
      key: 'latency',
      label: 'Medián válaszidő',
      hint: 'Feladatonkénti medián, csak a sikeres kérések',
      a: `${num(median(durA), 2)} mp`,
      b: `${num(median(durB), 2)} mp`,
      aRaw: median(durA),
      bRaw: median(durB),
      higherIsBetter: false,
      ...decidePaired(median(durA), median(durB), pairedComparison(results, (r) => r.durationMs, false)),
    },
    // Beside the median, not instead of it: the median says how fast a model
    // is when it answers, this says how long it takes to get an answer at all.
    usableMetric(results, summaryA, summaryB),
    {
      key: 'tokens',
      label: 'Generált token',
      hint: 'Minden kérésé, a bukottaké is, gondolkodással együtt',
      a: num(summaryA.totalCompletionTokens),
      b: num(summaryB.totalCompletionTokens),
      aRaw: summaryA.totalCompletionTokens,
      bRaw: summaryB.totalCompletionTokens,
      higherIsBetter: false,
      ...decidePaired(
        summaryA.totalCompletionTokens,
        summaryB.totalCompletionTokens,
        pairedComparison(results, (r) => r.completionTokens, false, true),
      ),
    },
    {
      key: 'speed',
      label: 'Sebesség',
      hint: 'Token/mp, az LM Studio saját mérése',
      a: `${num(summaryA.avgTokensPerSecond, 1)} t/mp`,
      b: `${num(summaryB.avgTokensPerSecond, 1)} t/mp`,
      aRaw: summaryA.avgTokensPerSecond,
      bRaw: summaryB.avgTokensPerSecond,
      higherIsBetter: true,
      ...decidePaired(
        summaryA.avgTokensPerSecond,
        summaryB.avgTokensPerSecond,
        pairedComparison(results, (r) => r.tokensPerSecond, true),
      ),
    },
  ];
}

/* -------------------------------------------------------------- verdict --- */

export interface Verdict {
  /** The one line that carries the result. */
  headline: string;
  /** The caveat that stops it being read as a ranking. */
  caveat: string;
  /**
   * Something about how the run was set up that changes what the numbers
   * mean — the two sides thought in different modes, or a model reasoned its
   * whole token budget away. Shown beside the headline, not in small print.
   */
  warning?: string;
}

/**
 * The size of a token gap, phrased the way it would be said out loud.
 *
 * "1,1-szer kevesebb" is not something anyone says, and rounding it to
 * "1,0-szer kevesebb" is worse than saying nothing. Below a ratio of 1.5 the
 * percentage is both the natural phrasing and the more honest one.
 */
function ratioText(m: HeadlineMetric): string {
  const ratio = m.paired ? Math.max(m.paired.ratioA, 1 / m.paired.ratioA) : 1 + m.gapPct / 100;
  if (ratio >= 1.9 && ratio <= 2.1) return 'feleannyi';
  if (ratio >= 2.9 && ratio <= 3.1) return 'harmadannyi';
  return `${factorText(ratio)} kevesebb`;
}

/** "2,4-szer gyorsabban" / "18%-kal gyorsabban", from the paired ratio. */
function fasterText(m: HeadlineMetric): string {
  const ratio = m.paired ? Math.max(m.paired.ratioA, 1 / m.paired.ratioA) : 1 + m.gapPct / 100;
  return `${factorText(ratio)} gyorsabban`;
}

export function buildVerdict(
  metrics: HeadlineMetric[],
  names: { A: string; B: string },
  input: HeadlineInput,
): Verdict {
  const verdict = verdictText(metrics, names, input);
  if (input.interrupted) return verdict;
  const warning = thinkingWarning(
    thinkingProfile(input.results, 'A'),
    input.single ? undefined : thinkingProfile(input.results, 'B'),
    names,
  );
  return warning ? { ...verdict, warning } : verdict;
}

function verdictText(
  metrics: HeadlineMetric[],
  names: { A: string; B: string },
  input: HeadlineInput,
): Verdict {
  const { summaryA, summaryB, repeats, testCount } = input;
  const caveat =
    `${testCount} feladat · ${repeats} ismétlés · egy gép — ez nem rangsor, ` +
    'hanem egy döntés alátámasztása.';

  // Stopped half-way, the two sides did not answer the same tasks: one may have
  // finished everything, the other three tests. Comparing those totals is the
  // one thing this tool must never print as a result.
  if (input.interrupted) {
    const { done, total } = input.interrupted;
    return {
      headline: `Megszakított futás — ${done}/${total} kérés készült el, ebből nem vonható le verdikt.`,
      caveat:
        'A két modell nem ugyanazokon a feladatokon futott végig. A részeredmények alább megnézhetők, ' +
        'és a minőségkapuk a hiányzó teszteket „nem futott”-ként jelölik.',
    };
  }

  if (input.single) {
    if (summaryA.successes === 0) {
      return {
        headline: `Nincs értékelhető eredmény: ${withArticle(names.A)} egyetlen futása sem sikerült.`,
        caveat: 'A hibaüzenetek a részletes teszteknél megnézhetők — először azokat érdemes rendezni.',
      };
    }
    const quality = metrics.find((m) => m.key === 'quality')!;
    return {
      headline: `${names.A}: ${quality.a} pont (${num(quality.aRaw, 0)}%) — egymodelles mérés.`,
      caveat:
        `${testCount} feladat · ${repeats} ismétlés · egy gép — viszonyítási pont nélkül: ` +
        'hogy elég-e, azt a fenti döntés mondja meg a kapukból.',
    };
  }

  // A run where one side never answered has no verdict to give, and pretending
  // otherwise is exactly the failure mode this whole tool exists to avoid.
  if (summaryA.successes === 0 || summaryB.successes === 0) {
    const dead = summaryA.successes === 0 ? names.A : names.B;
    return {
      headline: `Nincs értékelhető eredmény: ${withArticle(dead)} egyetlen futása sem sikerült.`,
      caveat: 'A hibaüzenetek a részletes teszteknél megnézhetők — először azokat érdemes rendezni.',
    };
  }

  const quality = metrics.find((m) => m.key === 'quality')!;
  const tokens = metrics.find((m) => m.key === 'tokens')!;
  // When one side failed requests the other did not, its median latency
  // flatters it — the failures are left out. Then the time to a usable answer
  // is the honest speed claim; with equal success rates the median is.
  const usable = metrics.find((m) => m.key === 'usable');
  const sameSuccess = summaryA.successes * summaryB.runs === summaryB.successes * summaryA.runs;
  const latency =
    !sameSuccess && usable ? usable : metrics.find((m) => m.key === 'latency')!;
  const answers = latency.key === 'usable' ? 'ad használható választ' : 'válaszol';

  if (quality.winner !== 'tie') {
    const winner = quality.winner === 'A' ? names.A : names.B;
    return {
      headline: `Minőségben ${withArticle(winner)} vezet: ${quality.a} vs ${quality.b} pont.`,
      caveat,
    };
  }

  // Different scores, but too few tasks split the models to call it. Say so
  // in as many words — "same score" would be false, "X leads" unsupported.
  if (quality.aRaw !== quality.bRaw) {
    const d = quality.discordant!;
    const base =
      `A pontkülönbség (${quality.a} vs ${quality.b}) ${d.aOnly + d.bOnly} feladaton múlik ` +
      `(${d.aOnly}:${d.bOnly}) — ennyiből nem állítható, hogy az egyik jobb`;
    if (tokens.meaningful) {
      const winner = tokens.winner === 'A' ? names.A : names.B;
      return { headline: `${base}; ${withArticle(winner)} viszont ${ratioText(tokens)} tokenből jut oda.`, caveat };
    }
    if (latency.meaningful) {
      const winner = latency.winner === 'A' ? names.A : names.B;
      return {
        headline: `${base}; ${withArticle(winner)} viszont ${fasterText(latency)} ${answers}.`,
        caveat,
      };
    }
    return { headline: `${base}.`, caveat };
  }

  // Same score. Then the question is what that score cost — which on a local
  // rig is usually the thing that actually decides the upgrade.
  if (tokens.meaningful) {
    const winner = tokens.winner === 'A' ? names.A : names.B;
    return {
      headline: `Ugyanaz a pontszám — de ${withArticle(winner)} ${ratioText(tokens)} tokenből jut oda.`,
      caveat,
    };
  }

  if (latency.meaningful) {
    const winner = latency.winner === 'A' ? names.A : names.B;
    return {
      headline: `Ugyanaz a pontszám, de ${withArticle(winner)} ${fasterText(latency)} ${answers}.`,
      caveat,
    };
  }

  return {
    headline: 'Ezen a feladatkészleten nincs mérhető különbség a két modell között.',
    caveat: `${caveat} Az eltérések feladatonként összevetve sem mutattak egyirányú különbséget.`,
  };
}
