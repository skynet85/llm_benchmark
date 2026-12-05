export type Slot = 'A' | 'B';

/** One individual check inside a test's evaluation. */
export interface Criterion {
  /** What is being checked, in one phrase. */
  label: string;
  /** Exactly how it is decided — the rule, in plain language. */
  rule: string;
  /** Points this criterion is worth. */
  points: number;
  /** Points actually earned. */
  earned: number;
  passed: boolean;
  /** What was found in this particular answer, when it is worth naming. */
  found?: string;
}

/** Result of an automatic check on a response. */
export interface Validation {
  label: string;
  ok: boolean;
  /** Points earned, for tests that can be scored objectively. */
  score?: number;
  /** Points available. Absent means the test is not auto-scored. */
  maxScore?: number;
  /** The individual checks behind the score. */
  criteria?: Criterion[];
}

/**
 * What kind of capability a test probes. Used for grouping, colour-coding and
 * the "which of these matters for my use case" guidance — a small business
 * choosing a model does not think in test names, it thinks in job types.
 */
export type TestCategory =
  | 'format' // instruction following, output shape
  | 'data' // extraction, structured output, arithmetic
  | 'language' // Hungarian-specific correctness
  | 'safety' // injection resistance, over-refusal
  | 'grounding' // staying inside the given context
  | 'code' // code generation
  | 'qa'; // software-testing craft: ISTQB test design techniques

export interface BenchmarkTest {
  id: number;
  key: string;
  /** Short label shown in the UI. */
  title: string;
  /** One-line description of what the test probes. */
  description: string;
  category: TestCategory;
  /**
   * Plain-language explanation for a non-specialist reader: what the task is,
   * what a good score means in day-to-day use, and what a failure would cost.
   * This is the sentence a decision-maker reads instead of the validator code.
   */
  explainer: string;
  /** The published benchmark or metric this task is modelled on. */
  industryRef: string;
  /** The exact prompt sent to the model. */
  prompt: string;
  /** Optional post-hoc check run on the response (e.g. "is this valid JSON?"). */
  validate?: (content: string) => Validation;
  /** True when the prompt is long on purpose (context-retrieval test). */
  longContext?: boolean;
  /**
   * True when the answer is source code that can be executed and checked for
   * real by verify-python.bat, rather than only pattern-matched.
   */
  executable?: boolean;
  /**
   * Metamorphic variant of the prompt for repeat `index` (1, 2, …): the same
   * task with an input change that cannot change the correct answer — row
   * order, the depth of a fact, the names of the objects counted. The validator
   * and every criterion label stay the same. Used only when the run asks for
   * metamorphic repeats; the first repeat always sends `prompt`.
   */
  variant?: (index: number) => string;
  /** Set only on the copy a run actually sends: which variant `prompt` holds. */
  variantIndex?: number;
}

/** Load-time settings sent to /api/v1/models/load — identical for both models. */
export interface LoadConfig {
  contextLength: number;
  evalBatchSize: number;
  flashAttention: boolean;
  offloadKvCacheToGpu: boolean;
}

/** What LM Studio reports it actually applied (echo_load_config). */
export interface AppliedConfig {
  context_length?: number;
  eval_batch_size?: number;
  flash_attention?: boolean;
  num_experts?: number;
  offload_kv_cache_to_gpu?: boolean;
}

/**
 * Everything that describes one side of the comparison.
 *
 * Each slot owns its model *and* the settings that model runs under. Two
 * versions of the same family belong on identical parameters; two unrelated
 * models often cannot be — a 4k-context model and a 128k one, or a reasoning
 * model that needs a far larger token budget than an instruct model. Forcing
 * one set of numbers onto both would not make such a comparison fair, it would
 * just handicap one side and hide that fact.
 */
export interface SlotConfig {
  model: string;
  temperature: number;
  /** Nucleus sampling, sent explicitly rather than left to the model's preset. */
  topP: number;
  /** Fixed RNG seed for repeatable runs. null = let the server decide. */
  seed: number | null;
  maxTokens: number;
  loadConfig: LoadConfig;
}

/** The keys of a SlotConfig that can differ between the two slots. */
export type SlotParamKey =
  | 'temperature'
  | 'topP'
  | 'seed'
  | 'maxTokens'
  | 'contextLength'
  | 'evalBatchSize'
  | 'flashAttention'
  | 'offloadKvCacheToGpu';

/**
 * The order the two models run in.
 *
 * `AB` is the classic run: A finishes everything, then B. On a single machine
 * that is a systematic bias, not noise — B always runs on a GPU that A has
 * already warmed up, and a paired test cannot see a bias that hits every task
 * the same way. `BA` swaps the slots, so a close result can be checked from
 * the other side. `ABBA` alternates the model order round by round (A B, B A,
 * A B …), so warm-up and heat fall on both models alike, at the cost of extra
 * model loads.
 */
export type RunOrder = 'AB' | 'BA' | 'ABBA';

export interface RunConfig {
  baseUrl: string;
  apiKey: string;
  /** The two sides, configured independently. */
  A: SlotConfig;
  B: SlotConfig;
  /**
   * Keep B's parameters mirrored onto A's.
   *
   * On: the classic controlled comparison — one set of numbers, both models.
   * Off: each slot keeps its own, and the report says so in as many words.
   */
  linkedParams: boolean;
  /** Unload every other model before testing each one, so it gets the whole GPU. */
  exclusiveMode: boolean;
  /** Unload the last model when the run finishes, freeing VRAM. */
  unloadAfterRun: boolean;
  /**
   * Reload each model with its slot's load parameters. Without this a resident
   * instance keeps whatever settings it happened to be loaded with, and the
   * numbers in the report describe a configuration that was never applied.
   */
  enforceLoadConfig: boolean;
  /** How many times each test is repeated. Medians beat single samples. */
  repeats: number;
  /**
   * Repeats 2, 3, … send the test's metamorphic variant instead of the same
   * prompt again. Off: the repeats measure the server's nondeterminism. On:
   * they measure whether the score survives a change that cannot matter.
   * Optional so runs stored before the option existed still load.
   */
  metamorphic?: boolean;
  /** Use /api/v0/chat/completions, which reports TTFT and the server's own t/s. */
  useServerStats: boolean;
  /** Which model runs first, or both alternating. Absent on older runs: `AB`. */
  order?: RunOrder;
  /**
   * Measure the A model alone. The quality gates answer „is this one model
   * good enough for the job” without a second model to compare against — the
   * command-line runner could always do this, the app could not. A run made
   * this way is stored with an empty B model, as the CLI stores it.
   */
  singleModel?: boolean;
  /**
   * Which tests to run, by `key`, in suite order.
   *
   * An explicit allow-list rather than a deny-list: a test added to the suite
   * later must not silently join a saved selection, because then a run would
   * quietly stop being comparable with the ones before it. The report always
   * names what was left out.
   */
  enabledTests: string[];
}

/** One line in the VRAM/model-management log shown during and after a run. */
export interface PrepEntry {
  slot: Slot | 'end';
  model: string;
  unloaded: string[];
  loadedInstanceId?: string;
  loadTimeSeconds?: number;
  alreadyLoaded: boolean;
  note?: string;
  failed?: boolean;
  /**
   * What kind of line this is. Only the warmup is marked: it is routine, and
   * showing it in warning colours made a normal run look like it had trouble.
   * Absent on older stored runs — see `isWarmup` in VramLog.
   */
  kind?: 'warmup';
  /** What we asked for, and what LM Studio says it actually did. */
  requestedConfig?: LoadConfig;
  appliedConfig?: AppliedConfig;
}

export interface TestResult {
  testId: number;
  slot: Slot;
  model: string;
  /** 0-based index when a test is repeated several times. */
  runIndex: number;
  /** Which metamorphic variant was sent; absent for the canonical prompt. */
  variant?: number;
  success: boolean;
  content: string;
  error?: string;
  /** Chain of thought, when the model exposes one. Kept even on failure. */
  reasoningContent?: string;
  reasoningTokens?: number;
  /** True when `content` was empty and we fell back to the reasoning text. */
  answerFromReasoning?: boolean;
  /** Wall-clock duration of the request, in milliseconds. */
  durationMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  tokensPerSecond: number;
  /** True when token counts were estimated (4 chars ≈ 1 token) instead of reported. */
  estimated: boolean;
  finishReason?: string;
  startedAt: number;
  /** Seconds until the first token — prompt processing, from the server's own stats. */
  ttftSeconds?: number;
  /** Generation speed as measured by LM Studio itself, excluding HTTP overhead. */
  serverTokensPerSecond?: number;
  /** LM Studio's own stop reason, more specific than finish_reason. */
  stopReason?: string;
  /** Engine, quantisation and architecture actually used for this request. */
  runtime?: RuntimeInfo;
}

export interface ModelSummary {
  slot: Slot;
  model: string;
  runs: number;
  successes: number;
  failures: number;
  /** Median of the per-test medians, not a mean — see stats.ts. */
  avgTokensPerSecond: number;
  avgDurationSec: number;
  totalDurationSec: number;
  totalCompletionTokens: number;
  /** Run-to-run variability as a percentage of the median. */
  tpsSpreadPct: number;
  medianTtft?: number;
}

export type RunStatus = 'idle' | 'running' | 'done' | 'error';

export interface Progress {
  completed: number;
  total: number;
  currentLabel: string;
}

/* ---------- OpenAI-compatible wire types (subset LM Studio returns) ---------- */

export interface ChatCompletionUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
}

export interface ChatCompletionResponse {
  id?: string;
  model?: string;
  choices?: Array<{
    index?: number;
    message?: {
      role?: string;
      content?: string | null;
      /** Reasoning models put their chain of thought here, not in `content`. */
      reasoning_content?: string | null;
      /** Some builds/runtimes use this name instead. */
      reasoning?: string | null;
    };
    finish_reason?: string;
  }>;
  usage?: ChatCompletionUsage;
  /** Only present on /api/v0 responses. */
  stats?: {
    tokens_per_second?: number;
    time_to_first_token?: number;
    generation_time?: number;
    stop_reason?: string;
  };
  model_info?: {
    arch?: string;
    quant?: string;
    format?: string;
    context_length?: number;
  };
  /**
   * The inference engine that actually produced this answer, e.g.
   * "llama.cpp-win-x86_64-nvidia-cuda12-avx2". Encodes platform, accelerator
   * and CPU instruction set — the most authoritative rig signal available.
   */
  runtime?: {
    name?: string;
    version?: string;
    supported_formats?: string[];
  };
}

/** What ran the model, as reported by LM Studio itself. */
export interface RuntimeInfo {
  name?: string;
  version?: string;
  arch?: string;
  quant?: string;
  format?: string;
  contextLength?: number;
}

/** Hardware, from whichever source could see it. */
export interface RigInfo {
  source: 'file' | 'browser';
  cpu?: string;
  cpuCores?: number;
  cpuThreads?: number;
  ramGb?: number;
  gpus?: Array<{ name: string; vramGb?: number; driver?: string }>;
  os?: string;
  lmStudioVersion?: string;
  runtimeSurvey?: string;
  collectedAt?: string;
  /** Set when a value is a browser approximation rather than a measurement. */
  approximate?: boolean;
  note?: string;
}

export interface ModelListResponse {
  data?: Array<{ id: string; object?: string; owned_by?: string }>;
}
