import type { Slot, TestResult } from '../types';
import { withArticle } from './hungarian';

/**
 * How a side used thinking (reasoning) during a run.
 *
 * Two models compared in different modes are not compared on the same thing:
 * one spends thousands of tokens reasoning, the other answers at once, and the
 * token, time and even the score gap is partly the configuration. A thinking
 * model can also spend its whole token budget on reasoning and return nothing,
 * which then shows up as a quality loss. Neither is visible from the totals, so
 * the run reports both.
 */
export interface ThinkingProfile {
  runs: number;
  /** Requests that produced any reasoning. */
  thinking: number;
  /** Requests that reasoned until the token limit and never answered. */
  exhausted: number;
}

const thinks = (r: TestResult) =>
  (r.reasoningTokens ?? 0) > 0 || (r.reasoningContent ?? '').trim() !== '';

export function thinkingProfile(results: TestResult[], slot: Slot): ThinkingProfile {
  const runs = results.filter((r) => r.slot === slot);
  return {
    runs: runs.length,
    thinking: runs.filter(thinks).length,
    exhausted: runs.filter((r) => !r.success && r.finishReason === 'length' && thinks(r)).length,
  };
}

/** True when the side thought on at least half of its requests. */
const mostlyThinks = (p: ThinkingProfile) => p.runs > 0 && p.thinking * 2 >= p.runs;

/** One side mostly thought, the other mostly did not. */
export function thinkingMismatch(a: ThinkingProfile, b: ThinkingProfile): boolean {
  return a.runs > 0 && b.runs > 0 && mostlyThinks(a) !== mostlyThinks(b);
}

function described(p: ThinkingProfile): string {
  return p.thinking === 0 ? 'egyszer sem gondolkodott' : `${p.thinking}/${p.runs} kérésnél gondolkodott`;
}

/**
 * The warning a report carries, or undefined when there is nothing to say.
 * `b` is absent on a single-model run.
 */
export function thinkingWarning(
  a: ThinkingProfile,
  b: ThinkingProfile | undefined,
  names: { A: string; B: string },
): string | undefined {
  const parts: string[] = [];
  if (b && thinkingMismatch(a, b)) {
    parts.push(
      `Nem azonos gondolkodási módban mértél: ${withArticle(names.A)} ${described(a)}, ` +
        `${withArticle(names.B)} ${described(b)}. A token-, az idő- és a pontkülönbség egy része így a ` +
        'beállításból jön, nem a modellből. Kapcsold ki a gondolkodást mindkét oldalon, vagy kapcsold be ' +
        'mindkettőn, és a Max tokent igazítsd hozzá.',
    );
  }
  for (const [p, name] of [[a, names.A], [b, names.B]] as const) {
    if (!p || p.exhausted === 0) continue;
    parts.push(
      `Üres válasz gondolkodás miatt: ${withArticle(name)} ${p.exhausted} kérésnél a teljes Max token ` +
        'keretet gondolkodásra fordította, és nem jutott el a válaszig. Ezek 0 pontot értek.',
    );
  }
  return parts.length ? parts.join(' ') : undefined;
}
