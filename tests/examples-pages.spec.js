import { expect, test } from '@playwright/test';

test('example library and detail pages expose previews and editor links', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/mau-cv/');
  await expect(page.getByRole('heading', { name: 'Tạo CV theo ngành', exact: true })).toBeVisible();
  await expect(page.locator('.example-card')).toHaveCount(3);
  await expect(page.locator('.example-card').first().getByText('Nguyễn Minh Anh', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Xem mẫu →', exact: true }).first().click();
  await expect(page).toHaveURL(/\/mau-cv\/cong-nghe\/$/);
  await expect(page.getByRole('heading', { name: 'Mẫu CV Công nghệ', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Dùng mẫu này trong CV Studio', exact: true }))
    .toHaveAttribute('href', '/?lang=vi&mau=cong-nghe');
  await expect(page.locator('.site-footer')).toContainText('Dữ liệu CV được lưu trong trình duyệt');
});

test('example pages switch language and expose a compact mobile menu', async ({ page }) => {
  await page.goto('/mau-cv/');
  await page.locator('.static-mobile-menu summary').click();
  await expect(page.locator('.static-menu-panel')).toContainText('Studio');
  await page.locator('.static-menu-panel').getByText('English', { exact: true }).click();
  await expect(page).toHaveURL(/\/en\/mau-cv\/$/);
  await expect(page.getByRole('heading', { name: 'Resume Examples by Industry', exact: true })).toBeVisible();
});

for (const { language, path } of [
  { language: 'vi', path: '/mau-cv/' },
  { language: 'en', path: '/en/mau-cv/' },
]) {
  for (const key of ['Enter', 'Space']) {
    test(`${language} mobile menu supports ${key} keyboard activation`, async ({ page }) => {
      await page.goto(path);
      const menu = page.locator('.static-mobile-menu');
      const summary = menu.locator('summary');

      await expect(menu).toHaveJSProperty('open', false);
      await summary.focus();
      await summary.press(key);
      await expect(menu).toHaveJSProperty('open', true);

      await summary.press(key);
      await expect(menu).toHaveJSProperty('open', false);

      await summary.press(key);
      await expect(menu).toHaveJSProperty('open', true);
      await page.keyboard.press('Tab');
      const studioLink = menu.getByRole('link', { name: 'Studio', exact: true });
      await expect(studioLink).toBeVisible();
      await expect(studioLink).toHaveJSProperty('tabIndex', 0);
      // WebKit's mobile emulation does not tab through links unless the host
      // enables full keyboard access, so explicitly focus this native link.
      if (test.info().project.name === 'mobile-webkit') await studioLink.focus();
      await expect(studioLink).toBeFocused();
      await studioLink.press('Enter');

      const destination = new URL(page.url());
      expect(destination.pathname).toBe('/');
      expect(destination.searchParams.get('lang')).toBe(language);
      const otherLanguage = language === 'vi' ? 'en' : 'vi';
      expect(destination.searchParams.get('lang')).not.toBe(otherLanguage);
    });
  }
}

test('example navigation never links to an undefined route', async ({ page }) => {
  await page.goto('/en/mau-cv/cong-nghe/');
  await expect(page.locator('a[href="undefined"]')).toHaveCount(0);
  await expect(page.locator('.brand')).toHaveAttribute('href', '/?lang=en');
  await expect(page.locator('.site-nav a').first()).toHaveAttribute('href', '/?lang=en');
  await expect(page.locator('.site-nav a').nth(1)).toHaveAttribute('href', '/en/mau-cv/');
});
