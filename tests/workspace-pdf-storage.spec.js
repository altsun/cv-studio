import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('shared original fits after version save and JSON recovers both byte-identical sources', async ({ page, browserName }) => {
  // WebKit's browser storage can count these base64 characters as two bytes.
  const mebibytes = browserName === 'webkit' ? 1 : 2;
  const sourcePDF = 'data:application/pdf;base64,' + Buffer.alloc(mebibytes * 1024 * 1024, 65).toString('base64');
  const draft = { name: 'Synthetic local PDF', role: '', contacts: '', summary: '', sections: [], pdfLayout: true, sourcePDF };
  const external = { format: 'cv-studio-v1', version: 1, documents: [{ label: draft.name, draft, versions: [] }] };
  await page.goto('/?lang=en');
  await page.locator('#file').setInputFiles({
    name: 'local-pdf-fixture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(external)),
  });
  await expect(page.locator('#documents option:checked')).toHaveText(draft.name);
  await expect(page.locator('#status')).toContainText('Imported as a copy');
  await page.locator('#save').click();
  await page.getByRole('dialog').getByLabel('Version name').fill('v1');
  await page.getByRole('dialog').getByRole('button', { name: 'Save version', exact: true }).click();
  await expect(page.locator('#status')).toContainText('Saved at');
  await page.reload();
  await expect(page.locator('#documents option:checked')).toHaveText(draft.name);
  await expect(page.locator('#documents option')).toHaveCount(2);
  const internal = await page.evaluate(() => localStorage.getItem('cv-studio-workspace-v2'));
  expect(internal.match(/data:application\/pdf;base64,/gu)).toHaveLength(1);
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  const [backup] = await Promise.all([page.waitForEvent('download'), page.locator('#export-json').click()]);
  const exported = JSON.parse(await readFile(await backup.path(), 'utf8'));
  expect(exported).toMatchObject({ format: 'cv-studio-v1', version: 1 });
  expect(exported.documents[0].draft.sourcePDF === sourcePDF).toBe(true);
  expect(exported.documents[0].versions[0].cv.sourcePDF === sourcePDF).toBe(true);
  expect(exported.documents[0].versions[0].label).toBe('v1');
  expect(JSON.stringify(exported)).not.toContain('__cvStudioLocalPDF');
});

test('a malformed private PDF reference does not overwrite the existing workspace', async ({ page }) => {
  const raw = JSON.stringify({ active: 'broken', documents: [{
    id: 'broken', label: 'Broken fixture', draft: { name: 'Broken fixture', __cvStudioLocalPDFIndex: 2 },
    versions: [], __cvStudioLocalPDFs: ['data:application/pdf;base64,AA=='],
  }] });
  await page.addInitScript(serialized => localStorage.setItem('cv-studio-workspace-v2', serialized), raw);
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('has not been overwritten');
  await page.getByLabel('Full name').fill('Uncommitted text');
  await expect(page.locator('#status')).toContainText('has not been overwritten');
  expect(await page.evaluate(() => localStorage.getItem('cv-studio-workspace-v2'))).toBe(raw);
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  for (const scope of ['export-json', 'backup']) {
    if (await menu.isVisible()) await menu.click();
    const [exported] = await Promise.all([page.waitForEvent('download'), page.locator('#' + scope).click()]);
    const json = JSON.parse(await readFile(await exported.path(), 'utf8'));
    expect(json).toMatchObject({ format: 'cv-studio-v1', version: 1 });
    expect(json.documents).toHaveLength(1);
    expect(json.documents[0].draft.name).toBe('Uncommitted text');
    expect(JSON.stringify(json)).not.toContain('Broken fixture');
    await expect(page.locator('#status')).toContainText("Exported this session's work");
  }
  const [recovery] = await Promise.all([page.waitForEvent('download'), page.locator('#download-raw-recovery').click()]);
  expect(recovery.suggestedFilename()).toBe('cv-studio-workspace-raw-recovery.json');
  expect(await readFile(await recovery.path(), 'utf8')).toBe(raw);
  expect(await page.evaluate(() => localStorage.getItem('cv-studio-workspace-v2'))).toBe(raw);
});

const legacyKey = 'cv-studio-v1';
const modernKey = 'cv-studio-workspace-v2';
const plainCV = name => ({ name, role: '', contacts: '', summary: '', sections: [] });

test('migration preserves legacy bytes and an old-build write cannot alter v2', async ({ page }) => {
  const first = plainCV('Legacy applicant');
  first.sections = [{ title: 'Projects', hidden: false, entries: [{
    title: 'One', date: '', organization: '', location: '',
    body: 'Parent was edited by old client\n- Child text', bulletParents: [[1, 0]],
  }] }];
  const old = { active: 'a', documents: [
    { id: 'a', label: 'One', draft: first, versions: [] },
    { id: 'b', label: 'Two', draft: plainCV('Untouched applicant'), versions: [] },
  ] };
  const serialized = JSON.stringify(old);
  await page.addInitScript(raw => {
    if (localStorage.getItem('cv-studio-v1') === null) localStorage.setItem('cv-studio-v1', raw);
  }, serialized);
  await page.goto('/?lang=en');
  await expect(page.getByLabel('Full name')).toHaveValue('Legacy applicant');
  await expect(page.locator('#status')).toContainText('Saved at');
  const [legacy, modern] = await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [legacyKey, modernKey]);
  expect(legacy).toBe(serialized);
  const opened = JSON.parse(modern);
  expect(opened.documents[0].draft.sections[0].entries[0].body).toBe(first.sections[0].entries[0].body);
  expect(opened.documents[0].draft.sections[0].entries[0].bulletParents).toBeUndefined();
  expect(opened.documents[1]).toEqual(old.documents[1]);

  await page.getByLabel('Full name').fill('Saved in the new app');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)).documents[0].draft.name, modernKey))
    .toBe('Saved in the new app');
  // Simulate the rollback build, which knows only the old key.
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [legacyKey, 'older build changed legacy bytes']);
  await page.reload();
  await expect(page.getByLabel('Full name')).toHaveValue('Saved in the new app');
  await expect(page.locator('#documents option')).toHaveCount(2);
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe('older build changed legacy bytes');
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  let warning;
  page.once('dialog', async dialog => { warning = dialog.message(); await dialog.accept(); });
  await page.locator('#delete').click();
  await expect(page.locator('#status')).toContainText('Resume deleted');
  expect(warning).toContain('Any copy in the older editor is not deleted');
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe('older build changed legacy bytes');
  expect(await page.locator('#documents option').allTextContents()).toEqual(['Two']);
});

test('failed v2 migration preserves and exports the legacy workspace', async ({ page }) => {
  const legacy = JSON.stringify({ active: 'a', documents: [
    { id: 'a', label: 'Safe legacy fixture', draft: plainCV('Safe legacy name'), versions: [] },
  ] });
  await page.addInitScript(serialized => {
    localStorage.setItem('cv-studio-v1', serialized);
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'cv-studio-workspace-v2') throw new DOMException('Migration quota fixture', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  }, legacy);
  await page.goto('/?lang=en');
  await expect(page.getByLabel('Full name')).toHaveValue('Safe legacy name');
  await expect(page.locator('#status')).toContainText('The old workspace is unchanged');
  const keys = await page.evaluate(names => names.map(key => localStorage.getItem(key)), [legacyKey, modernKey]);
  expect(keys).toEqual([legacy, null]);
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#backup').click()]);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported.format).toBe('cv-studio-v1');
  expect(exported.documents).toEqual(JSON.parse(legacy).documents);
});


function readableSyntheticPDF() {
  const stream = 'BT /F1 18 Tf 40 720 Td (Synthetic PDF only) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n'
    + offsets.map(value => String(value).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(pdf, 'ascii');
}

for (const importAsVersion of [false, true]) {
  test('a rejected PDF ' + (importAsVersion ? 'version' : 'resume') + ' does not block unrelated autosaves', async ({ page, context }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'cv-studio-workspace-v2' && value.includes('data:application/pdf;base64,')) {
          throw new DOMException('Synthetic quota fixture', 'QuotaExceededError');
        }
        return set.call(this, key, value);
      };
    });
    await page.goto('/?lang=en');
    await expect(page.locator('#status')).toContainText('Saved at');
    const read = () => page.evaluate(key => localStorage.getItem(key), modernKey);
    const before = await read();
    await page.locator('#file').setInputFiles({
      name: 'synthetic-only.pdf', mimeType: 'application/pdf', buffer: readableSyntheticPDF(),
    });
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('textarea')).toHaveValue(/Synthetic PDF only/);
    const holder = await context.newPage();
    await holder.goto(page.url());
    await expect(holder.locator('#status')).toContainText('Saved at');
    await holder.evaluate(() => new Promise(started => {
      void navigator.locks.request('cv-studio-v1:write', () => new Promise(release => {
        window.releasePDFTestLock = release;
        started();
      }));
    }));
    let controls;
    try {
      if (importAsVersion) {
        await dialog.getByRole('button', { name: /add.*version/i }).click();
        const number = dialog.getByLabel('Version name');
        const note = dialog.getByLabel('Notes', { exact: true });
        await number.fill('v-failed');
        await note.fill('Keep this note');
        await dialog.getByRole('button', { name: /save.*import/i }).click();
        controls = [number, note];
      } else {
        controls = [dialog.locator('textarea')];
        await dialog.getByRole('button', { name: /create.*resume/i }).click();
      }
      for (const control of controls) await expect(control).toBeDisabled();
    } finally {
      await holder.evaluate(() => window.releasePDFTestLock());
      await holder.close();
    }
    await expect(dialog.getByRole('alert')).toContainText('Could not save the original PDF');
    for (const control of controls) await expect(control).toBeEnabled();
    if (importAsVersion) {
      await expect(controls[0]).toHaveValue('v-failed');
      await expect(controls[1]).toHaveValue('Keep this note');
    } else await expect(controls[0]).toHaveValue(/Synthetic PDF only/);
    expect(await read()).toBe(before);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByLabel('Full name').fill('Still editable');
    await expect(page.locator('#status')).toContainText('Saved at');
    expect(JSON.parse(await read()).documents).toHaveLength(1);
    expect(JSON.parse(await read()).documents[0]).toMatchObject({ draft: { name: 'Still editable' }, versions: [] });
    await page.reload();
    await expect(page.getByLabel('Full name')).toHaveValue('Still editable');
  });
}
