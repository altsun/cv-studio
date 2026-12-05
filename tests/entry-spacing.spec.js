import { expect, test } from '@playwright/test';

async function expectButtonSpacing(section) {
  const buttons = await section.getByRole('button').evaluateAll(elements => elements.map(element => {
    const { top, right, bottom, left } = element.getBoundingClientRect();
    return { label: element.textContent, top, right, bottom, left };
  }));

  for (const [index, first] of buttons.entries()) {
    for (const second of buttons.slice(index + 1)) {
      const horizontalGap = Math.max(0, second.left - first.right, first.left - second.right);
      const verticalGap = Math.max(0, second.top - first.bottom, first.top - second.bottom);
      expect(Math.hypot(horizontalGap, verticalGap), `${first.label} / ${second.label}`)
        .toBeGreaterThanOrEqual(8);
    }
  }
}

test('language section buttons keep at least 8px of space', async ({ page }) => {
  await page.goto('/?lang=en&mau=cong-nghe');
  await page.getByRole('button', { name: '+ Add section', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Languages', exact: true }).click();
  const addLanguage = page.getByRole('button', { name: '+ Add language', exact: true });
  await addLanguage.click();

  const section = addLanguage.locator('..');
  await expect(section.getByRole('button', { name: 'Delete entry', exact: true })).toHaveCount(2);
  await expectButtonSpacing(section);
});

const emptySections = ['Projects', 'Skills', 'Certifications', 'Education'];
const sectionActions = ['Lên', 'Xuống', 'Ẩn mục', 'Xóa mục'];

async function checkEmptySectionSpacing(page, { wrapped = false } = {}) {
  await page.goto('/?lang=vi');
  await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
  await page.locator('#new').click();

  for (const title of emptySections) {
    const summary = page.locator('#fields > details > summary').filter({ hasText: new RegExp('^' + title + '$') });
    await summary.click();
    const section = summary.locator('..');
    await expect(section.locator('.entry')).toHaveCount(0);
    const actions = sectionActions.map(name => section.getByRole('button', { name, exact: true }));
    const addEntry = section.getByRole('button', { name: '+ Thêm dòng', exact: true });
    for (const button of [...actions, addEntry]) await expect(button).toBeVisible();

    const boxes = await Promise.all(actions.map(button => button.boundingBox()));
    if (wrapped) {
      expect(Math.max(...boxes.map(box => box.y)), title + ': action buttons wrap')
        .toBeGreaterThan(Math.min(...boxes.map(box => box.y)));
    }
    const controlsBottom = Math.max(...boxes.map(box => box.y + box.height));
    const addBox = await addEntry.boundingBox();
    expect(addBox.y - controlsBottom, title + ': gap above + Thêm dòng').toBeGreaterThanOrEqual(8);
    await expectButtonSpacing(section);
  }
}

test('empty editor sections keep the add button clear of section actions', async ({ page }) => {
  await checkEmptySectionSpacing(page);
});

test('empty editor sections keep 8px below wrapped actions at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await checkEmptySectionSpacing(page, { wrapped: true });
});
