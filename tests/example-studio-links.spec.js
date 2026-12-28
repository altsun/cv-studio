import { expect, test } from '@playwright/test';

const examples = [
  ['/mau-cv/cong-nghe/', '/?lang=vi&mau=cong-nghe'],
  ['/mau-cv/marketing/', '/?lang=vi&mau=marketing'],
  ['/mau-cv/ke-toan/', '/?lang=vi&mau=ke-toan'],
  ['/en/mau-cv/cong-nghe/', '/?lang=en&mau=cong-nghe'],
  ['/en/mau-cv/marketing/', '/?lang=en&mau=marketing'],
  ['/en/mau-cv/ke-toan/', '/?lang=en&mau=ke-toan'],
];

for (const [path, destination] of examples) {
  test(`Studio link preserves the language and template on ${path}`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator('.example-actions a.primary');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', destination);
    await expect(link).toHaveJSProperty('href', new URL(destination, page.url()).href);
  });
}
