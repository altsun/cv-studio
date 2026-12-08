import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BACKUP_MAX_BYTES, canImportFileSize, createBackupJSON, createDocument, emptyCV, parseBackupJSON } from '../model.js';
import { planRecovery } from './backup-recovery.mjs';

const cli = fileURLToPath(new URL('./recover-backup.mjs', import.meta.url));
// Synthetic PDF bytes, deliberately different in draft and version.
const pdf = text => 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% ' + text + '\n%%EOF\n').toString('base64');
const cv = summary => ({ ...emptyCV(), name: 'Hồ sơ giả 📄', summary, sourcePDF: pdf(summary) });
const fixture = (summary = 'dữ liệu giả') => ({
  id: 'original-id', label: 'cùng tên', draft: cv(summary),
  versions: [{ label: 'v1', note: 'giữ nguyên', date: '2026-01-01T00:00:00Z', cv: cv('bản cũ') }],
});

test('real boundary: exactly 24 MiB fits, next byte is retained as non-importable', () => {
  const doc = fixture();
  doc.draft.summary = '';
  const one = () => createBackupJSON({ documents: [doc] }, 'all');
  doc.draft.summary = 'a'.repeat(BACKUP_MAX_BYTES - Buffer.byteLength(one()));
  let plan = planRecovery(one());
  assert.equal(plan.importable[0].bytes, BACKUP_MAX_BYTES);
  assert.equal(Buffer.byteLength(plan.importable[0].serialize()), BACKUP_MAX_BYTES);
  doc.draft.summary += 'a';
  plan = planRecovery(createBackupJSON({ documents: [fixture(), doc, fixture()] }, 'all'));
  assert.equal(plan.oversized.length, 1);
  assert.deepEqual(plan.oversized[0].indices, [2]);
  assert.equal(canImportFileSize(plan.oversized[0].bytes), false);
  assert.deepEqual(parseBackupJSON(plan.oversized[0].serialize()), [doc]);
  assert.deepEqual(plan.importable[0].indices, [1, 3]);
});

test('repeated PDF bytes alone can make a single CV exceed the cap', () => {
  const doc = fixture();
  const imagePdf = 'data:application/pdf;base64,' + Buffer.alloc(10 * 1024 * 1024, 63).toString('base64');
  doc.draft.sourcePDF = imagePdf;
  doc.versions[0].cv.sourcePDF = imagePdf;
  const plan = planRecovery(createBackupJSON({ documents: [doc] }, 'all'));
  assert.equal(plan.importable.length, 0);
  assert.deepEqual(parseBackupJSON(plan.oversized[0].serialize()), [doc]);
});

test('CLI check/split, actual size split, browser parser and normalization, no overwrite or sensitive labels', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-recovery-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = join(dir, 'input.json');
  const output = join(dir, 'result');
  const docs = [fixture('Việt😀'), fixture('tệp hai')];
  // Force a split using only canonical app JSON and the real limit.
  for (const doc of docs) doc.draft.summary += 'é'.repeat(7 * 1024 * 1024);
  const text = '\uFEFF' + createBackupJSON({ documents: docs }, 'all');
  await writeFile(input, text);
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const check = run('check', input);
  assert.equal(check.status, 0, check.stderr);
  assert.deepEqual(await readdir(dir), ['input.json']);
  assert(!check.stdout.includes('cùng tên'));
  const split = run('split', input, output);
  assert.equal(split.status, 0, split.stderr);
  const names = (await readdir(output)).sort();
  assert.deepEqual(names, ['import-0001.json', 'import-0002.json', 'manifest.json']);
  assert.equal(split.stdout, await readFile(join(output, 'manifest.json'), 'utf8'));
  const manifest = JSON.parse(split.stdout);
  for (const [i, descriptor] of manifest.importable.entries()) {
    const file = join(output, descriptor.file);
    const info = await stat(file);
    const child = await readFile(file, 'utf8');
    assert.equal(info.size, descriptor.bytes);
    assert(canImportFileSize(info.size));
    if (process.platform !== 'win32') assert.equal(info.mode & 0o077, 0);
    assert.deepEqual(JSON.parse(child).version, 1);
    const [doc] = parseBackupJSON(child);
    assert.deepEqual(doc, docs[i]);
    const copy = createDocument(doc.label, doc.draft, doc.versions);
    assert.notEqual(copy.id, doc.id);
    assert.equal(copy.draft.sourcePDF, docs[i].draft.sourcePDF);
    assert.deepEqual(copy.versions, docs[i].versions);
  }
  assert.equal(run('split', input, output).status, 1);
  assert.equal(await readFile(input, 'utf8'), text);
  assert.deepEqual((await readdir(output)).sort(), names);
});

test('invalid input refuses all outputs; oversized returns status 2 and keeps the full record', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-recovery-invalid-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = join(dir, 'input');
  const out = join(dir, 'out');
  const run = () => spawnSync(process.execPath, [cli, 'split', input, out], { encoding: 'utf8' });
  for (const sample of [Buffer.from([0xff]), '{invalid', '{"format":"cv-studio-v1","version":2,"documents":[]}']) {
    await writeFile(input, sample);
    assert.equal(run().status, 1);
    assert.deepEqual(await readdir(dir), ['input']);
  }
  const doc = fixture();
  doc.draft.summary = 'x'.repeat(BACKUP_MAX_BYTES);
  await writeFile(input, createBackupJSON({ documents: [doc] }, 'all'));
  const result = run();
  assert.equal(result.status, 2, result.stderr);
  const manifest = JSON.parse(result.stdout);
  assert.deepEqual(manifest.importable, []);
  assert.deepEqual(parseBackupJSON(await readFile(join(out, manifest.oversized[0].file), 'utf8')), [doc]);
});

test('accept legacy versionless backups but reject duplicate normalized version labels', () => {
  const doc = fixture();
  const backup = { format: 'cv-studio-v1', documents: [doc] };
  assert.equal(JSON.parse(planRecovery(JSON.stringify(backup)).importable[0].serialize()).version, 1);
  doc.versions.push({ ...doc.versions[0], label: ' V1 ' });
  assert.throws(() => planRecovery(JSON.stringify(backup)));
});
