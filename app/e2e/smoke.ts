// Run the prover smoke test in a real headless browser.
//   (start the dev server first)   node e2e/smoke.ts
import { chromium } from 'playwright';

// Pass a query string to try other settings, for example: node e2e/smoke.ts '?threads=1'
const url = (process.env.APP_URL ?? 'http://localhost:5199') + '/smoke.html' + (process.argv[2] ?? '');
const browser = await chromium.launch();
const page = await browser.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.goto(url);
await page.waitForFunction(() => window.__smoke !== undefined, null, { timeout: 180_000 });
const result = await page.evaluate(() => window.__smoke);
console.log(JSON.stringify(result));
if (errors.length) console.log('page errors:\n  ' + errors.slice(0, 6).join('\n  '));
await browser.close();
process.exit(result?.ok ? 0 : 1);
