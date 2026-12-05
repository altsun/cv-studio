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
  });
});

test('mobile menu holds navigation and language while primary actions stay in the header', async ({ page }) => {
  await page.goto('/?lang=en&mau=cong-nghe');
  await expect(page.locator('#save')).toBeVisible();
  await expect(page.locator('#export')).toBeVisible();

  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('complementary', { name: 'Menu' })).toBeVisible();
  await page.locator('#mobile-language').selectOption('vi');
  await expect(page.getByLabel('Họ tên')).toHaveValue('Nguyễn Minh Anh');
});
