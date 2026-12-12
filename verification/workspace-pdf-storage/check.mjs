import assert from 'node:assert/strict';
import { createBackupJSON, parseBackupJSON, writeWorkspaceSnapshot } from '../../model.js';
import { parseWorkspace, serializeWorkspace } from '../../workspace-storage.js';

const prefix = 'data:application/pdf;base64,';
const sources = [undefined, prefix + 'QUFBQUFB', prefix + 'QkJCQkJC'];
const cv = (label, sourcePDF) => ({
  name: label, role: '', contacts: '', summary: '', sections: [],
  ...(sourcePDF ? { sourcePDF, pdfLayout: true } : {}),
});
const doc = (id, sequence) => ({
  id, label: id, draft: cv(id, sources[sequence[0]]),
  versions: sequence.slice(1).map((index, i) => ({
    label: 'v' + i, date: '2026-01-01', note: 'Note ' + i, cv: cv(id + ' v' + i, sources[index]),
  })),
});
const all = length => Array.from({ length: 3 ** length }, (_, x) =>
  Array.from({ length }, (_, i) => Math.floor(x / 3 ** i) % 3));
let states = 0;
for (let n = 1; n <= 4; n++) for (const sequence of all(n)) for (const other of [[], [0], [1, 1], [2, 1]]) {
  const documents = [doc('a', sequence), ...(other.length ? [doc('b', other)] : [])];
  const state = { documents, active: 'a' };
  const stored = serializeWorkspace(state);
  assert.deepEqual(parseWorkspace(stored), state);
  assert.equal(serializeWorkspace(parseWorkspace(stored)), stored);
  assert.deepEqual(parseWorkspace(JSON.stringify(state)), state, 'plain legacy workspace round trips');
  const physical = JSON.parse(stored);
  for (const [i, ids] of [sequence, other].entries()) if (ids.length) {
    const serialized = JSON.stringify(physical.documents[i]);
    for (const j of [1, 2]) {
      assert.equal(serialized.split(sources[j]).length - 1, ids.includes(j) ? 1 : 0,
        'one stored blob per distinct original within each document');
    }
  }
  const exported = createBackupJSON(parseWorkspace(stored), 'all');
  assert(!exported.includes('__cvStudioLocalPDF'));
  const exportedDocs = parseBackupJSON(exported);
  assert.deepEqual(exportedDocs, documents, 'v1 backup is standalone and complete');

  APIwrite(stored);
  states++;
}

// The codec does not split the existing atomic compare/write or change its
// authority. Space failure leaves the original bytes untouched.
function APIwrite(next) {
  let cell = 'previous';
  let fail = false;
  const storage = {
    getItem: () => cell,
    setItem: (_key, value) => {
      if (fail) throw new DOMException('quota', 'QuotaExceededError');
      cell = value;
    },
  };
  assert.equal(writeWorkspaceSnapshot(storage, 'store', 'stale', next), 'conflict');
  assert.equal(cell, 'previous');
  fail = true;
  assert.notEqual(writeWorkspaceSnapshot(storage, 'store', 'previous', next), 'saved');
  assert.equal(cell, 'previous');
  fail = false;
  assert.equal(writeWorkspaceSnapshot(storage, 'store', 'previous', next), 'saved');
  assert.equal(cell, next);
}

const fixture = { active: 'a', documents: [doc('a', [1, 1])] };
for (const corrupt of [
  doc => { doc.draft.__cvStudioLocalPDFIndex = -1; },
  doc => { doc.draft.__cvStudioLocalPDFIndex = 5; },
  doc => { doc.draft.__cvStudioLocalPDFIndex = '0'; },
  doc => { delete doc.__cvStudioLocalPDFs; },
  doc => { doc.__cvStudioLocalPDFs[0] = 'wrong'; },
  doc => { doc.draft.sourcePDF = sources[2]; },
]) {
  const candidate = JSON.parse(serializeWorkspace(fixture));
  corrupt(candidate.documents[0]);
  assert.throws(() => parseWorkspace(JSON.stringify(candidate)), TypeError);
}
console.log(`${states} storage states verified, six corrupt reference controls rejected`);

const { LEGACY_WORKSPACE_KEY, WORKSPACE_KEY, readWorkspaceSnapshot, writeIsolatedWorkspace,
  normalizeLegacyBulletParents } = await import('../../workspace-storage.js');
let transitions = 0;
let invalidMigration = 0;
for (const legacyAtRead of [null, 'A']) for (const modernAtRead of [null, 'B']) {
  for (const legacyAtWrite of [null, 'A', 'old build update']) for (const modernAtWrite of [null, 'B', 'new tab won']) {
    for (const full of [false, true]) {
      const cells = new Map([[LEGACY_WORKSPACE_KEY, legacyAtRead], [WORKSPACE_KEY, modernAtRead]]);
      const writes = [];
      const storage = {
        getItem: key => cells.get(key),
        setItem: (key, value) => {
          if (full) throw new DOMException('full', 'QuotaExceededError');
          writes.push(key);
          cells.set(key, value);
        },
      };
      const expected = readWorkspaceSnapshot(storage);
      assert.deepEqual(expected, { current: modernAtRead, legacy: modernAtRead === null ? legacyAtRead : null });
      cells.set(LEGACY_WORKSPACE_KEY, legacyAtWrite);
      cells.set(WORKSPACE_KEY, modernAtWrite);
      const conflict = modernAtRead !== modernAtWrite
        || (modernAtRead === null && legacyAtRead !== legacyAtWrite);
      const result = writeIsolatedWorkspace(storage, expected, 'next state');
      assert.equal(result, conflict ? 'conflict' : full ? 'unavailable' : 'saved');
      assert.deepEqual(writes, conflict || full ? [] : [WORKSPACE_KEY]);
      assert.equal(cells.get(LEGACY_WORKSPACE_KEY), legacyAtWrite);
      assert.equal(cells.get(WORKSPACE_KEY), conflict || full ? modernAtWrite : 'next state');
      transitions++;
    }
  }
}
const start = { documents: [
  { draft: { sections: [{ entries: [
    { body: 'edited parent\n- Child', bulletParents: [[1, 0]] },
    { body: '- Parent\n- Child', bulletParents: [[1, 0]] },
  ] }] }, versions: [] },
  { draft: { name: 'Unrelated', sections: [] }, versions: [] },
] };
const normalized = normalizeLegacyBulletParents(structuredClone(start));
assert.deepEqual(normalized.documents[1], start.documents[1]);
const entries = normalized.documents[0].draft.sections[0].entries;
assert.equal(entries[0].body, start.documents[0].draft.sections[0].entries[0].body);
assert(!Object.hasOwn(entries[0], 'bulletParents'));
assert.deepEqual(entries[1].bulletParents, [[1, 0]]);
// Positive controls for detecting accidental old-key writes, ignoring stale
// legacy data during first copy, and losing the untouched body on repair.
for (const check of [
  () => assert.equal(LEGACY_WORKSPACE_KEY, WORKSPACE_KEY),
  () => assert.equal(writeIsolatedWorkspace({ getItem: key => key === WORKSPACE_KEY ? null : 'later',
    setItem() {} }, { current: null, legacy: 'earlier' }, 'candidate'), 'saved'),
  () => assert.equal(entries[0].body, '- Child'),
]) {
  assert.throws(check, assert.AssertionError);
  invalidMigration++;
}
console.log(`${transitions} namespace/migration transitions checked; ${invalidMigration} invalid controls rejected`);

const { createWorkspaceExport, commitBackupImport, commitImportedVersion } = await import('../../model.js');
function verifyExports(exporter) {
  let n = 0;
  for (const unreadable of [true, false]) for (const raw of [null, '', 'broken{☀', 'sentinel raw data']) {
    for (const active of ['a', 'b', null, 'missing']) for (const size of [0, 1, 2]) {
      const documents = [doc('a', [1, 1]), doc('b', [2])].slice(0, size);
      const state = { documents, active };
      const before = structuredClone(state);
      assert.deepEqual(exporter(state, 'raw', unreadable, raw),
        unreadable && raw !== null ? { json: raw } : null);
      for (const scope of ['all', 'active']) {
        const expected = scope === 'all' ? documents : documents.filter(d => d.id === active);
        const result = exporter(state, scope, unreadable, raw);
        if (expected.length) {
          assert.deepEqual(parseBackupJSON(result.json), expected);
          assert(!result.json.includes('__cvStudioLocalPDF'));
        } else assert.equal(result, null);
      }
      assert.deepEqual(state, before);
      n++;
    }
  }
  return n;
}

function verifyPDFTransaction(commitVersion, commitResume) {
  let n = 0;
  for (const selected of ['a', 'b']) for (const targetId of ['a', 'b', 'detached']) {
    for (const writeOutcome of ['saved', 'conflict', 'unavailable', 'unreadable']) {
      const state = { documents: [doc('a', [1]), doc('b', [0])], active: selected };
      const target = state.documents.find(d => d.id === targetId) ?? doc('detached', [0]);
      const original = cv('Synthetic PDF', sources[2]);
      const before = structuredClone(state);
      let snapshot = structuredClone(state);
      let writes = 0;
      const result = commitVersion(state, target, 'pdf', 'Fixture', original, candidate => {
        assert.deepEqual(state, before, 'no in-memory change until durable write');
        writes++;
        if (writeOutcome === 'saved') snapshot = parseWorkspace(serializeWorkspace(candidate));
        return writeOutcome;
      });
      if (selected !== targetId) {
        assert.equal(result, 'cancelled');
        assert.equal(writes, 0);
      } else {
        assert.equal(result, writeOutcome);
        assert.equal(writes, 1);
      }
      if (result === 'saved') {
        assert.deepEqual(target.versions[0].cv, original);
        assert.deepEqual(snapshot, state);
        assert.deepEqual(state.documents.find(d => d.id !== targetId), before.documents.find(d => d.id !== targetId));
      } else assert.deepEqual(state, before);
      const newResume = doc('separate', [2]);
      const preCreate = structuredClone(state);
      const next = commitResume(state, [newResume], candidate => {
        assert.deepEqual(state, preCreate);
        assert.deepEqual(candidate, { documents: [...preCreate.documents, newResume], active: newResume.id });
        return writeOutcome === 'saved';
      });
      assert.deepEqual(next, writeOutcome === 'saved' ? { documents: [...preCreate.documents, newResume], active: newResume.id } : null);
      assert.deepEqual(state, preCreate);
      n++;
    }
  }
  return n;
}
const exportCases = verifyExports(createWorkspaceExport);
const pdfCases = verifyPDFTransaction(commitImportedVersion, commitBackupImport);
assert.throws(() => verifyExports((state, scope, unreadable, raw) =>
  unreadable && scope !== 'raw' ? { json: raw } : createWorkspaceExport(state, scope, unreadable, raw)), Error);
assert.throws(() => verifyPDFTransaction((state, target, label, note, cv, write) =>
  commitImportedVersion(state, target, label, note, cv, next => { write(next); return 'saved'; }), commitBackupImport), Error);
assert.throws(() => verifyPDFTransaction(commitImportedVersion,
  (state, docs, write) => commitBackupImport(state, docs, next => { write(next); return true; })), Error);
console.log(`${exportCases} export states and ${pdfCases} PDF transaction states verified; three negative controls rejected`);

const { planRecovery } = await import('../../tools/backup-recovery.mjs');
const bodyEdits = [body => body, body => '- Inserted heading\n' + body,
  body => body.replace('Child', 'New child'), body => body + '\n- Tail',
  body => body.split('\n').reverse().join('\n')];
function verifyOldEditorRoundTrip(parser) {
  let n = 0;
  for (const base of ['- First\n- Child\n- Tail', '- Same\n- Child\n- Same']) {
    for (const edit of bodyEdits) for (const modifyDraft of [true, false]) {
      for (const throughSplitter of [true, false]) {
        const document = doc('a', [1, 1]);
        const section = { title: 'Projects', hidden: false, entries: [
          { title: '', date: '', organization: '', location: '', body: base, bulletParents: [[1, 0]] },
        ] };
        document.draft.sections.push(structuredClone(section));
        document.versions[0].cv.sections.push(structuredClone(section));
        const state = { documents: [document], active: 'a' };
        const original = createBackupJSON(state, 'all');
        const originalWithBasis = throughSplitter
          ? planRecovery(original).importable[0].serialize() : original;
        const legacy = JSON.parse(originalWithBasis);
        const draft = legacy.documents[0].draft.sections[0].entries[0];
        const version = legacy.documents[0].versions[0].cv.sections[0].entries[0];
        const changed = modifyDraft ? draft : version;
        const changedBody = edit(base);
        changed.body = changedBody;
        // The old editor changes only the body and leaves adjacent metadata untouched.
        const parsed = parser(JSON.stringify(legacy))[0];
        const parsedDraft = parsed.draft.sections[0].entries[0];
        const parsedVersion = parsed.versions[0].cv.sections[0].entries[0];
        const edited = modifyDraft ? parsedDraft : parsedVersion;
        const untouched = modifyDraft ? parsedVersion : parsedDraft;
        assert.equal(edited.body, changedBody);
        assert.deepEqual(edited.bulletParents, changedBody === base ? [[1, 0]] : undefined);
        assert.deepEqual(untouched.bulletParents, [[1, 0]]);
        assert(!Object.hasOwn(edited, 'bulletParentsBody'));
        assert(!Object.hasOwn(untouched, 'bulletParentsBody'));
        assert.equal(parsed.versions[0].cv.sourcePDF, sources[1]);
        n++;
      }
    }
  }
  return n;
}
const roundTrips = verifyOldEditorRoundTrip(parseBackupJSON);
const uncheckedParser = json => {
  const raw = JSON.parse(json);
  for (const doc of raw.documents) for (const cv of [doc.draft, ...doc.versions.map(v => v.cv)]) {
    for (const section of cv.sections) for (const entry of section.entries) {
      if (Object.hasOwn(entry, 'bulletParentsBody')) entry.bulletParentsBody = entry.body;
    }
  }
  return parseBackupJSON(JSON.stringify(raw));
};
assert.throws(() => verifyOldEditorRoundTrip(uncheckedParser), assert.AssertionError);
console.log(`${roundTrips} external backup/edit/split round trips; unbound-index control rejected`);

function verifyArchivalLayout(splitter) {
  let cases = 0;
  for (const witness of ['matching', 'absent', 'stale']) {
    for (const path of ['importable', 'oversized']) for (const snapshot of ['draft', 'version']) {
      const document = doc('a', [1, 1]);
      const target = snapshot === 'draft' ? document.draft : document.versions[0].cv;
      const entry = { title: '', date: '', organization: '', location: '',
        body: '- New title\n- Parent\n- Child', bulletParents: [[1, 0]] };
      if (witness !== 'absent') entry.bulletParentsBody =
        witness === 'matching' ? entry.body : '- Parent\n- Child';
      target.sections.push({ title: 'Projects', hidden: false, entries: [entry] });
      const raw = JSON.stringify({ format: 'cv-studio-v1', version: 1, documents: [document] });
      const plan = splitter(raw, path === 'oversized' ? 72 : undefined);
      const archived = plan[path][0].serialize();
      assert.deepEqual(JSON.parse(archived).documents, [document], 'archive partitions without normalization');
      const importedDoc = parseBackupJSON(archived)[0];
      const imported = snapshot === 'draft' ? importedDoc.draft : importedDoc.versions[0].cv;
      assert.equal(imported.sections[0].entries[0].body, entry.body);
      assert.deepEqual(imported.sections[0].entries[0].bulletParents,
        witness === 'matching' ? [[1, 0]] : undefined, 'the editor keeps only verified nesting');
      cases++;
    }
  }
  return cases;
}
const archivalCases = verifyArchivalLayout(planRecovery);
assert.throws(() => verifyArchivalLayout((json, cap) =>
  planRecovery(JSON.stringify({ format: 'cv-studio-v1', version: 1, documents: parseBackupJSON(json) }), cap)),
assert.AssertionError);
console.log(`${archivalCases} archival partition/import cases; premature-normalization control rejected`);
