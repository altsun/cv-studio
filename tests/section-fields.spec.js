import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const blank = { title: '', date: '', organization: '', location: '', body: '' };
const legacyCV = {
  name: 'An Nguyen', role: 'Engineer', contacts: '', summary: '',
  sections: [
    { title: 'Skills', hidden: false, entries: [{ ...blank, title: 'Backend', body: 'Node.js' }] },
    { title: 'Certifications', hidden: false, entries: [{ ...blank, title: 'Cloud Certificate', date: '2024', location: 'Hanoi' }] },
    { title: 'Projects', hidden: false, entries: [{ ...blank, title: 'Inventory', organization: 'Platform Team' }] },
  ],
};

async function importFile(page, name, buffer, mimeType) {
  await page.locator('#file').setInputFiles({ name, buffer, mimeType });
  if (mimeType !== 'application/json') {
    await page.getByRole('button', { name: 'Create a separate resume from this file', exact: true }).click();
  }
}

function section(page, name) {
  return page.locator('#fields > details').filter({ has: page.locator('summary', { hasText: name }) });
}

test('legacy JSON keeps populated fields and new fields survive backup export and import', async ({ page }) => {
  await page.goto('/?lang=en');
  await expect(page.getByLabel('Full name')).toBeVisible();
  const backup = { format: 'cv-studio-v1', documents: [{
    label: 'Legacy CV', draft: legacyCV, versions: [{ label: 'v1', note: '', date: '2024-01-01', cv: legacyCV }],
  }] };
  await importFile(page, 'legacy.json', Buffer.from(JSON.stringify(backup)), 'application/json');
  const picker = page.locator('#documents');
  const documentOptions = picker.locator('option').filter({ hasText: /^Legacy CV$/ });
  await expect(documentOptions).toHaveCount(1);
  await expect(picker.locator('option:checked')).toHaveText('Legacy CV');

  const skills = section(page, 'Skills');
  await skills.locator('summary').click();
  await expect(skills.getByLabel('Skill group')).toHaveValue('Backend');
  await expect(skills.getByLabel('Skills list')).toHaveValue('Node.js');
  await expect(skills.getByLabel('Dates')).toHaveCount(0);

  const certification = section(page, 'Certifications');
  await certification.locator('summary').click();
  await expect(certification.getByLabel('Location')).toHaveValue('Hanoi');
  await certification.getByLabel('Expiration date').fill('2027');
  await certification.getByLabel('Credential ID').fill('CERT-456');
  await certification.getByLabel('Credential URL').fill('https://example.com/cert');

  const project = section(page, 'Projects');
  await project.locator('summary').click();
  await expect(project.getByLabel('Organization')).toHaveValue('Platform Team');
  await project.getByLabel('Project role').fill('Maintainer');
  await project.getByLabel('Technologies').fill('PostgreSQL');
  await project.getByLabel('Demo / source URL').fill('https://example.com/demo');

  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#backup').click()]);
  const buffer = await readFile(await download.path());
  const { documents } = JSON.parse(buffer);
  expect(documents.find(doc => doc.label === 'Legacy CV').versions[0].cv.sections).toEqual(legacyCV.sections);

  await importFile(page, download.suggestedFilename(), buffer, 'application/json');
  // setInputFiles starts the async file read; the old option still exists until it completes.
  await expect(documentOptions).toHaveCount(2);
  const restoredId = await documentOptions.last().getAttribute('value');
  await picker.selectOption(restoredId);
  await expect(picker).toHaveValue(restoredId);
  await project.locator('summary').click();
  await expect(project.getByLabel('Project role')).toHaveValue('Maintainer');
  await expect(project.getByLabel('Demo / source URL')).toHaveValue('https://example.com/demo');
  await page.reload();
  await expect(picker).toHaveValue(restoredId);
  await project.locator('summary').click();
  await expect(project.getByLabel('Technologies')).toHaveValue('PostgreSQL');
});

test('imports text, exports the print layout as PDF and imports that PDF', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright PDF output requires Chromium.');
  await page.route('**/app.js', async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace('frame.contentWindow.print();',
      "frame.dataset.printReady = 'true';");
    await route.fulfill({ response, body: source });
  });
  await page.goto('/?lang=en');
  await expect(page.getByLabel('Full name')).toBeVisible();
  await importFile(page, 'resume.txt', Buffer.from([
    'An Nguyen - Engineer', 'Projects', 'Technologies: PostgreSQL',
    'Demo / source URL: https://example.com/demo', 'Certifications', 'Credential ID: CERT-456',
    'Education', 'Field of study: Computer Science',
    'Awards', 'Engineering prize',
  ].join('\n')), 'text/plain');
  const project = section(page, 'Projects');
  await project.locator('summary').click();
  await expect(project.getByLabel('Technologies')).toHaveValue('PostgreSQL');
  await project.getByLabel('Project name').fill('Inventory');
  const certification = section(page, 'Certifications');
  await certification.locator('summary').click();
  await certification.getByLabel('Certification name').fill('Cloud Certificate');
  await certification.getByLabel('Issuer').fill('Cloud Provider');
  const education = section(page, 'Education');
  await education.locator('summary').click();
  await education.getByLabel('Degree').fill('Bachelor of Science');
  await education.getByLabel('School').fill('University');
  await education.getByRole('button', { name: '+ Add entry', exact: true }).click();
  await education.getByLabel('Degree').last().fill('Graduate Diploma');
  await education.getByRole('button', { name: '+ Add entry', exact: true }).click();
  await education.getByLabel('Degree').last().fill('Master of Science');
  await education.getByLabel('Field of study').last().fill('Engineering');

  await page.locator('#export').click();
  await page.getByRole('button', { name: 'Print draft PDF', exact: true }).click();
  const frame = page.locator('iframe[data-print-ready]');
  await expect(frame).toHaveCount(1);
  const layout = frame.contentFrame().locator('html');
  await expect(layout.getByText('Credential ID: CERT-456')).toBeVisible();
  await expect(layout.getByRole('link', { name: 'https://example.com/demo' })).toBeVisible();

  const printPage = await context.newPage();
  await printPage.setContent('<!doctype html><html><head><base href="' + page.url() + '">' + await layout.innerHTML() + '</html>');
  const pdf = await printPage.pdf({ preferCSSPageSize: true });
  await printPage.close();
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await importFile(page, 'printed.pdf', pdf, 'application/pdf');
  await project.locator('summary').click();
  await expect(project.getByLabel('Technologies')).toHaveValue('PostgreSQL');
  await expect(project.getByLabel('Demo / source URL')).toHaveValue('https://example.com/demo');
  await expect(section(page, 'Awards')).toHaveCount(1);
  await certification.locator('summary').click();
  await expect(certification.getByLabel('Certification name')).toHaveCount(1);
  await expect(certification.getByLabel('Certification name')).toHaveValue('**Cloud Certificate**');
  await expect(certification.getByLabel('Issuer')).toHaveValue('**Cloud Provider**');
  await expect(certification.getByLabel('Credential ID')).toHaveValue('CERT-456');
  await education.locator('summary').click();
  await expect(education.getByLabel('Degree')).toHaveCount(3);
  await expect(education.getByLabel('School').first()).toHaveValue('**University**');
  await expect(education.getByLabel('Field of study').first()).toHaveValue('Computer Science');
  await expect(education.getByLabel('Degree').nth(1)).toHaveValue('**Graduate Diploma**');
  await expect(education.getByLabel('Degree').last()).toHaveValue('**Master of Science**');
  await expect(education.getByLabel('Field of study').last()).toHaveValue('Engineering');
});
