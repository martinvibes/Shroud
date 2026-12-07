// Walk the published app on X Layer mainnet with a wallet injected the way a browser extension
// injects one (EIP-6963), so connecting, switching network, signing and sending take the same
// paths they take for a person.
//
//   node e2e/live.ts                         against https://shroud.vercy.fun
//   APP_URL=https://... node e2e/live.ts     against another copy of the app
//
// A fresh wallet, sent a little OKB by the operator, opens an account in the practice pool, mints
// test dollars, deposits, pays one person and then two in a pay run. The operator's wallet then
// collects what it was paid and reads every amount in the auditor view. It costs about 0.0006 OKB.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { createPublicClient, createWalletClient, formatEther, http, parseEther, type Hex, type PublicClient } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { xlayer } from '../../sdk/src/tapeout.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const APP = process.env.APP_URL ?? 'https://shroud.vercy.fun';
const shots = path.join(here, 'shots');
fs.mkdirSync(shots, { recursive: true });
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));
const operatorKey = process.env.DEPLOYER_KEY as Hex | undefined;
if (!operatorKey) throw new Error('DEPLOYER_KEY is not set. Copy .env.example to .env and fill it in.');

const deployment = JSON.parse(fs.readFileSync(path.join(root, 'deployments/xlayer.json'), 'utf8')) as { pools: { symbol: string; test?: boolean }[] };
const practice = deployment.pools.find((p) => p.test);
if (!practice) throw new Error('This deployment has no practice pool.');

const RPC = process.env.XLAYER_RPC ?? 'https://rpc.xlayer.tech';
const transport = http(RPC, { retryCount: 8, retryDelay: 1500 });
const publicClient = createPublicClient({ chain: xlayer, transport }) as PublicClient;
const operator = privateKeyToAccount(operatorKey);
// The walker's key is kept, so that what is left in the wallet is not lost. WALKER=keep walks
// again with the same wallet, for a run that stopped before it opened its account.
const walkFile = path.join(root, 'deployments/walk.key');
const keep = process.env.WALKER === 'keep' && fs.existsSync(walkFile);
const walkerKey = keep ? (fs.readFileSync(walkFile, 'utf8').trim() as Hex) : generatePrivateKey();
const walker = privateKeyToAccount(walkerKey);
fs.writeFileSync(walkFile, walkerKey + '\n', { mode: 0o600 });
const second = privateKeyToAccount(fs.readFileSync(path.join(root, 'deployments/check.key'), 'utf8').trim() as Hex).address;

const step = (s: string) => console.log('- ' + s);
const WAIT = 180_000;
const errors: string[] = [];
const outside = new Set<string>();
const browser = await chromium.launch();

/** A page whose browser has a wallet for this key, announced like an installed extension. */
async function withWallet(key: Hex): Promise<Page> {
  const account = privateKeyToAccount(key);
  const wallet = createWalletClient({ chain: xlayer, transport, account });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await context.exposeFunction('__wallet', async (method: string, params: unknown[] = []) => {
    switch (method) {
      case 'eth_requestAccounts':
      case 'eth_accounts':
        return [account.address];
      case 'eth_chainId':
        return '0x' + xlayer.id.toString(16);
      case 'wallet_switchEthereumChain':
      case 'wallet_addEthereumChain':
        return null;
      case 'personal_sign':
        return account.signMessage({ message: { raw: params[0] as Hex } });
      case 'eth_sendTransaction': {
        const tx = params[0] as { to: Hex; data?: Hex; value?: Hex; gas?: Hex };
        return wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : undefined, gas: tx.gas ? BigInt(tx.gas) : undefined });
      }
      default:
        return publicClient.request({ method, params } as never);
    }
  });
  await context.addInitScript(() => {
    const call = (window as unknown as { __wallet: (method: string, params?: unknown[]) => Promise<unknown> }).__wallet;
    const provider = { request: ({ method, params }: { method: string; params?: unknown[] }) => call(method, params), on() {}, removeListener() {} };
    const detail = Object.freeze({ info: { uuid: crypto.randomUUID(), name: 'Test Wallet', icon: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E', rdns: 'test.shroud.wallet' }, provider });
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
    window.addEventListener('eip6963:requestProvider', announce);
    announce();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errors.push(m.text());
  });
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(APP).origin && url.origin !== new URL(RPC).origin) outside.add(url.origin);
  });
  return page;
}
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(shots, 'live-' + name + '.png'), fullPage: true });
/** Connect through the dialog, pick the practice pool, and unlock. */
async function connect(page: Page) {
  await page.goto(APP + '/');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Test Wallet' }).click();
  await page.getByRole('group', { name: 'Stablecoin' }).getByRole('button', { name: practice!.symbol }).click();
  await page.getByRole('button', { name: 'Sign to unlock' }).click();
}

console.log('app:      ' + APP);
console.log('operator: ' + operator.address + '  (' + formatEther(await publicClient.getBalance({ address: operator.address })) + ' OKB)');
console.log('walker:   ' + walker.address);
const before = await publicClient.getBalance({ address: operator.address });

try {
  if ((await publicClient.getBalance({ address: walker.address })) < parseEther('0.0004')) {
    step('The operator sends the walker gas');
    const funding = await createWalletClient({ chain: xlayer, transport, account: operator }).sendTransaction({ to: walker.address, value: parseEther('0.0006') });
    await publicClient.waitForTransactionReceipt({ hash: funding });
  }

  step('The walker connects, switches to the practice pool and opens an account');
  const w = await withWallet(walkerKey);
  await connect(w);
  await w.getByRole('button', { name: 'Open my account' }).click();
  await w.getByText('Hidden balance').waitFor();
  await shot(w, '01-account');

  step('Gets 100 test dollars and deposits 60');
  await w.goto(APP + '/#/move');
  await w.getByText('In your wallet: 0.00').waitFor();
  await w.getByTestId('mint').click();
  await w.getByText('In your wallet: 100.00').waitFor();
  await w.getByRole('textbox', { name: 'Amount' }).fill('60');
  await w.getByTestId('move').click();
  await w.getByText('Waiting for you').waitFor();
  await w.getByTestId('collect').click();
  await w.getByText('Waiting for you').waitFor({ state: 'detached' });
  await w.getByTestId('balance').getByRole('button').click();
  await w.getByTestId('balance').getByText('60.00').waitFor();
  await shot(w, '02-deposited');

  step('The rulebook warns about 12, then the walker pays the operator 3, hidden');
  await w.goto(APP + '/#/pay');
  await w.getByLabel('Pay to').fill(operator.address);
  await w.getByRole('textbox', { name: 'Amount' }).fill('12');
  await w.getByText('The rulebook would refuse this payment.').waitFor();
  await shot(w, '03-refused');
  await w.getByRole('textbox', { name: 'Amount' }).fill('3');
  await w.getByText('This payment passes.').waitFor();
  await w.getByTestId('send').click();
  await w.getByRole('heading', { name: 'Sent' }).waitFor();
  console.log('  ' + (await w.locator('a[href*="/tx/"]').first().getAttribute('href')));
  await shot(w, '04-sent');

  step('A pay run of 4 and 5, with a memo');
  await w.goto(APP + '/#/pay/run');
  await w.getByRole('button', { name: 'Paste a list' }).click();
  await w.getByLabel('One payment per line').fill(operator.address + ', 4\n' + second + ', 5');
  await w.getByRole('button', { name: 'Add these to the run' }).click();
  await w.getByText('All 2 payments pass.').waitFor();
  await w.getByLabel('Memo for the auditor').fill('Week 49 pay');
  await w.getByTestId('send-run').click();
  await w.getByRole('heading', { name: 'Sent' }).waitFor();
  console.log('  ' + (await w.locator('a[href*="/tx/"]').first().getAttribute('href')));
  await shot(w, '05-run-sent');

  step('The walker cannot open the auditor view');
  await w.goto(APP + '/#/auditor');
  await w.getByTestId('audit-unlock').click();
  await w.getByText("This wallet is not this pool's auditor.").waitFor();
  await shot(w, '06-not-auditor');

  step('The operator sees the payments waiting and collects them');
  const o = await withWallet(operatorKey);
  await connect(o);
  await o.getByText('Waiting for you').waitFor();
  await shot(o, '07-waiting');
  await o.getByTestId('collect').click();
  await o.getByText('Waiting for you').waitFor({ state: 'detached' });

  step('The operator unlocks the auditor view and reads the amounts');
  await o.goto(APP + '/#/auditor');
  await o.getByTestId('audit-unlock').click();
  await o.getByText('Auditor key unlocked').waitFor();
  for (const text of ['3.00', '4.00', '5.00']) await o.getByRole('table').getByText(text, { exact: true }).first().waitFor();
  await o.getByRole('table').getByText('Week 49 pay').first().waitFor();
  await shot(o, '08-auditor');
} catch (e) {
  for (const [i, context] of browser.contexts().entries()) for (const page of context.pages()) await shot(page, 'fail-' + i).catch(() => undefined);
  console.log('\nfailed: ' + String(e).slice(0, 600));
  for (const context of browser.contexts()) for (const page of context.pages()) console.log('page text:\n' + (await page.locator('body').innerText().catch(() => '')).slice(0, 700));
  errors.push('the walk did not finish');
}

await browser.close();
// The web host puts a visitor-counting script of its own on the page. It is not part of the build,
// so it is reported and not counted against the app.
const HOSTS_OWN = ['https://vercy.fun'];
for (const origin of HOSTS_OWN) if (outside.delete(origin)) console.log("\nnote: the web host's own analytics script called " + origin);
if (outside.size) errors.push('the app made requests to ' + [...outside].join(', '));
console.log('\ncost: ' + formatEther(before - (await publicClient.getBalance({ address: operator.address }))) + ' OKB from the operator');
if (errors.length) {
  console.log('problems:\n  ' + [...new Set(errors)].slice(0, 8).join('\n  '));
  process.exit(1);
}
console.log('The published app works end to end on X Layer mainnet. Screenshots are in app/e2e/shots.');
