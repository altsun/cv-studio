import { expect, test } from '@playwright/test';

test.describe('desktop workspace', () => {
  test.use({ viewport: { width: 1366, height: 900 }, hasTouch: false, isMobile: false });

  test('keeps separator ARIA values in pixels across keyboard changes and resize', async ({ page }) => {
    await page.goto('/?lang=en&mau=cong-nghe');

    const workspace = page.locator('#workspace');
    const splitter = page.getByRole('separator', { name: 'Resize panels' });
    const readState = async () => {
      const layout = await workspace.evaluate(element => ({
        width: element.getBoundingClientRect().width,
        editorWidth: parseFloat(getComputedStyle(element).getPropertyValue('--editor-width')),
      }));
      return {
        ...layout,
        min: Number(await splitter.getAttribute('aria-valuemin')),
        max: Number(await splitter.getAttribute('aria-valuemax')),
        now: Number(await splitter.getAttribute('aria-valuenow')),
      };
    };
    const verifyPixelRange = async () => {
      const state = await readState();
      expect(state.min).toBe(520);
      expect(state.max).toBe(Math.floor(Math.max(520, Math.min(760, state.width - 531))));
      expect(state.now).toBe(Math.round(state.editorWidth));
      expect(state.now).not.toBe(Math.round(state.editorWidth / state.width * 100));
      expect(state.now).toBeGreaterThanOrEqual(state.min);
      expect(state.now).toBeLessThanOrEqual(state.max);
      return state;
    };

    await verifyPixelRange();
    await splitter.focus();
    await page.keyboard.press('Home');
    expect((await readState()).now).toBe(520);
    await page.keyboard.press('End');
    const max = (await readState()).max;
    expect((await readState()).now).toBe(max);
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    expect((await readState()).now).toBe(544);
    const savedWidth = (await readState()).editorWidth;

    await page.reload();
    expect((await verifyPixelRange()).editorWidth).toBe(savedWidth);

    await page.setViewportSize({ width: 1120, height: 900 });
    await expect.poll(async () => {
      const state = await readState();
      return state.max === Math.floor(Math.max(520, Math.min(760, state.width - 531)));
    }).toBe(true);
    const dynamicBound = await verifyPixelRange();
    expect(dynamicBound.max).toBeLessThan(760);
    expect(dynamicBound.max).toBe(Math.floor(dynamicBound.width - 531));
  });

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
    await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.round(after)));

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
