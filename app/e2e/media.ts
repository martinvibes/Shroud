// Take the screenshots the README shows, from the published app on X Layer mainnet.
//
//   node e2e/media.ts                        against https://shroud-three.vercel.app
//
// It only reads and signs. The injected wallet refuses to send a transaction, so this costs
// nothing. It uses the wallet that `node e2e/live.ts` left an account for (deployments/walk.key)
// and the operator's wallet for the auditor view. The pictures go to docs/media.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { createPublicClient, http, type Hex, type PublicClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { xlayer } from '../../sdk/src/tapeout.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const APP = process.env.APP_URL ?? 'https://shroud-three.vercel.app';
const media = path.join(root, 'docs/media');
fs.mkdirSync(media, { recursive: true });
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));
const operatorKey = process.env.DEPLOYER_KEY as Hex | undefined;
if (!operatorKey) throw new Error('DEPLOYER_KEY is not set. Copy .env.example to .env and fill it in.');
const key = (file: string) => fs.readFileSync(path.join(root, 'deployments', file), 'utf8').trim() as Hex;
const walkerKey = key('walk.key');
const operator = privateKeyToAccount(operatorKey).address;
const second = privateKeyToAccount(key('check.key')).address;

const deployment = JSON.parse(fs.readFileSync(path.join(root, 'deployments/xlayer.json'), 'utf8')) as { pools: { symbol: string; test?: boolean }[] };
const practice = deployment.pools.find((p) => p.test)!;
const transport = http(process.env.XLAYER_RPC ?? 'https://rpc.xlayer.tech', { retryCount: 8, retryDelay: 1500 });
const publicClient = createPublicClient({ chain: xlayer, transport }) as PublicClient;
const browser = await chromium.launch();

async function withWallet(k: Hex | undefined, viewport = { width: 1360, height: 850 }): Promise<Page> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  if (k) {
    const account = privateKeyToAccount(k);
    await context.exposeFunction('__wallet', async (method: string, params: unknown[] = []) => {
      switch (method) {
        case 'eth_requestAccounts':
        case 'eth_accounts':
          return [account.address];
        case 'eth_chainId':
          return '0x' + xlayer.id.toString(16);
        case 'wallet_switchEthereumChain':
        case 'wallet_addEthereumChain':
        case 'wallet_requestPermissions':
          return null;
        case 'personal_sign':
          return account.signMessage({ message: { raw: params[0] as Hex } });
        case 'eth_sendTransaction':
          throw new Error('This run only takes pictures. It sends nothing.');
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
  }
  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  return page;
}
// The banner, the dialog and the phone are kept as PNG. The rest are JPEG, because the cloth
// behind the account pages has grain in it and a PNG of it is over 2 MB.
const PNG = new Set(['banner', 'disconnect', 'phone']);
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(1400);
  if (PNG.has(name)) await page.screenshot({ path: path.join(media, name + '.png') });
  else await page.screenshot({ path: path.join(media, name + '.jpg'), type: 'jpeg', quality: 82 });
  console.log('- ' + name);
};
async function connect(page: Page) {
  await page.goto(APP + '/');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Test Wallet' }).click();
  await page.getByRole('group', { name: 'Stablecoin' }).getByRole('button', { name: practice.symbol }).click();
  await page.getByRole('button', { name: 'Sign to unlock' }).click();
  await page.getByText('Hidden balance').waitFor();
}

try {
  const v = await withWallet(undefined, { width: 1600, height: 800 });
  await v.goto(APP + '/');
  await v.getByRole('heading', { level: 1 }).waitFor();
  await v.getByText('On chain right now').waitFor({ timeout: 60_000 });
  await shot(v, 'banner');
  await v.mouse.wheel(0, 1150);
  await shot(v, 'landing-covered');
  await v.context().close();

  const w = await withWallet(walkerKey);
  await connect(w);
  await shot(w, 'account-hidden');
  await w.getByTestId('balance').getByRole('button').click();
  await shot(w, 'account');
  await w.goto(APP + '/#/pay');
  await w.getByLabel('Pay to').fill(operator);
  await w.getByRole('textbox', { name: 'Amount' }).fill('12');
  await w.getByText('The rulebook would refuse this payment.').waitFor();
  await shot(w, 'pay-refused');
  await w.getByRole('textbox', { name: 'Amount' }).fill('3');
  await w.getByText('This payment passes.').waitFor();
  await shot(w, 'pay');
  await w.goto(APP + '/#/pay/run');
  await w.getByRole('button', { name: 'Paste a list' }).click();
  await w.getByLabel('One payment per line').fill(operator + ', 4\n' + second + ', 5');
  await w.getByRole('button', { name: 'Add these to the run' }).click();
  await w.getByText('All 2 payments pass.').waitFor();
  await w.getByLabel('Memo for the auditor').fill('Week 49 pay');
  await shot(w, 'pay-run');
  await w.goto(APP + '/#/rulebook');
  await w.getByRole('heading', { level: 1 }).waitFor();
  await shot(w, 'rulebook');
  await w.goto(APP + '/#/docs');
  await w.getByRole('heading', { level: 1 }).waitFor();
  await shot(w, 'docs');
  await w.goto(APP + '/#/');
  await w.getByTestId('wallet').click();
  await w.getByTestId('disconnect').hover();
  await shot(w, 'disconnect');
  await w.context().close();

  const o = await withWallet(operatorKey);
  await connect(o);
  await o.goto(APP + '/#/auditor');
  await shot(o, 'auditor-covered');
  await o.getByTestId('audit-unlock').click();
  await o.getByText('Auditor key unlocked').waitFor();
  await o.getByRole('table').getByText('Week 49 pay').first().waitFor();
  await shot(o, 'auditor');
  await o.context().close();

  const p = await withWallet(walkerKey, { width: 390, height: 844 });
  await connect(p);
  await p.getByTestId('balance').getByRole('button').click();
  await shot(p, 'phone');
} catch (e) {
  for (const [i, context] of browser.contexts().entries()) for (const page of context.pages()) await page.screenshot({ path: path.join(here, 'shots', 'media-fail-' + i + '.png') }).catch(() => undefined);
  console.log('failed: ' + String(e).slice(0, 500));
  process.exitCode = 1;
}
await browser.close();
