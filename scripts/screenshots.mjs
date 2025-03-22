#!/usr/bin/env node
/**
 * Takes screenshots of the main screens at 1440 / 768 / 375 px, light and dark,
 * German and English, for visual review. Needs the running app with demo data.
 *
 *   node scripts/screenshots.mjs [webUrl] [outDir] [--only=desktop-light-de]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(join(process.cwd(), 'apps', 'web', 'package.json'));
const { chromium } = require('@playwright/test');

const WEB = process.argv[2] ?? 'http://localhost:5173';
const OUT = process.argv[3] ?? '.tools/screenshots';
const only = process.argv.find((argument) => argument.startsWith('--only='))?.slice(7);
const pagesArgument = process.argv.find((argument) => argument.startsWith('--pages='))?.slice(8);

const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 375, height: 812 },
};
const screens = [
  ['login', '/login', { auth: false }],
  ['dashboard', '/'],
  ['invoices', '/invoices'],
  ['invoice-detail', 'FIRST_FINAL_INVOICE'],
  ['editor', 'FIRST_DRAFT_EDIT'],
  ['received', '/received'],
  ['received-detail', 'FIRST_RECEIVED'],
  ['validate', '/validate'],
  ['customers', '/customers'],
  ['products', '/products'],
  ['archive', '/archive'],
  ['settings', '/settings'],
].filter(([name]) => !pagesArgument || pagesArgument.split(',').includes(name));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();

async function resolveTargets(page) {
  const token = await page.evaluate(async () => {
    const response = await fetch('/auth/refresh', { method: 'POST', credentials: 'include' });
    return (await response.json()).accessToken;
  });
  const gql = async (query) =>
    (
      await (
        await fetch(new URL('/graphql', WEB), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ query }),
        })
      ).json()
    ).data;
  const finals = await gql(
    '{ invoices(first: 30, filter: { status: SENT }) { edges { node { id } } } }',
  );
  const drafts = await gql(
    '{ invoices(first: 5, filter: { status: DRAFT }) { edges { node { id } } } }',
  );
  const received = await gql('{ receivedInvoices(first: 5) { edges { node { id } } } }');
  return {
    FIRST_FINAL_INVOICE: `/invoices/${finals.invoices.edges[0]?.node.id}`,
    FIRST_DRAFT_EDIT: `/invoices/${drafts.invoices.edges[0]?.node.id}/edit`,
    FIRST_RECEIVED: `/received/${received.receivedInvoices.edges.at(-1)?.node.id}`,
  };
}

for (const [viewportName, viewport] of Object.entries(viewports)) {
  for (const theme of ['light', 'dark']) {
    for (const language of ['de', 'en']) {
      const variant = `${viewportName}-${theme}-${language}`;
      if (only && !only.split(',').includes(variant)) continue;
      const context = await browser.newContext({
        viewport,
        colorScheme: theme,
        locale: language === 'de' ? 'de-DE' : 'en-GB',
      });
      await context.addInitScript(
        ([themeValue, languageValue]) => {
          localStorage.setItem('ers-theme', themeValue);
          localStorage.setItem('ers-language', languageValue);
        },
        [theme, language],
      );
      const page = await context.newPage();
      await page.goto(`${WEB}/login`);
      await page.getByLabel(/E-Mail|Email/).fill('demo@erechnung.dev');
      await page.getByLabel(/Passwort|Password/).fill('demo1234');
      await page.getByRole('button', { name: /Anmelden|Log in/ }).click();
      await page.waitForURL(`${WEB}/`);
      const targets = await resolveTargets(page);
      for (const [name, path, options] of screens) {
        if (options?.auth === false) {
          const anonymous = await browser.newContext({
            viewport,
            colorScheme: theme,
            locale: language === 'de' ? 'de-DE' : 'en-GB',
          });
          await anonymous.addInitScript(
            ([themeValue, languageValue]) => {
              localStorage.setItem('ers-theme', themeValue);
              localStorage.setItem('ers-language', languageValue);
            },
            [theme, language],
          );
          const anonymousPage = await anonymous.newPage();
          await anonymousPage.goto(`${WEB}${path}`);
          await anonymousPage.waitForTimeout(800);
          await anonymousPage.screenshot({
            path: join(OUT, `${variant}-${name}.png`),
            fullPage: true,
          });
          await anonymous.close();
          continue;
        }
        await page.goto(`${WEB}${targets[path] ?? path}`);
        await page.waitForLoadState('networkidle').catch(() => undefined);
        await page.waitForTimeout(900);
        await page.screenshot({ path: join(OUT, `${variant}-${name}.png`), fullPage: true });
      }
      await context.close();
      console.log(`screenshots ${variant} done`);
    }
  }
}
await browser.close();
