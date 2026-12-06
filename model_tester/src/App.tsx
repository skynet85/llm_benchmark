import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ChevronDown, ChevronRight, Cpu, ImageDown, Info, Loader2, Server, SlidersHorizontal, X } from 'lucide-react';
import ConfigPanel from './components/ConfigPanel';
import ProgressPanel from './components/ProgressPanel';
// The chart library is a third of the bundle and only the appendix needs it:
// loaded when the charts fold is first opened, not on the first page load.
const PerformanceCharts = lazy(() => import('./components/PerformanceCharts'));
import ResultsGrid from './components/ResultsGrid';
import QualityScoreboard from './components/QualityScoreboard';
import ReportMeta from './components/ReportMeta';
import RigCard from './components/RigCard';
import SummaryCard from './components/SummaryCard';
import TestNav from './components/TestNav';
import VerdictHero from './components/VerdictHero';
import CategoryProfile from './components/CategoryProfile';
import DecisionBlock from './components/DecisionBlock';
import ResultToc, { filterTests, type TestFilter } from './components/ResultToc';
import AppendixSection from './components/AppendixSection';
import ExportMenu, { type ExportKind } from './components/ExportMenu';
import VramLog from './components/VramLog';
import { ExportExpandContext, type ExportMode } from './lib/exportContext';
import {
  buildFilename,
  collectSections,
  exportHtml,
  exportJson,
  exportPng,
  exportPngSet,
  exportText,
  nextFrame,
  pause,
  timestamp,
} from './lib/exporters';
import { ALL_TEST_KEYS, BENCHMARK_TESTS, selectTests, skippedTests } from './benchmarks';
import { createChatCompletion, listModels, resetV0Probe, runSingleTest } from './lib/lmStudioClient';
import type { Endpoint } from './lib/lmStudioClient';
import { buildRunPlan, buildSchedule } from './lib/schedule';
import {
  contextCeiling,
  getLoadedSnapshot,
  makeExclusive,
  modelContextLimit,
  unloadAll,
} from './lib/modelManager';
import type { LoadedInstance } from './lib/modelManager';
import { copyParams, paramDifferences, withLoadConfig, withSlot } from './lib/params';
import {
  buildRunMeta,
  clearHistory,
  deleteRun,
  exportHistory,
  historySupported,
  importHistory,
  listRuns,
  loadRun,
  saveRun,
  storageUsage,
  updateNote,
  type RunMeta,
  type RunPayload,
  type StorageUsage,
} from './lib/history';
import HistoryPanel from './components/HistoryPanel';
import { buildRunExport, buildRunView, currentFingerprintFor, parseRunExport, RUN_FORMAT } from './lib/runArchive';
import { buildJunitXml } from './lib/junit';
import { buildDashboardData, buildDashboardHtml } from './lib/publicDashboard';
import { detectRig } from './lib/rig';
import { aggregateAll, metamorphicReport, qualityScore, summarise } from './lib/stats';
import { reproducibility } from './lib/repro';
import type {
  LoadConfig,
  Progress,
  PrepEntry,
  RigInfo,
  RunConfig,
  RunStatus,
  Slot,
  SlotConfig,
  TestResult,
} from './types';

/**
 * In the Docker image this is baked in as "/lmstudio/v1", a same-origin path
 * that nginx proxies to LM Studio on the host — which sidesteps CORS entirely.
 * Running from source it falls back to talking to localhost directly.
 */
// Read defensively: Vite statically replaces `import.meta.env`, but the module
// is also imported by tests running outside Vite, where it does not exist.
const ENV = (import.meta as unknown as { env?: ImportMetaEnv }).env;
const DEFAULT_BASE_URL = ENV?.VITE_DEFAULT_BASE_URL || 'http://localhost:1234/v1';

/** True when we are going through the bundled reverse proxy rather than straight to LM Studio. */
export const USING_PROXY = DEFAULT_BASE_URL.startsWith('/');

const DEFAULT_SLOT: Omit<SlotConfig, 'model'> = {
  // Deterministic by default. Every task in this suite has exactly one correct
  // answer, so sampling adds variance that has nothing to do with capability —
  // the harness would be manufacturing its own noise and then reporting it.
  // Raise these deliberately if you want to measure behaviour under sampling;
  // the report says which mode a run used.
  temperature: 0,
  topP: 1,
  seed: 42,
  // Reasoning models routinely burn a thousand tokens before they start
  // answering; 1024 leaves them truncated mid-thought with an empty response.
  maxTokens: 4096,
  loadConfig: {
    // The long-context test alone is ~2k tokens, so 4096 is the floor here.
    contextLength: 8192,
    evalBatchSize: 512,
    flashAttention: true,
    offloadKvCacheToGpu: true,
  },
};

const DEFAULT_CONFIG: RunConfig = {
  baseUrl: DEFAULT_BASE_URL,
  apiKey: 'lm-studio',
  A: { model: '', ...DEFAULT_SLOT, loadConfig: { ...DEFAULT_SLOT.loadConfig } },
  B: { model: '', ...DEFAULT_SLOT, loadConfig: { ...DEFAULT_SLOT.loadConfig } },
  // Linked by default: the common case is two versions of one family, and that
  // comparison is only worth anything if the settings are held still.
  linkedParams: true,
  exclusiveMode: true,
  unloadAfterRun: false,
  enforceLoadConfig: true,
  repeats: 3,
  metamorphic: false,
  useServerStats: true,
  enabledTests: ALL_TEST_KEYS,
};

export default function App() {
  const [config, setConfig] = useState<RunConfig>(DEFAULT_CONFIG);
  const [status, setStatus] = useState<RunStatus>('idle');
  const [results, setResults] = useState<TestResult[]>([]);
  const [progress, setProgress] = useState<Progress>({
    completed: 0,
    total: ALL_TEST_KEYS.length * 2,
    currentLabel: '',
  });
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [loadedInstances, setLoadedInstances] = useState<LoadedInstance[]>([]);
  const [managementSupported, setManagementSupported] = useState<boolean | null>(null);
  const [prepLog, setPrepLog] = useState<PrepEntry[]>([]);
  const [busyUnloading, setBusyUnloading] = useState(false);
  const [exportExpanded, setExportExpanded] = useState<ExportMode>('none');
  /** The share-card preview at the end of the report. Closed by default. */
  const [cardOpen, setCardOpen] = useState(false);
  const [finishedAt, setFinishedAt] = useState<Date | null>(null);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [rig, setRig] = useState<RigInfo | null>(null);
  /**
   * The settings the displayed results were produced with. Editing the form
   * afterwards must not rewrite the report header — that would describe the run
   * with numbers it never used.
   */
  const [ranWith, setRanWith] = useState<RunConfig | null>(null);

  /* ---- history ---- */
  /**
   * Three views, one per question: how to measure (Mérés), what came out
   * (Eredmény), what came out before (Történet). The result used to sit under
   * the 63-control settings form on the same page, 1900 px down.
   */
  const [view, setView] = useState<'live' | 'result' | 'history'>('live');
  const viewRef = useRef(view);
  viewRef.current = view;
  /** Which tasks the result view lists: all, only where the models differ, or only the imperfect ones. */
  const [testFilter, setTestFilter] = useState<TestFilter>('all');
  const [historyMetas, setHistoryMetas] = useState<RunMeta[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [usage, setUsage] = useState<StorageUsage>({});
  /** Set while an archived run is on screen instead of a fresh one. */
  const [archived, setArchived] = useState<RunMeta | null>(null);
  /** Outcome of a share or import action, shown where the user is looking. */
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  /* ---- run state that drives the layout ---- */
  /**
   * Set when the user stopped the run. A half-finished run is not a smaller
   * full run: its two sides may not even have reached the same tasks, so it
   * gets no verdict and is not stored.
   */
  const [interrupted, setInterrupted] = useState<{ done: number; total: number } | null>(null);
  /** Last connection attempt, shown next to the button that made it. */
  const [probeResult, setProbeResult] = useState<{ ok: boolean; message: string } | null>(null);
  /** Where the screen should go after the next render — see the effect below. */
  const [scrollTarget, setScrollTarget] = useState<'progress' | 'verdict' | null>(null);
  const progressRef = useRef<HTMLElement>(null);
  const verdictRef = useRef<HTMLElement>(null);
  /** Guards against saving the same finished run twice, or re-saving a restore. */
  const savedRef = useRef<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  /** The one-pager card, exported on its own at article width. */
  const cardRef = useRef<HTMLDivElement>(null);
  /** Charts + scoreboard + settings: the shareable summary image. */
  const summaryRef = useRef<HTMLDivElement>(null);
  /** The whole report, including every response. */
  const reportRef = useRef<HTMLDivElement>(null);

  // Hardware is read once on load: rig.json if it was mounted, otherwise
  // whatever the browser is willing to disclose.
  useEffect(() => {
    let cancelled = false;
    void detectRig().then((info) => {
      if (!cancelled) setRig(info);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** The suite as it stands right now — stored runs may name a different one. */

  const refreshHistory = useCallback(async () => {
    if (!historySupported()) {
      setHistoryError('Ez a böngésző nem támogatja az IndexedDB-t, így a futások nem tárolhatók.');
      return;
    }
    setHistoryLoading(true);
    try {
      const [metas, used] = await Promise.all([listRuns(), storageUsage()]);
      setHistoryMetas(metas);
      setUsage(used);
      setHistoryError(null);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : String(err));
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  /**
   * The screen follows the state. Starting a run used to leave the user where
   * the start button had been — by then the config had folded away and the
   * progress header with the Stop button was off-screen; finishing a run or
   * opening an archived one left the verdict ~1900px down.
   *
   * Focus moves along with the scroll, so a keyboard or screen-reader user
   * lands in the same place as everyone else.
   */
  useEffect(() => {
    if (!scrollTarget) return;
    const node = scrollTarget === 'progress' ? progressRef.current : verdictRef.current;
    setScrollTarget(null);
    if (!node) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView?.({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    node.focus({ preventScroll: true });
  });

  const patchConfig = useCallback((patch: Partial<RunConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      // Re-linking has to actually re-link. Flipping the switch back on while
      // the two sides hold different numbers would otherwise leave the form
      // claiming "azonos paraméterek" over two visibly different columns.
      return patch.linkedParams === true ? copyParams(next, 'A') : next;
    });
  }, []);

  const patchSlot = useCallback((slot: Slot, patch: Partial<SlotConfig>) => {
    setConfig((prev) => withSlot(prev, slot, patch));
  }, []);

  const patchLoad = useCallback((slot: Slot, patch: Partial<LoadConfig>) => {
    setConfig((prev) => withLoadConfig(prev, slot, patch));
  }, []);

  const copyAcross = useCallback((from: Slot) => {
    setConfig((prev) => copyParams(prev, from));
  }, []);

  /** Flip one test on or off, keeping the list in suite order. */
  const toggleTest = useCallback((key: string) => {
    setConfig((prev) => {
      const on = new Set(prev.enabledTests);
      if (on.has(key)) on.delete(key);
      else on.add(key);
      return { ...prev, enabledTests: ALL_TEST_KEYS.filter((k) => on.has(k)) };
    });
  }, []);

  const selectTestKeys = useCallback((keys: string[]) => {
    const on = new Set(keys);
    setConfig((prev) => ({ ...prev, enabledTests: ALL_TEST_KEYS.filter((k) => on.has(k)) }));
  }, []);

  /** Ask LM Studio what is currently sitting in VRAM. Silent on failure. */
  const refreshLoaded = useCallback(async () => {
    try {
      const snapshot = await getLoadedSnapshot(config.baseUrl, config.apiKey);
      setManagementSupported(snapshot.supported);
      setLoadedInstances(snapshot.instances);
    } catch {
      setManagementSupported(null);
      setLoadedInstances([]);
    }
  }, [config.baseUrl, config.apiKey]);

  /** Test connectivity and pull the list of loaded models. */
  const probe = useCallback(async () => {
    setProbing(true);
    setConnectionError(null);
    try {
      const models = await listModels(config.baseUrl, config.apiKey);
      setAvailableModels(models);
      void refreshLoaded();
      if (models.length === 0) {
        setProbeResult({
          ok: false,
          message: 'A kapcsolat él, de az LM Studio nem jelent egyetlen modellt sem.',
        });
      } else {
        setProbeResult({
          ok: true,
          message: `Kapcsolódva · ${models.length} modell elérhető`,
        });
        // Pre-fill empty slots so the happy path is one click away. Only the
        // model names — the parameters are the user's decision, not ours.
        setConfig((prev) => ({
          ...prev,
          A: { ...prev.A, model: prev.A.model || models[0] },
          B: { ...prev.B, model: prev.B.model || models[1] || models[0] },
        }));
      }
    } catch (err) {
      setAvailableModels([]);
      setProbeResult({ ok: false, message: err instanceof Error ? err.message : String(err) });
    } finally {
      setProbing(false);
    }
  }, [config.baseUrl, config.apiKey, refreshLoaded]);

  // One automatic attempt on load: the first thing every session did was press
  // the connect button, and before it the model fields were blank text inputs.
  const autoProbed = useRef(false);
  useEffect(() => {
    if (autoProbed.current) return;
    autoProbed.current = true;
    void probe();
  }, [probe]);

  /** Manual "free the VRAM" button — unloads everything LM Studio has in memory. */
  const freeVram = useCallback(async () => {
    setBusyUnloading(true);
    try {
      const out = await unloadAll(config.baseUrl, config.apiKey);
      setManagementSupported(out.supported);
      if (out.supported) {
        setPrepLog((prev) => [
          ...prev,
          { slot: 'end', model: '—', unloaded: out.unloaded, alreadyLoaded: false },
        ]);
      } else if (out.note) {
        setConnectionError(out.note);
      }
      await refreshLoaded();
    } catch (err) {
      setConnectionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUnloading(false);
    }
  }, [config.baseUrl, config.apiKey, refreshLoaded]);

  const run = useCallback(async () => {
    const repeats = Math.max(1, Math.round(config.repeats));
    const tests = selectTests(config.enabledTests);
    if (tests.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    // A single-model run measures A alone, and is stored the way the CLI
    // stores one: with an empty B model.
    const slots: Slot[] = config.singleModel ? ['A'] : ['A', 'B'];
    const totalRuns = tests.length * slots.length * repeats;

    setStatus('running');
    setResults([]);
    setPrepLog([]);
    setConnectionError(null);
    setInterrupted(null);
    // A stale timestamp from the previous run would otherwise label this one.
    setFinishedAt(null);
    setArchived(null);
    setView('live');
    setScrollTarget('progress');
    resetV0Probe();
    setProgress({ completed: 0, total: totalRuns, currentLabel: 'Indulás…' });

    const endpoint: Endpoint = {
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      useServerStats: config.useServerStats,
    };

    /** What each slot will actually run with, after any clamping. */
    const effective: Record<Slot, SlotConfig> = {
      A: { ...config.A, model: config.A.model.trim(), loadConfig: { ...config.A.loadConfig } },
      // Alone, B takes A's parameters: nothing downstream should report a
      // „parameter difference” against a model that never ran.
      B: config.singleModel
        ? { ...config.A, model: '', loadConfig: { ...config.A.loadConfig } }
        : { ...config.B, model: config.B.model.trim(), loadConfig: { ...config.B.loadConfig } },
    };

    const note = (text: string) =>
      setPrepLog((prev) => [
        ...prev,
        { slot: 'end', model: '—', unloaded: [], alreadyLoaded: false, note: text },
      ]);

    let completed = 0;
    const collected: TestResult[] = [];

    // Context clamping. What "fair" means here depends on whether the slots are
    // linked: linked slots must end up on one shared value, so the ceiling is
    // the *lower* of the two models' limits; unlinked slots are each clamped to
    // their own maximum, and a 4k model no longer drags a 128k one down with it.
    if (config.exclusiveMode && config.enforceLoadConfig) {
      try {
        const snapshot = await getLoadedSnapshot(config.baseUrl, config.apiKey, controller.signal);
        if (snapshot.supported) {
          if (config.linkedParams) {
            const models = slots.map((slot) => effective[slot].model);
            const { ceiling, unresolved } = contextCeiling(snapshot, models);
            const requested = effective.A.loadConfig.contextLength;
            if (ceiling && ceiling < requested) {
              effective.A.loadConfig.contextLength = ceiling;
              effective.B.loadConfig.contextLength = ceiling;
              note(
                slots.length === 1
                  ? `A kontextus hossza ${requested} helyett ${ceiling} lett — ennyi a modell felső korlátja.`
                  : `A kontextus hossza ${requested} helyett ${ceiling} lett — ennyit bír mindkét modell, ` +
                      'így azonos értéket kapnak.',
              );
            }
            if (unresolved.length) {
              note(
                `Nincs kontextus-korlát jelentve ehhez: ${unresolved.join(', ')}. A kért ${requested} ` +
                  'megy el, a többit az LM Studio dönti el.',
              );
            }
          } else {
            for (const slot of slots) {
              const limit = modelContextLimit(snapshot, effective[slot].model);
              const requested = effective[slot].loadConfig.contextLength;
              if (limit === null) {
                note(
                  `A(z) ${slot} modellhez (${effective[slot].model}) nincs kontextus-korlát jelentve. ` +
                    `A kért ${requested} megy el, a többit az LM Studio dönti el.`,
                );
              } else if (limit < requested) {
                effective[slot].loadConfig.contextLength = limit;
                note(
                  `A(z) ${slot} modell kontextusa ${requested} helyett ${limit} lett — ennyi a saját ` +
                    'felső korlátja. A másik slotot ez nem érinti.',
                );
              }
            }
          }

          // The long-context test is ~3k tokens on its own. If the context a
          // slot ended up with cannot hold it plus the answer, that test will
          // fail for a reason that has nothing to do with model quality.
          // Only the prompts that will actually be sent: deselecting the
          // long-context test really does free up the budget.
          const longestPrompt = Math.max(...tests.map((t) => Math.round(t.prompt.length / 4)));
          for (const slot of slots) {
            const needed = longestPrompt + Math.min(effective[slot].maxTokens, 1024);
            if (effective[slot].loadConfig.contextLength < needed) {
              note(
                `A(z) ${slot} modell kontextusa ${effective[slot].loadConfig.contextLength} token, de a ` +
                  `leghosszabb teszt-prompt kb. ${needed}-t igényel a válasszal együtt. A Hosszú ` +
                  'kontextus teszt valószínűleg csonkolás miatt fog elbukni, nem képességhiányból.',
              );
            }
          }
        }
      } catch {
        /* the per-model load below will surface any real problem */
      }
    }

    // The header must describe the run that happened, clamping included — not
    // the numbers that were typed into the form and then overridden.
    setRanWith({ ...config, A: effective.A, B: effective.B });

    // Strictly sequential: two models fighting over the same GPU would poison
    // every timing measurement on this page. The plan says which model runs
    // which rounds: A then B, B then A, or alternating round by round so that
    // a warmed-up GPU does not always favour the same side (lib/schedule.ts).
    // Every block is a model switch, so every block gets its own load and
    // warmup.
    const schedule = buildSchedule(tests, repeats, config.metamorphic === true);
    outer: for (const { slot, rounds } of buildRunPlan(slots, repeats, config.order ?? 'AB')) {
      if (controller.signal.aborted) break outer;
      const slotConfig = effective[slot];
      const model = slotConfig.model;

      // Give the model under test the whole GPU: evict everything else, then
      // load this one explicitly so its cold-start cost is not billed to test 1.
      if (config.exclusiveMode) {
        setProgress((p) => ({
          ...p,
          currentLabel: `VRAM felszabadítása a(z) ${slot} modellhez (${model})…`,
        }));
        try {
          const outcome = await makeExclusive(
            config.baseUrl,
            config.apiKey,
            model,
            {
              autoLoad: true,
              loadConfig: config.enforceLoadConfig ? slotConfig.loadConfig : undefined,
              // The stated parameters are only real if the model is reloaded
              // with them — a resident instance keeps its old settings.
              forceReload: config.enforceLoadConfig,
            },
            controller.signal,
          );
          setManagementSupported(outcome.supported);
          setPrepLog((prev) => [
            ...prev,
            {
              slot,
              model,
              unloaded: outcome.unloaded,
              loadedInstanceId: outcome.loadedInstanceId,
              loadTimeSeconds: outcome.loadTimeSeconds,
              alreadyLoaded: outcome.alreadyLoaded,
              note: outcome.note,
              requestedConfig: config.enforceLoadConfig ? slotConfig.loadConfig : undefined,
              appliedConfig: outcome.appliedConfig,
            },
          ]);
        } catch (err) {
          // Stop pressed while unloading or loading: that is the user's click,
          // not a failure of LM Studio — log nothing, just wind down.
          if (controller.signal.aborted) break outer;
          // A failed unload should not abort the benchmark — record it and
          // carry on, the numbers just come with a caveat attached.
          setPrepLog((prev) => [
            ...prev,
            {
              slot,
              model,
              unloaded: [],
              alreadyLoaded: false,
              failed: true,
              note: err instanceof Error ? err.message : String(err),
            },
          ]);
        }
        void refreshLoaded();
      }

      // Warmup, MLPerf-style: the first inference after a load pays one-off
      // costs — CUDA graph capture, cache allocation — that belong to the
      // *setup*, not to whichever test happens to run first. One tiny unscored
      // request absorbs them. Logged, never counted; a warmup failure is worth
      // knowing about but must not kill the run.
      if (!controller.signal.aborted) {
        setProgress((p) => ({ ...p, currentLabel: `Bemelegítés — ${slot} modell (${model})…` }));
        try {
          const t0 = performance.now();
          await createChatCompletion(
            endpoint,
            { ...slotConfig, maxTokens: 32 },
            'Válaszolj egyetlen szóval: kész.',
            controller.signal,
          );
          setPrepLog((prev) => [
            ...prev,
            {
              slot,
              model,
              unloaded: [],
              alreadyLoaded: false,
              kind: 'warmup',
              note:
                `Bemelegítő kérés: ${((performance.now() - t0) / 1000).toFixed(1)} mp — nem számít ` +
                'bele az eredménybe. Az első kérés egyszeri költségei (grafikon-felépítés, ' +
                'gyorsítótár) így nem az első tesztet terhelik.',
            },
          ]);
        } catch (err) {
          // The client turns an abort into LmStudioError('aborted'), never a
          // DOMException — so ask the signal, not the error. The old check could
          // not match, and every Stop during warmup logged a bogus failure.
          if (controller.signal.aborted) break outer;
          setPrepLog((prev) => [
            ...prev,
            {
              slot,
              model,
              unloaded: [],
              alreadyLoaded: false,
              failed: true,
              note: `A bemelegítő kérés hibára futott: ${err instanceof Error ? err.message : String(err)}`,
            },
          ]);
        }
      }

      // Round-based order — test 1..N, then again — so two repeats of the same
      // prompt never follow each other. Back-to-back identical prompts share
      // the KV prefix cache, which collapses the 2nd and 3rd repeat's TTFT and
      // quietly turns three samples into one. See lib/schedule.ts.
      for (const { test, runIndex, round } of schedule.filter((s) => rounds.includes(s.round))) {
        if (controller.signal.aborted) break outer;

        setProgress({
          completed,
          total: totalRuns,
          currentLabel:
            `${slot} modell (${model}) — ${test.title}` +
            (repeats > 1 ? ` · ${round}/${repeats}. kör` : '') +
            (test.variantIndex ? ' · metamorf változat' : ''),
        });

        const result = await runSingleTest(
          endpoint,
          slotConfig,
          test,
          slot,
          runIndex,
          controller.signal,
        );
        // The request that was in flight when Stop was pressed did not fail —
        // it was cut off. Scoring it would bill the model for the user's click.
        if (controller.signal.aborted) break outer;
        collected.push(result);
        completed += 1;
        setResults([...collected]);
        setProgress((p) => ({ ...p, completed }));
      }
    }

    // Optional cleanup: give the VRAM back when the run is over.
    if (config.unloadAfterRun && !controller.signal.aborted) {
      setProgress((p) => ({ ...p, currentLabel: 'Modellek kidobása…' }));
      try {
        const out = await unloadAll(config.baseUrl, config.apiKey, controller.signal);
        setPrepLog((prev) => [
          ...prev,
          { slot: 'end', model: '—', unloaded: out.unloaded, alreadyLoaded: false, note: out.note },
        ]);
      } catch (err) {
        setPrepLog((prev) => [
          ...prev,
          {
            slot: 'end',
            model: '—',
            unloaded: [],
            alreadyLoaded: false,
            failed: true,
            note: err instanceof Error ? err.message : String(err),
          },
        ]);
      }
      void refreshLoaded();
    }

    abortRef.current = null;

    if (controller.signal.aborted) {
      setResults([...collected]);
      setInterrupted({ done: collected.length, total: totalRuns });
      setFinishedAt(new Date());
      setStatus(collected.length ? 'done' : 'idle');
      if (collected.length && viewRef.current === 'live') {
        setView('result');
        setScrollTarget('verdict');
      }
      return;
    }

    const allFailed = collected.length > 0 && collected.every((r) => !r.success);
    if (allFailed) {
      setConnectionError(
        collected[0]?.error ??
          'Minden kérés hibára futott. Ellenőrizd, hogy fut-e az LM Studio.',
      );
      setStatus('error');
    } else {
      setStatus('done');
    }
    setFinishedAt(new Date());
    // Straight to the answer — unless the user went off to read the history
    // meanwhile: pulling them out of it would be worse than a badge.
    if (viewRef.current === 'live' && collected.length) {
      setView('result');
      setScrollTarget('verdict');
    }
  }, [config, refreshLoaded]);

  /** The run loop notices the abort and winds itself down — see the end of `run`. */
  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    setResults([]);
    setPrepLog([]);
    setRanWith(null);
    setStatus('idle');
    setInterrupted(null);
    setFinishedAt(null);
    setConnectionError(null);
    setProgress({
      completed: 0,
      total: selectTests(config.enabledTests).length * (config.singleModel ? 1 : 2),
      currentLabel: '',
    });
  }, [config.enabledTests, config.singleModel]);

  const aggregates = useMemo(() => aggregateAll(results), [results]);

  /** The runtime each model reported. Identical across its own runs. */
  const runtimeA = useMemo(
    () => results.find((r) => r.slot === 'A' && r.runtime)?.runtime,
    [results],
  );
  const runtimeB = useMemo(
    () => results.find((r) => r.slot === 'B' && r.runtime)?.runtime,
    [results],
  );

  /**
   * Compact settings line stamped onto every standalone test image.
   *
   * When the slots ran on different settings, one line cannot honestly stand
   * for both — so it becomes two. A stamp that quietly showed only A's numbers
   * would be worse than no stamp at all.
   */
  const stampSettings = useMemo(() => {
    const c = ranWith ?? config;
    const line = (s: SlotConfig) =>
      [
        `ctx ${s.loadConfig.contextLength}`,
        `max ${s.maxTokens}`,
        `temp ${s.temperature}`,
        `top_p ${s.topP}`,
        `seed ${s.seed ?? 'véletlen'}`,
      ].join(' · ');
    const differs = c.B.model.trim() !== '' && paramDifferences(c.A, c.B).length > 0;
    return differs
      ? `A: ${line(c.A)} ‖ B: ${line(c.B)} · ${c.repeats}x`
      : `${line(c.A)} · ${c.repeats}x`;
  }, [ranWith, config]);

  // The names of the run on screen — not of whatever is typed in the form now.
  // Changing the model field after a run used to rename the finished report.
  const modelAName = (ranWith ?? config).A.model || 'Model A';
  const modelBName = (ranWith ?? config).B.model || 'Model B';
  /** Only the A model ran — by choice, or in a stored single-model CLI run. */
  const single = !(ranWith ?? config).B.model.trim();

  /**
   * The tests the displayed results came from.
   *
   * Read off `ranWith` once a run has finished, so changing the selection
   * afterwards cannot relabel a finished report with a suite it never ran.
   */
  const ranTests = useMemo(
    () => selectTests((ranWith ?? config).enabledTests),
    [ranWith, config],
  );
  const ranSkipped = useMemo(
    () => skippedTests((ranWith ?? config).enabledTests),
    [ranWith, config],
  );

  const summaryA = useMemo(() => summarise(results, 'A', modelAName), [results, modelAName]);
  // A single-model run keeps B's name empty all the way into the history, as
  // the command-line runner does — „Model B” would read as a model that ran.
  const summaryB = useMemo(
    () => summarise(results, 'B', single ? '' : modelBName),
    [results, modelBName, single],
  );

  /**
   * Persist a finished run.
   *
   * Done in an effect rather than at the end of `run()` so it can use the same
   * memoised aggregates the report shows — the alternative was recomputing them
   * inside the run closure, where a divergence between what is displayed and
   * what is stored would be invisible until months later.
   *
   * `savedRef` keys on the finish timestamp: restoring an archived run sets it
   * up front, so opening history never writes a duplicate.
   */
  useEffect(() => {
    if (status !== 'done' || !finishedAt || !ranWith || results.length === 0) return;
    // A stopped run is not a measurement of either model; keeping it would put
    // a half-filled row into every trend and comparison that follows.
    if (interrupted) return;
    const key = finishedAt.toISOString();
    if (savedRef.current === key) return;
    savedRef.current = key;

    const meta = buildRunMeta({
      id: `${key}-${Math.random().toString(36).slice(2, 8)}`,
      finishedAt,
      config: ranWith,
      tests: ranTests,
      suiteSize: BENCHMARK_TESTS.length,
      skippedTitles: ranSkipped.map((t) => t.title),
      controlled: paramDifferences(ranWith.A, ranWith.B).length === 0,
      scoreA: qualityScore(aggregates, 'A'),
      scoreB: qualityScore(aggregates, 'B'),
      summaryA: { ...summaryA, failures: summaryA.failures },
      summaryB: { ...summaryB, failures: summaryB.failures },
    });

    const payload: RunPayload = {
      id: meta.id,
      config: { ...ranWith, apiKey: '' },
      rig,
      runtimeA,
      runtimeB,
      tests: ranTests.map(({ id, key: testKey, title, prompt }) => ({
        id,
        key: testKey,
        title,
        prompt,
      })),
      results,
      prepLog,
    };

    void saveRun({ meta, payload })
      .then(() => refreshHistory())
      .catch((err) =>
        setHistoryError(
          `A futás mentése nem sikerült: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
  }, [
    status,
    finishedAt,
    ranWith,
    results,
    ranTests,
    ranSkipped,
    aggregates,
    summaryA,
    summaryB,
    rig,
    runtimeA,
    runtimeB,
    prepLog,
    refreshHistory,
    interrupted,
  ]);

  /** Put a stored run back on screen, exactly as it was recorded. */
  const openArchived = useCallback(
    async (id: string) => {
      try {
        const payload = await loadRun(id);
        const meta = historyMetas.find((m) => m.id === id);
        if (!payload || !meta) {
          setHistoryError('Ez a futás már nincs meg a tárolóban.');
          return;
        }
        // Marked as saved before anything renders, so the effect above does not
        // treat the restored run as a new one and write it back.
        savedRef.current = meta.finishedAt;
        setResults(payload.results);
        setPrepLog(payload.prepLog);
        setRanWith(payload.config);
        setConfig((prev) => ({
          ...payload.config,
          apiKey: prev.apiKey,
          baseUrl: prev.baseUrl,
          // A stored single-model run (an empty B) reopens in single-model mode,
          // so „Újrafuttatás” repeats what was run instead of asking for a B.
          singleModel: !payload.config.B.model.trim(),
        }));
        setRig(payload.rig);
        setFinishedAt(new Date(meta.finishedAt));
        setArchived(meta);
        setInterrupted(null);
        setStatus('done');
        setConnectionError(null);
        setTestFilter('all');
        setView('result');
        setScrollTarget('verdict');
      } catch (err) {
        setHistoryError(err instanceof Error ? err.message : String(err));
      }
    },
    [historyMetas],
  );

  const leaveArchived = useCallback(() => {
    setArchived(null);
    setResults([]);
    setPrepLog([]);
    setRanWith(null);
    setFinishedAt(null);
    setStatus('idle');
    setView('live');
    savedRef.current = null;
  }, []);

  /**
   * Export. PNG and HTML are captured from the live DOM, so what lands in the
   * file is what is on screen — but with every collapsed section forced open
   * and every scroll pane un-clipped first.
   */
  const handleExport = useCallback(
    async (kind: ExportKind) => {
      // Named after the run on screen. The form may have been edited since —
      // a file called after a model that never ran would mislabel the report.
      const shown = ranWith ?? config;
      const nameA = shown.A.model || 'model-a';
      const nameB = shown.B.model || 'model-b';
      const fileName = (ext: string) =>
        shown.B.model.trim()
          ? buildFilename(nameA, nameB, ext)
          : buildFilename(nameA, '', ext).replace('_vs_model_', '_');
      const title = shown.B.model.trim()
        ? `LM Studio benchmark — ${nameA} vs ${nameB}`
        : `LM Studio benchmark — ${nameA}`;

      if (kind === 'json') {
        // One shape, shared with the published dashboard, and re-importable:
        // a file you can read but never reopen is a report, not an archive.
        const runConfig = ranWith ?? config;
        const view = buildRunView({
          id: `${(finishedAt ?? new Date()).toISOString()}-export`,
          finishedAt: finishedAt ?? new Date(),
          config: runConfig,
          results,
          prepLog,
          rig,
          note: archived?.note,
          suiteFingerprint: archived?.suiteFingerprint,
        });
        exportJson(
          buildRunExport(view, { config: runConfig, results, prepLog, rig }),
          fileName('json'),
        );
        return;
      }

      if (kind === 'junit') {
        // Same view as the JSON, in the format every CI server renders.
        const runConfig = ranWith ?? config;
        const view = buildRunView({
          id: `${(finishedAt ?? new Date()).toISOString()}-junit`,
          finishedAt: finishedAt ?? new Date(),
          config: runConfig,
          results,
          prepLog,
          rig,
          note: archived?.note,
          suiteFingerprint: archived?.suiteFingerprint,
        });
        exportText(buildJunitXml(view), fileName('xml'), 'application/xml;charset=utf-8');
        return;
      }

      const node =
        kind === 'png-card'
          ? cardRef.current
          : kind === 'png-summary'
            ? summaryRef.current
            : reportRef.current;
      if (!node) return;

      // The card and the summary have nothing collapsed in them, so they need
      // no unfolding. The HTML snapshot can afford to include the giant
      // prompts; a PNG cannot.
      if (kind !== 'png-summary' && kind !== 'png-card') {
        setExportExpanded(kind === 'html' ? 'document' : 'image');
        // The card preview may be collapsed; whole-report exports include it.
        setCardOpen(true);
        await nextFrame();
      }

      try {
        if (kind === 'png-card') {
          // The preview may be collapsed (clipped, but mounted). Open it for
          // the capture so the rasteriser measures a visible, settled layout.
          setCardOpen(true);
          await nextFrame();
          // Exactly 2× the card's own 1200px, and no framing padding: the card
          // already draws its own border, and extra slate around it shows up as
          // a seam once the image is placed on a white page.
          await exportPng(node, fileName('png').replace(/\.png$/, '-kartya.png'), {
            padding: 0,
            pixelRatio: 2,
          });
        } else if (kind === 'html') {
          await exportHtml(
            node,
            fileName('html'),
            title,
          );
        } else if (kind === 'png-summary') {
          await exportPng(node, fileName('png'));
        } else {
          const sections = collectSections(node);
          const outcome = await exportPngSet(
            sections,
            fileName('png').replace(/\.png$/, ''),
            {
              asZip: kind === 'png-set-zip',
              onProgress: (done, total) => setExportProgress({ done, total }),
            },
          );
          if (outcome.failures.length > 0) {
            setConnectionError(
              `${outcome.files.length} kép elmentve, ${outcome.failures.length} hibás: ` +
                outcome.failures.map((f) => `${f.name} (${f.error})`).join('; '),
            );
          }
        }
      } catch (err) {
        setConnectionError(
          `Az exportálás nem sikerült: ${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        setExportExpanded('none');
        setExportProgress(null);
      }
    },
    [
      config,
      ranWith,
      ranTests,
      results,
      prepLog,
      aggregates,
      summaryA,
      summaryB,
      finishedAt,
      rig,
      runtimeA,
      runtimeB,
      archived,
    ],
  );

  /* ---- history actions ---- */

  const handleDeleteRun = useCallback(
    async (id: string) => {
      try {
        await deleteRun(id);
        if (archived?.id === id) leaveArchived();
        await refreshHistory();
      } catch (err) {
        setHistoryError(err instanceof Error ? err.message : String(err));
      }
    },
    [archived, leaveArchived, refreshHistory],
  );

  const handleClearHistory = useCallback(async () => {
    if (!window.confirm('Biztosan törlöd az összes tárolt futást? Ez nem vonható vissza.')) return;
    try {
      await clearHistory();
      leaveArchived();
      await refreshHistory();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : String(err));
    }
  }, [leaveArchived, refreshHistory]);

  const handleExportHistory = useCallback(async () => {
    try {
      const data = await exportHistory();
      exportJson(data, `lmstudio-benchmark-tortenet_${timestamp()}.json`);
      setNotice({ tone: 'ok', text: 'A teljes történet elmentve egy JSON-fájlba.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  /**
   * Accepts either a whole exported history or a single exported run.
   *
   * Both are files this app wrote, so both have to come back in. A single-run
   * JSON that could only be read and never reloaded would make the export a
   * dead end.
   */
  const handleImportHistory = useCallback(
    async (file: File) => {
      try {
        const data = JSON.parse(await file.text()) as { format?: string };

        if (data?.format === RUN_FORMAT) {
          const run = parseRunExport(data);
          if (!run) throw new Error('Ez a futás-export hiányos, nem tölthető be.');
          await saveRun(run);
          await refreshHistory();
          setNotice({
            tone: 'ok',
            text: `Egy futás betöltve: ${run.meta.modelB ? `${run.meta.modelA} vs ${run.meta.modelB}` : run.meta.modelA}.`,
          });
          return;
        }

        const outcome = await importHistory(data);
        await refreshHistory();
        setNotice({
          tone: 'ok',
          text:
            outcome.added === 0
              ? `Nem került be új futás — mind a ${outcome.skipped} már megvolt.`
              : `${outcome.added} futás betöltve${outcome.skipped ? `, ${outcome.skipped} kihagyva (már megvolt)` : ''}.`,
        });
      } catch (err) {
        setNotice({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
      }
    },
    [refreshHistory],
  );

  /**
   * Writes the publishable dashboard: `index.html` and `runs.json`.
   *
   * Runs are re-scored by today's validators on the way out, the same as when
   * an archived run is reopened — so a fixed scoring rule reaches the published
   * page too, rather than freezing an old bug into a public artefact.
   */
  const handleExportDashboard = useCallback(
    async (ids: string[]) => {
      try {
        const chosen = ids.length ? historyMetas.filter((m) => ids.includes(m.id)) : historyMetas;
        if (chosen.length === 0) {
          setNotice({ tone: 'error', text: 'Nincs mit exportálni — előbb kell legalább egy tárolt futás.' });
          return;
        }

        const views = [];
        for (const meta of chosen) {
          const payload = await loadRun(meta.id);
          if (!payload) continue;
          views.push(
            buildRunView({
              id: meta.id,
              finishedAt: new Date(meta.finishedAt),
              config: payload.config,
              results: payload.results,
              prepLog: payload.prepLog,
              rig: payload.rig,
              note: meta.note,
              // The suite this run answered, as recorded when it ran.
              suiteFingerprint: meta.suiteFingerprint,
            }),
          );
        }

        exportText(buildDashboardHtml(), 'index.html', 'text/html;charset=utf-8');
        await pause();
        exportJson(buildDashboardData(views), 'runs.json');
        setNotice({
          tone: 'ok',
          text:
            `Kész: index.html + runs.json (${views.length} futás). Tedd a kettőt egy mappába, és ` +
            'töltsd fel bárhová — vagy helyben indíts egy kis szervert: python -m http.server 8000',
        });
      } catch (err) {
        setNotice({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
      }
    },
    [historyMetas],
  );

  const handleNote = useCallback(
    async (id: string, note: string) => {
      try {
        await updateNote(id, note);
        await refreshHistory();
      } catch (err) {
        setHistoryError(err instanceof Error ? err.message : String(err));
      }
    },
    [refreshHistory],
  );


  const hasResults = results.length > 0;
  const showDashboard = hasResults && status !== 'running';
  // An export renders every task, whatever the filter on screen says.
  const effectiveFilter: TestFilter = exportExpanded !== 'none' ? 'all' : testFilter;
  const shownTests = filterTests(ranTests, aggregates, effectiveFilter, single);
  const repeatsRan = (ranWith ?? config).repeats;

  const tabs: Array<['live' | 'result' | 'history', string]> = [
    ['live', 'Mérés'],
    ['result', 'Eredmény'],
    ['history', `Történet${historyMetas.length ? ` (${historyMetas.length})` : ''}`],
  ];

  /** The filter, again, for screens where the side contents are hidden. */
  const filterButtons = (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Feladatok szűrése">
      {(single
        ? ([
            ['all', 'Mind'],
            ['failed', 'Hibás'],
          ] as const)
        : ([
            ['all', 'Mind'],
            ['diff', 'Ahol eltérnek'],
            ['failed', 'Hibás'],
          ] as const)
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={testFilter === key}
          onClick={() => setTestFilter(key)}
          className={`rounded-md border px-2.5 py-1 text-xs transition ${
            testFilter === key
              ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-100'
              : 'border-slate-800 text-slate-300 hover:border-slate-700'
          }`}
        >
          {label}{' '}
          <span className="font-mono text-muted">
            {filterTests(ranTests, aggregates, key, single).length}
          </span>
        </button>
      ))}
    </div>
  );

  const archivedBanner = archived && (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
      <Archive className="h-4 w-4 shrink-0" aria-hidden />
      <span>
        <span className="font-medium">Archivált futás</span> —{' '}
        {new Date(archived.finishedAt).toLocaleString('hu-HU')}
        {archived.note && ` · „${archived.note}”`}
        {archived.suiteFingerprint !== currentFingerprintFor(archived) && (
          <>
            {' '}
            <span className="font-medium">
              Ez a futás másik feladatkészlettel készült ({archived.suiteFingerprint}).
            </span>{' '}
            A tárolt válaszokat a mostani pontozó értékeli újra, ezért a pontszám eltérhet attól, ami
            annak idején kijött — egy javított pontozó visszamenőleg is javítja a régi futásokat.
          </>
        )}
      </span>
      <button
        type="button"
        onClick={leaveArchived}
        className="ml-auto rounded-md border border-amber-500/40 px-2.5 py-1 text-xs transition hover:bg-amber-500/10"
      >
        Vissza az élő méréshez
      </button>
    </div>
  );

  const statusChip = interrupted ? (
    <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-200 ring-1 ring-red-500/40">
      Megszakított · {interrupted.done}/{interrupted.total} kérés
    </span>
  ) : ranSkipped.length > 0 ? (
    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-200 ring-1 ring-amber-500/40">
      Részleges · {ranTests.length}/{ranTests.length + ranSkipped.length} feladat
    </span>
  ) : (
    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-200 ring-1 ring-emerald-500/40">
      Teljes futás · {ranTests.length} feladat
    </span>
  );

  const resultView = (
    <>
      {archivedBanner}
      {status === 'running' && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-6 text-sm text-slate-300">
          <p className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400 motion-reduce:animate-none" aria-hidden />
            A futás folyamatban — {progress.completed}/{progress.total} kérés kész. Az eredmény a végén
            itt jelenik meg.
          </p>
          <button
            type="button"
            onClick={() => setView('live')}
            className="mt-3 text-xs text-indigo-300 underline-offset-2 hover:underline"
          >
            A haladás megtekintése
          </button>
        </div>
      )}
      {!hasResults && status !== 'running' && (
        <div className="rounded-2xl border border-dashed border-slate-800 p-12 text-center">
          <p className="text-sm text-muted">Még nincs eredmény.</p>
          <div className="mt-3 flex justify-center gap-4 text-xs">
            <button type="button" onClick={() => setView('live')} className="text-indigo-300 underline-offset-2 hover:underline">
              Új mérés indítása
            </button>
            {historyMetas.length > 0 && (
              <button type="button" onClick={() => setView('history')} className="text-indigo-300 underline-offset-2 hover:underline">
                …vagy egy korábbi futás megnyitása ({historyMetas.length})
              </button>
            )}
          </div>
        </div>
      )}

      {showDashboard && (
        <ExportExpandContext.Provider value={exportExpanded}>
          <div ref={reportRef} className="bg-slate-950">
            <header
              ref={verdictRef as React.RefObject<HTMLElement>}
              id="eredmeny"
              tabIndex={-1}
              aria-labelledby="eredmeny-cim"
              data-testid="result-header"
              className="mb-6 flex scroll-mt-4 flex-wrap items-center gap-x-4 gap-y-2 outline-none"
            >
              <div className="min-w-0 flex-1">
                <h2 id="eredmeny-cim" className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold text-slate-50">
                  <span>Eredmény</span>
                  <span className="min-w-0 truncate font-mono text-sm font-normal">
                    <span className="text-indigo-300">{modelAName}</span>
                    {single ? (
                      <span className="text-muted"> — egymodelles mérés</span>
                    ) : (
                      <>
                        <span className="text-muted"> vs </span>
                        <span className="text-emerald-300">{modelBName}</span>
                      </>
                    )}
                  </span>
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  {statusChip}
                  {(ranWith ?? config).metamorphic && repeatsRan > 1 && (
                    <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-medium text-sky-200 ring-1 ring-sky-500/40">
                      Metamorf ismétlés
                    </span>
                  )}
                  <span>
                    {repeatsRan} ismétlés
                    {finishedAt && ` · ${finishedAt.toLocaleString('hu-HU')}`}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView('live')}
                data-export-hide
                className="flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-xs text-slate-300 transition hover:border-slate-700 hover:text-slate-100"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /> Beállítások és újrafuttatás
              </button>
            </header>

            <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6">
              <aside className="hidden lg:block" data-export-hide>
                <div className="scroll-slim sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto pb-4 pr-1">
                  <ResultToc
                    tests={ranTests}
                    aggregates={aggregates}
                    single={single}
                    filter={testFilter}
                    onFilter={setTestFilter}
                    modelA={modelAName}
                    modelB={modelBName}
                  />
                </div>
              </aside>

              <div className="min-w-0 space-y-6">
                {/* Everything inside summaryRef goes into the "summary" image:
                    the decision, the size of the difference, the categories. */}
                <div ref={summaryRef} data-export-section="summary" className="space-y-6 bg-slate-950">
                  <DecisionBlock
                    aggregates={aggregates}
                    modelA={modelAName}
                    modelB={modelBName}
                    single={single}
                    interrupted={Boolean(interrupted)}
                  />
                  <VerdictHero
                    id="kulonbseg"
                    input={{
                      results,
                      aggregates,
                      summaryA,
                      summaryB,
                      repeats: repeatsRan,
                      testCount: ranTests.length,
                      ...(single ? { single: true } : {}),
                      ...(interrupted ? { interrupted } : {}),
                    }}
                    modelA={modelAName}
                    modelB={modelBName}
                  />
                  <div id="kategoriak" className="scroll-mt-4">
                    <CategoryProfile aggregates={aggregates} modelA={modelAName} modelB={modelBName} single={single} />
                  </div>
                </div>

                <section id="feladatok" aria-labelledby="feladatok-cim" className="scroll-mt-4 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 id="feladatok-cim" className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Feladatok
                    </h2>
                    <div className="lg:hidden" data-export-hide>
                      {filterButtons}
                    </div>
                    {effectiveFilter !== 'all' && (
                      <p className="text-xs text-muted" data-export-hide>
                        {shownTests.length} feladat a {ranTests.length}-ből látszik.
                      </p>
                    )}
                  </div>
                  <QualityScoreboard
                    tests={shownTests}
                    aggregates={aggregates}
                    modelA={modelAName}
                    modelB={modelBName}
                    single={single}
                  />
                  <div className="lg:hidden">
                    <TestNav tests={shownTests} aggregates={aggregates} single={single} />
                  </div>
                  <ResultsGrid
                    tests={shownTests}
                    aggregates={aggregates}
                    modelA={modelAName}
                    modelB={modelBName}
                    repeats={repeatsRan}
                    stamp={{ finishedAt, settings: stampSettings }}
                    single={single}
                  />
                </section>

                <section id="fuggelek" aria-labelledby="fuggelek-cim" className="scroll-mt-4 space-y-3">
                  <div>
                    <h2 id="fuggelek-cim" className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Függelék
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      Ami a mérést hitelessé teszi, de a döntéshez nem kell elsőként: a futás körülményei, a
                      gép, a diagramok és a VRAM-napló.
                    </p>
                  </div>
                  <AppendixSection
                    id="fuggelek-futas"
                    title="Futási jelentés"
                    hint="Paraméterek, determinisztikusság, ismételhetőség, kimaradt feladatok, metamorf ismétlés"
                  >
                    <ReportMeta
                      config={ranWith ?? config}
                      summaryA={summaryA}
                      summaryB={summaryB}
                      finishedAt={finishedAt}
                      testCount={ranTests.length}
                      skipped={ranSkipped.map((t) => t.title)}
                      metamorphic={
                        (ranWith ?? config).metamorphic
                          ? {
                              A: metamorphicReport(results, 'A'),
                              ...(results.some((r) => r.slot === 'B') ? { B: metamorphicReport(results, 'B') } : {}),
                            }
                          : undefined
                      }
                      repro={{
                        A: reproducibility(results, aggregates, 'A'),
                        B: reproducibility(results, aggregates, 'B'),
                      }}
                    />
                  </AppendixSection>
                  <AppendixSection id="fuggelek-gep" title="Gép és futtatókörnyezet" hint="Hardver, LM Studio-futtatókörnyezet modellenként">
                    <RigCard rig={rig} runtimeA={runtimeA} runtimeB={runtimeB} modelA={modelAName} modelB={modelBName} />
                  </AppendixSection>
                  <AppendixSection
                    id="fuggelek-diagramok"
                    title={single ? 'Teljesítmény-diagramok' : 'Teljesítmény-diagramok és fej-fej tábla'}
                    hint="Válaszidő, sebesség és első token ideje tesztenként"
                  >
                    <Suspense fallback={<p className="text-xs text-muted">Diagramok betöltése…</p>}>
                      <PerformanceCharts
                        tests={ranTests}
                        summaryA={summaryA}
                        summaryB={summaryB}
                        results={results}
                        aggregates={aggregates}
                        repeats={repeatsRan}
                        single={single}
                      />
                    </Suspense>
                  </AppendixSection>
                  <AppendixSection id="fuggelek-vram" title="VRAM-kezelés és bemelegítés" hint="Mit dobott ki és töltött be a mérés a modellek előtt">
                    <VramLog entries={prepLog} />
                  </AppendixSection>

                  {/*
                    The export card stays mounted while collapsed (clipped, not
                    unmounted) so the PNG export always has a laid-out node.
                  */}
                  <section className="rounded-2xl border border-slate-800/80 bg-slate-900/30 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-3" data-export-hide>
                      <button
                        type="button"
                        onClick={() => setCardOpen((v) => !v)}
                        aria-expanded={cardOpen}
                        className="flex items-center gap-2 text-sm font-semibold text-slate-200 transition hover:text-white"
                      >
                        {cardOpen ? (
                          <ChevronDown className="h-4 w-4 text-muted" aria-hidden />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
                        )}
                        Megosztható kártya (előnézet)
                      </button>
                      <span className="text-xs text-muted">1200 px széles, cikkbe és posztba szánt összefoglaló</span>
                      <button
                        type="button"
                        onClick={() => void handleExport('png-card')}
                        className="ml-auto flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/20"
                      >
                        <ImageDown className="h-3.5 w-3.5" aria-hidden /> PNG mentése
                      </button>
                    </div>
                    <div className={cardOpen ? 'mt-4 overflow-x-auto' : 'h-0 overflow-hidden'} aria-hidden={!cardOpen}>
                      <div ref={cardRef} data-export-section="osszegzo-kartya">
                        <SummaryCard
                          config={ranWith ?? config}
                          tests={ranTests}
                          skipped={ranSkipped}
                          results={results}
                          aggregates={aggregates}
                          summaryA={summaryA}
                          summaryB={summaryB}
                          finishedAt={finishedAt}
                          rig={rig}
                          runtimeA={runtimeA}
                          runtimeB={runtimeB}
                          interrupted={interrupted ?? undefined}
                          single={single}
                        />
                      </div>
                    </div>
                  </section>
                </section>
              </div>
            </div>
          </div>
        </ExportExpandContext.Provider>
      )}
    </>
  );

  const liveView = (
    <>
      {archivedBanner}

      {/* Setup help until the connection works — after that it is only noise. */}
      {!probeResult?.ok && !archived && (
        <div className="mb-4 flex gap-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-xs text-indigo-200/80" data-testid="setup-hint">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" aria-hidden />
          {USING_PROXY ? (
            <p>
              <span className="font-medium text-indigo-200">Docker alatt fut.</span> A kérések a{' '}
              <span className="font-mono">{DEFAULT_BASE_URL}</span> címre mennek, amit az nginx
              továbbít a gépeden futó LM Studio-nak — azonos origin, tehát{' '}
              <span className="font-medium">a CORS-t nem kell bekapcsolni</span>. Csak indítsd el a
              helyi szervert a <span className="font-mono">Developer → Local Server</span> alatt az
              <span className="font-mono">1234</span>-es porton.
            </p>
          ) : (
            <p>
              <span className="font-medium text-indigo-200">Indulás előtt:</span> az LM Studio-ban
              nyisd meg a <span className="font-mono">Developer → Local Server</span> fület, indítsd
              el a szervert, és kapcsold be az <span className="font-mono">Enable CORS</span>
              opciót. CORS nélkül a böngésző minden kérést blokkol, és csak hálózati hibákat fogsz
              látni.
            </p>
          )}
        </div>
      )}

      {showDashboard && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-100" data-testid="result-ready">
          <span>
            <span className="font-medium">Kész eredmény:</span>{' '}
            <span className="font-mono">{modelAName}</span>
            {!single && (
              <>
                {' '}vs <span className="font-mono">{modelBName}</span>
              </>
            )}
            {finishedAt && ` · ${finishedAt.toLocaleString('hu-HU')}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setView('result');
              setScrollTarget('verdict');
            }}
            className="ml-auto rounded-md border border-emerald-500/40 px-2.5 py-1 font-medium transition hover:bg-emerald-500/10"
          >
            Eredmény megnyitása
          </button>
        </div>
      )}

      <div className="space-y-6">
        {/* While running, the config gives way to the progress view: a page of
            disabled inputs only says „you cannot touch this”. */}
        {status !== 'running' && (
          <ConfigPanel
            config={config}
            onChange={patchConfig}
            onSlotChange={patchSlot}
            onLoadChange={patchLoad}
            onCopyParams={copyAcross}
            onToggleTest={toggleTest}
            onSelectTests={selectTestKeys}
            status={status}
            onRun={run}
            onReset={reset}
            onProbe={probe}
            probing={probing}
            availableModels={availableModels}
            connectionError={connectionError}
            hasResults={hasResults}
            loadedInstances={loadedInstances}
            managementSupported={managementSupported}
            onFreeVram={freeVram}
            busyUnloading={busyUnloading}
            probeResult={probeResult}
          />
        )}

        {status === 'running' && (
          <>
            <ProgressPanel
              ref={progressRef}
              progress={progress}
              results={results}
              tests={ranTests}
              repeats={repeatsRan}
              summary={`${modelAName}${single ? '' : ` vs ${modelBName}`} · ${ranTests.length} feladat · ${repeatsRan} kör · ${stampSettings}`}
              onCancel={cancel}
            />
            <VramLog entries={prepLog} />
          </>
        )}
      </div>
    </>
  );

  return (
    <div className="min-h-full bg-slate-950 bg-[radial-gradient(60rem_40rem_at_50%_-10rem,rgba(79,70,229,0.14),transparent)]">
      <a
        href="#tartalom"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Ugrás a tartalomra
      </a>
      <div className="mx-auto max-w-7xl px-5 py-8">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5">
              <Cpu className="h-6 w-6 text-indigo-400" aria-hidden />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-50">LM Studio · Helyi benchmark irányítópult</h1>
              <p className="text-sm text-muted">
                {ALL_TEST_KEYS.length} rögzített feladat, egy vagy két helyi modell.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Nézet" className="flex rounded-lg border border-slate-800 p-0.5" data-export-hide>
              {tabs.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setView(key)}
                  aria-pressed={view === key}
                  data-view-tab={key}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    view === key ? 'bg-slate-800 text-slate-100' : 'text-muted hover:text-slate-200'
                  }`}
                >
                  {label}
                  {/* A run keeps going while the user reads elsewhere; without
                      this the only way to know was to switch back and look. */}
                  {key === 'live' && status === 'running' && (
                    <span className="flex items-center gap-1 font-mono text-[0.68rem] text-indigo-300" data-testid="running-badge">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400 motion-reduce:animate-none" aria-hidden />
                      {progress.completed}/{progress.total}
                      <span className="sr-only"> kérés kész, a futás folyamatban</span>
                    </span>
                  )}
                  {key === 'result' && showDashboard && view !== 'result' && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden data-testid="result-dot" />
                  )}
                </button>
              ))}
            </nav>

            <ExportMenu
              onExport={showDashboard && view === 'result' ? handleExport : undefined}
              onDashboard={() => void handleExportDashboard([])}
              onHistory={() => void handleExportHistory()}
              storedRuns={historyMetas.length}
              disabled={status === 'running'}
              progress={exportProgress}
            />
            <span className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 font-mono text-xs text-muted md:flex">
              <Server className="h-3.5 w-3.5" aria-hidden />
              {config.baseUrl}
            </span>
          </div>
        </header>

        <main id="tartalom" tabIndex={-1} className="outline-none">
          {notice && view !== 'history' && (
            <div
              role={notice.tone === 'error' ? 'alert' : 'status'}
              data-testid="live-notice"
              className={`mb-4 flex items-start gap-3 rounded-xl border p-3 text-xs ${
                notice.tone === 'error'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              <p className="min-w-0 flex-1">{notice.text}</p>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Üzenet bezárása"
                className="rounded p-0.5 transition hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          )}
          {view === 'history' ? (
            <HistoryPanel
              metas={historyMetas}
              loading={historyLoading}
              error={historyError ?? (notice?.tone === 'error' ? notice.text : null)}
              notice={notice?.tone === 'ok' ? notice.text : null}
              usage={usage}
              fingerprintFor={currentFingerprintFor}
              onOpen={(id) => void openArchived(id)}
              onDelete={(id) => void handleDeleteRun(id)}
              onClearAll={() => void handleClearHistory()}
              onExport={() => void handleExportHistory()}
              onImport={(file) => void handleImportHistory(file)}
              onNote={(id, note) => void handleNote(id, note)}
              onExportDashboard={(ids) => void handleExportDashboard(ids)}
              loadPayload={loadRun}
            />
          ) : view === 'result' ? (
            resultView
          ) : (
            liveView
          )}
        </main>

        <footer className="mt-10 border-t border-slate-900 pt-5 text-xs text-muted">
          A token-számok a szerver <span className="font-mono">usage</span> blokkjából jönnek; a{' '}
          <span className="font-mono">~</span> jel becsült értéket jelöl (4 karakter ≈ 1 token). A
          sebesség az LM Studio saját mérése, ha elérhető, egyébként teljes válaszidőből számolva.
        </footer>
      </div>
    </div>
  );
}
