import { expect, test } from '@playwright/test';

for (const width of [320, 390, 414]) {
  test(`section outline keeps tappable controls and opens a result at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/?lang=en');
    await page.getByRole('button', { name: 'Section outline' }).click();
    const dialog = page.getByRole('dialog', { name: 'Section outline' });
    await dialog.getByRole('searchbox', { name: 'Find a section' }).fill('projects');
    const open = dialog.getByRole('button', { name: '2. Projects', exact: true });
    const move = dialog.getByRole('button', { name: 'Move to… Projects (2)', exact: true });
    await expect(open).toBeVisible();
    const left = await open.boundingBox();
    const right = await move.boundingBox();
    expect(right.x - left.x - left.width).toBeGreaterThanOrEqual(8);
    expect(left.height).toBeGreaterThanOrEqual(44);
    expect(right.height).toBeGreaterThanOrEqual(44);
    expect(right.x + right.width).toBeLessThanOrEqual(width);
    await open.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#editor-section-1')).toHaveAttribute('open', '');
    await expect(page.locator('#editor-section-1 > summary')).toBeFocused();
    await expect(page.getByLabel('Section name').filter({ visible: true }).first()).toHaveValue('Projects');
  });
}

test('move uses a final position, keeps the section active, and supports undo and redo', async ({ page }) => {
  await page.goto('/?lang=en');
  const sections = page.locator('#fields > details[id^="editor-section-"] > summary');
  await expect(sections.nth(5)).toHaveText('Languages');
  await page.getByRole('button', { name: 'Section outline' }).click();
  const dialog = page.getByRole('dialog', { name: 'Section outline' });
  await dialog.getByRole('button', { name: 'Move to… Languages (6)', exact: true }).click();
  const select = dialog.getByRole('combobox', { name: 'New position for Languages' });
  await expect(select).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Move section', exact: true })).toBeDisabled();
  await select.selectOption('1');
  await dialog.getByRole('button', { name: 'Move section', exact: true }).click();
  await expect(sections.nth(1)).toHaveText('Languages');
  await expect(sections.nth(2)).toHaveText('Projects');
  await expect(sections.nth(1)).toBeFocused();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(sections.nth(5)).toHaveText('Languages');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(sections.nth(1)).toHaveText('Languages');
  await page.reload();
  await expect(sections.nth(1)).toHaveText('Languages');
});
