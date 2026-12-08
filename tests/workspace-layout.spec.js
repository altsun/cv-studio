import { expect, test } from '@playwright/test';

test.describe('desktop workspace', () => {
  test.use({ viewport: { width: 1366, height: 900 }, hasTouch: false, isMobile: false });

  test('remembers the split and switches to focused editing', async ({ page }) => {
    await page.goto('/?lang=en&mau=cong-nghe');
    await expect(page.getByLabel('Full name')).toHaveValue('Nguyễn Minh Anh');

    const workspace = page.locator('#workspace');
    const splitter = page.getByRole('separator', { name: 'Resize panels' });
    const before = await workspace.evaluate(element => element.firstElementChild.getBoundingClientRect().width);

    const box = await splitter.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 40, box.y + box.height / 2);
    await page.mouse.up();
    const after = await workspace.evaluate(element => element.firstElementChild.getBoundingClientRect().width);
    expect(after).toBeLessThan(before - 30);

    await page.reload();
    const restored = await workspace.evaluate(element => element.firstElementChild.getBoundingClientRect().width);
    expect(Math.abs(restored - after)).toBeLessThan(2);

    await page.getByRole('button', { name: 'Focus editor' }).click();
    await expect(page.locator('#preview-panel')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Focus editor' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Focus editor' }).click();
    await expect(page.locator('#preview-panel')).toBeVisible();
    await expect(page.locator('#save')).toBeVisible();
    await expect(page.locator('#new svg')).toHaveCount(1);

    const paper = page.locator('#paper');
    const fullWidth = await paper.evaluate(element => element.getBoundingClientRect().width);
    await page.getByRole('button', { name: 'Zoom out preview' }).click();
    await expect.poll(() => paper.evaluate(element => element.getBoundingClientRect().width))
      .toBeLessThan(fullWidth - 5);
    await page.getByRole('button', { name: 'Fit width' }).click();

    await page.getByRole('button', { name: 'Save version' }).click();
    await expect(page.getByRole('dialog')).toHaveAttribute('data-size', 'small');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.locator('#history').click();
    await expect(page.getByRole('dialog')).toHaveAttribute('data-size', 'wide');
  });
});

test('mobile menu holds navigation and language while primary actions stay in the header', async ({ page }) => {
  await page.goto('/?lang=en&mau=cong-nghe');
  await expect(page.locator('#save')).toBeVisible();
  await expect(page.locator('#export')).toBeVisible();

  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.getByRole('complementary', { name: 'Menu' });
  await expect(menu).toBeVisible();
  for (const name of ['New resume', 'Duplicate', 'Delete resume', 'Import file', 'Export this CV (JSON)', 'Back up all', 'History', 'Analyze resume with AI', 'Job application', 'Share resume', 'Analytics']) {
    await expect(menu.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await page.locator('#mobile-language').selectOption('vi');
  await expect(page.getByLabel('Họ tên')).toHaveValue('Nguyễn Minh Anh');

  await menu.getByRole('button', { name: 'Lịch sử', exact: true }).click();
  const dialogBox = await page.getByRole('dialog').boundingBox();
  const viewport = page.viewportSize();
  expect(dialogBox.width).toBeCloseTo(viewport.width, 0);
  expect(dialogBox.height).toBeCloseTo(viewport.height, 0);
});

test('empty workspace shows onboarding and section navigation', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cv-studio-v1', JSON.stringify({ documents: [], active: null }));
  });
  await page.goto('/?lang=en');
  await expect(page.getByRole('heading', { name: 'Start in three steps' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Resume sections' })).toBeHidden();
});
