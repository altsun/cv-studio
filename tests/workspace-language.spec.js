import { expect, test } from '@playwright/test';

const labels = {
  en: { language: 'Language', name: 'Full name', role: 'Role', summary: 'Summary 65 characters · 1 lines', save: 'Save version' },
  vi: { language: 'Ngôn ngữ', name: 'Họ tên', role: 'Vị trí', summary: 'Giới thiệu 65 ký tự · 1 dòng', save: 'Lưu phiên bản' },
};

for (const mobile of [false, true]) {
  test.describe(mobile ? 'mobile workspace' : 'desktop workspace', () => {
    if (!mobile) test.use({ viewport: { width: 1366, height: 900 }, hasTouch: false, isMobile: false });

    test('switching languages synchronizes both selectors without translating the sample', async ({ page }) => {
      await page.goto('/?lang=en&mau=cong-nghe');
      const desktopLanguage = page.locator('#language');
      const mobileLanguage = page.locator('#mobile-language');
      const selector = mobile ? mobileLanguage : desktopLanguage;
      const editor = page.locator('#editor-info');

      for (const [index, lang] of ['en', 'vi', 'en'].entries()) {
        if (mobile) await page.locator('#mobile-menu').click();
        await expect(selector).toBeVisible();
        if (index) await selector.selectOption(lang);

        const expected = labels[lang];
        await expect(desktopLanguage).toHaveValue(lang);
        await expect(mobileLanguage).toHaveValue(lang);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(selector).toHaveAccessibleName(expected.language);
        if (mobile) {
          await page.keyboard.press('Escape');
          await expect(mobileLanguage).toBeHidden();
        }

        await expect(page.locator('#save')).toHaveAccessibleName(expected.save);
        await expect(editor.getByRole('textbox', { name: expected.name, exact: true })).toHaveValue('Nguyễn Minh Anh');
        await expect(editor.getByRole('textbox', { name: expected.role, exact: true })).toHaveValue('Software Engineer');
        await expect(editor.getByRole('textbox', { name: expected.summary, exact: true })).toHaveValue(
          'Software engineer focused on API development and test automation.'
        );
        const contact = lang === 'en' ? 'Contact 28 characters · 1 lines' : 'Liên hệ 28 ký tự · 1 dòng';
        await expect(editor.getByRole('textbox', { name: contact, exact: true })).toHaveValue('Hanoi • minh.anh@example.com');
        const experience = page.locator('#editor-section-0').getByRole('textbox', { includeHidden: true });
        expect(await experience.evaluateAll(fields => fields.map(field => field.value))).toEqual([
          'Experience',
          'Software Engineer',
          '2022 – 2025',
          'Platform Team',
          'Hanoi',
          '- Designed APIs for data ingestion.\n- Added automated tests for core business workflows.',
        ]);
      }
    });
  });
}
