import assert from 'node:assert/strict';
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { BACKUP_FORMAT, BACKUP_MAX_BYTES, canImportFileSize, commitBackupImport, createBackupJSON, emptyCV, parseBackupJSON, planBackupDownload, workspaceWritePresentation, writeWorkspaceSnapshot } from '../../model.js';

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

const sizes = [0, 1, BACKUP_MAX_BYTES - 1, BACKUP_MAX_BYTES, BACKUP_MAX_BYTES + 1, 2 * BACKUP_MAX_BYTES];
function checkSizePolicy(download, accept, scope, bytes) {
  const allowed = bytes <= 25165824;
  assert.equal(accept(bytes), allowed);
  const plan = download(scope, bytes);
  assert.ok(plan, 'Every size retains a download path');
  assert.equal(plan.recoveryOnly, !allowed);
  const names = {
    active: ['cv-studio-cv.json', 'cv-studio-cv-recovery.json'],
    all: ['cv-studio-backup.json', 'cv-studio-backup-recovery.json'],
  };
  assert.equal(plan.filename, names[scope][Number(!allowed)]);
}
for (const scope of ['active', 'all']) {
  for (const bytes of sizes) checkSizePolicy(planBackupDownload, canImportFileSize, scope, bytes);
}
assert.throws(() => checkSizePolicy((scope, bytes) =>
  canImportFileSize(bytes) ? planBackupDownload(scope, bytes) : null,
canImportFileSize, 'all', BACKUP_MAX_BYTES + 1), assert.AssertionError);
assert.throws(() => checkSizePolicy(planBackupDownload, () => true,
  'active', BACKUP_MAX_BYTES + 1), assert.AssertionError);
console.log(`${2 * sizes.length} download policies, two size-policy negative controls rejected.`);

// Enumerate both tabs' reload/save orders, with each save representing an
// autosave, a JSON import, or a deletion of a whole-workspace snapshot.
function interleave(a, b) {
  if (!a.length || !b.length) return [[...a, ...b]];
  return [...interleave(a.slice(1), b).map(rest => [a[0], ...rest]),
    ...interleave(a, b.slice(1)).map(rest => [b[0], ...rest])];
}
const steps = tab => ['load', 'first', 'second', 'reload', 'third'].map(action => ({ tab, action }));
function checkWrites(write, schedule, fails) {
  const seen = [undefined, undefined];
  let value = null;
  let changes = 0;
  let fail;
  const storage = {
    getItem: () => value,
    setItem(_, next) {
      if (fail) throw new Error('Fixture write failure');
      value = next;
      changes++;
    },
  };
  for (const [index, { tab, action }] of schedule.entries()) {
    if (action === 'load' || action === 'reload') {
      seen[tab] = value;
      continue;
    }
    fail = fails === index;
    const previous = value;
    const oldWrites = changes;
    const expected = seen[tab];
    const next = JSON.stringify({ tab, action });
    const result = write(storage, BACKUP_FORMAT, expected, next);
    if (expected !== previous || fail) {
      assert.equal(result, expected !== previous ? 'conflict' : 'unavailable');
      assert.equal(value, previous);
      assert.equal(changes, oldWrites);
    } else {
      assert.equal(result, 'saved');
      assert.equal(value, next);
      assert.equal(changes, oldWrites + 1);
      seen[tab] = next;
    }
  }
}

let workspaceTraces = 0;
for (const schedule of interleave(steps(0), steps(1))) {
  for (let failure = -1; failure < schedule.length; failure++) {
    checkWrites(writeWorkspaceSnapshot, schedule, failure);
    workspaceTraces++;
  }
}
const stale = [
  { tab: 0, action: 'load' }, { tab: 1, action: 'load' },
  { tab: 0, action: 'first' }, { tab: 1, action: 'first' },
];
assert.throws(() => checkWrites((storage, key, _expected, next) => {
  storage.setItem(key, next);
  return 'saved';
}, stale, -1), assert.AssertionError);
assert.throws(() => checkWrites((storage, key, expected, next) =>
  writeWorkspaceSnapshot({ ...storage, getItem: () => expected }, key, expected, next),
stale, -1), assert.AssertionError);
console.log(`${workspaceTraces} serialized two-tab traces, two stale-write negative controls rejected.`);

function checkPending(presentation, pending, unsaved) {
  const result = presentation(pending, unsaved);
  assert.equal(result.warnBeforeUnload, unsaved || Boolean(pending[0]));
  assert.deepEqual(result.kinds, pending.filter((kind, index) => pending.indexOf(kind) === index));
}
const pendingKinds = ['save', 'import', 'delete'];
let pendingCases = 0;
for (let count = 0, queueStates = [[]]; count <= 5; count++) {
  for (const queue of queueStates) {
    for (const unsaved of [true, false]) {
      checkPending(workspaceWritePresentation, queue, unsaved);
      pendingCases++;
    }
  }
  queueStates = queueStates.flatMap(queue => pendingKinds.map(kind => [...queue, kind]));
}
assert.throws(() => checkPending((queue, dirty) =>
  workspaceWritePresentation(queue.filter(kind => kind === 'save'), dirty),
['import', 'delete'], false), assert.AssertionError);
assert.throws(() => checkPending((queue, dirty) => ({
  ...workspaceWritePresentation(queue, dirty), warnBeforeUnload: queue.length > 0,
}), [], true), assert.AssertionError);
console.log(`${pendingCases} pending-write states, two guard/visibility negative controls rejected.`);

// Run the app's actual handlers against controlled storage/DOM boundaries.
// The scheduler below enumerates every release order within each finite case.
const appSource = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
function sourceBetween(start, end) {
  const a = appSource.indexOf(start);
  const b = appSource.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, 'handler boundaries changed; update the verifier');
  return appSource.slice(a, b);
}
const persistSource = sourceBetween('let autosaveRequest =', 'function status(');
const versionSource = sourceBetween('function versionForm(', 'function showVersions(');
const deleteSource = sourceBetween("$('delete').onclick =", "$('history').onclick");
function mockNode() {
  return { children: [], value: '', textContent: '', hidden: false, attributes: new Set(),
    setAttribute() {}, append(...children) { this.children.push(...children); },
    toggleAttribute(key, on) { if (on) this.attributes.add(key); else this.attributes.delete(key); },
    addEventListener(event, handler) { this[event] = handler; }, focus() {},
    close() { this.closed = true; } };
}
function harness(targetState, unchanged, confirmed) {
  const target = { id: 'target', draft: {}, versions: [] };
  const other = { id: 'other', draft: {}, versions: [] };
  const current = targetState === 'same' ? target : targetState === 'replaced' ? structuredClone(target) : null;
  const elements = new Map();
  const queue = [];
  const observed = { status: 'old success', saves: 0, writes: 0, confirmations: 0 };
  const state = { documents: current ? [other, current] : [other], active: other.id };
  const context = createContext({
    state, $: id => {
      if (!elements.has(id)) elements.set(id, mockNode());
      return elements.get(id);
    },
    node: mockNode, translate: value => value, suggestVersion: () => 'v1',
    confirm: () => confirmed, window: { confirm() { observed.confirmations++; return confirmed; } },
    matchesLatestVersion: () => unchanged, saveVersion(doc) { observed.saves++; doc.versions.push('v2'); },
    status: value => { observed.status = value; },
    showSaveStatus: value => { observed.status = value; },
    writeLocked: () => { observed.writes++; return 'saved'; },
    checkpoint() {}, render() {}, active: () => target,
    withWorkspaceLock: (_, action) => new Promise(resolve => queue.push(() => resolve(action()))),
  });
  return { target, current, context, observed, queue, elements };
}
function checkVersion(source, targetState, unchanged, confirmed) {
  const h = harness(targetState, unchanged, confirmed);
  const form = runInContext(source + '\nversionForm', h.context)('Save', () => {}, h.target);
  const number = form.children[0].children[0];
  const note = form.children[1].children[0];
  number.value = 'v2'; note.value = 'keep this note';
  form.submit({ preventDefault() {} });
  if (targetState !== 'same') {
    assert.equal(h.observed.confirmations, 0);
    assert.equal(h.observed.saves, 0);
    assert.equal(h.elements.get('dialog')?.closed, undefined);
    assert.notEqual(form.children[2].textContent, '');
    assert.deepEqual([number.value, note.value], ['v2', 'keep this note']);
  } else {
    assert.equal(h.observed.saves, Number(!unchanged || confirmed));
    assert.equal(h.elements.get('dialog')?.closed, true);
  }
}
async function checkHandlers(persist, remove, mode, releaseFirst) {
  const h = harness(mode, false, true);
  const save = runInContext(persist + '\npersist', h.context);
  const del = runInContext(remove + "\n$('delete').onclick", h.context);
  const removing = del();
  const saving = save();
  assert.equal(h.observed.status, '', 'a pending save must invalidate old success');
  const completions = [removing, saving];
  h.queue[releaseFirst]();
  await completions[releaseFirst];
  h.queue[1 - releaseFirst]();
  await completions[1 - releaseFirst];
  const notice = h.elements.get('workspace-delete-notice');
  assert.equal(notice.hidden, mode === 'same');
  assert.equal(h.observed.writes, mode === 'same' ? 2 : 1);
  assert.equal(h.context.state.documents.includes(h.current), mode === 'replaced');
}
const targetStates = ['same', 'removed', 'replaced'];
for (const mode of targetStates) {
  for (const unchanged of [false, true]) {
    for (const confirm of [false, true]) checkVersion(versionSource, mode, unchanged, confirm);
  }
  for (const first of [0, 1]) await checkHandlers(persistSource, deleteSource, mode, first);
}
assert.throws(() => checkVersion(versionSource.replace('!state.documents.includes(target)', 'false'),
  'removed', false, true), assert.AssertionError);
await assert.rejects(checkHandlers(persistSource.replace("status('');", ''), deleteSource, 'replaced', 0),
  assert.AssertionError);
await assert.rejects(checkHandlers(persistSource, deleteSource.replace('notice.hidden = false;', ''),
  'replaced', 1), assert.AssertionError);
console.log('18 bounded handler cases, three stale-save/orphan-form/silent-delete controls rejected.');


const restoreSource = sourceBetween('function showVersions(', 'async function loadPDF(');
const feedbackSource = sourceBetween('function showDialogError(', 'function showDialog(title');

async function checkChangedDelete(remove, change) {
  const h = harness('same', false, true);
  const del = runInContext(remove + "\n$('delete').onclick", h.context);
  const pending = del();
  change?.(h.target);
  h.queue[0]();
  await pending;
  assert.equal(h.context.state.documents.includes(h.target), Boolean(change));
  assert.equal(h.elements.get('workspace-delete-notice').hidden, !change);
  assert.equal(h.observed.writes, Number(!change));
}
const edits = [null, d => { d.label += ' edited'; }, d => { d.draft.name = 'edited'; },
  d => { d.versions.push('edited'); }];
for (const change of edits) await checkChangedDelete(deleteSource, change);
await assert.rejects(checkChangedDelete(deleteSource.replace(' || JSON.stringify(doc) !== confirmedDocument', ''),
  edits[3]), assert.AssertionError);

function checkRestore(source, disposition, method, cleanDraft) {
  const h = harness('same', false, true);
  const archived = { label: 'v1', note: '', date: '2026-01-01', cv: { name: 'archived' } };
  h.target.draft = cleanDraft ? structuredClone(archived.cv) : { name: 'live draft' };
  h.target.versions = [archived];
  const other = h.context.state.documents[0];
  let current = h.target;
  let content;
  let feedback = false;
  let refreshes = 0;
  Object.assign(h.context, {
    language: () => 'en', active: () => current, structuredClone,
    button: (label, click) => ({ label, click }),
    showDialog: (_, ...nodes) => { content = nodes; },
    showDialogError: () => { feedback = true; },
    refresh: () => { refreshes++; },
  });
  runInContext(versionSource + '\n' + source + '\nshowVersions()', h.context);
  const restore = content[0].children.at(-1).children.find(item => item.label === 'Khôi phục');
  if (disposition !== 'unchanged') current = other;
  if (disposition === 'removed') h.context.state.documents = [other];
  if (disposition === 'replaced') h.context.state.documents = [other, structuredClone(h.target)];
  const before = JSON.stringify(h.target);
  restore.click();
  if (!cleanDraft) {
    const form = content[0];
    if (method === 'save') {
      form.children[0].children[0].value = 'v2';
      form.submit({ preventDefault() {} });
    } else content[1].click();
  }
  const live = disposition === 'unchanged' || disposition === 'switched';
  const saveOld = method === 'save' && !cleanDraft;
  assert.equal(other.versions.length, 0, 'never save to another active CV');
  assert.equal(h.target.versions.length, live && saveOld ? 2 : 1);
  assert.equal(refreshes, Number(live));
  assert.equal(h.elements.get('dialog')?.closed, live ? true : undefined);
  if (live) assert.equal(h.target.draft.name, 'archived');
  else {
    assert.equal(JSON.stringify(h.target), before);
    if (!saveOld) assert.equal(feedback, true);
  }
}
for (const disposition of ['unchanged', 'switched', 'removed', 'replaced']) {
  for (const method of ['save', 'direct']) {
    for (const clean of [true, false]) checkRestore(restoreSource, disposition, method, clean);
  }
}
assert.throws(() => checkRestore(restoreSource.replace("'Lưu bản nháp rồi khôi phục', restore, doc",
  "'Lưu bản nháp rồi khôi phục', restore"), 'switched', 'save', false), assert.AssertionError);
assert.throws(() => checkRestore(restoreSource.replace('!state.documents.includes(doc)', 'false'),
  'removed', 'direct', false), assert.AssertionError);

function checkFeedback(source, open, existing) {
  const body = mockNode();
  const field = { value: 'in-progress form input' };
  body.append(field);
  const modal = { open };
  const error = existing ? mockNode() : null;
  if (error) body.append(error);
  let opened = 0;
  let statusText;
  const ctx = createContext({
    $: id => ({ dialog: modal, 'dialog-body': body, 'dialog-feedback': error })[id],
    translate: s => s, node: mockNode,
    status: s => { statusText = s; },
    showDialog: () => { opened++; body.children.length = 0; },
  });
  runInContext(source + "\nreportImportFailure('import failed')", ctx);
  assert.equal(statusText, 'import failed');
  assert.equal(opened, Number(!open));
  if (open) {
    assert.equal(body.children[0], field);
    assert.equal(field.value, 'in-progress form input');
    assert.equal(body.children.length, 2);
    assert.equal(body.children[1].textContent, 'import failed');
  }
}
for (const open of [true, false]) for (const existing of [true, false]) checkFeedback(feedbackSource, open, existing);
assert.throws(() => checkFeedback(feedbackSource.replace("if ($('dialog').open)", "if (false)"),
  true, false), assert.AssertionError);
console.log('24 additional bounded delete/history/feedback cases; four mutation controls rejected.');

const pickerSource = sourceBetween("$('add-section').onclick =", 'function downloadBackup(');
const activitySource = sourceBetween('function showWorkspaceActivity()', 'async function withWorkspaceLock(');
function checkPicker(source, disposition, choice) {
  const h = harness('same', false, true);
  const other = h.context.state.documents[0];
  other.draft.sections = [];
  h.target.draft.sections = [];
  let current = h.target;
  let choices;
  let refused = false;
  let refreshed = false;
  Object.assign(h.context, {
    active: () => current,
    button: (_, click) => click,
    showDialog: (_, node) => { choices = node.children; },
    showDialogError: () => { refused = true; },
    emptyEntry: () => ({}),
    refreshEdit: () => { refreshed = true; },
  });
  h.elements.set('fields', { lastElementChild: { querySelector: () => mockNode() } });
  runInContext(source + "\n$('add-section').onclick()", h.context);
  if (disposition === 'switched') current = other;
  if (disposition === 'removed' || disposition === 'empty' || disposition === 'replaced') {
    h.context.state.documents = [other];
    current = disposition === 'empty' ? null : other;
    if (disposition === 'replaced') {
      current = structuredClone(h.target);
      h.context.state.documents.push(current);
    }
  }
  choices[choice]();
  const permitted = disposition === 'same';
  assert.equal(refused, !permitted);
  assert.equal(refreshed, permitted);
  assert.equal(h.target.draft.sections.length, Number(permitted));
  assert.equal(other.draft.sections.length, 0);
  if (disposition === 'replaced') assert.equal(current.draft.sections.length, 0);
}
for (const disposition of ['same', 'switched', 'removed', 'empty', 'replaced']) {
  for (let choice = 0; choice < 7; choice++) checkPicker(pickerSource, disposition, choice);
}
assert.throws(() => checkPicker(pickerSource.replace('active() !== target', 'false')
  .replace('const sections = target.draft.sections;', 'const sections = active().draft.sections;'),
'switched', 0), assert.AssertionError);

function checkFormGuard(source, open, editedNumber, editedNote, pending, workspaceUnsaved) {
  const h = harness('same', false, true);
  const form = runInContext(versionSource + '\nversionForm', h.context)('Save', () => {}, h.target);
  const number = form.children[0].children[0];
  const note = form.children[1].children[0];
  let warning = false;
  const dialog = h.context.$('dialog');
  dialog.open = true;
  dialog.querySelector = () => form.attributes.has('data-version-dirty') ? form : null;
  Object.assign(h.context, {
    pendingWorkspaceWrites: new Map(pending ? [[1, 'delete']] : []),
    workspaceUnsaved, workspaceWritePresentation, workspacePendingLabels: { delete: 'deleting' },
    warnBeforeUnload() {},
    addEventListener(event) { assert.equal(event, 'beforeunload'); warning = true; },
    removeEventListener(event) { assert.equal(event, 'beforeunload'); warning = false; },
  });
  runInContext(source, h.context);
  number.value = editedNumber ? 'v2' : 'v1';
  note.value = editedNote ? 'Unsaved note' : '';
  form.input();
  // Simulate the queue draining and deletion leaving no dirty workspace.
  dialog.open = open;
  h.context.state.documents = [];
  runInContext('showWorkspaceActivity()', h.context);
  assert.equal(warning, workspaceUnsaved || pending || (open && (editedNumber || editedNote)));
  number.value = 'v1';
  note.value = '';
  form.input();
  assert.equal(warning, workspaceUnsaved || pending);
}
for (let mask = 0; mask < 32; mask++) {
  checkFormGuard(activitySource, ...Array.from({ length: 5 }, (_, i) => Boolean(mask & (1 << i))));
}
assert.throws(() => checkFormGuard(activitySource.replace('workspaceUnsaved || versionInputUnsaved', 'workspaceUnsaved'),
  true, false, true, false, false), assert.AssertionError);
assert.throws(() => checkFormGuard(activitySource.replace('dialog.open && ', ''),
  false, true, false, false, false), assert.AssertionError);
console.log('35 picker and 32 form-guard states, three mutation controls rejected.');

async function checkPDFFieldLock(source, result) {
  const h = harness('same', false, true);
  const dialog = h.context.$('dialog');
  dialog.open = true;
  const original = ['v2', 'note kept'];
  let committed = false;
  Object.assign(h.context, {
    pdfImportFailure: outcome => outcome,
    commitImportedVersion(_state, target, name, note) {
      assert.equal(target, h.target);
      assert.deepEqual([name, note], original);
      committed = result === 'saved';
      return result;
    },
  });
  const form = runInContext(source + '\nversionForm', h.context)(
    'Save PDF', () => {}, h.target, {}, true);
  form.isConnected = true;
  const fields = [form.children[0].children[0], form.children[1].children[0]];
  fields.forEach((field, i) => { field.value = original[i]; });
  const pending = form.submit({ preventDefault() {} });
  assert(fields.every(field => field.disabled === true));
  assert.equal(h.queue.length, 1);
  h.queue.shift()();
  await pending;
  assert(fields.every(field => field.disabled === false));
  assert.deepEqual(fields.map(field => field.value), original);
  assert.equal(committed, result === 'saved');
  assert.equal(Boolean(dialog.closed), committed);
}
for (const result of ['saved', 'unavailable', 'conflict', 'unreadable']) {
  await checkPDFFieldLock(versionSource, result);
}
await assert.rejects(() => checkPDFFieldLock(versionSource.replace(
  'if (pdfImport) number.disabled = note.disabled = true;', ''), 'saved'), assert.AssertionError);
console.log('4 queued PDF version outcomes; editable-during-save control rejected.');

const importReviewSource = sourceBetween('function reviewImport(', "$('documents').addEventListener(");
async function checkImportTarget(source, inputKind, targetState) {
  const target = { id: 'a' };
  const other = { id: 'b' };
  const state = { documents: [target, other], active: 'a' };
  const dialog = mockNode();
  const reviewText = { disabled: false };
  dialog.open = true;
  let view;
  let form;
  let created;
  let errors = 0;
  const file = { name: inputKind === 'text' ? 'resume.txt' : 'resume.pdf' };
  const pdf = inputKind === 'text' ? null : 'synthetic-PDF-source';
  const initialText = inputKind === 'scan' ? '' : 'initial';
  const edited = inputKind === 'scan' ? '' : 'edited user text';
  const ctx = createContext({
    state, $: () => dialog, active: () => state.documents.find(doc => doc.id === state.active),
    node: mockNode, fromText: text => ({ text }),
    field: (_label, value, update) => ({
      value, edit(next) { this.value = next; update(next); }, querySelector: () => reviewText,
    }),
    button: (label, click) => ({ label, click, isConnected: true }),
    showDialog: (title, ...contents) => { view = { title, contents }; },
    showDialogError: () => { errors++; },
    addDocument: doc => { created = doc; },
    createDocument: (title, cv) => ({ id: 'new', title, cv }),
    repairDocumentAppearance: doc => doc,
    withWorkspaceLock: async (kind, callback) => {
      assert.equal(kind, 'import');
      assert.equal(reviewText.disabled, true, 'source frozen while queued');
      return callback();
    },
    commitBackupImport,
    writeLocked: candidate => {
      created = candidate.documents.find(doc => doc.id === 'new');
      return 'saved';
    },
    completePDFImport: () => {
      assert.ok(ctx.state.documents.includes(created), 'publish only committed CV');
    },
    versionForm: (_title, _callback, doc, cv, pdfImport) => {
      assert.ok(doc, 'never build a form without a resume');
      form = { doc, cv, pdfImport };
      return form;
    },
    file, initialText, pdf,
  });
  if (targetState === 'no-initial-target') state.active = null;
  runInContext(source + '\nreviewImport(file, initialText, pdf, Boolean(pdf))', ctx);
  const original = view;
  const edit = original.contents[1];
  edit.edit(edited);
  if (targetState === 'empty') {
    state.documents = [];
    state.active = null;
  } else if (targetState === 'deleted-other-selected') {
    state.documents = [other];
    state.active = 'b';
  } else if (targetState === 'replaced') state.documents[0] = { id: 'a' };
  else if (targetState === 'switched') state.active = 'b';
  const addVersion = original.contents.find(item => item.label === 'Thêm phiên bản vào CV đang mở');
  if (targetState === 'no-initial-target') assert.equal(addVersion, undefined);
  else {
    assert.ok(addVersion);
    addVersion.click();
    if (targetState === 'same') {
      assert.equal(form.doc, target);
      assert.equal(form.cv.text, edited);
      assert.equal(form.cv.sourcePDF, pdf ?? undefined);
      assert.equal(form.pdfImport, Boolean(pdf));
      assert.equal(errors, 0);
      assert.notEqual(view, original);
    } else {
      assert.equal(form, undefined);
      assert.equal(view, original);
      assert.equal(edit.value, edited);
      assert.equal(errors, 1);
    }
  }
  if (targetState !== 'same') {
    await original.contents.find(item => item.label === 'Tạo CV riêng từ tệp').click();
    assert.equal(reviewText.disabled, false, 'source released after settlement');
    assert.equal(created.cv.text, edited);
    assert.equal(created.cv.sourcePDF, pdf ?? undefined);
    assert.equal(dialog.closed, true);
  }
}
for (const kind of ['text', 'text-pdf', 'scan']) {
  for (const mode of ['same', 'switched', 'deleted-other-selected', 'empty', 'replaced', 'no-initial-target']) {
    await checkImportTarget(importReviewSource, kind, mode);
  }
}
const unguarded = importReviewSource.replace('active() !== target || !state.documents.includes(target)', 'false');
await assert.rejects(() => checkImportTarget(unguarded, 'text', 'empty'), assert.AssertionError);
await assert.rejects(() => checkImportTarget(unguarded, 'text-pdf', 'switched'), assert.AssertionError);
const editableReview = importReviewSource.replace(
  'create.disabled = reviewText.disabled = true;', 'create.disabled = true;');
await assert.rejects(() => checkImportTarget(editableReview, 'text-pdf', 'switched'), assert.AssertionError);
const dropsEditableOriginal = importReviewSource.replace('if (sourcePDF) cv.sourcePDF', 'if (sourcePDF && !source.trim()) cv.sourcePDF');
await assert.rejects(() => checkImportTarget(dropsEditableOriginal, 'text-pdf', 'same'), assert.AssertionError);
console.log('18 import review target states; two unguarded, one editable-during-save and one PDF-loss control rejected.');

const { verifyRecovery, verifyRecoveryPreviewGuard, verifyPartObservation } = await import('./check-recovery.mjs');
const recovery = verifyRecovery();
console.log(`PASS: ${recovery.cases} backup recovery states; ${recovery.negativeControls} negative controls rejected`);
verifyRecoveryPreviewGuard();
console.log('PASS: recovery branch skips Vercel preview; 3 config mutations rejected');
console.log(`PASS: ${verifyPartObservation()} recovery import observations; stale-status control rejected`);
