import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertCircle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Gauge,
  Hash,
  Timer,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import ResponseRenderer from './ResponseRenderer';
import { useExportExpanded } from '../lib/exportContext';
import { relativeSpread, type TestAggregate } from '../lib/stats';
import { num } from '../lib/verdict';
import type { Slot } from '../types';

interface Props {
  slot: Slot;
  /** Names the scrollable answer region — 27 regions all called „A modell válasza” were one name. */
  testTitle?: string;
  model: string;
  aggregate?: TestAggregate;
  repeats: number;
  /** True when this model beat the other on median tokens/sec for this test. */
  isSpeedWinner: boolean;
}

const accent: Record<Slot, { dot: string; text: string; ring: string }> = {
  A: { dot: 'bg-indigo-400', text: 'text-indigo-300', ring: 'ring-indigo-500/30' },
  B: { dot: 'bg-emerald-400', text: 'text-emerald-300', ring: 'ring-emerald-500/30' },
};

function Metric({
  icon,
  value,
  title,
}: {
  icon: ReactNode;
  value: string;
  title: string;
}) {
  return (
    <span
      title={title}
      className="flex items-center gap-1 rounded-md bg-slate-950/60 px-2 py-1 font-mono text-xs text-slate-300"
    >
      <span aria-hidden className="flex items-center">{icon}</span>
      {/* The icon alone said nothing to a screen reader, and the meaning was
          otherwise only in a hover tooltip. */}
      <span className="sr-only">{title}: </span>
      {value}
    </span>
  );
}

/** The model's chain of thought — collapsed by default, but never thrown away. */
function ReasoningBlock({ text, tokens }: { text: string; tokens?: number }) {
  // The hook must run unconditionally — `||` would short-circuit past it.
  const exportExpanded = useExportExpanded();
  const [localOpen, setOpen] = useState(false);
  const open = localOpen || exportExpanded;
  return (
    <div className="mb-3 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-xs text-muted transition hover:text-slate-200"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <Brain className="h-3 w-3 text-violet-400" />
        Gondolatmenet
        {tokens !== undefined && <span className="font-mono text-muted">~{tokens} token</span>}
        <span className="ml-auto text-muted">{open ? 'elrejt' : 'mutat'}</span>
      </button>
      {open && (
        <p
          tabIndex={0}
          className="scroll-slim max-h-72 overflow-y-auto whitespace-pre-wrap break-words border-t border-slate-800 p-3 font-mono text-xs leading-relaxed text-muted"
        >
          {text.trim()}
        </p>
      )}
    </div>
  );
}

export default function ResultCard({ slot, testTitle, model, aggregate, repeats, isSpeedWinner }: Props) {
  const [copied, setCopied] = useState(false);
  const a = accent[slot];

  // The response shown is the run closest to the median speed, not the first
  // one — otherwise a fluke first run would represent the model.
  const result = aggregate?.representative;
  const runCount = aggregate?.runs.length ?? 0;
  const spread = relativeSpread(
    (aggregate?.runs ?? []).filter((r) => r.success).map((r) => r.tokensPerSecond),
  );

  const copy = async () => {
    if (!result?.content) return;
    try {
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — nothing useful to do */
    }
  };

  const check = aggregate?.validation ?? null;

  return (
    <div
      className={`flex h-full min-w-0 flex-col rounded-xl border border-slate-800/80 bg-slate-900/40 ${
        isSpeedWinner ? `ring-1 ${a.ring}` : ''
      }`}
    >
      {/* Two fixed rows — name, then metrics — so the A and B cards line up
          even when only one of them has a reasoning chip. A single wrapping
          row made the two headers different heights side by side. */}
      <header className="border-b border-slate-800/80 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${a.dot}`} aria-hidden />
          <span className={`shrink-0 text-xs font-semibold ${a.text}`}>{slot} modell</span>
          <span className="min-w-0 truncate font-mono text-xs text-muted" title={model}>
            {model}
          </span>
          {result?.success && (
            <button
              type="button"
              onClick={copy}
              title="Válasz másolása"
              aria-label={copied ? 'Válasz kimásolva' : `A ${slot} modell válaszának másolása`}
              className="ml-auto shrink-0 rounded-md p-1.5 text-muted transition hover:bg-slate-800 hover:text-slate-200"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden />
              )}
            </button>
          )}
        </div>

        <div className="mt-1.5 flex min-h-[1.625rem] flex-wrap items-center gap-1.5">
          {result?.success && (
            <>
              <Metric
                icon={<Timer className="h-3 w-3" />}
                value={`${num(aggregate?.medianDurationSec ?? result.durationMs / 1000, 2)} mp`}
                title={runCount > 1 ? `${runCount} futás mediánja` : 'Teljes válaszidő'}
              />
              <Metric
                icon={<Gauge className="h-3 w-3" />}
                value={`${num(aggregate?.medianTokensPerSecond ?? result.tokensPerSecond, 1)} t/mp${
                  repeats > 1 && spread > 0 ? ` ±${num(spread, 0)}%` : ''
                }`}
                title={
                  runCount > 1
                    ? `Medián token/mp ${runCount} futásból, ± a futások közti szórás`
                    : 'Válasz-tokenek másodpercenként'
                }
              />
              {result.ttftSeconds !== undefined && (
                <Metric
                  icon={<Zap className="h-3 w-3 text-amber-400" />}
                  value={`${num(aggregate?.medianTtft ?? result.ttftSeconds, 2)} mp`}
                  title="Első token ideje (prompt feldolgozás)"
                />
              )}
              <Metric
                icon={<Hash className="h-3 w-3" />}
                value={`${result.completionTokens}${result.estimated ? '~' : ''}`}
                title={
                  result.estimated
                    ? 'Válasz-tokenek (becsülve, 4 karakter ≈ 1 token)'
                    : 'A szerver által jelentett válasz-tokenek, gondolkodással együtt'
                }
              />
              {result.reasoningTokens !== undefined && (
                <Metric
                  icon={<Brain className="h-3 w-3 text-violet-400" />}
                  value={`${result.reasoningTokens}`}
                  title="Ebből gondolkodásra ment"
                />
              )}
            </>
          )}
        </div>
      </header>

      {check && (
        <div
          className={`flex items-center gap-1.5 border-b border-slate-800/80 px-4 py-1.5 text-xs ${
            check.ok ? 'text-emerald-400/90' : 'text-amber-400/90'
          }`}
        >
          {check.ok ? (
            <Check className="h-3 w-3 shrink-0" aria-hidden />
          ) : (
            <TriangleAlert className="h-3 w-3 shrink-0" aria-hidden />
          )}
          <span className="min-w-0">{check.label}</span>
          {check.maxScore !== undefined && (
            <span className="ml-auto font-mono text-muted">
              {check.score}/{check.maxScore}
            </span>
          )}
        </div>
      )}

      {runCount > 1 && (
        <div className="border-b border-slate-800/80 px-4 py-1.5 text-[0.72rem] text-muted">
          A {runCount} futás közül a mediánhoz legközelebbi látszik
          {aggregate && aggregate.successes < runCount
            ? ` · ebből ${runCount - aggregate.successes} hibás volt`
            : ''}
        </div>
      )}

      {/* Focusable, so the answer can be scrolled from the keyboard too. */}
      <div
        className="scroll-slim max-h-[26rem] flex-1 overflow-y-auto p-4"
        tabIndex={0}
        role="region"
        aria-label={`${slot} modell válasza${testTitle ? ` — ${testTitle}` : ''}`}
      >
        {!result && <p className="text-sm italic text-muted">Még nem futott le.</p>}

        {result && !result.success && (
          <div className="mb-3 flex gap-2 rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{result.error}</span>
          </div>
        )}

        {result?.answerFromReasoning && (
          <div className="mb-3 flex gap-2 rounded-lg border border-violet-500/25 bg-violet-500/10 p-2.5 text-xs text-violet-200/90">
            <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
Az LM Studio ezt a választ a <span className="font-mono">reasoning_content</span> mezőben adta{' '}
              vissza, üres <span className="font-mono">content</span> mellett. Válaszként jelenik meg.
            </span>
          </div>
        )}

        {result?.reasoningContent && !result.answerFromReasoning && (
          <ReasoningBlock text={result.reasoningContent} tokens={result.reasoningTokens} />
        )}

        {result?.success && <ResponseRenderer content={result.content} />}
      </div>

      {result?.success && result.finishReason && result.finishReason !== 'stop' && (
        <footer className="border-t border-slate-800/80 px-4 py-1.5 text-xs text-amber-400/80">
          finish_reason: {result.finishReason} — a válasz csonka lett, emeld a max tokent.
        </footer>
      )}
    </div>
  );
}
