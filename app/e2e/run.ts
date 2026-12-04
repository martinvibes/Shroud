// Drive the real app in a headless browser against a local fork of X Layer, and save screenshots.
//
//   anvil --fork-url https://rpc.xlayer.tech --port 8546 --chain-id 196      (terminal 1)
//   pnpm --filter @shroud/app dev                                            (terminal 2)
//   node e2e/run.ts                                                          (terminal 3)
//
// It sets up a fresh pool, then walks two people through opening accounts, a deposit, a hidden
// payment and collecting it, checks the auditor view, and photographs each screen.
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

const aliceKey = generatePrivateKey();
const bobKey = generatePrivateKey();
const alice = privateKeyToAccount(aliceKey).address;
const bob = privateKeyToAccount(bobKey).address;

console.log('setting up a pool on the fork');
execFileSync('node', ['scripts/dev-fork.ts', alice, bob], { cwd: path.join(root, 'sdk'), stdio: 'ignore' });
const operatorKey = fs.readFileSync(path.join(root, 'deployments/local-operator.key'), 'utf8').trim();

const browser = await chromium.launch();
const errors: string[] = [];
const open = async (key?: string, viewport = { width: 1280, height: 900 }) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP + '/' + (key ? '?dev=' + key : ''));
  return page;
};
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true });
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
await shot(visitor, '01-landing');
await visitor.getByRole('button', { name: 'The auditor' }).click();
await shot(visitor, '02-landing-auditor');

step('Bob opens an account');
const b = await open(bobKey);
await openAccount(b);

step('Alice unlocks and opens an account');
const a = await open(aliceKey);
await a.getByRole('button', { name: 'Sign to unlock' }).waitFor();
await shot(a, '03-unlock');
await openAccount(a);

step('Alice deposits 60');
await a.goto(APP + '/?dev=' + aliceKey + '#/move');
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

step('the rulebook page');
await visitor.goto(APP + '/#/rulebook');
await visitor.getByText('All 256 cases').waitFor({ timeout: 60_000 });
await visitor.getByRole('switch').nth(0).click();
await visitor.getByRole('switch').nth(2).click();
await visitor.getByRole('switch').nth(4).click();
await visitor.getByRole('button', { name: 'Check this case on X Layer' }).click();
await visitor.getByText('gives the same answer').waitFor({ timeout: 60_000 });
await shot(visitor, '10-rulebook');

step('the auditor view, covered and then unlocked');
const auditor = await open(operatorKey);
await auditor.goto(APP + '/?dev=' + operatorKey + '#/auditor');
await auditor.getByText('1 payment').waitFor({ timeout: 60_000 });
await shot(auditor, '11-auditor-covered');
await auditor.getByTestId('audit-unlock').click();
await auditor.getByText('Auditor key unlocked').waitFor({ timeout: 60_000 });
await auditor.getByRole('table').getByText('3.00').waitFor();
await shot(auditor, '12-auditor-unlocked');

step('phone width');
const phone = await open(aliceKey, { width: 390, height: 844 });
await phone.getByRole('button', { name: 'Sign to unlock' }).click();
await phone.getByText('Hidden balance').waitFor({ timeout: 60_000 });
await shot(phone, '13-phone-account');
await phone.goto(APP + '/#/rulebook');
await phone.getByText('All 256 cases').waitFor({ timeout: 60_000 });
await shot(phone, '14-phone-rulebook');

await browser.close();
if (errors.length) {
  console.log('\npage errors:\n  ' + [...new Set(errors)].slice(0, 8).join('\n  '));
  process.exit(1);
}
console.log('\nThe app works end to end. Screenshots are in app/e2e/shots.');
