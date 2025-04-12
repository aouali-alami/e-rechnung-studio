import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The main flow end to end against the running stack (API, worker, validator, sidecars):
 * sign up -> company data -> customer -> invoice -> finalize -> live validation ->
 * download -> upload a received e-invoice -> readable view.
 */
const here = dirname(fileURLToPath(import.meta.url));
const suiteFile = join(
  here,
  '..',
  '..',
  '..',
  '.tools',
  'xrechnung-testsuite',
  'instances',
  'standard',
  '01.01a-INVOICE_ubl.xml',
);

test('create, finalize, validate, download, receive', async ({ page }) => {
  test.setTimeout(180_000);
  const email = `e2e-${Date.now()}@example.test`;

  await page.addInitScript(() => localStorage.setItem('ers-language', 'en'));
  await page.goto('/signup');
  await page.getByLabel('Company name').fill('E2E Werkstatt GmbH');
  await page.getByLabel('Your name').fill('Erika Test');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill('e2e-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Your company details' })).toBeVisible();
  await page.getByLabel('Street and number').fill('Musterstraße 1');
  await page.getByLabel('Postcode').fill('12345');
  await page.getByLabel('City').fill('Musterstadt');
  await page.getByLabel('VAT ID').fill('DE123456789');
  await page.getByLabel('Contact person').fill('Erika Test');
  await page.getByLabel('Phone').fill('+49 30 123456');
  await page.getByLabel('Email').fill('rechnung@e2e.example');
  await page.getByLabel('IBAN').fill('DE75512108001245126199');
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByRole('heading', { name: /Hello Erika/ })).toBeVisible();

  await page.getByRole('link', { name: 'Customers' }).first().click();
  await page.getByRole('button', { name: 'New customer' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Stadt Beispielstadt');
  await dialog.getByLabel('Street and number').fill('Rathausplatz 1');
  await dialog.getByLabel('Postcode').fill('54321');
  await dialog.getByLabel('City').fill('Beispielstadt');
  await dialog.getByLabel('Public sector customer (authority, municipality)').check();
  await dialog.getByLabel('Leitweg-ID').fill('04011000-12345-06');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Stadt Beispielstadt' })).toBeVisible();

  await page.goto('/invoices/new');
  await page.getByRole('button', { name: /^Customer/ }).click();
  await page.getByRole('option', { name: /Stadt Beispielstadt/ }).click();
  await expect(page.getByLabel('Buyer reference')).toHaveValue('04011000-12345-06');
  await page.getByLabel('Item 1').fill('Beratung');
  await page.getByLabel('Quantity').fill('8');
  await page.getByLabel('Net unit price').fill('95');
  await expect(page.getByText('€904.40').first()).toBeVisible();
  await expect(page.getByText('Draft saved')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Everything required for XRechnung is complete.')).toBeVisible();

  await page.getByRole('button', { name: 'Finalize' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finalize' }).click();
  await expect(page.getByRole('heading', { name: /Invoice RE-\d{4}-00001/ })).toBeVisible({
    timeout: 15_000,
  });

  // The seal turns valid when the worker reports the KoSIT result through the subscription.
  await expect(page.getByRole('status').filter({ hasText: 'Valid' })).toBeVisible({
    timeout: 120_000,
  });
  const download = page.getByRole('link', { name: 'Download' }).first();
  await expect(download).toBeVisible();
  const response = await page.request.get((await download.getAttribute('href')) ?? '');
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain(
    'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  );

  test.skip(!existsSync(suiteFile), 'official test suite not downloaded (npm run tools:fetch)');
  await page.getByRole('link', { name: 'Received invoices' }).first().click();
  await page.locator('input[type=file]').setInputFiles(suiteFile);
  await expect(page.getByText(/1 file uploaded/)).toBeVisible();
  await page.getByRole('link', { name: '[Seller name]' }).first().click({ timeout: 60_000 });
  await expect(page.getByRole('article', { name: 'Invoice document' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText('The validator accepted the document.')).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole('tab', { name: 'Raw XML' }).click();
  await expect(page.getByText('urn:cen.eu:en16931:2017').first()).toBeVisible();
});
