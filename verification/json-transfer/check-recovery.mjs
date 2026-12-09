import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BACKUP_FORMAT, createBackupJSON, emptyCV, parseBackupJSON } from '../../model.js';
import { planRecovery } from '../../tools/backup-recovery.mjs';
import { partCommitted } from '../../tests/recovery-observation.mjs';

const cv = i => ({
  ...emptyCV(), name: 'CV giả',
  summary: ['a', 'é'.repeat(9), '📄'.repeat(17)][i],
  sections: [{ title: 'Hidden field', hidden: true, entries: [] }],
  sourcePDF: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% synthetic ' + i).toString('base64'),
});
const document = (type, index) => ({
  id: 'same-id', label: 'same label', draft: cv(type),
  versions: [{ label: 'v1', note: 'note ' + index, date: '2026-01-01', cv: cv((type + 1) % 3) }],
});
const bytes = docs => new TextEncoder().encode(JSON.stringify({
  format: BACKUP_FORMAT, version: 1, documents: docs,
})).length;

// Independent exhaustive oracle: try every possible end of the first file.
function minFiles(docs, cap) {
  if (!docs.length) return 0;
  let best = Infinity;
  for (let end = 1; end <= docs.length; end++) {
    if (bytes(docs.slice(0, end)) <= cap) best = Math.min(best, 1 + minFiles(docs.slice(end), cap));
  }
  return best;
}

function check(candidate) {
  let cases = 0;
  for (let length = 1; length <= 4; length++) {
    for (let n = 0; n < 3 ** length; n++) {
      const docs = Array.from({ length }, (_, i) => document(Math.floor(n / 3 ** i) % 3, i));
      const original = createBackupJSON({ documents: docs }, 'all');
      for (const cap of new Set([bytes([]), bytes(docs) - 1, bytes(docs),
        ...docs.flatMap(doc => [bytes([doc]) - 1, bytes([doc])])])) {
        const plan = candidate(original, cap);
        const expected = docs.flatMap((doc, i) => bytes([doc]) <= cap ? [i + 1] : []);
        assert.deepEqual(plan.importable.flatMap(f => f.indices), expected, 'eligible order');
        assert.deepEqual(plan.oversized.flatMap(f => f.indices),
          docs.flatMap((_, i) => expected.includes(i + 1) ? [] : [i + 1]), 'oversized partition');
        assert.equal(plan.importable.length, minFiles(expected.map(i => docs[i - 1]), cap), 'minimal ordered split');
        for (const group of [plan.importable, plan.oversized]) {
          for (const file of group) {
            const json = file.serialize();
            assert.equal(JSON.parse(json).version, 1);
            const chunk = parseBackupJSON(json);
            assert.deepEqual(chunk, file.indices.map(i => docs[i - 1]), 'payload conservation');
            assert.equal(file.bytes, new TextEncoder().encode(json).length, 'exact byte count');
            if (group === plan.importable) assert(file.bytes <= cap);
            else {
              assert.equal(chunk.length, 1);
              assert(file.bytes > cap);
            }
          }
        }
        cases++;
      }
    }
  }
  return cases;
}

export function verifyRecovery() {
  const cases = check(planRecovery);
  const mutants = [
    // Simulate counting UTF-16 code units instead of UTF-8 bytes.
    (text, cap) => {
      const plan = planRecovery(text, cap);
      return { ...plan, importable: plan.importable.map(file => ({ ...file, bytes: file.serialize().length })) };
    },
    // Simulate silently losing an over-limit document.
    (text, cap) => ({ ...planRecovery(text, cap), oversized: [] }),
    // Simulate making a smaller file by stripping version history.
    (text, cap) => {
      const plan = planRecovery(text, cap);
      return { ...plan, importable: plan.importable.map(file => ({
        ...file, serialize: () => {
          const body = JSON.parse(file.serialize());
          body.documents.forEach(doc => { doc.versions = []; });
          return JSON.stringify(body);
        },
      })) };
    },
  ];
  for (const mutant of mutants) assert.throws(() => check(mutant), { name: 'AssertionError' });
  return { cases, negativeControls: mutants.length };
}

export function verifyPartObservation() {
  const check = observed => {
    let cases = 0;
    for (const priorCount of [1, 2, 3]) {
      for (const partSize of [1, 2, 3]) {
        for (const phase of ['pending', 'failed', 'committed']) {
          for (const successText of [false, true]) {
            const expectedCount = priorCount + partSize;
            const actual = observed(
              phase === 'committed' ? expectedCount : priorCount, expectedCount, successText,
            );
            assert.equal(actual, phase === 'committed');
            cases++;
          }
        }
      }
    }
    return cases;
  };
  assert.throws(() => check((_count, _expected, successText) => successText), { name: 'AssertionError' });
  return check(partCommitted);
}

export function verifyRecoveryPreviewGuard() {
  const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
  const branch = 'fix/offline-cv-backup-recovery';
  const check = candidate => {
    const branches = candidate.git?.deploymentEnabled;
    assert.equal(branches?.[branch], false);
    assert(branches.main === undefined || branches.main === true);
    assert(branches['*'] === undefined || branches['*'] === true);
  };
  check(config);
  const deploy = structuredClone(config);
  delete deploy.git.deploymentEnabled[branch];
  assert.throws(() => check(deploy), { name: 'AssertionError' });
  for (const key of ['main', '*']) {
    const disabled = structuredClone(config);
    disabled.git.deploymentEnabled[key] = false;
    assert.throws(() => check(disabled), { name: 'AssertionError' });
  }
  const unrelated = structuredClone(config);
  unrelated.buildCommand = 'npm run other-build';
  unrelated.git.deploymentEnabled['unrelated-preview-branch'] = false;
  check(unrelated);

}
