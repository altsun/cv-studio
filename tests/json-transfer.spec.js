import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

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
      const stored = JSON.parse(localStorage.getItem('cv-studio-v1'));
      return stored.documents.find(item => item.id === stored.active).versions[0];
    });
    expect(importedVersion).toEqual(exported[0].versions[0]);
  } finally {
    await destination.close();
  }
});

test('an import that cannot be stored leaves the current workspace untouched', async ({ page }) => {
  await page.goto('/?lang=en');
  const picker = page.locator('#documents');
  const count = await picker.locator('option').count();
  const active = await picker.inputValue();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'cv-studio-v1') throw new DOMException('Fixture storage full', 'QuotaExceededError');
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
