import type { RunView, TestSlotView } from './runArchive';
import type { Slot } from '../types';

/**
 * The run as JUnit XML — the format every CI server already renders.
 *
 * Jenkins, Azure DevOps and GitLab all read JUnit, so a benchmark run dropped
 * into a pipeline shows up as ordinary test results: one suite per model and
 * task, one test case per scoring criterion, and the criterion's rule as the
 * failure text. The quality gates come last, one suite per profile, so a NO-GO
 * fails the build in the same view as the criteria behind it.
 *
 * A criterion counts as passed when the majority of the scored repeats passed
 * it — the same rule the gates and the paired quality test use.
 */

function xml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // XML 1.0 forbids most control characters, and model output can contain them.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

function slotRan(run: RunView, slot: Slot): boolean {
  return run.tests.some((t) => (t[slot]?.runs ?? 0) > 0);
}

/** Majority of all repeats — a failed request is a repeat that passed nothing. */
function criterionPassed(view: TestSlotView, passedRuns: number): boolean {
  return view.successes > 0 && passedRuns * 2 > view.runs;
}

export function buildJunitXml(run: RunView): string {
  const suites: string[] = [];
  let tests = 0;
  let failures = 0;
  let errors = 0;
  let skipped = 0;

  for (const slot of ['A', 'B'] as const) {
    if (!slotRan(run, slot)) continue;
    const model = run[slot].model;
    for (const t of run.tests) {
      const view = t[slot];
      if (!view) continue;
      const cases: string[] = [];
      let suiteFailures = 0;
      let suiteErrors = 0;
      const time = (view.medianDurationSec * view.runs).toFixed(3);
      for (const c of view.criteria) {
        tests += 1;
        const name = `${c.label}`;
        const classname = `${slot}.${model}.${t.key}`;
        if (view.successes === 0) {
          suiteErrors += 1;
          cases.push(
            `    <testcase classname="${xml(classname)}" name="${xml(name)}">\n` +
              `      <error message="${xml('egyetlen ismétlés sem adott értékelhető választ')}" type="no-answer">${xml(view.label ?? '')}</error>\n` +
              '    </testcase>',
          );
        } else if (criterionPassed(view, c.passedRuns)) {
          cases.push(`    <testcase classname="${xml(classname)}" name="${xml(name)}"/>`);
        } else {
          suiteFailures += 1;
          cases.push(
            `    <testcase classname="${xml(classname)}" name="${xml(name)}">\n` +
              `      <failure message="${xml(c.found ?? 'nem teljesült')}" type="criterion">` +
              `${xml(`${c.rule}\n${c.passedRuns}/${view.runs} ismétlésben teljesült`)}</failure>\n` +
              '    </testcase>',
          );
        }
      }
      failures += suiteFailures;
      errors += suiteErrors;
      suites.push(
        `  <testsuite name="${xml(`${slot} · ${model} · ${t.testId}. ${t.title}`)}" tests="${view.criteria.length}" ` +
          `failures="${suiteFailures}" errors="${suiteErrors}" time="${time}">\n` +
          '    <properties>\n' +
          `      <property name="category" value="${xml(t.category)}"/>\n` +
          `      <property name="score" value="${view.successes > 0 ? view.medianScore : 0}/${view.maxScore}"/>\n` +
          `      <property name="industryRef" value="${xml(t.industryRef)}"/>\n` +
          '    </properties>\n' +
          cases.join('\n') +
          '\n  </testsuite>',
      );
    }
  }

  for (const g of run.gates ?? []) {
    for (const slot of ['A', 'B'] as const) {
      const res = g[slot];
      if (!res || !slotRan(run, slot)) continue;
      const cases: string[] = [];
      let suiteFailures = 0;
      let suiteSkipped = 0;
      for (const r of res.results) {
        tests += 1;
        const head = `    <testcase classname="${xml(`gate.${g.id}.${slot}`)}" name="${xml(r.label)}"`;
        if (r.status === 'pass') cases.push(`${head}/>`);
        else if (r.status === 'missing') {
          suiteSkipped += 1;
          cases.push(`${head}>\n      <skipped message="${xml(r.actual)}"/>\n    </testcase>`);
        } else {
          suiteFailures += 1;
          cases.push(`${head}>\n      <failure message="${xml(r.actual)}" type="gate">${xml(r.label)}</failure>\n    </testcase>`);
        }
      }
      failures += suiteFailures;
      skipped += suiteSkipped;
      suites.push(
        `  <testsuite name="${xml(`Minőségkapu · ${g.name} · ${slot} · ${run[slot].model} · ${res.status}`)}" ` +
          `tests="${res.results.length}" failures="${suiteFailures}" errors="0" skipped="${suiteSkipped}">\n` +
          cases.join('\n') +
          '\n  </testsuite>',
      );
    }
  }

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<testsuites name="LM Studio benchmark" tests="${tests}" failures="${failures}" errors="${errors}" ` +
    `skipped="${skipped}" timestamp="${xml(run.finishedAt)}">\n` +
    suites.join('\n') +
    '\n</testsuites>\n'
  );
}
