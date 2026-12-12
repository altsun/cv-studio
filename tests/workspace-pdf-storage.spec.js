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
  const internal = await page.evaluate(() => localStorage.getItem('cv-studio-v1'));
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
  await page.addInitScript(serialized => localStorage.setItem('cv-studio-v1', serialized), raw);
  await page.goto('/?lang=en');
  await expect(page.locator('#status')).toContainText('has not been overwritten');
  await page.getByLabel('Full name').fill('Uncommitted text');
  await expect(page.locator('#status')).toContainText('has not been overwritten');
  expect(await page.evaluate(() => localStorage.getItem('cv-studio-v1'))).toBe(raw);
});
