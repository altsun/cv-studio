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

test('move uses a final position, keeps the section active, and supports undo and redo', async ({ page, context }) => {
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
  const storedTitle = () => page.evaluate(() => {
    const value = JSON.parse(localStorage.getItem('cv-studio-workspace-v2'));
    return value.documents.find(cv => cv.id === value.active).draft.sections[1].title;
  });
  await expect.poll(storedTitle).toBe('Projects');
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
  try {
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(sections.nth(1)).toHaveText('Languages');
    await expect(page.locator('#status')).not.toContainText('Saved at');
    await expect(page.locator('#workspace-pending')).toContainText('Saving…');
    expect(await storedTitle()).toBe('Projects');
  } finally {
    await writer.evaluate(() => window.releaseWorkspaceLockForTest());
  }
  await expect.poll(storedTitle).toBe('Languages');
  await expect(page.locator('#status')).toContainText('Saved at');
  await page.reload();
  await expect(sections.nth(1)).toHaveText('Languages');
});

test('the move panel fits at 320px with long source and destination titles', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?lang=en');
  const longTitle = 'Specialization'.repeat(12);
  const projects = page.locator('#editor-section-1');
  await projects.locator('summary').click();
  await projects.getByLabel('Section name').fill(longTitle);

  for (const [source, position, destination] of [
    ['Languages', 6, 1], // Long destination option.
    [longTitle, 2, 5],  // Long source label.
  ]) {
    await page.getByRole('button', { name: 'Section outline' }).click();
    const dialog = page.getByRole('dialog', { name: 'Section outline' });
    await dialog.getByRole('button', { name: `Move to… ${source} (${position})`, exact: true }).click();
    const select = dialog.getByRole('combobox', { name: `New position for ${source}` });
    await expect(select).toBeFocused();
    await select.selectOption(String(destination));
    const apply = dialog.getByRole('button', { name: 'Move section', exact: true });
    await expect(apply).toBeEnabled();

    const layout = await dialog.evaluate(element => ({
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
      left: element.getBoundingClientRect().left,
      right: element.getBoundingClientRect().right,
      controls: [...element.querySelectorAll('.outline-move-panel, .outline-move-panel label, .outline-move-panel select, .outline-move-panel button')]
        .map(control => ({ left: control.getBoundingClientRect().left, right: control.getBoundingClientRect().right })),
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
    for (const control of layout.controls) {
      expect(control.left).toBeGreaterThanOrEqual(layout.left);
      expect(control.right).toBeLessThanOrEqual(layout.right);
    }
    await dialog.press('Escape');
    await expect(dialog).toBeHidden();
  }
});
