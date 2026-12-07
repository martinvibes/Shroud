// Drive the real app in a headless browser against a local fork of X Layer, and save screenshots.
//
//   anvil --fork-url https://rpc.xlayer.tech --port 8546 --chain-id 196      (terminal 1)
//   pnpm --filter @shroud/app dev:fork                                       (terminal 2)
//   node e2e/run.ts                                                          (terminal 3)
//
// `dev:fork` points the app at the fork. Plain `dev` uses mainnet now that Shroud is deployed there.
//
// Two other ways to run it, each with APP_URL set to where the app is then served:
//   APP_DIST=<folder>   the production build, on any static file server serving that folder
//   APP_DEWEB=1         the production build published to DeWEB on the fork, served from the
//                       chain by `node scripts/deweb-serve.ts --local` in sdk/
//
// It sets up a fresh pool, then walks three people through opening accounts, a deposit, a hidden
// payment, a pay run and collecting, checks the auditor view, and photographs each screen.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const APP = process.env.APP_URL ?? 'http://localhost:5199';
const shots = path.join(here, 'shots');
fs.mkdirSync(shots, { recursive: true });
// Start from an empty folder, so every screenshot in it is from this run.
for (const f of fs.readdirSync(shots)) if (f.endsWith('.png')) fs.rmSync(path.join(shots, f));

const aliceKey = generatePrivateKey();
const bobKey = generatePrivateKey();
const carolKey = generatePrivateKey();
const alice = privateKeyToAccount(aliceKey).address;
const bob = privateKeyToAccount(bobKey).address;
const carol = privateKeyToAccount(carolKey).address;

console.log('setting up a pool on the fork');
execFileSync('node', ['scripts/dev-fork.ts', alice, bob, carol], { cwd: path.join(root, 'sdk'), stdio: 'ignore' });
const operatorKey = fs.readFileSync(path.join(root, 'deployments/local-operator.key'), 'utf8').trim();

// The production build is made here, after the setup, because the pool addresses are compiled
// into it.
if (process.env.APP_DIST) {
  console.log('building the app into ' + process.env.APP_DIST);
  execFileSync('npx', ['vite', 'build', '--outDir', process.env.APP_DIST, '--emptyOutDir'], { cwd: path.join(root, 'app'), stdio: 'ignore', env: { ...process.env, VITE_DEPLOYMENT: 'local' } });
}
if (process.env.APP_DEWEB) {
  console.log('publishing the app to DeWEB on the fork (a few hundred transactions)');
  execFileSync('node', ['scripts/deweb.ts', '--local', '--build', '--broadcast'], { cwd: path.join(root, 'sdk'), stdio: 'ignore' });
}

const browser = await chromium.launch();
const errors: string[] = [];
// The app should talk to its own origin and to the chain, and to nobody else.
const rpcOrigin = new URL((JSON.parse(fs.readFileSync(path.join(root, 'deployments/local.json'), 'utf8')) as { rpc: string }).rpc).origin;
const outside = new Set<string>();
const open = async (key?: string, viewport = { width: 1280, height: 900 }) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(e.message));
  // Anything the page's content security policy blocked is a failure too.
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errors.push(m.text());
  });
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(APP).origin && url.origin !== rpcOrigin) outside.add(url.origin);
  });
  await page.goto(APP + '/' + (key ? '?dev=' + key : ''));
  return page;
};
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true });
/** What is on screen now, for pages whose scenes are driven by scrolling. */
const view = async (page: Page, name: string) => {
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(shots, name + '.png') });
};
const step = (s: string) => console.log('- ' + s);

async function openAccount(page: Page) {
  await page.getByRole('button', { name: 'Sign to unlock' }).click();
  await page.getByRole('button', { name: 'Open my account' }).click();
  try {
    await page.getByText('Hidden balance').waitFor({ timeout: 60_000 });
  } catch (e) {
    await shot(page, 'fail-open-account');
    console.log('page text at failure:\n' + (await page.locator('main').innerText()).slice(0, 600));
    throw e;
  }
}

step('landing page');
const visitor = await open();
await visitor.getByRole('heading', { level: 1 }).waitFor();
await visitor.getByText('On chain right now').waitFor({ timeout: 60_000 });
await view(visitor, '01-landing');
await visitor.mouse.wheel(0, 1150);
await view(visitor, '01-landing-covered');
await visitor.getByRole('button', { name: 'The auditor' }).click();
await view(visitor, '02-landing-auditor');

step('Bob and Carol open accounts');
const b = await open(bobKey);
await openAccount(b);
const c = await open(carolKey);
await openAccount(c);

step('Alice unlocks and opens an account');
const a = await open(aliceKey);
await a.getByRole('button', { name: 'Sign to unlock' }).waitFor();
await shot(a, '03-unlock');
await openAccount(a);

step('Alice gets 100 test dollars from the practice pool, then deposits 60');
await a.goto(APP + '/?dev=' + aliceKey + '#/move');
await a.getByText('In your wallet: 1,000.00').waitFor({ timeout: 30_000 });
await a.getByTestId('mint').click();
await a.getByText('In your wallet: 1,100.00').waitFor({ timeout: 60_000 });
await a.getByRole('textbox', { name: 'Amount' }).fill('60');
await shot(a, '04-deposit');
await a.getByTestId('move').click();
await a.getByText('Waiting for you').waitFor({ timeout: 60_000 });
await shot(a, '05-waiting');

step('Alice collects it');
await a.getByTestId('collect').click();
await a.getByText('Waiting for you').waitFor({ state: 'detached', timeout: 90_000 });
await a.getByTestId('balance').getByRole('button').click();
await a.getByTestId('balance').getByText('60.00').waitFor();
await shot(a, '06-account');

step('The rulebook warns before a payment that would be refused');
await a.goto(APP + '/?dev=' + aliceKey + '#/pay');
await a.getByLabel('Pay to').fill(bob);
await a.getByRole('textbox', { name: 'Amount' }).fill('12');
await a.getByText('The rulebook would refuse this payment.').waitFor();
await shot(a, '07-pay-refused');

step('Alice pays Bob 3, hidden');
await a.getByRole('textbox', { name: 'Amount' }).fill('3');
await a.getByText('This payment passes.').waitFor();
await shot(a, '08-pay-allowed');
await a.getByTestId('send').click();
await a.getByRole('heading', { name: 'Sent' }).waitFor({ timeout: 90_000 });
await shot(a, '09-sent');

step('Bob sees it waiting, collects it and reads the amount');
await b.reload();
await b.getByRole('button', { name: 'Sign to unlock' }).click();
await b.getByText('Waiting for you').waitFor({ timeout: 60_000 });
await b.getByTestId('collect').click();
await b.getByText('Waiting for you').waitFor({ state: 'detached', timeout: 90_000 });
await b.getByTestId('balance').getByRole('button').click();
await b.getByTestId('balance').getByText('3.00').waitFor();

step('A pay run warns about the one line the rulebook would refuse');
await a.goto(APP + '/?dev=' + aliceKey + '#/pay/run');
await a.getByRole('button', { name: 'Paste a list' }).click();
await a.getByLabel('One payment per line').fill(bob + ', 4\n' + carol + ', 12');
await a.getByRole('button', { name: 'Add these to the run' }).click();
await a.getByText('The rulebook would refuse payment 2').waitFor({ timeout: 30_000 });
await shot(a, '10-run-refused');

step('Alice pays Bob 4 and Carol 5 with one proof and one transaction');
await a.getByLabel(/Payment 2, amount/).fill('5');
await a.getByText('All 2 payments pass.').waitFor();
await a.getByLabel('Memo for the auditor').fill('Week 49 pay');
await shot(a, '11-run-allowed');
await a.getByTestId('send-run').click();
await a.getByRole('heading', { name: 'Sent' }).waitFor({ timeout: 90_000 });
await shot(a, '12-run-sent');

step('Carol sees her pay waiting, collects it and reads the amount');
await c.reload();
await c.getByRole('button', { name: 'Sign to unlock' }).click();
await c.getByText('Waiting for you').waitFor({ timeout: 60_000 });
await c.getByTestId('collect').click();
await c.getByText('Waiting for you').waitFor({ state: 'detached', timeout: 90_000 });
await c.getByTestId('balance').getByRole('button').click();
await c.getByTestId('balance').getByText('5.00').waitFor();

step('the rulebook page');
await visitor.goto(APP + '/#/rulebook');
await visitor.getByText('All 256 cases').waitFor({ timeout: 60_000 });
await visitor.getByRole('switch').nth(0).click();
await visitor.getByRole('switch').nth(2).click();
await visitor.getByRole('switch').nth(4).click();
await visitor.getByRole('button', { name: 'Check this case on X Layer' }).click();
await visitor.getByText('gives the same answer').waitFor({ timeout: 60_000 });
await shot(visitor, '13-rulebook');

step('the auditor view, covered and then unlocked');
const auditor = await open(operatorKey);
await auditor.goto(APP + '/?dev=' + operatorKey + '#/auditor');
await auditor.getByText('3 payments').waitFor({ timeout: 60_000 });
await shot(auditor, '14-auditor-covered');
await auditor.getByTestId('audit-unlock').click();
await auditor.getByText('Auditor key unlocked').waitFor({ timeout: 60_000 });
await auditor.getByRole('table').getByText('3.00').waitFor();
await auditor.getByRole('table').getByText('5.00').waitFor();
await auditor.getByRole('table').getByText('Week 49 pay').first().waitFor();
await shot(auditor, '15-auditor-unlocked');

step('phone width');
const phone = await open(aliceKey, { width: 390, height: 844 });
await phone.getByRole('button', { name: 'Sign to unlock' }).click();
await phone.getByText('Hidden balance').waitFor({ timeout: 60_000 });
await shot(phone, '16-phone-account');
await phone.goto(APP + '/#/rulebook');
await phone.getByText('All 256 cases').waitFor({ timeout: 60_000 });
await shot(phone, '17-phone-rulebook');
await phone.goto(APP + '/?dev=' + aliceKey + '#/pay/run');
await phone.getByRole('button', { name: 'Sign to unlock' }).click();
await phone.getByRole('heading', { name: 'Pay several people' }).waitFor({ timeout: 60_000 });
await phone.getByLabel(/Payment 1, pay to|New payment, pay to/).first().fill(bob);
await phone.getByLabel(/Payment 1, amount/).fill('2.5');
await phone.getByText('This payment passes.').waitFor({ timeout: 30_000 });
await shot(phone, '18-phone-run');

step('disconnecting asks first, and the address is covered as you reach for the button');
await a.getByTestId('wallet').click();
await a.getByRole('dialog').getByRole('button', { name: 'Stay connected' }).click();
await a.getByRole('dialog').waitFor({ state: 'detached' });
await a.getByTestId('wallet').click();
await a.getByTestId('disconnect').hover();
await a.waitForTimeout(900);
await a.screenshot({ path: path.join(shots, '19-disconnect.png') });
await a.getByTestId('disconnect').click();
await a.getByRole('button', { name: 'Connect', exact: true }).waitFor();

await browser.close();
if (process.env.APP_DEWEB) {
  const reported = (await (await fetch(APP + '/.tape/violations')).json()) as string[];
  errors.push(...reported.map((r) => 'policy violation: ' + r.slice(0, 200)));
}
if (outside.size) errors.push('the app made requests to ' + [...outside].join(', '));
if (errors.length) {
  console.log('\npage errors:\n  ' + [...new Set(errors)].slice(0, 8).join('\n  '));
  process.exit(1);
}
console.log('\nThe app works end to end. Screenshots are in app/e2e/shots.');
