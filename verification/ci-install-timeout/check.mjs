import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../../', import.meta.url);
const workflow = readFileSync(new URL('.github/workflows/test.yml', root), 'utf8');
const packageJson = readFileSync(new URL('package.json', root));
const lock = readFileSync(new URL('package-lock.json', root));
const baseline = `name: CV Studio tests
on:
  pull_request:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: '24'
      - run: npm ci
      - run: npm test
      - run: node verification/section-outline/check-move-layout.mjs
      - run: node verification/json-transfer/check.mjs
      - run: npx playwright install --with-deps chromium webkit
      - run: npm run test:e2e
`;
const oldStep = '      - run: npx playwright install --with-deps chromium webkit\n';
const boundedStep = '      - name: Install Playwright browsers and OS dependencies\n        timeout-minutes: 10\n        run: npx playwright install --with-deps chromium webkit\n';
const e2e = '      - run: npm run test:e2e\n';
const gitBlob = bytes => createHash('sha1').update(`blob ${Buffer.byteLength(bytes)}\0`).update(bytes).digest('hex');

function need(condition, reason) {
  if (!condition) throw new Error(reason);
}

function occurrences(text, term) {
  return text.split(term).length - 1;
}

// The reviewed baseline is the actual immutable upstream blob, not generated
// from candidate output. Only one exact replacement is permitted.
function verify(text) {
  need(gitBlob(baseline) === '577f204909e3de85093b3a6650f0883143a0f4ec', 'baseline identity');
  need(occurrences(text, 'run: npx playwright install --with-deps chromium webkit\n') === 1, 'exact install command');
  const installName = '      - name: Install Playwright browsers and OS dependencies\n';
  const deadline = text.match(/      - name: Install Playwright browsers and OS dependencies\n        timeout-minutes: ([0-9]+)\n        run: npx playwright install --with-deps chromium webkit\n/);
  need(occurrences(text, installName) === 1 && deadline && deadline[1] === '10', 'exact step timeout');
  need(occurrences(text, e2e) === 1 && text.indexOf(e2e) > text.indexOf(installName), 'E2E order/presence');
  need(text.includes(boundedStep + e2e), 'E2E remains default success-gated');
  need(text.replace(boundedStep, oldStep) === baseline, 'unrelated workflow drift');
  return Number(deadline[1]) * 60;
}

// Model of the documented step deadline and default success gate, not the
// GitHub runner implementation. Exact-deadline completion is nondeterministic.
function outcomes(deadline, priorOK, duration, installOK, e2eOK) {
  if (!priorOK) return ['PREVIOUS_FAILURE'];
  const completed = installOK ? (e2eOK ? 'E2E_SUCCESS' : 'E2E_FAILURE') : 'INSTALL_FAILURE';
  if (duration < deadline) return [completed];
  if (duration > deadline) return ['INSTALL_TIMEOUT'];
  return [completed, 'INSTALL_TIMEOUT'].sort();
}

const seconds = verify(workflow);
need(seconds === 600, 'literal deadline seconds');
need(gitBlob(packageJson) === 'b04c595911f2e75a5741c02fc13cf6f4bb67fd64', 'package unchanged');
need(gitBlob(lock) === '31b9888fff5f0f299112199c06f1fe46f0682eba', 'lock unchanged');
const packages = JSON.parse(lock).packages;
for (const name of ['@playwright/test', 'playwright', 'playwright-core']) {
  need(packages[`node_modules/${name}`].version === '1.66.1', 'pinned browser tooling unchanged');
}
need(JSON.parse(packageJson).scripts['test:e2e'] === 'playwright test', 'E2E entry point unchanged');

// Literal known-answer oracle independently transcribed from documented
// timeout/default-success semantics and the accepted ten-minute policy.
const cases = [
  [false, 28, true, true, ['PREVIOUS_FAILURE']],
  [false, Infinity, false, false, ['PREVIOUS_FAILURE']],
  [true, 0, true, true, ['E2E_SUCCESS']],
  [true, 28, true, true, ['E2E_SUCCESS']],
  [true, 599, true, true, ['E2E_SUCCESS']],
  [true, 599, true, false, ['E2E_FAILURE']],
  [true, 599, false, true, ['INSTALL_FAILURE']],
  [true, 600, true, true, ['E2E_SUCCESS', 'INSTALL_TIMEOUT']],
  [true, 600, true, false, ['E2E_FAILURE', 'INSTALL_TIMEOUT']],
  [true, 600, false, true, ['INSTALL_FAILURE', 'INSTALL_TIMEOUT']],
  [true, 601, true, true, ['INSTALL_TIMEOUT']],
  [true, 1300, true, true, ['INSTALL_TIMEOUT']],
  [true, Infinity, true, true, ['INSTALL_TIMEOUT']],
];
const reached = new Set();
let fp = 0, fn = 0;
for (const [prior, duration, install, e2eOK, literal] of cases) {
  const actual = outcomes(seconds, prior, duration, install, e2eOK);
  fp += actual.filter(value => !literal.includes(value)).length;
  fn += literal.filter(value => !actual.includes(value)).length;
  need(JSON.stringify(actual) === JSON.stringify(literal), 'literal model oracle');
  for (const value of actual) reached.add(value);
}
need(reached.size === 5 && fp === 0 && fn === 0, 'nonvacuous outcomes');

const mutants = [
  [workflow.replace('        timeout-minutes: 10\n', ''), 'exact step timeout'],
  [workflow.replace('timeout-minutes: 10', 'timeout-minutes: 11'), 'exact step timeout'],
  [workflow.replace('timeout-minutes: 10', "timeout-minutes: '10'"), 'exact step timeout'],
  [workflow.replace(boundedStep, oldStep).replace('    runs-on: ubuntu-latest\n', '    timeout-minutes: 10\n    runs-on: ubuntu-latest\n'), 'exact step timeout'],
  [workflow.replace('chromium webkit', 'chromium'), 'exact install command'],
  [workflow.replace(boundedStep, boundedStep + boundedStep), 'exact install command'],
  [workflow.replace('        run: npx playwright', '        continue-on-error: true\n        run: npx playwright'), 'exact step timeout'],
  [workflow.replace(e2e, ''), 'E2E order/presence'],
  [workflow.replace(boundedStep + e2e, e2e + boundedStep), 'E2E order/presence'],
  [workflow.replace(e2e, '      - if: always()\n        run: npm run test:e2e\n'), 'E2E order/presence'],
  [workflow.replace('contents: read', 'contents: write'), 'unrelated workflow drift'],
  [workflow.replace('      - run: npm test\n', ''), 'unrelated workflow drift'],
  [workflow.replace('chromium webkit\n', 'chromium webkit || npx playwright install\n'), 'exact install command'],
];
let killed = 0;
for (const [text, reason] of mutants) {
  need(text !== workflow, 'nonvacuous mutation');
  try {
    verify(text);
  } catch (error) {
    need(error.message === reason, `negative control reason: ${error.message}`);
    killed++;
    continue;
  }
  throw new Error('mutant survived');
}
// Counterfactual timeout omission/weakening must produce a different outcome.
need(outcomes(Infinity, true, 1300, true, true)[0] === 'E2E_SUCCESS', 'no-deadline counterexample');
need(outcomes(660, true, 601, true, true)[0] === 'E2E_SUCCESS', 'longer-deadline counterexample');
need(killed === mutants.length, 'all mutation controls');

console.log(JSON.stringify({
  scope: 'OFFLINE_WORKFLOW_CONTRACT_AND_BOUNDED_MODEL', base_blob: gitBlob(baseline),
  deadline_seconds: seconds, pinned_playwright: '1.66.1', model_vectors: cases.length,
  reached: [...reached].sort(), FP: fp, FN: fn, workflow_mutants_killed: killed,
  model_counterexamples: 2, actual_browser_install: false, actual_runner: false
}));
