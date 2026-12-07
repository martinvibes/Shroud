// Publish the app to TapeOut DeWEB, in the container of Shroud's own rulebook circuit.
//
//   node scripts/deweb.ts               show what would be uploaded and what it costs; send nothing
//   node scripts/deweb.ts --broadcast   open the container, upload, activate the name, read it all back
//
//   --build    build the app first
//   --prune    also remove stored files that this build no longer has
//   --local    work on the local fork set up by dev-fork.ts, with its saved operator key
//
// On mainnet it reads DEPLOYER_KEY from the environment or from `.env`, and the pool addresses
// from deployments/xlayer.json, so deploy Shroud first. The signer must own the circuit.
// It is safe to run again: files already stored are skipped and an interrupted upload resumes.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, formatEther, http, type Address, type Hex, type PublicClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { describeSite, planUpload, publishSite, verifySite } from '../src/deweb.ts';
import { readSite } from '../src/site.ts';
import { xlayer } from '../src/tapeout.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const has = (flag: string) => process.argv.includes(flag);
const local = has('--local');
const broadcast = has('--broadcast');

const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const deploymentFile = path.join(root, 'deployments', local ? 'local.json' : 'xlayer.json');
if (!fs.existsSync(deploymentFile)) {
  console.error(local ? 'There is no local deployment. Run scripts/dev-fork.ts first.' : 'Shroud is not deployed to mainnet yet. Run scripts/deploy.ts --broadcast first: the app is built with the pool addresses in it.');
  process.exit(1);
}
const deployment = JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) as { rule: { processor: Address; id: number }; rpc?: string };
const processor = (process.env.SITE_PROCESSOR as Address | undefined) ?? deployment.rule.processor;
const circuitId = BigInt(process.env.SITE_CIRCUIT ?? deployment.rule.id);

// Files in the build that a DeWEB page never asks for.
const SKIP: { test: RegExp; why: string }[] = [
  { test: /^assets\/barretenberg-threads-.*\.js$/, why: 'the multi-threaded prover, which needs cross-origin isolation that DeWEB pages do not have' },
  { test: /^vercel\.json$/, why: 'settings for the ordinary web host' },
];

if (has('--build')) {
  console.log('building the app');
  execFileSync('pnpm', ['build'], { cwd: path.join(root, 'app'), stdio: 'ignore', env: { ...process.env, VITE_DEPLOYMENT: local ? 'local' : 'xlayer' } });
}
const siteDir = process.env.SITE_DIR ?? path.join(root, 'app/dist');
if (!fs.existsSync(path.join(siteDir, 'index.html'))) {
  console.error('No built app at ' + siteDir + '. Run again with --build.');
  process.exit(1);
}
const skipped: string[] = [];
const files = readSite(siteDir, (p) => {
  const rule = SKIP.find((s) => s.test.test(p));
  if (rule) skipped.push(p + ' (' + rule.why + ')');
  return rule !== undefined;
});

// The public RPC limits bursts, so retry patiently.
const transport = http(local ? deployment.rpc : process.env.XLAYER_RPC, { retryCount: 8, retryDelay: 1500 });
const publicClient = createPublicClient({ chain: xlayer, transport, pollingInterval: local ? 200 : 1000 }) as PublicClient;

const site = await describeSite(publicClient, processor, circuitId);
const plan = await planUpload(publicClient, site.container, files);
const gasPrice = await publicClient.getGasPrice();
const fees = (site.opened ? 0n : site.openFee) + (site.live ? 0n : 120n * site.monthlyFee);
const gasCost = plan.gas * gasPrice;
const mb = (n: number) => (n / 1e6).toFixed(2) + ' MB';
const okb = (wei: bigint) => Number(formatEther(wei)).toFixed(4);
const count = (action: string) => plan.files.filter((f) => f.action === action).length;

console.log('\nsite:       ' + site.name + '  (circuit ' + circuitId + ' on processor ' + site.processorNumber + ', ' + processor + ')');
console.log('address:    ' + site.url);
console.log('container:  ' + site.container + (site.opened ? '' : '  (not opened yet: opening costs ' + formatEther(site.openFee) + ' OKB, once)'));
console.log('owner:      ' + site.owner);
console.log('name:       ' + (site.live ? 'already activated' : 'will be activated for 120 months, costing ' + formatEther(120n * site.monthlyFee) + ' OKB'));
console.log('build:      ' + files.length + ' files, ' + mb(files.reduce((a, f) => a + f.bytes.length, 0)));
for (const s of skipped) console.log('            left out: ' + s);
console.log('to upload:  ' + (count('upload') + count('resume')) + ' files, ' + mb(plan.bytes) + ' in ' + plan.transactions + ' transactions' + (count('resume') ? ' (' + count('resume') + ' resumed part way)' : '') + '. ' + count('same') + ' already stored.');
if (plan.orphans.length) console.log('stored but not in this build: ' + plan.orphans.length + ' files' + (has('--prune') ? ', which will be removed' : '. Add --prune to remove them.'));
console.log('gas:        up to ' + (Number(plan.gas) / 1e9).toFixed(2) + ' billion, about ' + okb(gasCost) + ' OKB at the current gas price of ' + (Number(gasPrice) / 1e9).toFixed(3) + ' gwei');
console.log('total:      about ' + okb(gasCost + fees) + ' OKB');

if (!broadcast) {
  console.log('\nNothing was sent. Run again with --broadcast to publish.');
  process.exit(0);
}

const keyFile = path.join(root, 'deployments/local-operator.key');
const key = (local ? fs.readFileSync(keyFile, 'utf8').trim() : process.env.DEPLOYER_KEY) as Hex | undefined;
if (!key) {
  console.error('DEPLOYER_KEY is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
const wallet = createWalletClient({ chain: xlayer, transport, account: privateKeyToAccount(key) });
const signer = wallet.account.address;
if (signer.toLowerCase() !== site.owner.toLowerCase()) {
  console.error('This key is ' + signer + ', but circuit ' + circuitId + ' belongs to ' + site.owner + '. Only the owner can write its site.');
  process.exit(1);
}
const balance = await publicClient.getBalance({ address: signer });
if (balance < gasCost + fees) {
  console.error('The wallet holds ' + okb(balance) + ' OKB, which is less than the estimated ' + okb(gasCost + fees) + ' OKB. Nothing was sent.');
  process.exit(1);
}

console.log('');
const started = Date.now();
const spent = await publishSite({ publicClient, wallet }, site, plan, { months: 120, prune: has('--prune') ? plan.orphans : [], log: (s) => console.log('  ' + s) });
console.log('\nsent in ' + Math.round((Date.now() - started) / 1000) + 's, spent ' + okb(spent) + ' OKB');

console.log('reading every file back from the chain');
const wrong = await verifySite(publicClient, site.container, files);
if (wrong.length) {
  console.error('These files do not match what was built:\n  ' + wrong.join('\n  ') + '\nRun the same command again to repair them.');
  process.exit(1);
}
console.log('all ' + files.length + ' files match.\n\nThe app is at ' + site.url + '  (tape://' + site.name + ')');
if (!local) {
  const out = path.join(root, 'deployments/xlayer.json');
  const saved = JSON.parse(fs.readFileSync(out, 'utf8'));
  saved.site = { name: site.name, url: site.url, container: site.container };
  fs.writeFileSync(out, JSON.stringify(saved, null, 2) + '\n');
  console.log('recorded in deployments/xlayer.json');
}
process.exit(0);
