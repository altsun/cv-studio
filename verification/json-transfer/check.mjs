import assert from 'node:assert/strict';
import { BACKUP_FORMAT, commitBackupImport, createBackupJSON, emptyCV, parseBackupJSON } from '../../model.js';

const ids = ['a', 'b', 'c', 'd'];
const cv = { ...emptyCV(), name: 'Linh Nguyễn' };
const document = id => ({ id, label: 'CV ' + id, draft: cv, versions: [
  { label: 'v1', note: 'Bản cũ', date: '2026-01-01', cv },
] });
const sequences = [[]];
for (let i = 1, row = [[]]; i <= 3; i++) {
  row = row.flatMap(prefix => ids.map(id => [...prefix, id]));
  sequences.push(...row);
}

let exports = 0;
let imports = 0;
function checkTransition(commit, state, incoming, writeOK) {
  const before = structuredClone(state);
  const beforeImport = structuredClone(incoming);
  const oldIds = state.documents.map(doc => doc.id);
  const valid = incoming.length > 0 && incoming.every((doc, index) =>
    !oldIds.includes(doc.id) && !incoming.slice(0, index).some(other => other.id === doc.id));
  const writes = [];
  let saved = before;
  const result = commit(state, incoming, next => {
    writes.push(next);
    if (writeOK) saved = structuredClone(next);
    return writeOK;
  });
  assert.deepEqual(state, before);
  assert.deepEqual(incoming, beforeImport);
  assert.equal(writes.length, valid ? 1 : 0);
  if (valid && writeOK) {
    assert.deepEqual(result?.documents.slice(0, before.documents.length), before.documents);
    assert.deepEqual(result.documents.slice(before.documents.length), beforeImport);
    assert.equal(result.active, beforeImport[0].id);
    assert.deepEqual(saved, result);
  } else {
    assert.equal(result, null);
    assert.deepEqual(saved, before);
  }
}
for (const existing of sequences.filter(seq => seq.every((id, i) => seq.indexOf(id) === i))) {
  for (const active of existing.length ? existing : [null]) {
    const state = { documents: existing.map(document), active };
    for (const scope of ['active', 'all']) {
      const json = createBackupJSON(state, scope);
      const expected = scope === 'all' ? state.documents : state.documents.filter(doc => doc.id === active);
      if (!expected.length) assert.equal(json, null);
      else {
        assert.equal(JSON.parse(json).format, BACKUP_FORMAT);
        assert.deepEqual(parseBackupJSON(json), expected);
      }
      exports++;
    }
    for (const added of sequences) {
      for (const writeOK of [true, false]) {
        checkTransition(commitBackupImport, state, added.map(document), writeOK);
        imports++;
      }
    }
  }
}

const state = { documents: [document('a')], active: 'a' };
const added = [document('b')];
assert.throws(() => checkTransition((_, docs, write) => {
  const next = { documents: docs, active: 'b' };
  return write(next) ? next : null;
}, state, added, true), assert.AssertionError);
assert.throws(() => checkTransition((old, docs, write) => {
  const next = { documents: [...old.documents, ...docs], active: 'b' };
  write(next);
  return next;
}, state, added, false), assert.AssertionError);
console.log(`${exports} export states, ${imports} import transitions, two negative controls rejected.`);
