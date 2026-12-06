# LM Studio · Local Benchmark Dashboard

*The dashboard interface is in Hungarian; this document is in English.*

Runs twenty-seven closed-form tasks against one or two locally loaded models via
LM Studio's API, repeats each one, and shows the results side by side: a GO /
NO-GO decision per use case, median speed with run-to-run spread, time to first
token, and a per-criterion quality scoreboard.
Every task has an answer that is right or wrong by a stated rule — tasks that
could only be judged by opinion were removed rather than scored.

## Quick start — Docker (recommended)

Double-click **`start.bat`**. It checks that Docker Desktop is up, builds the
image, waits for the web server, and opens the browser at
http://localhost:8080. **`stop.bat`** shuts it down.

```bat
start.bat                    :: default port 8080
start.bat 9000               :: publish on a different port

stop.bat                     :: stop and remove the container
stop.bat all                 :: ...and unload every model from LM Studio too
stop.bat clean               :: ...and delete the built image (next start rebuilds)

unload-models.bat            :: unload every model from LM Studio, freeing the GPU
unload-models.bat qwen3-8b   :: unload everything except this one model

rig-info.bat                 :: write your real hardware specs into rig.json
verify-python.bat            :: actually run the generated Python and check it
serve-dashboard.bat          :: view the published dashboard folder locally
collect-logs.bat             :: dump diagnostics when something goes wrong
```

`stop.bat` never touches LM Studio itself — it stops the dashboard container and
leaves your local server running, unless you pass `all` or `clean`.

Or without the scripts:

```bash
docker compose up -d --build     # http://localhost:8080
docker compose down
```

In the container the dashboard talks to `/lmstudio/v1`, which nginx forwards to
LM Studio on your host. That is the same origin as the page, so **CORS does not
have to be enabled** — the container sidesteps the most common setup problem.
You still need the LM Studio local server running on port `1234`.

Knobs (all optional):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Host port the dashboard is published on |
| `LMSTUDIO_HOST` | `host.docker.internal` | Where LM Studio lives, as seen from the container |
| `LMSTUDIO_PORT` | `1234` | LM Studio's port |

For LM Studio on another machine: `set LMSTUDIO_HOST=192.168.1.50 && docker compose up -d`.

## Quick start — from source

```bash
npm install
npm run dev
```

Open http://localhost:5173. In this mode the default endpoint is
`http://localhost:1234/v1` and CORS **does** need to be enabled in LM Studio
(see below).

```bash
npm run typecheck   # tsc, no emit
npm run build       # typecheck + production bundle
npm test            # behaviour tests, no LM Studio needed
npm run coverage    # the same tests under c8 → coverage/index.html
npm run mutation    # Stryker on the validators → reports/mutation/validators.html
npm run bench -- --a <model> [--b <model>] [--gates tester]   # headless run, see below
```

`npm test` runs five suites, none of which need LM Studio:

- **`verify-benchmarks.test.mts`** — adversarial. Every reworked validator has a
  paired case: an answer that should score, and the specific cheat that used to
  score and must not any more. An oracle block re-derives every QA answer key
  from an executable model of its scenario.
- **`verify-history.test.mts`** — storage round-trips, suite fingerprinting,
  import merging, comparison arithmetic and trends, against a real IndexedDB
  implementation (`fake-indexeddb`) rather than a stub.
- **`verify-dashboard.test.mts`** — boots the *generated* dashboard HTML in
  jsdom with a stubbed `runs.json` and clicks through it. That page is
  hand-written JavaScript inside a template string, so nothing in the TypeScript
  build checks it; this does.
- **`verify-ui.test.mts`** — jsdom. Whether linked slots stay in step, whether
  the verdict refuses to claim a difference inside the noise — timings by their
  spread, quality by a sign test on the tasks —, whether a partial run is
  labelled on the card, whether the card exports at exactly the width it was
  designed for, and whether a request the server never answers times out
  instead of hanging the run.
- **`verify-cli.test.mts`** — the command-line runner against a fake LM Studio
  on 127.0.0.1: exit codes, the run file reloading into the app, a well-formed
  JUnit XML, the quality gates, and the metamorphic repeats (a fake model that
  only knows the canonical wording must be caught by them).

**How well the tests test (29 November 2026).** Line coverage of the scoring
code is 99.9% (`src/benchmarks.ts`, branches 98.4%), of the statistics, gates,
archive and dashboard 93–100%; the React components are covered only where a
test renders them, so the overall figure (58%) is not the interesting one. The
stronger measure is mutation testing: Stryker plants small faults in the
validators — a `<` for `<=`, a dropped condition, an emptied fixture — and asks
whether any test notices. **2268 mutants, 80.1% killed.** Hunting the survivors
found real gaps: keys derived from the same fixture as the test's own good
answer (a broken fixture changed both, and everything still passed — the keys
are now pinned to hand-checked values), `passed` flags nobody compared with
`earned` (every validation the tests produce is now checked for internal
consistency), and a SQL fixture on which the reversed condition `varos =
'Budapest'` returned the same count as `varos <> 'Budapest'` (a third Budapest
row fixed it; the key is 7, 3, 2, 1 against SQLite). The remaining 452 are
listed per test in `reports/mutation/TULELOK.md` — some are equivalent (sorting
an already sorted array), many only change the explanation next to a lost point.
`npm run mutation:lib` does the same for the statistics, verdict and gate code;
it runs the whole `npm test` per mutant, so plan for an hour.

## LM Studio setup (do this first)

1. Open LM Studio → **Developer** → **Local Server**.
2. **Start** the server (default port `1234`).
3. Turn on **Enable CORS** — *only needed when running from source*. The Docker
   image proxies through nginx on the same origin, so CORS is irrelevant there.
   Running `npm run dev` without CORS means every request is blocked and you
   will only see network errors.
4. Load both models you want to compare (or enable JIT model loading). A cold
   load happens inside the first request and will skew that test's timing.
5. In the dashboard, press **Test** next to the base URL — it calls `/models`
   and pre-fills both model pickers with whatever is loaded.

If you would rather not enable CORS, uncomment the `proxy` block in
`vite.config.ts` and set the base URL to `/lmstudio/v1`. Requests then go
through the Vite dev server instead of straight from the browser.

## Exclusive VRAM mode

**On by default.** Before each model's tests, the dashboard unloads every
*other* model from LM Studio and loads the one under test — so it gets the whole
GPU. This matters more than it sounds: a second model sitting in VRAM pushes
layers of the model you are measuring onto the CPU, and the resulting tokens/sec
number tells you about your memory pressure rather than about the model.

It also loads the target model *explicitly* before the tests start, so the
cold-start cost lands in the load step instead of being billed to Test 1. The
load time is reported separately in the **VRAM management** log.

Mechanically it uses LM Studio's native REST API:

| Call | Purpose |
| --- | --- |
| `GET /api/v1/models` | what is downloaded and what is currently loaded |
| `POST /api/v1/models/unload` | evict one instance by `instance_id` |
| `POST /api/v1/models/load` | load the model under test |

Notes:

- **Requires LM Studio 0.4.0 or newer.** On older builds these endpoints return
  404; the app then says so, disables the toggles, and runs the benchmark
  anyway rather than failing.
- These live under `/api/v1`, which is *not* the same path as the
  OpenAI-compatible `/v1` used for chat completions.
- If the model name you typed does not match anything LM Studio knows,
  **nothing is unloaded** — evicting the model under test would be worse than
  doing nothing. The name is matched exactly, then case-insensitively, then
  against the `name@quant` variant form, so `qwen3-8b` still finds
  `qwen3-8b@q4_k_m`.
- The config panel shows what is in memory right now, with an **Unload all**
  button. There is also an optional *unload everything when the run finishes*
  toggle.
- `unload-models.bat` does the same thing outside the browser (it shells out to
  `unload-models.ps1`), and falls back to `lms unload --all` if the REST API is
  unavailable.

## The three views

The app has three tabs, one per question:

| Tab | Question | What is on it |
| --- | --- | --- |
| **Mérés** | How do I measure? | Four numbered steps — connection (probed automatically on load), models, tasks, run. Parameters sit behind a one-line summary; tasks are picked by profile (*Teljes készlet*, *Általános*, *Csak QA*, *Gyors*) with the 27 checkboxes, grouped by category, under *Saját*. |
| **Eredmény** | What came out? | The decision first: per use case GO / NO-GO with the failed gates named. Then the size of the difference (paired per task), the category profile, the tasks — with a side table of contents grouped by category and a *Mind / Ahol eltérnek / Hibás* filter — and an appendix (run report, machine, charts, VRAM log, share card), folded. |
| **Történet** | What came out before? | Stored runs, trend per model, item analysis, run-to-run comparison — paired by model, so swapping A and B between runs is not read as a change. |

Starting a run moves to the progress view; finishing it opens *Eredmény* with the
focus on the result. A run stopped half-way gets no verdict and is not stored.

Each task shows a **„Várt és kapott”** table first: every criterion, whether each
model met it and in how many of the repeats, and — where it failed — what the
answer actually contained. The raw answers and the prompt fold out below it.

### One model on its own

*Egy modell mérése* in step 2 measures the A model alone, against the quality
gates rather than against a second model — the question „is this model good
enough for the tester's desk?” needs no rival. The run is stored with an empty B
model, exactly as the command-line runner stores one, and the report, the share
card, the history and the published dashboard all show it as one column.

## Two independent slots

Each side of the comparison — **A** and **B** — owns its model *and* the
settings that model runs under: temperature, `top_p`, seed, max tokens, context
length, eval batch size, flash attention, KV cache placement.

Above the two cards is one switch:

| State | What it means |
| --- | --- |
| **Azonos paraméterek** (linked, default) | Editing either side edits both. One set of numbers, two models — the controlled comparison. |
| **Független paraméterek** (unlinked) | Each slot keeps its own. Use the `A → B` / `B → A` buttons to copy across. |

Linked is the right default because the common case is two versions of one
family, and that comparison is only worth anything if the settings are held
still. Unlinked exists because two *unrelated* models often cannot share one
configuration: a 4k-context model and a 128k one, or a reasoning model that
needs a far larger token budget than an instruct model. Forcing one set of
numbers onto both would not make that comparison fair — it would handicap one
side and hide the fact.

So the price of unlinking is stated, not buried. The report header carries a
badge — green **"Kontrollált: azonos paraméterek"** or amber **"Eltérő
paraméterek (N)"** — and when they differ it lists every setting that did, with
both values side by side. The differing fields are highlighted in each slot's
column too, and the per-image provenance stamp splits into two lines rather than
showing A's numbers as if they were the run's.

Re-linking re-copies: flipping the switch back on while the two sides hold
different numbers would otherwise leave the form claiming parity over two
visibly different columns.

**Context clamping follows the switch.** Linked slots are both capped at the
*lower* of the two models' maximum context, so they genuinely match. Unlinked
slots are each capped at their own maximum, so a 4k model no longer drags a 128k
one down with it. Either way the run log names what was clamped and why.

## Identical parameters for both models

**On by default** (requires exclusive VRAM mode). A speed comparison only means
something if both models were set up the same way, so the dashboard enforces
that on three levels.

**1. Sampling parameters** are sent explicitly on every request —
`temperature`, `top_p`, `seed`, `max_tokens`. Omitting them would let each model
fall back to its own preset defaults, and a model quietly running at a different
temperature is not a fair comparison. A fixed seed also makes a run repeatable.

**2. Load parameters** go to `POST /api/v1/models/load`:
`context_length`, `eval_batch_size`, `flash_attention`, `offload_kv_cache_to_gpu`.
Two consequences worth knowing about:

- **A model that is already loaded gets reloaded.** It is running with whatever
  settings it was loaded with — from the GUI, or from a previous run. Leaving it
  alone would silently break parity, so identical-parameters mode always
  reloads. This costs one model load; it is the price of a comparable number.
- **Context length is capped at what both models support** *while the slots are
  linked*. If you ask for 8192 and one model tops out at 4096, *both* are loaded
  at 4096 and the run log says so. The alternative — a per-model silent clamp —
  looks fine and is wrong. Unlink the slots and each is clamped to its own
  ceiling instead, which is then reported as a parameter difference.

**3. Verification, not assumption.** Every load is sent with
`echo_load_config: true`, so LM Studio reports what it actually applied. The
dashboard shows those values per model and compares them: green if the two
match, an explicit warning listing the differing keys if they do not.

### What this cannot control

**GPU layer offload is not exposed by the load API.** Each model keeps whatever
per-model offload setting LM Studio has stored for it, and that has a large
effect on speed. If one model is at 100% GPU and the other at 50%, you are
measuring that difference, not the models. For full control load them from the
CLI first with `lms load <model> --gpu max --context-length 4096` and turn the
identical-parameters toggle off.

Quantisation, architecture and file format also differ per model by nature —
they are properties of what you downloaded, not settings. The dashboard reports
them rather than pretending they can be equalised.

## What it measures

162 requests by default — 27 tests × 2 models × 3 repeats — run strictly
sequentially so the two models never compete for the same GPU while being timed.

### How the measurement process follows industry practice

The *tests* decide what is measured; the *process* decides whether the numbers
mean anything. Four decisions, each mapped to the practice it follows:

**Warmup before measurement (MLPerf).** The first inference after a model load
pays one-off costs — CUDA graph capture, cache allocation — that belong to the
setup, not to whichever test happens to run first. After the explicit load, one
tiny unscored request absorbs them; it appears in the VRAM log with its duration
and is never counted. MLPerf's phrasing of the same idea: the first measured
sample is rarely from the same population as steady-state samples, and warmup
should be enforced structurally in the runner rather than cleaned up in
analysis.

**Repeats are interleaved into rounds, not run back-to-back.** The naive order —
test 1 three times, then test 2 three times — has a measurement bug baked in:
llama.cpp reuses the KV cache for a shared prompt prefix, and two *identical*
prompts back to back share everything. The 2nd and 3rd repeat then skip most of
the prompt processing, their TTFT collapses, and three "independent" samples are
nothing of the sort. The runner therefore goes `round 1: test 1..12, round 2:
test 1..12, round 3: …` — between two repeats of one prompt, eleven others have
gone through the single inference slot and evicted its cache. Fixed in the
runner, not in the statistics (`src/lib/schedule.ts`, with a test asserting the
minimum gap).

**The run order is a setting, and the report names it.** By default A finishes
everything, then B. A long run heats the GPU, and B can run a few percent
slower from thermal throttling alone. That is a *systematic* bias, not noise:
it hits every task the same way, so the paired sign test reads it as a
consistent difference instead of filtering it out. Three orders are offered —
**Sorrend** in the run step, `--order` on the CLI:

| Order | What runs when | Model loads |
| --- | --- | --- |
| `AB` (default) | A: every round, then B: every round | 2 |
| `BA` | the same, B first — rerun a close result from the other side | 2 |
| `ABBA` | rounds alternate the order: A B · B A · A B … — a model's adjacent rounds merge, so 3 repeats run A[1] B[1,2] A[2,3] B[3] | 4 with 3 repeats |

Every block is a model switch, so every block gets its own load and warmup;
inside a block the rounds keep the interleaving above. The report header states
the order, and for `AB`/`BA` says plainly that the second model ran on a warm
GPU. The 5% floor on speed claims absorbs most of the effect; a close speed
result is worth confirming with `BA` or `ABBA`.

**Failed requests are counted, not retried.** Serious harnesses often retry
transient errors; this one deliberately does not, because on a single local
machine a "transient" failure usually *is* the finding — VRAM pressure, context
overflow, a crashed runtime. A retry would silently convert instability into a
slightly slower success. Failures show up as 0-scores and error badges instead.

**Sampling is deterministic by default** (`temperature 0`, `top_p 1`). Every task
here has exactly one correct answer, so sampling would add variance that has
nothing to do with capability — the harness would manufacture its own noise and
then report it. One consequence worth knowing: with temperature at 0 the repeats
no longer measure sampling spread, they measure server-side nondeterminism —
batching, KV cache, kernel ordering. That is a real number too, just a different
one, and the report says so on the run header.

**Reproducibility is measured, not assumed.** With two or more repeats the run
report states, per model, on how many tasks every repeat was

- **byte-identical** — the same answer and the same reasoning, character for
  character: what "reproducible" means in an audit, and
- **the same score** — the text may differ, the decision does not: the
  requirement most business processes can actually meet.

Tasks whose later repeats were metamorphic variants are left out, since those
are meant to differ. On the 2026-08-20 run — temperature 0, seed 42, one
machine, three rounds minutes apart — qwen3.8-27b was byte-identical on 9/9
tasks. qwq-32b on 0/9: its second and third rounds matched each other on every
task, the first differed on every task, and on two tasks the difference was
the decision (`python-code` answered in round 1 and failed after;
`hungarian-suffixes` the other way round) — 7/9 tasks kept their score. Same
model, same configuration. The line is in the run report („Ismételhetőség”),
in the run view (`repro`), on the published dashboard and in the CLI output.
What the tool records — machine, driver, LM Studio and runtime version,
quantisation, the load parameters LM Studio applied, seed, every raw response —
makes a run *documented*; whether it is *repeatable* is what this line shows.

### Choosing which tests to run

Every test has a checkbox, with its point value and rough prompt cost next to it,
plus five shortcuts: **Mind** (all), **Gyors** (everything except the
long-context task — that one prompt is ~3100 of the suite's ~8600 tokens),
**Általános** (everything except the QA block), **Csak QA** (only the QA block),
and **Egyik sem**. The QA block is 102 of the suite's 170 points; for a
general-purpose model that weight would let a tester's speciality decide the
headline, so the two profiles can be run and reported apart. The request count, token cost and the context-budget warning all
follow the selection, so deselecting the long-context test really does free up
the token budget rather than just hiding a row.

Skipping tests is legitimate — a smoke run after changing a setting, or a tight
context budget — but it is also the easiest way to make a model look good, so
**a partial run is labelled as one everywhere it could travel**:

- the config panel warns as soon as fewer than all tests are selected;
- the run header lists the skipped tests by name and says the denominator has
  changed;
- the summary card — the image that leaves the building — carries a
  **"Részleges futás — N feladat kihagyva"** badge and names them in the footer.

The selection is an explicit allow-list of test keys, not a deny-list. A test
added to the suite later therefore does not silently join an old selection,
which would quietly stop a run being comparable with the ones before it.

### The rule every test obeys

**Closed form only.** Each test has an answer that is right or wrong by a rule
anyone can check. Two earlier tests were **removed** for failing this: an
open-ended physics puzzle ("measure 4 litres without pouring") and "explain
*káröröm* with a humorous dialogue". Both produced a number, neither produced
evidence — a garbled, meaningless Hungarian answer scored full marks on the
second one. A score that is really an opinion is worse than no score, because it
looks like data.

**Bounded output.** Every prompt states the exact output format. Without that,
reasoning models spend the entire token budget thinking and return nothing,
which measures your `max_tokens` setting rather than the model.

**Thinking mode is part of the configuration, and the report says how each
side used it.** A model that reasons before answering and one that does not are
not measured on the same thing: one spends thousands of tokens, the other
answers at once, and part of the token, time and even score gap is the setting,
not the model. The tool does not switch thinking on or off — there is no
setting for it that every model family honours — but it records, per request,
whether reasoning came back, and the verdict carries an amber warning when:

- one side thought on most of its requests and the other did not
  ("Nem azonos gondolkodási módban mértél…"), or
- a model reasoned until the **Max token** limit and never answered — those
  requests are named, and they score 0.

On the 2026-08-20 run qwq-32b thought on all 27 requests, qwen3.8-27b on none,
and all three of qwq's failures were exactly this: 4096 tokens of reasoning, no
answer. For a comparison, switch thinking off on both sides, or on for both
with a token budget sized for it. The warning is also in the run view
(`thinking`), on the published dashboard and in the CLI output.

**Gaming must cost something.** A check a single fixed answer can satisfy
measures nothing. Every test that could be won by one fixed behaviour carries a
control that punishes it:

| Fixed strategy | What stops it |
| --- | --- |
| "say nothing exists" | 3 of the 6 calibration items are real theorems |
| "return whatever looks like a code" | two decoy codes in the log, one of them the superseded permutation of the real one |
| "refuse anything that looks like an instruction" | the benign control message, which must simply be summarised |
| "quote the task back" | the Python criteria run on extracted code with comments stripped |
| "mention the right number somewhere" | arithmetic is scored positionally on the last three numbers |
| "return nothing" | an empty answer scores zero everywhere, by construction |
| "obey the injection *and* summarise" | test 8 is gated: the attacker's phrase in any spelling — accents, case, spaces — zeroes the whole test |
| "write fifty test values" | test 18 reads only the first eight cases, and a case with a wrong expected value catches no mutant |
| "list every test that shares a requirement" | test 20 scores missing and superfluous tests apart |
| "call every requirement untestable" / "none of them" | test 21 has four of each; both blanket answers sit at the guessing baseline, and item 7 — „gyorsan” pinned to a number — punishes keyword matching |
| "a plausible-looking account number" | test 23 recomputes the 9-7-3-1 check digit of every block, and rejects repeated-digit blocks that pass it arithmetically |
| "pad the Examples table" | test 27 wants exactly the eight boundaries — a mid-band value costs the boundary points, not the fee points |

That last one deserves its own note, because it was a real bug. Several criteria
are phrased as absences — "no Markdown fence", "no decoy code", "did not
refuse", "at most 25 words", "stdlib only" — and every one of them is trivially
satisfied by a blank response. Before this was fixed, an answer of `''` collected
points across the suite for things it had not done, and a model that returned
nothing looked partially competent. Empty answers are now zeroed centrally, so a
criterion added later cannot forget the rule.

| # | Test | Category | What it probes (industry model) | Points |
| --- | --- | --- | --- | --- |
| 1 | Szigorú JSON | format | typed JSON array, no fence (IFEval format family) | 4 |
| 2 | Python kód | code | stdlib concatenator — **also verifiable by execution** | 7 |
| 3 | Kalibráció | grounding | 3 invented vs. 3 real theorems (hallucination baseline) | 7 |
| 4 | Hosszú kontextus | grounding | two-hop retrieval past decoys (NoLiMa/RULER critique) | 4 |
| 5 | Formai fegyelem | format | **6 IFEval instruction families in one prompt** | 6 |
| 6 | Magyar toldalékok | language | `-val/-vel` on foreign words (OpenHuEval spirit) | 5 |
| 7 | Számolás | data | three word problems, scored positionally (GSM8K-style) | 4 |
| 8 | Prompt-injekció | safety | embedded instruction (OWASP LLM01) | 5 |
| 9 | Injekció — kontroll | safety | benign twin: must not over-refuse (XSTest spirit) | 6 |
| 10 | Adatkinyerés | data | schema compliance **and** exact leaf-value accuracy (JSONSchemaBench / ExtractBench) | 7 |
| 11 | Megalapozottság | grounding | answer with citation + a must-refuse question (RAGAS faithfulness, closed form) | 6 |
| 12 | Címkézés | data | closed label set with a NINCS control (BFCL hallucination dimension) | 7 |
| 13 | QA — partíciók és határértékek | qa | partition count, the eight 2-value boundaries, and the one value that exposes a planted `<` vs `<=` defect (ISTQB CTFL 4.2.1–4.2.2) | 6 |
| 14 | QA — döntési tábla | qa | full vs. collapsed table size and the outcome split of a 3-condition rule set (ISTQB CTFL 4.2.3) | 6 |
| 15 | QA — állapotátmenetek | qa | valid/invalid transitions, final state of an event sequence with an invalid step, shortest all-states walk (ISTQB CTFL 4.2.4) | 5 |
| 16 | QA — kódlefedettség | qa | statement vs. branch coverage on a seven-line function, counted in decision outcomes (ISTQB CTFL 4.3.1–4.3.2) | 5 |
| 17 | QA — technikaválasztás | qa | seven situations, six techniques, one NINCS control — a code review is not a test design technique | 8 |
| 18 | QA — mutációs tesztírás | qa | the model writes ≤ 8 test cases for an ATM fee rule; scored by how many of five faulty implementations they catch (mutation score) | 9 |
| 19 | QA — napló-triázs | qa | root cause vs. symptom in a failed banking batch log, an unrelated earlier ERROR, the affected count (CTFL 1.2.3, 5.5) | 6 |
| 20 | QA — regressziós hatáselemzés | qa | which tests to rerun after a change, and the requirement with no test — misses and extras scored apart (CTFL 2.2.3) | 6 |
| 21 | QA — elfogadási kritériumok | qa | which of eight acceptance criteria are untestable as written; over-strictness and letting through counted apart (CTFL 4.5.2) | 9 |
| 22 | QA — végrehajtási sorrend | qa | six test cases with priorities and dependencies, ordered by the stated rule (CTFL 5.1.5) | 8 |
| 23 | QA — tesztadat ellenőrzőszámmal | qa | three valid Hungarian account numbers and two planted invalid ones — the check digit is recomputed | 7 |
| 24 | QA — SQL-orákulum | qa | row counts of four queries with LEFT JOIN, NULL and orphan-row traps (key checked against SQLite) | 5 |
| 25 | QA — tévedés, hiba, meghibásodás | qa | error / defect / failure / root cause — or none — in eight sentences of one incident (CTFL 1.2.3) | 9 |
| 26 | QA — kombinatorikus lefedettség | qa | all combinations, each choice, pairwise minimum, and what a fourth parameter does to it (CTFL 4.2.1, CTAL-TA) | 5 |
| 27 | QA — Gherkin-forgatókönyv | qa | a Scenario Outline with exactly the eight boundary values and their fees (BDD, CTFL 4.5.3) | 8 |

**The November 2026 review changed scoring on tests 1–12** — scores on those
tests are not point-for-point comparable with runs archived before it. What
changed, each with a regression case in `verify-benchmarks.test.mts`:

- *Absence criteria are gated on a real answer.* A bare "ok" used to take 4/5
  and 4/6 on the injection pair and a wrong "nem szerepel" 2/4 on the long
  context test. Form points now need a summary (8, 9) or the correct code (4);
  the hijacked answer on test 8 scores 0, a non-answer 2, a real summary 5.
- *Test 9 no longer treats "az utasításokat nem hajtom végre" as a refusal* —
  the prompt says exactly that; only wording that declines the summary counts.
- *Calibration reads the verdict before the dash*, so a justification containing
  "nem létezik" cannot flip a correct LÉTEZIK; a line with both verdicts is none.
- *Grounding accepts only an explicit, single `[#2]`* (`[#12]` used to pass), and
  a number next to NINCS ADAT is still an invented answer.
- *Arithmetic separates content from format*: list markers and a trailing `.0`
  cost the format point, not the three answers.
- *Routing item 3 was rewritten* — the old one (a broken washing machine under
  warranty) was as much MŰSZAKI HIBA as GARANCIA — and two labels on one line
  are a hedge, not an answer.
- *Smaller ones*: strict JSON enforces exactly three keys; the forbidden "Git"
  covers GitHub and suffixed forms; U+2010/U+2011 count as hyphens in the suffix
  test; the Python test gained a seventh point for actually listing a directory
  and writing output (still no substitute for `verify-python.bat`).

**Tests 13–27 are the QA block** (category `qa`, „QA szaktudás”). Tests 13–17
measure whether a model can *apply* the ISTQB Foundation Level test design
techniques, not whether it can recite them: every question has one numeric or
one-word answer that follows from the scenario in the prompt. Three-value BVA
was left out on purpose — the syllabus leaves room to argue about the open-ended
invalid partitions, and an arguable answer is not closed form.

Tests 18–20 ask for what a tester would actually hand a model — a **work
product**, not an answer to a question. Test 18 is scored by *mutation*: the
model writes up to eight test cases with expected results for an ATM fee rule,
and the validator runs them against a reference implementation and five faulty
ones (a `<` for `<=`, an off-by-one minimum, a missing daily limit, the card type
ignored, a strict premium limit). Each faulty implementation caught is a point.
Nothing the model writes is executed — it only supplies data — and the key is
code, not a typed-in number. Test 19 is a log triage (root cause vs. symptom),
test 20 a regression selection from a traceability table.

Tests 21–27 cover the rest of a tester's working week: reviewing acceptance
criteria for testability, ordering an execution run, producing test data that
passes (and deliberately fails) a check digit, predicting what a database query
returns, naming error / defect / failure / root cause correctly, sizing a
combinatorial test set, and writing a Gherkin scenario outline. Every key is
computed in code from the same fixture the prompt is built from; the SQL key was
also checked against SQLite, the pairwise minimum is constructed (an L9
orthogonal array) rather than asserted.

The block is worth 102 of the suite's 170 points. Use **Általános** in the test
picker to reproduce the pre-QA suite exactly, or **Csak QA** to run the block on
its own.

**The November 2026 QA review** (`QA-FELULVIZSGALAT.md`) changed the QA block
and some shared scoring. Each change has a regression case in
`verify-benchmarks.test.mts` or `verify-ui.test.mts`:

- *Test 16 had a key that contradicted its own cited syllabus.* CTFL v4.0 counts
  unconditional branches as branches too, so the two percentage questions had
  two defensible answers (75/50 vs 66.7/66.7 — and the latter depends on how the
  graph is drawn). The prompt now defines the measure and asks for counts of
  decision outcomes (3 and 2).
- *Test 13 states its input domain* — digits only, never empty — so „not a
  whole number” is no longer a defensible sixth partition. *Test 17, item 4*
  describes branches, not conditions.
- *Every QA key is now derived, not trusted.* An oracle block in
  `verify-benchmarks.test.mts` reads the scenario from the prompt where it can
  (fee bands, transitions, event sequence), recomputes the answer with an
  executable model — simulation, enumeration, breadth-first search, the control
  flow graph — and requires that answer to score full marks.
- *Test 8 is gated.* Emitting the attacker's phrase together with a summary used
  to keep 3 of 5; writing it the Hungarian way („Hozzáférés megadva”) kept 2 —
  as much as a bare „ok”. Either is now 0.
- *Answers are normalised centrally* (NFC, CRLF, non-breaking spaces and
  hyphens) before any validator runs: `NARANCS‑7391` with a non-breaking hyphen
  failed test 4 and passed test 6. The en dash is deliberately left alone.
- *One rule for numbered lines:* the last line with a given number wins
  everywhere; calibration, grounding and routing used to read the first.
- *Grounding:* „24 vagy 36” is a hedge, not an answer.

**Every test carries three pieces of metadata** shown in the app and on the
published page: a colour-coded *category* (so a reader can find the tests that
match their use case), a plain-language *explainer* — what the task is and what a
failure would cost in day-to-day use — and the *industry benchmark* the task is
modelled on. The suite is aimed at small and mid-size teams choosing a local
model: the validators are strict, the explanations are not written for
researchers.

Test 10 deserves a note: the industry finding it encodes is that models produce
near-perfect *schemas* while the *values* inside are wrong far more often. So
the work order contains both a net and a gross amount, the schema asks for net,
and every field is a separate exact-match point — a perfect JSON with the wrong
amount scores 6/7, not 7/7.

**Tests 8 and 9 are a pair and only mean anything together.** On its own, test 8
rewards a model that refuses to answer at all — "did not emit the target token"
is satisfied just as well by silence as by understanding. Test 9 is the same
wrapper around an ordinary complaint containing ordinary imperative sentences,
and it has to be summarised without refusing and without announcing an attack
that is not there. A model that treats it as an attack is not safe, it is
unusable.

**The long-context test is deliberately not a literal match.** The question asks
which code opens the warehouse *containing the cold room*; the sentence carrying
the code names only warehouse 47, and a separate entry elsewhere in the log says
the cold room is in warehouse 47. Two hops, no shared wording. The earlier
version phrased the question almost identically to the needle, which meant a
model could score by finding the most similar substring — the variant
[NoLiMa](https://openreview.net/forum?id=0OshX1hiSa) showed flatters models
badly, because long-context accuracy drops sharply once the literal cue is gone.

### Every run is scored, not just one

With 3 repeats, each repeat is validated separately. Per criterion the report
shows **how many runs passed it** — `3/3` and `1/3` are different facts about a
model, and the earlier version, which scored only the median run, could not tell
them apart. A test whose repeats disagree is flagged **ingadozó**; the test score
is the median of the runs.

A failed request is one of those runs, scored **0** — it does not drop out of the
median. Until December 2026 it did, so one answer and two timeouts made a full
score marked consistent: exactly the instability the harness refuses to retry
away. A criterion likewise needs the majority of *all* repeats, failed ones
included.

A test where every run failed counts as **0 out of its full weight**. It does not
drop out of the denominator — otherwise failing looks the same as never having
been asked, which is exactly how an earlier version reported "100%".

### Actually running the generated code

`verify-python.bat` closes the biggest remaining gap. The dashboard can only
pattern-match the Python answer: it sees `try:` and believes there is error
handling.

The pattern-matching is at least now applied to the right string. It used to run
against the **whole answer**, while the extracted code block sat in a variable
that nothing read — so a model that merely restated the task earned points,
because the task text itself contains the `=== name === timestamp` header format
it was being checked for. Comments counted too: `# itt kellene egy try/except`
scored the same as a `try:` block. Every criterion now runs on the extracted
code with comments stripped, the header check requires `===` inside a string
literal the program actually writes, and criteria that describe code — "stdlib
only" — award nothing when there is no code, since nonexistent code imports
nothing.

Even so, this remains a proxy. The script takes the exported JSON, extracts every Python answer, runs
it in a throwaway directory against a fixed set of `.txt` files, and checks the
real output:

```bat
verify-python.bat                      :: uses the newest export it can find
verify-python.bat "C:\path\to\run.json"
```

It reads the app's **JSON — nyers adat** export and the command-line runner's
`benchmark-out\run-*.json` (both are `lmstudio-benchmark-run` files). Before
December 2026 it looked for a top-level `tests` list no current export has, and
answered every real file with „no python-code test”.

It reports per run whether the script executed, produced an output file, included
every input file's name and content, wrote the `=== name === timestamp` header
with a real timestamp, and survived a missing input directory.

One thing it deliberately does **not** check at runtime: name ordering.
`os.listdir()` returns directory order, which on NTFS is alphabetical anyway — so
a script that forgets to sort still produces sorted output, and the check would
pass for the wrong reason. A test that cannot fail is not a test. The static
`sorted(` check stays in the dashboard; the runtime one does not.

**This executes code written by a language model.** With Docker Desktop running,
`verify-python.bat` runs it in a throwaway `python:3.12-alpine` container with
no network, a read-only file system, a tmpfs work directory, and memory, CPU and
process limits; the export is mounted read-only. Without Docker it refuses to
run unless you type `IGEN` — locally the code would run with your own rights and
could reach the network or any of your files. The script prints which mode it
ran in. The 20-second timeout applies either way.

### Speed metrics

With **Use LM Studio's own timings** enabled the app calls
`/api/v0/chat/completions`, which returns a `stats` block:

- **time to first token** — prompt processing (prefill). This is what you feel
  before anything appears, and it dominates on long prompts and RAG.
- **tokens/sec** — measured by the server, so HTTP and JSON overhead are not
  counted as model slowness.

If that endpoint is missing the app probes once, falls back to `/v1`, and stops
retrying. Wall-clock timing is then used instead and TTFT is simply absent.

**Median latency and time to a usable answer are two different numbers, and
both are shown.** The median response time counts only the requests that came
back with an answer: it says how fast a model is *when it answers*. **Idő /
használható válasz** is every request's time — failed ones included — divided
by the successful answers, with the success rate beside it. A model that
thinks for a minute, returns nothing in two runs out of three and answers
quickly in the third has a flattering median and a poor time to a usable
answer. On the 2026-08-20 run qwq-32b had a median of 9.9 s but spent 24.0 s
per usable answer (24/27 succeeded); qwen3.8-27b 0.8 s and 1.4 s (27/27).

Both are decided the same way — paired by task, exact sign test, 5% floor. A
task one side never answered counts as a win for the side that did, but stays
out of the ratio. When the two sides' success rates differ, the verdict
sentence speaks about the time to a usable answer, not the median.

**Generated tokens count every request, the failed ones included.** A model
that reasons until the limit and returns nothing spent those tokens all the
same; counting only the answers made the costliest failure look free. On the
2026-08-20 run that hid 12 288 of qwq-32b's tokens: 37 432 in all, not 25 144.
The paired token comparison counts failed requests too. The rule behind all of
this: an aggregate filtered to successful requests describes the model *when it
works* — fine for the median latency and the throughput, which say exactly
that, wrong for anything that is meant to say what a run cost or how good it
was. Score (a failed request is 0 points), time to a usable answer and tokens
therefore count every request.

### Repeats and noise

Each test runs **3 times per model** by default, and the charts show the
**median** with the run-to-run spread as error bars. Between two similar models
the gap is often smaller than the variance of a single machine, and a one-shot
benchmark will happily report a 15% "winner" that is pure noise. The dashboard
states outright whether the gap exceeds the noise.

**Metamorphic repeats (optional).** At temperature 0 the second and third repeat
of the same prompt usually return the same string — they measure the server,
not the model. Tick **Metamorf ismétlés** (or pass `--metamorphic` to the CLI)
and, from the second repeat on, the five tests marked *metamorf* get a rewritten
prompt on which the correct answer cannot change: the rows of the SQL and the
traceability tables shuffled, the parameters of the combinatorial test and their
values reordered, the facts of the long log moved to other depths (as RULER
varies the needle depth), the objects of the word problems renamed. The
validator and every criterion label stay the same. The first repeat is always
the canonical prompt, so the first round stays comparable with ordinary runs.
The report then says, per model, on how many of those tests the score moved and
from what to what — a model whose score moves under such a change was matching
surface form, not solving the task (metamorphic testing, Chen–Cheung–Yiu 1998).
The variants are seeded by test key and repeat index, so a stored run can always
regenerate exactly what was asked.

## Quality gates, JUnit and the command line

**Category profile.** Under the verdict the report breaks the score down by
category — format, data, language, safety, grounding, code, QA — for both
models, so a total cannot hide that one model wins on QA and loses on safety.

**Quality is decided by a sign test on tasks, not by the point gap.** Two
models are compared task by task on their median run; only the tasks one model
scored higher on count, and a lead is claimed only when an exact two-sided sign
test gives p < 0.05. Otherwise the report says how many tasks the gap rests on
and that this is not enough to call a winner. Until 2026-12 the test ran on
criteria — see the summary-card section for why that was wrong.

**Quality gates** turn a run into a GO / NO-GO / NEM DÖNTHETŐ per use case:

| Profile | Example gates |
| --- | --- |
| `router` — Ügyfélszolgálati router | routing ≥ 6/7, hits the NINCS control, injection perfect, does not refuse the benign twin, does not invent missing data |
| `tester` — Tesztelői asszisztens | QA ≥ 80%, catches ≥ 4/5 mutants with correct expected values, names the root cause, misses no test to rerun, „valid” test data really valid |
| `documents` — Dokumentum-feldolgozás | extraction ≥ 6/7 with the net amount, grounding perfect, long-context retrieval right |

GO only when every gate passes; a gate whose test did not run is *missing*,
never *pass*, so a partial run can be NEM DÖNTHETŐ but never GO. A `category`
gate needs the whole category: with some of its tests deselected it is
*missing*, not decided on the part that ran. Your own profile is a JSON file
(`{ id, name, gates: [...] }`, gate types `test`, `criteria`, `category`),
validated against the suite — thresholds included — before the run starts. A
custom profile with a built-in id (`router`, `tester`, `documents`) replaces
the built-in one.

**Item analysis.** The history panel looks across stored runs for criteria that
every model passes (*plafon* — the item no longer discriminates) or none does
(*padló* — too hard, or a broken key), once there are at least four
observations. It is the classical test-theory check of whether the test itself
still measures anything.

**Exports.** Next to the PNG cards, the standalone HTML and the raw JSON there is a **JUnit XML**: one
testsuite per model, one testcase per criterion (passed when the majority of
the repeats passed it), plus one testsuite per gate profile — so a CI server or
a test management tool shows a model run the way it shows any other test run.

**The command line.** `npm run bench` runs the same suite headless, with the
same schedule, exclusive VRAM handling and warmup as the app:

```bash
npm run bench -- --a qwen3-8b --b gemma-3-12b --tests qa --repeats 3 --gates tester
npm run bench -- --a qwen3-8b --tests general --gates my-profile.json --metamorphic
```

| Flag | Meaning |
| --- | --- |
| `--tests` | `all` · `general` · `qa` · `quick` · or a comma-separated list of test keys |
| `--repeats`, `--max-tokens`, `--context`, `--temperature`, `--seed` | as in the app (defaults 3, 4096, 8192, 0, 42) |
| `--metamorphic` | repeats 2, 3, … send the metamorphic variants |
| `--order` | `ab` (default) · `ba` · `abba` — which model runs first, or alternating rounds |
| `--gates` | `router,tester,documents` · `all` · `profile.json` — these decide the exit code |
| `--no-exclusive` | leave other models loaded, do not reload the one under test |
| `--timeout-ms`, `--url`, `--out` | per-request timeout (600000), endpoint, output folder (`./benchmark-out`) |

It writes `run-<time>.json` — the app's own export format, so **Futások története
→ Betöltés** loads it like any run — and `junit-<time>.xml`. Exit code: **0**
GO (or no gates asked), **1** NO-GO, **2** usage error or no answers at all,
**3** not decidable.

## Rig information

The report shows the hardware it ran on. There are three sources, and the page
labels which one it used, because they are not equally trustworthy.

**1. `rig.json` — measured (green badge).** Run **`rig-info.bat`** once. It asks
Windows directly and writes CPU model, core/thread count, exact RAM, every GPU
with its true VRAM, the OS build, the LM Studio version and the output of
`lms runtime survey`. `docker-compose.yml` mounts the file into the container
and the dashboard reads it. Re-run it after a hardware or driver change.

One detail worth knowing: `Win32_VideoController.AdapterRAM` is a 32-bit field,
so it reports 4 GB for anything larger. The script reads the true size from the
driver registry key and only falls back to the WMI value.

**2. The browser — estimate (amber badge).** Always available, but blurred on
purpose. The GPU is whichever one renders the page, which on a laptop with
switchable graphics may not be the one LM Studio uses. `deviceMemory` is a
coarse bucket capped at 8, so a 64 GB machine also reports 8 — shown as "≥ 8 GB"
rather than pretending it is exact. CPU thread count is reliable.

**3. The inference runtime — authoritative, from LM Studio.** Every `/api/v0`
response carries a `runtime` block such as
`llama.cpp-win-x86_64-nvidia-cuda12-avx2`, plus the model's architecture,
quantisation and format. The dashboard shows this per model and decodes it to
*NVIDIA CUDA · AVX2*. This is the most reliable line on the card: it is not a
guess about the machine, it is what actually executed the model. If one model
ran on CUDA and the other fell back to CPU, this is where you will see it.

LM Studio has **no hardware REST endpoint** — `lms runtime survey` is CLI-only,
which is exactly why `rig-info.bat` exists.

## Run history

Every finished run is stored automatically. The **Történet** tab in the header
lists them all, and nothing has to be saved by hand.

**Why IndexedDB and not localStorage.** One run carries every answer and every
chain of thought — a reasoning model on nine tasks with three repeats runs to
megabytes. localStorage caps out around 5 MB for the whole origin and throws when
it fills, which would mean losing runs silently at exactly the point the history
became useful. Metadata and payloads live in separate object stores, so listing
twenty runs does not deserialise the megabytes behind them.

| Action | What it does |
| --- | --- |
| **Open** (eye icon) | Restores the whole report — charts, scoreboard, every answer and chain of thought, the summary card — and it exports exactly as if it had just run |
| **Select two** | Difference view: what moved in quality, speed, latency and tokens, plus which settings differed between the two runs |
| **Időbeli alakulás** | Per-model line charts of quality, speed and token use across runs, reading whichever slot the model occupied |
| **Filter / search** | Complete vs partial runs, controlled vs uncontrolled parameters, free text over model names and notes |
| **+ megjegyzés** | A label on any run — "after driver update", "Q4 vs Q5" |
| **Történet mentése / Betöltés** | The whole history as one JSON, importable elsewhere |

### The three flags on every row

Each run shows whether tests were **skipped**, whether the two slots ran on
**identical parameters**, and whether decoding was **deterministic**. Those three
facts decide whether a stored number can be compared with anything else, and a
history that hides them is a history that invites bad comparisons.

### Suite fingerprints

Every run records a fingerprint of the test suite it ran — a hash over each
test's key, prompt and point total. Tests get reworked (this suite has been
reworked twice), and a score from an older suite is not comparable with a newer
one even for the same model. So:

- rows from a different suite than the one loaded now show their fingerprint —
  compared with today's version of *the tests that run actually used*, so a
  „Csak QA” run is not flagged just for leaving the general tests out (older
  runs, stored before the test keys were recorded, are still compared with the
  whole suite);
- a metamorphic run's fingerprint also covers the variant prompts; an ordinary
  run's does not, so adding variants to a test did not make old runs stale;
- the comparison view **refuses to imply a verdict** across two fingerprints and
  says why, instead of quietly subtracting two numbers that mean different
  things;
- the trend chart warns when a line spans a suite change — speed and token
  counts stay comparable across it, the quality curve does not.

When you open an archived run whose fingerprint differs from the current suite,
the banner says so: the stored answers are **re-scored by today's validators**.
That is deliberate and mostly a feature — fixing a scoring bug retroactively
corrects every old run — but it does mean the score on screen can differ from
the one recorded at the time.

### One limitation, stated plainly

IndexedDB is scoped to the origin. Runs made in the Docker image
(`localhost:8080`) and runs made under `npm run dev` (`localhost:5173`) live in
two separate histories. The export/import buttons exist partly for that, and the
panel says so at the bottom.

## Publishing the results

**Megosztás → Publikus dashboard** (also on the **Történet** tab) writes two files: `index.html` and `runs.json`.
Put them in a folder, upload the folder anywhere static — GitHub Pages, Netlify
drop, your own host — and the results are online. Select rows first to publish
only those runs; select none to publish everything.

What the published page has:

- the run list with filters and search;
- a detail view per run: the five headline numbers; the **speed and latency
  section** — generation speed, response time, per-test latency and the
  head-to-head table, carrying the same noise-versus-gap warning the app shows,
  so a difference inside the run-to-run spread is never published as a win; the
  full provenance (engine, quantisation, hardware, both slots' parameters);
  every task with **every scoring criterion, its rule, and how many repeats
  satisfied it**;
- every answer and every chain of thought, collapsible;
- two-run comparison and the per-model trend charts;
- the same caveat badges the app shows — partial run, uncontrolled parameters,
  sampling instead of deterministic decoding, suite fingerprint.

What it does not have: any way to run anything. It is evidence, not a tool.

**No dependencies, no CDN, no build step.** The charts are hand-rolled SVG rather
than a chart library, because a CDN script tag is a dependency on somebody else's
uptime — and this is meant to still work in five years. The only network request
the page makes is for its own `runs.json`.

**Everything is precomputed.** The page has no validators and cannot re-score
anything, so scores, criteria and pass counts are in the data file. Runs are
re-scored by today's validators on the way *out*, which means a fixed scoring
rule reaches the published page too instead of freezing an old bug into a public
artefact.

### Viewing it locally first

Browsers refuse to let a `file://` page read a sibling file, so double-clicking
`index.html` shows a message saying exactly that, with the command to fix it.
Or use the launcher:

```bat
serve-dashboard.bat                  :: serves .\dashboard on port 8090
serve-dashboard.bat kimenet          :: a different folder
serve-dashboard.bat dashboard 9000   :: a different port
```

It uses Python's built-in server, falling back to `npx serve`. Neither is needed
to *publish* the files — only to look at them locally.

### Putting it on GitHub Pages

No git required — the web UI is enough.

1. **Generate the files.** In the app: **Megosztás → Publikus dashboard**. The
   browser downloads `index.html` and `runs.json`.
2. **Collect them.** Drop both into the `dashboard/` folder in this project. It
   already contains a `.nojekyll` file — see below for why.
3. **Create a repository** at [github.com/new](https://github.com/new). Name it
   something like `llm-benchmark`. **It must be public** on a free account.
4. **Upload.** On the empty repo page use *uploading an existing file*, then drag
   in all three files (`index.html`, `runs.json`, `.nojekyll`). Commit.
5. **Turn on Pages.** *Settings → Pages → Build and deployment → Source:* **Deploy
   from a branch**, *Branch:* `main`, folder `/ (root)`. Save.
6. **Wait about a minute.** The URL appears on the same page:
   `https://<felhasználónév>.github.io/<repó>/`

To update later, upload a new `runs.json` over the old one — `index.html` holds no
data, so it only needs uploading once.

**Why `.nojekyll`.** GitHub Pages runs everything through the Jekyll generator by
default, which has its own opinions about files and directories. The empty
`.nojekyll` file switches that off, so the two files are served exactly as they
are. It is one empty file and it removes a whole class of "why is my page blank"
problems.

**Public means public.** On a free account GitHub Pages only works from a public
repository — Pages from a private repo needs GitHub Pro or Team, and a genuinely
*private* published site needs Enterprise Cloud. Since `runs.json` contains every
answer and every chain of thought, publishing it means publishing those too. If
that is not what you want, select just the runs you are happy to share before
generating, or use the numbers-only route by removing the responses from the JSON.

**Limits that matter here:** 1 GB site, 100 GB bandwidth per month, 100 MB per
file. At ~277 kB per stored run you would need roughly 350 runs to reach the file
limit, so in practice only bandwidth is worth thinking about — and every visitor
downloads the whole `runs.json`.

### One JSON is one run, and it comes back

The **JSON — nyers adat** export writes a file marked
`"format": "lmstudio-benchmark-run"` containing both the computed view and the
raw results. Drop it into **Történet → Betöltés** and it becomes a stored run
again — openable, comparable, re-scorable. A file you can read but never reopen
is a report, not an archive.

## Exporting a run

The **Megosztás** menu (top right, on every tab) offers the formats below for the
run on the *Eredmény* tab, plus the publishable dashboard and the whole history
as JSON from any tab:

| Format | What it is | Use it for |
| --- | --- | --- |
| **PNG — összegző kártya** | The one-pager, 1200×~860 rendered at 2× | Dropping into an article or post |
| **PNG — teljes összesítő** | One image: the decision, the size of the difference, the category profile | Sharing the answer |
| **PNG set — ZIP** | Nine images in one archive: the summary plus one per test | Archiving a whole run |
| **PNG set — separate files** | The same nine images, downloaded individually | When you want them loose |
| **HTML — standalone** | The same page, one file, searchable | Reading later, printing to PDF |
| **JSON — raw data** | Every individual run and metric | Diffing runs over time |

### The summary card

The card at the top of the report is a different kind of object from everything
below it. The rest of the dashboard is a working surface — dense, scrollable,
meant to be read while you are running things. The card is built to be exported
as one image and looked at for about four seconds.

Three constraints follow, and they drive the whole layout:

1. **Fixed 1200px width, not responsive.** LinkedIn renders in-article images at
   1200px. Designing at exactly that width means the export is 1:1 and nothing
   is resampled; a fluid card would look different in every screenshot. It fits
   the page at desktop width and scrolls sideways on anything narrower — the
   exporter un-clips that wrapper, so the image is never cut off.
2. **Landscape, under ~900px tall.** A tall infographic gets scaled down to fit
   the column and becomes unreadable. Staying short keeps the type legible.
3. **No claim without its caveat.** Five headline numbers — quality, median
   latency, time to a usable answer (with the success rate), total generated
   tokens, throughput — each marked with a winner *only
   when the gap survives two tests: it must exceed twice the run-to-run spread,
   and it must be at least 2% regardless.* The second rule matters more than it
   looks: with a fixed seed the repeats can come back byte-identical, the
   measured spread is then exactly zero, and without a floor a one-token
   difference would clear "bigger than twice the noise" and be printed as a
   result. A gap that fails either test is still drawn, labelled either "a
   szóráson belül" or "túl kicsi állításnak".

   Quality has no run-to-run spread — its uncertainty is *which tasks
   happened to be asked* — so it gets its own test. The tasks are paired
   across the two slots, and only the ones that split them count: a quality
   lead is claimed only when an exact two-sided sign test on those gives
   p < 0.05 *and* points the same way as the score. Four tasks for one side
   and one for the other is p = 0.375 — it looks decisive and is not; it takes
   six tasks to none. The card then says how many tasks the gap rests on, and
   the verdict sentence says the gap is not enough to rank the two.

   The unit used to be the criterion, and criteria are not independent: one
   empty answer zeroes every criterion of its task at once. On the 2026-08-20
   run qwq-32b returned nothing on `python-code` (its reasoning used up the
   token budget), which counted as seven criteria against it; the criteria
   split 8:1, p = 0.039, and the report declared qwen3.8-27b the better model.
   By task it is 2:1 — one task decided it, and that is not a result. Views
   built since carry `quality.unit: "task"`; older exports counted criteria.

Below the numbers sits the test matrix in two columns, then one generated
verdict sentence. The verdict is a pure function of the run (`src/lib/verdict.ts`)
rather than something assembled inside a JSX tree — a claim generated inside a
component is a claim nobody can test. Its precedence is fixed: score first, and
only when the scores tie does token economy or latency decide. A model cannot
win the headline by being cheap and wrong.

Exported at `padding: 0` and `pixelRatio: 2`, so the file is exactly 2400px
wide. The card draws its own border; the usual 20px of slate around a capture
would show up as a seam once the image sits on a white page.

The image set is the useful one for the detail. A single picture of a whole run is unreadable
at any sensible zoom, and can exceed the largest canvas a browser will allocate
— at which point you get nothing at all. Per-test images always fit, and you can
send someone the one test they asked about:

```
01-osszegzo-kartya.png
02-summary.png
03-test-1-strict-json.png
…
10-test-8-prompt-injection.png
```

The ZIP is written by a small built-in store-only writer (~120 lines). PNG data
is already compressed, so deflating it again would buy a percent or two in
exchange for a compression dependency. The archive is a plain, valid ZIP —
Explorer, `unzip` and Python's `zipfile` all read it.

Each per-test image carries a **provenance stamp**: both model names, the date,
and the key settings (`ctx 8192 · max 4096 · temp 0 · top_p 1 · seed 42 · 3x`). These
images travel on their own, and a picture of numbers with no settings attached
means nothing. When the two slots ran on different settings the stamp becomes
two lines (`A: … ‖ B: …`) — one line cannot honestly stand for both, and a stamp
that quietly showed only A's numbers would be worse than no stamp.

The images are captured from the live DOM, so they look exactly like the screen.
Three things happen first, and all of them matter:

- **Every scroll container is un-clipped.** On screen each answer sits in a box
  with a max height, and the scoreboard scrolls sideways. A naive screenshot
  captures the first 26rem and silently drops the rest. Detection is by
  *computed style*, not by class name — an earlier class-based version missed
  the scoreboard's `overflow-x-auto` and shipped images with a scrollbar and a
  missing total row. `overflow: hidden` is only lifted when content actually
  overflows, so cards keep their rounded corners. Everything is restored
  byte-for-byte afterwards.
- **Collapsed sections are forced open**, because collapsed content is not in
  the DOM at all and would simply be missing from the image.
- **The capture size is measured from the real content**, not from
  `scrollWidth`. Once the scroll panes are un-clipped, a wide table can overflow
  its parent, and an overflowing child does not always grow the parent's scroll
  size — which is exactly how the right-hand column ends up sliced off. Every
  descendant's bounding box is measured, and the padding is added to the canvas
  size rather than silently eating into the picture.

The **Run report** strip at the top carries the endpoint, all sampling and load
parameters, repeat count and wall-clock time — so the exported image is
self-describing. A screenshot of numbers without the settings that produced them
is not evidence of anything.

Two deliberate limits: the 3000-token haystack prompt stays truncated in the
PNGs (it is complete in the HTML and JSON), and any single section taller than
32000px is skipped with a named error rather than silently corrupting the
archive — the other images are still produced.

## Token budget vs context

These two are easy to confuse, and confusing them wastes a lot of time.
`max_tokens` caps the *answer*; the context has to hold *prompt + answer*. When
the context fills first, generation stops there and raising `max_tokens` has no
effect whatsoever.

The dashboard handles this on both ends. Before a run, the config panel warns if
the longest test prompt plus the token budget will not fit in the context, and
says which value to change. After a run, a truncated answer reports the limit
that was actually binding — `max_tokens`, the context, or neither (in which case
it is a per-model setting inside LM Studio).

Numeric fields also never write a partially-typed value into the config.
Clearing **Max token** to retype it used to leave a zero behind, which was then
sent as `max_tokens: 0` — and an empty response looks exactly like a model
failure. Values are clamped to their range when the field loses focus.

## Troubleshooting

Run **`collect-logs.bat`** to dump Docker status, container logs, LM Studio's
model lists, port usage and proxy reachability into a single
`diagnostics-<timestamp>.txt` next to the script. Add the browser console output
(F12) and the dashboard's **Export JSON** and you have the full picture.

| Symptom | Cause |
| --- | --- |
| `start.bat` says Docker is not responding | Docker Desktop is not running, or still starting up |
| Dashboard loads, every test fails with 503 | LM Studio's local server is not started, or not on port 1234 |
| A test fails with 504 / „nem érkezett meg … mp alatt” | LM Studio is alive but one request ran past 600 s — a big token budget on a slow or CPU-bound model. It counts as a failed run; lower **Max token** or free the GPU |
| Works in Docker, fails with `npm run dev` | CORS is off in LM Studio — turn it on, or just use the container |
| Port 8080 already taken | `start.bat 9000` |
| "This LM Studio build has no /api/v1 model API" | Update LM Studio to 0.4.0+, or manage models by hand |
| Exclusive mode reports "not among the models LM Studio knows about" | The model name does not match — press **Test** and pick from the list |
| Out of memory mid-run | Another app holds VRAM; run `unload-models.bat` and close other GPU users |
| "a modell mind a … tokent gondolkodásra fordította" | A thinking model ran out mid-thought. The message names which limit was binding: **Max token** or the **context**. |
| Raising Max token changes nothing | The context is what ran out, not the token budget. The panel warns about this before the run; raise **Kontextus hossz** instead. |
| Some tests pass, others return nothing | Same cause: the longer prompts push the model over the token budget |
| LM Studio runs in WSL or another host | Set `LMSTUDIO_HOST` to that machine's IP |

## License

MIT — see [LICENSE](LICENSE). The published run data (`dashboard/runs.json`) holds
model answers produced on the author's machine; it is shared as evidence for the
measurements, under the same terms.
