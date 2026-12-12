import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { planRecovery } from '../tools/backup-recovery.mjs';
import { partCommitted } from './recovery-observation.mjs';

const cv = name => ({ name, role: '', summary: '', contacts: '', sections: [] });
const document = name => ({
  label: name, draft: cv(name),
  versions: [{ label: 'v1', note: 'Snapshot', date: '2026-01-01', cv: cv(name + ' v1') }],
});
const input = documents => ({
  name: 'transfer.json', mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ format: 'cv-studio-v1', version: 1, documents })),
});

test('one-CV JSON transfers a draft and its history without replacing destination CVs', async ({ page, browser }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?lang=en');
  await page.locator('#file').setInputFiles(input([document('CV Ăn'), document('Keep private')]));
  await expect(page.locator('#documents option:checked')).toHaveText('CV Ăn');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const controls = [
    page.locator('#import'), page.getByRole('button', { name: 'Export this CV (JSON)' }),
    page.getByRole('button', { name: 'Back up all' }),
  ];
  const boxes = await Promise.all(controls.map(control => control.boundingBox()));
  for (let i = 1; i < boxes.length; i++) {
    const a = boxes[i - 1], b = boxes[i];
    expect(Math.max(b.x - a.x - a.width, b.y - a.y - a.height)).toBeGreaterThanOrEqual(6);
  }
  const [download] = await Promise.all([page.waitForEvent('download'), controls[1].click()]);
  expect(download.suggestedFilename()).toBe('cv-studio-cv.json');
  const buffer = await readFile(await download.path());
  const exported = JSON.parse(buffer).documents;
  expect(exported).toHaveLength(1);
  expect(exported[0]).toMatchObject(document('CV Ăn'));

  const destination = await browser.newContext({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true });
  try {
    const other = await destination.newPage();
    await other.goto(new URL('/?lang=en', page.url()).href);
    await other.locator('#file').setInputFiles(input([document('CV Ăn')]));
    await expect(other.locator('#documents option')).toHaveCount(2);
    const original = await other.locator('#documents').inputValue();
    await other.locator('#file').setInputFiles({ ...input([]), buffer });
    await expect(other.locator('#status')).toContainText('Imported as a copy');
    await other.reload();
    await expect(other.locator('#documents option')).toHaveCount(3);
    const names = await other.locator('#documents option').allTextContents();
    expect(names.slice(-2)).toEqual(['CV Ăn', 'CV Ăn']);
    expect(await other.locator('#documents').inputValue()).not.toBe(original);
    await expect(other.getByLabel('Full name')).toHaveValue('CV Ăn');
    const importedVersion = await other.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('cv-studio-workspace-v2'));
      return stored.documents.find(item => item.id === stored.active).versions[0];
    });
    expect(importedVersion).toEqual(exported[0].versions[0]);
  } finally {
    await destination.close();
  }
});

test('imports successive recovery parts and preserves embedded PDFs in each draft and version', async ({ page }) => {
  const sourcePDF = marker => 'data:application/pdf;base64,'
    + Buffer.from('%PDF-1.4\n% synthetic ' + marker + '\n%%EOF\n').toString('base64');
  const docs = [document('Recovery A'), document('Recovery B')];
  for (const [i, doc] of docs.entries()) {
    doc.draft.sourcePDF = sourcePDF('draft-' + i);
    doc.versions[0].cv.sourcePDF = sourcePDF('version-' + i);
  }
  const cap = Math.max(...docs.map(doc => input([doc]).buffer.length));
  const plan = planRecovery(input(docs).buffer.toString('utf8'), cap);
  expect(plan.importable).toHaveLength(2);
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Saved at');
  const count = () => page.evaluate(
    () => JSON.parse(localStorage.getItem('cv-studio-workspace-v2')).documents.length,
  );
  let expectedCount = await count();
  expect(expectedCount).toBe(1);
  for (const part of plan.importable) {
    expectedCount += part.indices.length;
    await page.locator('#file').setInputFiles({
      name: part.file, mimeType: 'application/json', buffer: Buffer.from(part.serialize()),
    });
    // Status can still describe the previous import while this part is pending.
    await expect.poll(async () => partCommitted(await count(), expectedCount)).toBe(true);
    await expect(page.locator('#status')).toContainText('Imported as a copy');
  }
  await page.reload();
  const actual = await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio-workspace-v2')).documents);
  expect(actual).toHaveLength(3);
  expect(actual.slice(1)).toMatchObject(docs);
});

test('an import that cannot be stored leaves the current workspace untouched', async ({ page }) => {
  await page.goto('/?lang=en');
  const picker = page.locator('#documents');
  const count = await picker.locator('option').count();
  const active = await picker.inputValue();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'cv-studio-workspace-v2') throw new DOMException('Fixture storage full', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await page.locator('#file').setInputFiles(input([document('Would be imported')]));
  const dialog = page.getByRole('dialog', { name: 'Could not import file' });
  await expect(dialog).toContainText('Existing CVs were not changed.');
  await expect(picker.locator('option')).toHaveCount(count);
  await expect(picker).toHaveValue(active);
  await page.reload();
  await expect(picker.locator('option')).toHaveCount(count);
  await expect(picker).toHaveValue(active);
});

test('an oversized live CV still downloads intact for recovery without lifting the import cap', async ({ page }) => {
  const cap = 24 * 1024 * 1024;
  await page.addInitScript(limit => {
    const originalRead = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key !== 'cv-studio-v1') return originalRead.call(this, key);
      const draft = { name: 'Recovery CV', role: '', summary: '', contacts: '', sections: [] };
      return JSON.stringify({ active: 'recovery', documents: [{
        id: 'recovery', label: 'Recovery CV', draft,
        versions: [{ label: 'v1', date: '2026-01-01', note: 'x'.repeat(limit) + 'END', cv: draft }],
      }] });
    };
  }, cap);
  await page.goto('/?lang=en');
  await expect(page.getByLabel('Full name')).toHaveValue('Recovery CV');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#backup').click()]);
  expect(download.suggestedFilename()).toBe('cv-studio-backup-recovery.json');
  await expect(page.locator('#status')).toContainText('cannot be imported directly');
  const path = await download.path();
  const bytes = await readFile(path);
  expect(bytes.length).toBeGreaterThan(cap);
  const { documents } = JSON.parse(bytes);
  expect(documents).toHaveLength(1);
  const version = documents[0].versions[0];
  expect(version.note.length).toBe(cap + 3);
  expect(version.note.slice(-3)).toBe('END');
  await page.locator('#file').setInputFiles(path);
  await expect(page.getByRole('dialog', { name: 'Could not import file' })).toContainText('no larger than 24 MB');
  await expect(page.locator('#documents option')).toHaveCount(1);
});

test('two tabs cannot overwrite an imported copy or lose pending edits from the stale tab', async ({ page, context }) => {
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Saved at');
  const stale = await context.newPage();
  await stale.goto(page.url());
  await expect(stale.locator('#status')).toContainText('Saved at');

  // A stores its copy, then B imports on the same origin from its older snapshot.
  await page.locator('#file').setInputFiles(input([document('First import')]));
  await expect(page.locator('#status')).toContainText('Imported as a copy');
  await stale.locator('#file').setInputFiles(input([document('Second import')]));
  const conflict = stale.getByRole('dialog', { name: 'Could not import file' });
  await expect(conflict).toContainText('Another tab saved changes');
  await conflict.getByRole('button', { name: 'Close', exact: true }).click();

  // An ordinary autosave from B must not erase A's import either.
  await stale.getByLabel('Full name').fill('Unsaved edit from stale tab');
  await expect(stale.locator('#status')).toContainText('Another tab saved changes');
  await stale.getByRole('button', { name: 'Open menu' }).click();
  const [backup] = await Promise.all([stale.waitForEvent('download'), stale.locator('#backup').click()]);
  const copy = JSON.parse(await readFile(await backup.path()));
  expect(copy.documents[0].draft.name).toBe('Unsaved edit from stale tab');
  stale.once('dialog', dialog => dialog.accept());
  await stale.reload();
  await expect(stale.locator('#documents option:checked')).toHaveText('First import');
  await expect(stale.locator('#documents option')).toHaveCount(2);
  await stale.locator('#file').setInputFiles(input([document('Second import')]));
  await expect(stale.locator('#status')).toContainText('Imported as a copy');
  await expect(stale.locator('#documents option')).toHaveCount(3);
});

test('a browser without workspace locks never falls back to unsafe autosave', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Autosave failed');
  await page.getByLabel('Full name').fill('Still editable');
  await expect(page.getByLabel('Full name')).toHaveValue('Still editable');
  expect(await page.evaluate(() => localStorage.getItem('cv-studio-workspace-v2'))).toBeNull();
  await page.getByRole('button', { name: 'Open menu' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-json').click()]);
  expect(JSON.parse(await readFile(await download.path())).documents[0].draft.name).toBe('Still editable');
});

test('queued import and deletion show pending states and guard against leaving until both finish', async ({ page, context }) => {
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Saved at');
  const writer = await context.newPage();
  await writer.goto(page.url());
  await expect(writer.locator('#status')).toContainText('Saved at');
  await writer.evaluate(() => new Promise(started => {
    void navigator.locks.request('cv-studio-v1:write', () => new Promise(release => {
      window.releaseWorkspaceLockForTest = release;
      started();
    }));
  }));
  const pending = page.locator('#workspace-pending');
  const protectedOnLeave = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  try {
    await page.locator('#file').setInputFiles(input([document('Queued import')]));
    await expect(pending).toContainText('Waiting to save the imported CV');
    expect(await protectedOnLeave()).toBe(true);
    await expect(page.locator('#documents option')).toHaveCount(1);

    await page.getByRole('button', { name: 'Open menu' }).click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#delete').click();
    await expect(pending).toContainText('Waiting to delete the CV');
    await expect(pending).toContainText('Waiting to save the imported CV');
    expect(await protectedOnLeave()).toBe(true);
  } finally {
    await writer.evaluate(() => window.releaseWorkspaceLockForTest());
  }
  await expect(page.locator('#documents option')).toHaveCount(1);
  await expect(page.locator('#documents option:checked')).toHaveText('Queued import');
  await expect(page.locator('#status')).toContainText('Resume deleted');
  await expect(pending).toBeHidden();
  expect(await protectedOnLeave()).toBe(false);
});

async function holdWorkspaceLock(page, context) {
  const writer = await context.newPage();
  await writer.goto(page.url());
  await expect(writer.locator('#status')).toContainText('Saved at');
  await writer.evaluate(() => new Promise(started => {
    void navigator.locks.request('cv-studio-v1:write', () => new Promise(release => {
      window.releaseWorkspaceLockForTest = release;
      started();
    }));
  }));
  return () => writer.evaluate(() => window.releaseWorkspaceLockForTest());
}

async function queueDeletion(page) {
  await page.getByRole('button', { name: 'Open menu' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#delete').click();
  await expect(page.locator('#workspace-pending')).toContainText('Waiting to delete the CV');
}

test('a version form targeting a deleted resume keeps its input and refuses submission', async ({ page, context }) => {
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Saved at');
  const release = await holdWorkspaceLock(page, context);
  const dialog = page.getByRole('dialog', { name: 'Save version' });
  try {
    await queueDeletion(page);
    await page.locator('#save').click();
    await dialog.locator('input').first().fill('v9.0.0');
    await dialog.locator('input').nth(1).fill('Preserve my note');
  } finally { await release(); }
  await expect(page.locator('#status')).toContainText('Resume deleted');
  await expect(page.locator('#workspace-pending')).toBeHidden();
  const warnsOnLeave = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await warnsOnLeave()).toBe(true);
  await dialog.getByRole('button', { name: 'Save version', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('target resume is no longer available');
  await expect(dialog.locator('input').first()).toHaveValue('v9.0.0');
  await expect(dialog.locator('input').nth(1)).toHaveValue('Preserve my note');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio-workspace-v2')).documents)).toEqual([]);
  expect(await warnsOnLeave()).toBe(true);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(warnsOnLeave).toBe(false);
});

test('undo cancels a queued delete visibly even after autosave completes', async ({ page, context }) => {
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Saved at');
  await page.getByLabel('Full name').fill('An unsaved change to undo');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio-workspace-v2'))
    .documents[0].draft.name)).toBe('An unsaved change to undo');
  const release = await holdWorkspaceLock(page, context);
  try {
    await queueDeletion(page);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
  } finally { await release(); }
  await expect(page.locator('#workspace-pending')).toBeHidden();
  await expect(page.locator('#status')).toContainText('Saved at');
  await expect(page.locator('#workspace-delete-notice')).toContainText('resume was not deleted');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio-workspace-v2')).documents)).toHaveLength(1);
});


const storedCVs = page => page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio-workspace-v2')).documents);

async function openHistory(page) {
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('#history').click();
  return page.getByRole('dialog', { name: 'Version history' });
}

async function addResumeFixture(page, name) {
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('Saved at');
  await page.locator('#file').setInputFiles(input([document(name)]));
  await expect(page.locator('#status')).toContainText('Imported as a copy');
  await expect(page.locator('#documents option:checked')).toHaveText(name);
}

test('queued delete cannot remove a version saved after confirmation', async ({ page, context }) => {
  await addResumeFixture(page, 'Keep new version');
  const release = await holdWorkspaceLock(page, context);
  try {
    await queueDeletion(page);
    await page.locator('#save').click();
    const dialog = page.getByRole('dialog', { name: 'Save version' });
    await dialog.locator('input').first().fill('v2');
    await dialog.locator('input').nth(1).fill('New history survives');
    await dialog.getByRole('button', { name: 'Save version', exact: true }).click();
    await expect(dialog).toBeHidden();
  } finally { await release(); }
  await expect(page.locator('#workspace-delete-notice')).toContainText('resume was not deleted');
  await expect.poll(async () => (await storedCVs(page)).find(x => x.label === 'Keep new version')?.versions
    .some(v => v.note === 'New history survives')).toBe(true);
});

test('a rejected queued import keeps the live version form and its fields', async ({ page, context }) => {
  await addResumeFixture(page, 'Keep my form');
  const release = await holdWorkspaceLock(page, context);
  const dialog = page.getByRole('dialog', { name: 'Save version' });
  try {
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'cv-studio-workspace-v2') throw new DOMException('Fixture storage full', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await page.locator('#file').setInputFiles(input([document('Rejected import')]));
    await expect(page.locator('#workspace-pending')).toContainText('Waiting to save the imported CV');
    await page.locator('#save').click();
    await dialog.locator('input').first().fill('v2');
    await dialog.locator('input').nth(1).fill('Still in the form');
  } finally { await release(); }
  await expect(dialog.locator('#dialog-feedback')).toContainText('Existing CVs were not changed.');
  await expect(dialog.locator('input').first()).toHaveValue('v2');
  await expect(dialog.locator('input').nth(1)).toHaveValue('Still in the form');
  expect((await storedCVs(page)).some(x => x.label === 'Rejected import')).toBe(false);
});

test('restore now refuses a deleted target without dismissing the prompt', async ({ page, context }) => {
  await addResumeFixture(page, 'Gone before restore');
  const release = await holdWorkspaceLock(page, context);
  const prompt = page.getByRole('dialog', { name: 'Unsaved draft changes' });
  try {
    await queueDeletion(page);
    const history = await openHistory(page);
    await history.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(prompt).toBeVisible();
  } finally { await release(); }
  await expect(page.locator('#status')).toContainText('Resume deleted');
  await prompt.getByRole('button', { name: 'Restore now' }).click();
  await expect(prompt.locator('#dialog-feedback')).toContainText('target resume is no longer available');
  expect((await storedCVs(page)).some(x => x.label === 'Gone before restore')).toBe(false);
});

test('save and restore stays on the history document after another import changes focus', async ({ page, context }) => {
  await addResumeFixture(page, 'History A');
  const release = await holdWorkspaceLock(page, context);
  let history;
  try {
    await page.locator('#file').setInputFiles(input([document('Import B')]));
    await expect(page.locator('#workspace-pending')).toContainText('Waiting to save the imported CV');
    history = await openHistory(page);
    await expect(history).toBeVisible();
  } finally { await release(); }
  await expect(page.locator('#documents option:checked')).toHaveText('Import B');
  await history.getByRole('button', { name: 'Restore', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: 'Unsaved draft changes' });
  await prompt.locator('input').first().fill('v2');
  await prompt.locator('input').nth(1).fill('Belongs only to A');
  await prompt.getByRole('button', { name: 'Save draft as a version and restore' }).click();
  await expect.poll(async () => {
    const docs = await storedCVs(page);
    const a = docs.find(x => x.label === 'History A');
    const b = docs.find(x => x.label === 'Import B');
    return [a.draft.name, a.versions.some(v => v.note === 'Belongs only to A'),
      b.draft.name, b.versions.some(v => v.note === 'Belongs only to A')];
  }).toEqual(['History A v1', true, 'Import B', false]);
});

for (const operation of ['import', 'delete']) {
  test(`section picker does not change the newly active CV after queued ${operation}`, async ({ page, context }) => {
    await addResumeFixture(page, 'Picker original');
    const release = await holdWorkspaceLock(page, context);
    const picker = page.getByRole('dialog', { name: 'Choose a section' });
    try {
      if (operation === 'import') {
        await page.locator('#file').setInputFiles(input([document('Picker imported')]));
        await expect(page.locator('#workspace-pending')).toContainText('Waiting to save the imported CV');
      } else {
        await queueDeletion(page);
      }
      await page.locator('#add-section').click();
      await expect(picker).toBeVisible();
    } finally { await release(); }
    await expect(page.locator('#workspace-pending')).toBeHidden();
    const selected = await page.locator('#documents option:checked').textContent();
    expect(selected).not.toEqual('Picker original');
    const before = await storedCVs(page);
    await picker.getByRole('button', { name: 'Custom section' }).click();
    await expect(picker.getByRole('alert')).toContainText('The active resume changed');
    expect(await storedCVs(page)).toEqual(before);

    await picker.getByRole('button', { name: 'Close', exact: true }).click();
    await page.locator('#add-section').click();
    await picker.getByRole('button', { name: 'Custom section' }).click();
    await expect(picker).toBeHidden();
    await expect.poll(async () => (await storedCVs(page)).find(d => d.label === selected)?.draft.sections.length)
      .toBe(before.find(d => d.label === selected).draft.sections.length + 1);
  });
}

for (const operation of ['delete', 'switch', 'none']) {
  test(`text import review keeps the original version target after ${operation}`, async ({ page, context }) => {
    await page.goto('/?lang=en');
    await expect(page.locator('#status')).toContainText('Saved at');
    const release = operation === 'none' ? null : await holdWorkspaceLock(page, context);
    const review = page.getByRole('dialog', { name: 'Rà soát CV nhập' });
    try {
      if (operation === 'delete') await queueDeletion(page);
      if (operation === 'switch') {
        await page.locator('#file').setInputFiles(input([document('New active resume')]));
        await expect(page.locator('#workspace-pending')).toContainText('Waiting to save the imported CV');
      }
      await page.locator('#file').setInputFiles({
        name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from('Original candidate\nEngineer'),
      });
      await expect(review).toBeVisible();
      await review.locator('textarea').fill('Edited Candidate\nEngineer');
    } finally { if (release) await release(); }

    await expect(page.locator('#workspace-pending')).toBeHidden();
    const before = await storedCVs(page);
    await review.getByRole('button', { name: 'Add a version to the open resume' }).click();

    if (operation === 'none') {
      const form = page.getByRole('dialog', { name: 'Name the imported version' });
      await form.locator('input').first().fill('v9');
      await form.getByRole('button', { name: 'Save imported version' }).click();
      await expect.poll(async () => (await storedCVs(page))[0].versions
        .some(version => version.cv.name === 'Edited Candidate')).toBe(true);
      return;
    }
    await expect(review.getByRole('alert')).toContainText('The target resume changed');
    await expect(review.locator('textarea')).toHaveValue('Edited Candidate\nEngineer');
    expect(await storedCVs(page)).toEqual(before);
    await review.getByRole('button', { name: 'Create a separate resume from this file' }).click();
    await expect.poll(async () => (await storedCVs(page)).find(doc => doc.label === 'resume')?.draft.name)
      .toBe('Edited Candidate');
  });
}
