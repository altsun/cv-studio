import { expect, test } from '@playwright/test';

function relativeLuminance(rgb) {
  const [red, green, blue] = rgb.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

async function expectTextContrast(tab, state) {
  const { color, backgroundColor } = await tab.evaluate(element => {
    const style = getComputedStyle(element);
    return { color: style.color, backgroundColor: style.backgroundColor };
  });
  const luminances = [color, backgroundColor].map(cssColor => {
    // The tabs currently use solid, opaque sRGB colors.
    const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(cssColor);
    expect(match, `Expected an opaque RGB color, got ${cssColor}`).not.toBeNull();
    return relativeLuminance(match.slice(1).map(Number));
  });
  const ratio = (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
  expect(ratio, `${state}: ${color} on ${backgroundColor} (${ratio.toFixed(2)}:1)`)
    .toBeGreaterThanOrEqual(4.5);
}

async function expectActivePanel(page, active, inactive) {
  await expect(page.locator('#tab-' + active)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#tab-' + inactive)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#' + active + '-panel')).toBeVisible();
  await expect(page.locator('#' + inactive + '-panel')).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?lang=vi&mau=cong-nghe');
  await expect(page.getByLabel('Họ tên', { exact: true })).toHaveValue('Nguyễn Minh Anh');
});

test('touch switches panels and displays the sample CV', async ({ page }) => {
  const editor = page.locator('#tab-editor');
  const preview = page.locator('#tab-preview');
  await expectActivePanel(page, 'editor', 'preview');
  await expectTextContrast(editor, 'selected editor');
  await expectTextContrast(preview, 'unselected preview');

  await preview.tap();
  await expectActivePanel(page, 'preview', 'editor');
  const sampleHeading = page.locator('#paper').getByRole('heading', {
    name: 'Nguyễn Minh Anh - Kỹ sư phần mềm',
    exact: true,
  });
  await expect(sampleHeading).toBeVisible();
  await expectTextContrast(preview, 'selected preview');
  await expectTextContrast(editor, 'unselected editor');

  await editor.tap();
  await expectActivePanel(page, 'editor', 'preview');
});

test.describe('mouse and keyboard at the mobile viewport', () => {
  // Use the same narrow viewport with mouse and keyboard capabilities.
  test.use({ hasTouch: false, isMobile: false });

  test('selected and unselected tabs keep AA text contrast on hover', async ({ page }) => {
    const editor = page.locator('#tab-editor');
    const preview = page.locator('#tab-preview');
    for (const tab of [editor, preview]) {
      await tab.hover();
      expect(await tab.evaluate(element => element.matches(':hover'))).toBe(true);
      await expectTextContrast(tab, 'hover before switching');
    }

    await preview.click();
    await expectActivePanel(page, 'preview', 'editor');
    for (const tab of [preview, editor]) {
      await tab.hover();
      expect(await tab.evaluate(element => element.matches(':hover'))).toBe(true);
      await expectTextContrast(tab, 'hover after switching');
    }
  });

  test('keyboard focus is visible and both tabs can be activated', async ({ page }) => {
    const editor = page.locator('#tab-editor');
    const preview = page.locator('#tab-preview');

    await editor.focus();
    await page.keyboard.press('Tab');
    for (const [tab, key, active, inactive] of [
      [preview, 'Enter', 'preview', 'editor'],
      [editor, 'Space', 'editor', 'preview'],
    ]) {
      await expect(tab).toBeFocused();
      expect(await tab.evaluate(element => element.matches(':focus-visible'))).toBe(true);
      await expect(tab).toHaveCSS('outline-style', 'solid');
      expect(parseFloat(await tab.evaluate(element => getComputedStyle(element).outlineWidth)))
        .toBeGreaterThan(0);
      await expectTextContrast(tab, 'focused before activation');
      await page.keyboard.press(key);
      await expectActivePanel(page, active, inactive);
      await expectTextContrast(tab, 'focused after activation');
      if (active === 'preview') await page.keyboard.press('Shift+Tab');
    }
  });
});
