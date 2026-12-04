import { expect, test } from '@playwright/test';

test('language section buttons keep at least 8px of space', async ({ page }) => {
  await page.goto('/?lang=en&mau=cong-nghe');
  await page.getByRole('button', { name: '+ Add section', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Languages', exact: true }).click();
  const addLanguage = page.getByRole('button', { name: '+ Add language', exact: true });
  await addLanguage.click();

  const section = addLanguage.locator('..');
  await expect(section.getByRole('button', { name: 'Delete entry', exact: true })).toHaveCount(2);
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
});
