import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createBackupJSON } from '../model.js';
import { measurableOffset } from './preview-offset.mjs';

const entry = body => ({ title: 'Case Study', date: '', organization: '', location: '', body });
const resume = (label, body, pdfLayout = false) => ({
  label, draft: { name: label, role: '', contacts: '', summary: '',
    appearance: { template: 'nodeflair' }, ...(pdfLayout ? { pdfLayout: true } : {}),
    sections: [{ title: 'Projects', hidden: false, entries: [entry(body)] }],
  }, versions: [],
});
const input = (name, mimeType, buffer) => ({ name, mimeType, buffer });
const uploadBackup = (page, json) => page.locator('#file').setInputFiles(input(
  'bullet-fixture.json', 'application/json', Buffer.from(json),
));
const importJSON = (page, ...documents) => uploadBackup(page, createBackupJSON({ documents }, 'all'));
const savedDraft = page => page.evaluate(() => {
  const { documents, active } = JSON.parse(localStorage.getItem('cv-studio-workspace-v2'));
  return documents.find(doc => doc.id === active).draft;
});
const bullets = page => page.locator('#paper .cv-bullet-text');
const projects = page => page.locator('#fields details').filter({ has: page.locator('summary', { hasText: 'Projects' }) });

async function panel(page, target) {
  const tabs = page.locator(target === 'Edit' ? '#tab-editor' : '#tab-preview');
  if (await tabs.isVisible()) await tabs.click();
}

async function selectText(area, from, to = from) {
  await area.evaluate((el, [start, end]) => { el.focus(); el.setSelectionRange(start, end); }, [from, to]);
}

async function readPreviewOffsets(page, name, expectedLabels) {
  await expect(page.locator('#paper h1')).toHaveText(name);
  await expect(bullets(page)).toHaveText(expectedLabels);
  let offsets;
  await expect.poll(async () => {
    const boxes = await bullets(page).evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      const pageRect = element.closest('.preview-page').getBoundingClientRect();
      return {
        label: element.textContent, width: rect.width, pageWidth: pageRect.width,
        left: rect.left, pageLeft: pageRect.left,
      };
    }));
    offsets = boxes.map((box, i) => measurableOffset({ ...box, expected: expectedLabels[i] }));
    return offsets.length === expectedLabels.length && offsets.every(offset => offset !== null);
  }, { message: 'Wait for measurable preview after mobile panel reflow' }).toBe(true);
  return offsets;
}

test('ignores extracted whitespace and persists intentional children without reparenting an orphan', async ({ page }) => {
  const raw = '- Previous\n\u2007   -\u00a0Parent\n           -\u202fChild\n- Following';
  await page.goto('/?lang=en');
  await importJSON(page, resume('Imported fixture', raw, true), resume('New fixture', raw));
  await expect(page.locator('#documents option:checked')).toHaveText('Imported fixture');
  await panel(page, 'Preview');
  const labels = ['Previous', 'Parent', 'Child', 'Following'];
  const before = await readPreviewOffsets(page, 'Imported fixture', labels);
  for (const offset of before) expect(offset).toBeCloseTo(before[0], 1);
  await panel(page, 'Edit');
  await page.locator('#documents').selectOption({ label: 'New fixture' });
  await panel(page, 'Preview');
  const fresh = await readPreviewOffsets(page, 'New fixture', labels);
  for (const [i, offset] of fresh.entries()) expect(offset).toBeCloseTo(before[i], 1);
  await panel(page, 'Edit');
  await page.locator('#documents').selectOption({ label: 'Imported fixture' });
  const area = projects(page).locator('textarea');
  if (!(await area.isVisible())) await projects(page).locator('summary').click();
  await selectText(area, raw.indexOf('Child'));
  await projects(page).getByRole('button', { name: 'Indent bullet', exact: true }).click();
  await expect.poll(async () => (await savedDraft(page)).sections[0].entries[0].bulletParents).toEqual([[2, 1]]);
  await expect(area).toHaveValue(raw);
  await projects(page).getByRole('button', { name: 'Outdent bullet', exact: true }).click();
  await expect.poll(async () => (await savedDraft(page)).sections[0].entries[0].bulletParents).toBeUndefined();
  await projects(page).getByRole('button', { name: 'Indent bullet', exact: true }).click();
  await expect.poll(async () => (await savedDraft(page)).sections[0].entries[0].bulletParents).toEqual([[2, 1]]);
  await page.reload();
  await panel(page, 'Preview');
  await expect(page.locator('#paper .cv-sub-bullets .cv-bullet-text')).toHaveText('Child');

  await panel(page, 'Edit');
  if (!(await area.isVisible())) await projects(page).locator('summary').click();
  const start = raw.indexOf('\n') + 1;
  await selectText(area, start, raw.indexOf('\n', start) + 1);
  await area.press('Backspace');
  await expect.poll(async () => (await savedDraft(page)).sections[0].entries[0].bulletParents).toBeUndefined();
  await panel(page, 'Preview');
  await expect(page.locator('#paper .cv-sub-bullets')).toHaveCount(0);
  await expect(bullets(page)).toHaveText(['Previous', 'Child', 'Following']);
});

test('reimport after an older editor edit preserves text without trusting stale nesting', async ({ page }) => {
  await page.goto('/?lang=en');
  const doc = resume('Old editor fixture', '- Parent\n- Child');
  doc.draft.sections[0].entries[0].bulletParents = [[1, 0]];
  const backup = JSON.parse(createBackupJSON({ documents: [doc] }, 'all'));
  const modified = backup.documents[0].draft.sections[0].entries[0];
  modified.body = '- Unrelated\n' + modified.body;
  await uploadBackup(page, JSON.stringify(backup));
  await expect(page.locator('#documents option:checked')).toHaveText('Old editor fixture');
  await expect.poll(async () => (await savedDraft(page)).sections[0].entries[0].body).toBe(modified.body);
  await panel(page, 'Preview');
  await expect(bullets(page)).toHaveText(['Unrelated', 'Parent', 'Child']);
  await expect(page.locator('#paper .cv-sub-bullets')).toHaveCount(0);
});

test('bolding the entire parent or child label keeps intentional hierarchy', async ({ page }) => {
  await page.goto('/?lang=en');
  const doc = resume('Formatting fixture', '- Parent\n- Child');
  doc.draft.sections[0].entries[0].bulletParents = [[1, 0]];
  await importJSON(page, doc);
  await expect(page.locator('#documents option:checked')).toHaveText('Formatting fixture');
  const area = projects(page).locator('textarea');
  if (!(await area.isVisible())) await projects(page).locator('summary').click();
  for (const label of ['Parent', 'Child']) {
    const value = await area.inputValue();
    await selectText(area, value.indexOf(label), value.indexOf(label) + label.length);
    await projects(page).getByRole('button', { name: 'Bold', exact: true }).click();
  }
  await expect(area).toHaveValue('- **Parent**\n- **Child**');
  await expect.poll(async () => (await savedDraft(page)).sections[0].entries[0].bulletParents).toEqual([[1, 0]]);
  await panel(page, 'Preview');
  await expect(page.locator('#paper .cv-sub-bullets strong')).toHaveText('Child');
});

test('print keeps deliberate child indentation across pages with no duplicated or missing text', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Physical print-to-PDF uses Chromium.');
  await page.route('**/app.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('frame.contentWindow.print();',
      "frame.dataset.printReady = 'true';") });
  });
  await page.goto('/?lang=en');
  const kids = Array.from({ length: 95 }, (_, i) => 'Child item ' + (i + 1));
  const doc = resume('Synthetic resume', ['- Parent', ...kids.map(s => '- ' + s)].join('\n'), true);
  doc.draft.sections[0].entries[0].bulletParents = kids.map((_, i) => [i + 1, 0]);
  await importJSON(page, doc);
  await expect(page.locator('#documents option:checked')).toHaveText('Synthetic resume');
  await page.locator('#export').click();
  await page.getByRole('button', { name: 'Print draft PDF', exact: true }).click();
  const frame = page.locator('iframe[data-print-ready]');
  await expect(frame).toHaveCount(1);
  const layout = frame.contentFrame().locator('html');
  await expect(layout.locator('.preview-page')).not.toHaveCount(1);
  await expect(layout.locator('.cv-bullet-text')).toHaveText(['Parent', ...kids]);
  await expect(layout.locator('.cv-sub-bullets .cv-bullet-text')).toHaveText(kids);
  const x = await layout.locator('.cv-bullet-text').evaluateAll(items => items.slice(0, 2).map(el => el.getBoundingClientRect().x));
  expect(x[1]).toBeGreaterThan(x[0]);
  const printPage = await context.newPage();
  try {
    await printPage.setContent('<!doctype html><html><head><base href="' + page.url() + '">' + await layout.innerHTML() + '</html>');
    const pdf = await printPage.pdf({ preferCSSPageSize: true });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const printed = await page.evaluate(async encoded => {
      const pdfjs = await import('/vendor/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs';
      const task = pdfjs.getDocument({ data: Uint8Array.from(atob(encoded), char => char.charCodeAt(0)) });
      try {
        const doc = await task.promise;
        const rows = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const data = await (await doc.getPage(n)).getTextContent();
          for (const item of data.items) {
            const match = item.str?.match(/(?:^|\s)(Parent|Child item \d+)$/u);
            if (match) rows.push({ label: match[1], x: item.transform[4] });
          }
        }
        return { pages: doc.numPages, rows };
      } finally {
        await task.destroy();
      }
    }, pdf.toString('base64'));
    expect(printed.pages).toBeGreaterThan(1);
    expect(printed.rows.map(row => row.label)).toEqual(['Parent', ...kids]);
    for (const row of printed.rows.slice(1)) {
      expect(row.x).toBeCloseTo(printed.rows[1].x, 1);
      expect(row.x).toBeGreaterThan(printed.rows[0].x);
    }
  } finally {
    await printPage.close();
  }
});

test('editable PDF import keeps the exact original available after reload', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Generate a synthetic text PDF without real resumes.');
  const generator = await context.newPage();
  await generator.setContent('<h1>Sample Engineer</h1><h2>Projects</h2><p>- First task</p><p style="margin-left:40px">- Second task</p>');
  const pdf = await generator.pdf();
  await generator.close();
  await page.goto('/?lang=vi');
  await page.locator('#file').setInputFiles(input('synthetic-original.pdf', 'application/pdf', pdf));
  await page.getByRole('button', { name: 'Tạo CV riêng từ tệp', exact: true }).click();
  await expect(page.locator('#documents option:checked')).toHaveText('synthetic-original');
  await expect.poll(async () => (await savedDraft(page)).sourcePDF).toBe('data:application/pdf;base64,' + pdf.toString('base64'));
  await page.reload();
  await panel(page, 'Xem trước');
  await expect(page.locator('#paper')).not.toHaveClass(/pdf-paper/u);
  await page.getByRole('button', { name: 'PDF gốc', exact: true }).click();
  const downloadLink = page.getByRole('link', { name: 'Tải PDF gốc', exact: true });
  const [download] = await Promise.all([page.waitForEvent('download'), downloadLink.click()]);
  expect(await readFile(await download.path())).toEqual(pdf);
});
