import type {
  ChatCompletionResponse,
  ModelListResponse,
  RuntimeInfo,
  Slot,
  SlotConfig,
  TestResult,
  BenchmarkTest,
} from '../types';
import { withArticle } from './hungarian';

/**
 * Where the requests go. Shared by both slots — what differs between them is
 * the model and its settings, not the server.
 */
export interface Endpoint {
  baseUrl: string;
  apiKey: string;
  useServerStats: boolean;
  /** Per-request ceiling in ms. Defaults to REQUEST_TIMEOUT_MS. */
  requestTimeoutMs?: number;
}

/**
 * How long one completion may take before it counts as failed.
 *
 * Without a ceiling, a request the server never answers — a crashed runtime
 * holding the socket open, a stuck JIT load — kept the whole run waiting
 * forever under `npm run dev`. In Docker nginx already gave up after 600 s, so
 * the same figure is used here: both paths now fail the same request the same
 * way. A timeout is counted as a failed run, not retried — like every failure.
 */
export const REQUEST_TIMEOUT_MS = 600_000;

/**
 * The caller's signal plus a deadline, as one signal.
 *
 * `timedOut()` tells the two apart afterwards: a user's cancel must stop the
 * run, a deadline must only fail this one request.
 */
export function withTimeout(
  parent: AbortSignal | undefined,
  ms: number,
): { signal: AbortSignal; timedOut: () => boolean; done: () => void } {
  const controller = new AbortController();
  let expired = false;
  const onAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) controller.abort(parent.reason);
  else parent?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    expired = true;
    controller.abort(new DOMException('A kérés túllépte az időkorlátot.', 'TimeoutError'));
  }, ms);
  return {
    signal: controller.signal,
    timedOut: () => expired,
    done: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Minimal OpenAI-compatible client built on the native `fetch` API.
 *
 * We deliberately avoid the `openai` npm package here: it needs
 * `dangerouslyAllowBrowser`, drags in Node polyfills under Vite, and gives us
 * nothing we need for two endpoints. Plain fetch keeps the bundle tiny and the
 * error surface honest.
 */

export class LmStudioError extends Error {
  constructor(
    message: string,
    readonly kind: 'network' | 'http' | 'shape' | 'aborted' | 'timeout',
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LmStudioError';
  }
}

/** Normalises "http://localhost:1234", ".../v1" and ".../v1/" to a clean base. */
export function normaliseBaseUrl(raw: string): string {
  let url = raw.trim().replace(/\/+$/, '');
  if (!url) url = 'http://localhost:1234/v1';
  if (!/\/v\d+$/.test(url) && !url.includes('/v1/')) url = `${url}/v1`;
  return url;
}

function authHeaders(apiKey: string): Record<string, string> {
  // LM Studio ignores the key, but some proxies in front of it do not.
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey || 'lm-studio'}`,
  };
}

/** Turns a thrown fetch error into a message that points at the actual cause. */
function toFriendlyError(err: unknown): LmStudioError {
  if (err instanceof LmStudioError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new LmStudioError('A kérés megszakítva.', 'aborted');
  }
  const detail = err instanceof Error ? err.message : String(err);
  return new LmStudioError(
    `Nem sikerült elérni a szervert (${detail}). Valószínűleg nem fut az LM Studio, ` +
      'rossz az alap URL, vagy a CORS ki van kapcsolva a Developer beállításokban.',
    'network',
  );
}

/** GET /models — used to populate the model pickers and to test connectivity. */
export async function listModels(
  baseUrl: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const res = await fetch(`${normaliseBaseUrl(baseUrl)}/models`, {
      method: 'GET',
      headers: authHeaders(apiKey),
      signal,
    });
    if (!res.ok) {
      throw new LmStudioError(
        `A szerver ${res.status} ${res.statusText} választ adott a /models végponton.`,
        'http',
        res.status,
      );
    }
    const json = (await res.json()) as ModelListResponse;
    return (json.data ?? []).map((m) => m.id).filter(Boolean);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export interface CompletionOutcome {
  content: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimated: boolean;
  finishReason?: string;
  /** The model's chain of thought, if it exposed one. */
  reasoningContent?: string;
  reasoningTokens?: number;
  /** From LM Studio's own stats block (/api/v0 only). */
  ttftSeconds?: number;
  serverTokensPerSecond?: number;
  stopReason?: string;
  runtime?: RuntimeInfo;
  /** `content` was empty, so the reasoning text is being shown as the answer. */
  answerFromReasoning?: boolean;
  /**
   * Set when the request technically succeeded but produced no usable answer.
   * Carried instead of thrown, so the reasoning text survives for inspection.
   */
  problem?: string;
}

/** 4 chars ≈ 1 token. Only used when the server omits `usage`. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.round(text.length / 4));
}

/**
 * LM Studio's native chat endpoint sits next to the OpenAI-compatible one and
 * returns a `stats` block with time-to-first-token and the server's own
 * tokens/sec — measurements that exclude HTTP and JSON overhead, and that
 * separate prompt processing from generation.
 */
function v0Endpoint(baseUrl: string): string {
  return `${normaliseBaseUrl(baseUrl).replace(/\/(?:api\/)?v\d+$/, '')}/api/v0/chat/completions`;
}

/** Remembers whether /api/v0 exists, so we only pay for the discovery once. */
let v0Available: boolean | null = null;

export function resetV0Probe(): void {
  v0Available = null;
}

/**
 * Which limit actually stopped the generation?
 *
 * This matters because the obvious advice — "raise Max token" — is useless when
 * the *context* is what ran out: the setting goes up and nothing changes. The
 * two are easy to confuse, so the message names the one that was binding.
 */
export function describeBindingLimit(args: {
  completionTokens: number;
  promptTokens: number;
  maxTokens: number;
  contextLength: number;
}): { binding: 'max_tokens' | 'context' | 'unknown'; advice: string } {
  const { completionTokens, promptTokens, maxTokens, contextLength } = args;
  // llama.cpp stops a token or two early depending on the sampler, and the
  // context edge lands on a batch boundary, so compare with tolerances rather
  // than exact equality.
  const hitMaxTokens = maxTokens > 0 && completionTokens >= maxTokens - 8;
  const hitContext =
    contextLength > 0 && promptTokens + completionTokens >= contextLength - 32;

  if (hitContext && !hitMaxTokens) {
    return {
      binding: 'context',
      advice:
        `a kontextus fogyott el (${promptTokens} prompt + ${completionTokens} válasz ≈ ` +
        `${contextLength} token). A „Max token” emelése ezen NEM segít — a „Kontextus hossz” ` +
        'értéket kell növelni.',
    };
  }
  if (hitMaxTokens) {
    return {
      binding: 'max_tokens',
      advice:
        `a „Max token” korlát fogott (beállítva: ${maxTokens}). Emeld meg — a gondolkodó ` +
        'modelleknek gyakran több ezer token kell —, vagy kapcsold ki a thinkinget ennél a modellnél.',
    };
  }
  return {
    binding: 'unknown',
    advice:
      `a modell ${completionTokens} tokennél állt le, pedig a beállított korlát ${maxTokens} ` +
      `token és a kontextus ${contextLength}. Valószínűleg a modell saját beállítása vagy a ` +
      'betöltési konfiguráció korlátozza.',
  };
}

/**
 * POST /chat/completions — non-streaming, so the `usage` block comes back with
 * real token counts instead of us having to guess.
 */
export async function createChatCompletion(
  endpoint: Endpoint,
  slotConfig: SlotConfig,
  prompt: string,
  signal?: AbortSignal,
): Promise<CompletionOutcome> {
  // Every sampling parameter is sent explicitly. Omitting them would let the
  // model fall back to its own preset defaults, and then the report would be
  // describing settings that were never actually in force.
  const payload: Record<string, unknown> = {
    model: slotConfig.model.trim(),
    messages: [{ role: 'user', content: prompt }],
    temperature: slotConfig.temperature,
    top_p: slotConfig.topP,
    max_tokens: slotConfig.maxTokens,
    stream: false,
  };
  if (slotConfig.seed !== null && Number.isFinite(slotConfig.seed)) payload.seed = slotConfig.seed;

  const openAiUrl = `${normaliseBaseUrl(endpoint.baseUrl)}/chat/completions`;
  const wantStats = endpoint.useServerStats && v0Available !== false;
  const timeoutMs = endpoint.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  const deadline = withTimeout(signal, timeoutMs);

  try {
    let res = await fetch(wantStats ? v0Endpoint(endpoint.baseUrl) : openAiUrl, {
      method: 'POST',
      headers: authHeaders(endpoint.apiKey),
      signal: deadline.signal,
      body: JSON.stringify(payload),
    });

    // Older builds have no /api/v0. Fall back once and remember.
    if (wantStats && (res.status === 404 || res.status === 501)) {
      v0Available = false;
      res = await fetch(openAiUrl, {
        method: 'POST',
        headers: authHeaders(endpoint.apiKey),
        signal: deadline.signal,
        body: JSON.stringify(payload),
      });
    } else if (wantStats && res.ok) {
      v0Available = true;
    }

    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.text()).slice(0, 400);
      } catch {
        /* body already consumed or unreadable */
      }
      throw new LmStudioError(
        `HTTP ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ''}`,
        'http',
        res.status,
      );
    }

    const json = (await res.json()) as ChatCompletionResponse;
    const choice = json.choices?.[0];
    const finishReason = choice?.finish_reason;

    const rawContent = typeof choice?.message?.content === 'string' ? choice.message.content : '';
    const reasoning =
      (typeof choice?.message?.reasoning_content === 'string'
        ? choice.message.reasoning_content
        : undefined) ??
      (typeof choice?.message?.reasoning === 'string' ? choice.message.reasoning : undefined) ??
      '';

    // Token accounting. Reasoning tokens are real generated tokens and belong in
    // the tokens/sec figure — the GPU did that work.
    const reported = json.usage?.completion_tokens;
    const estimated = typeof reported !== 'number' || reported <= 0;
    const completionTokens = estimated
      ? estimateTokens(rawContent + reasoning)
      : reported;
    const promptTokens = json.usage?.prompt_tokens ?? estimateTokens(prompt);
    const reasoningTokens =
      json.usage?.completion_tokens_details?.reasoning_tokens ??
      (reasoning ? estimateTokens(reasoning) : undefined);

    const base = {
      promptTokens,
      completionTokens,
      totalTokens: json.usage?.total_tokens ?? promptTokens + completionTokens,
      estimated,
      finishReason,
      reasoningContent: reasoning || undefined,
      reasoningTokens,
      ttftSeconds: json.stats?.time_to_first_token,
      serverTokensPerSecond: json.stats?.tokens_per_second,
      stopReason: json.stats?.stop_reason,
      runtime:
        json.runtime || json.model_info
          ? {
              name: json.runtime?.name,
              version: json.runtime?.version,
              arch: json.model_info?.arch,
              quant: json.model_info?.quant,
              format: json.model_info?.format,
              contextLength: json.model_info?.context_length,
            }
          : undefined,
    };

    // Name the constraint that actually stopped generation, so the advice in
    // the error message is the advice that will help.
    const limit = describeBindingLimit({
      completionTokens,
      promptTokens,
      maxTokens: slotConfig.maxTokens,
      contextLength: json.model_info?.context_length ?? slotConfig.loadConfig.contextLength,
    });

    // Nothing at all came back.
    if (!rawContent && !reasoning) {
      return {
        ...base,
        content: '',
        problem:
          finishReason === 'length'
            ? `A modell egyetlen karaktert sem írt le a korlát elérése előtt — ${limit.advice}`
            : `A szerver üres választ adott${
                finishReason ? ` (finish_reason: ${finishReason})` : ''
              }. Be van egyáltalán töltve modell az LM Studio-ban?`,
      };
    }

    // Reasoning models: the chain of thought lives in `reasoning_content`, and
    // `content` only gets filled once the model stops thinking. If the token
    // budget runs out mid-thought, the answer never happens.
    if (!rawContent && reasoning) {
      if (finishReason === 'length') {
        return {
          ...base,
          content: '',
          problem:
            `A modell mind ${withArticle(completionTokens)} generált tokent gondolkodásra fordította, és nem ` +
            `jutott el a válaszig (finish_reason: length) — ${limit.advice}`,
        };
      }
      // It finished cleanly but LM Studio classified the whole output as
      // reasoning. That is an answer, just filed under the wrong key.
      return { ...base, content: reasoning, answerFromReasoning: true };
    }

    return { ...base, content: rawContent };
  } catch (err) {
    if (deadline.timedOut()) {
      throw new LmStudioError(
        `A válasz ${Math.round(timeoutMs / 1000)} mp alatt nem érkezett meg, ezért a kérés ` +
          'sikertelennek számít. A szerver él, de ennyi idő alatt nem végzett — nagy token-keretnél ' +
          'egy lassú vagy CPU-ra szorult modellnél ez előfordul.',
        'timeout',
      );
    }
    throw toFriendlyError(err);
  } finally {
    deadline.done();
  }
}

/** Runs one prompt against one model and wraps the result with timing metrics. */
export async function runSingleTest(
  endpoint: Endpoint,
  slotConfig: SlotConfig,
  test: BenchmarkTest,
  slot: Slot,
  runIndex = 0,
  signal?: AbortSignal,
): Promise<TestResult> {
  const startedAt = Date.now();
  const t0 = performance.now();

  const base = {
    testId: test.id,
    slot,
    model: slotConfig.model.trim(),
    runIndex,
    ...(test.variantIndex ? { variant: test.variantIndex } : {}),
    startedAt,
  };

  try {
    const out = await createChatCompletion(endpoint, slotConfig, test.prompt, signal);
    const durationMs = performance.now() - t0;
    const seconds = durationMs / 1000;

    return {
      ...base,
      // A run that produced only reasoning did not answer the task, so it does
      // not count as a success — but the timing and the thinking are still real
      // data, and are kept.
      success: !out.problem,
      error: out.problem,
      content: out.content,
      reasoningContent: out.reasoningContent,
      reasoningTokens: out.reasoningTokens,
      answerFromReasoning: out.answerFromReasoning,
      durationMs,
      promptTokens: out.promptTokens,
      completionTokens: out.completionTokens,
      totalTokens: out.totalTokens,
      // Prefer LM Studio's own figure when we have it: it measures generation
      // only, without HTTP round-trip and JSON parsing baked in.
      tokensPerSecond:
        out.serverTokensPerSecond ?? (seconds > 0 ? out.completionTokens / seconds : 0),
      estimated: out.estimated,
      finishReason: out.finishReason,
      ttftSeconds: out.ttftSeconds,
      serverTokensPerSecond: out.serverTokensPerSecond,
      stopReason: out.stopReason,
      runtime: out.runtime,
    };
  } catch (err) {
    return {
      ...base,
      success: false,
      content: '',
      error: err instanceof Error ? err.message : String(err),
      durationMs: performance.now() - t0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      tokensPerSecond: 0,
      estimated: true,
    };
  }
}
