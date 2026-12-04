// Deploy Shroud to X Layer mainnet.
//
//   node scripts/deploy.ts               show the plan and the cost, send nothing
//   node scripts/deploy.ts --broadcast   send the transactions
//
// Reads DEPLOYER_KEY from the environment or from `.env` in the repository root.
// See `.env.example` for every setting.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, formatEther, http, parseAbi, type Address, type Hex, type PublicClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { shutdown } from '../src/prover.ts';
import { buildRulebook } from '../src/rulebook.ts';
import { DEFAULT_RULE_PROCESSOR, DEMO_LIMITS, setup } from '../src/setup.ts';
import { xlayer } from '../src/tapeout.ts';
import { tapeoutCost } from '../src/tapeout-write.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// Stablecoins on X Layer mainnet.
const KNOWN_TOKENS: Record<string, Address> = {
  USDT0: '0x779Ded0c9e1022225f8E0630b35a9b54bE713736',
  USDG: '0x4ae46a509F6b1D9056937BA4500cb143933D2dc8',
};

const broadcast = process.argv.includes('--broadcast');
const key = process.env.DEPLOYER_KEY as Hex | undefined;
if (!key) {
  console.error('DEPLOYER_KEY is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const transport = http(process.env.XLAYER_RPC);
const publicClient = createPublicClient({ chain: xlayer, transport }) as PublicClient;
const wallet = createWalletClient({ chain: xlayer, transport, account: privateKeyToAccount(key) });
const deployer = wallet.account.address;

const erc20 = parseAbi(['function symbol() view returns (string)', 'function decimals() view returns (uint8)']);
const tokens = [];
for (const name of (process.env.TOKENS ?? 'USDT0,USDG').split(',').map((s) => s.trim())) {
  const address = KNOWN_TOKENS[name];
  if (!address) throw new Error('unknown token ' + name);
  const [symbol, decimals] = await Promise.all([
    publicClient.readContract({ address, abi: erc20, functionName: 'symbol' }),
    publicClient.readContract({ address, abi: erc20, functionName: 'decimals' }),
  ]);
  if (decimals !== 6) throw new Error(name + ' has ' + decimals + ' decimals; the demo limits assume 6');
  tokens.push({ symbol: name, address });
  console.log('token ' + name + ': ' + address + ' (on-chain symbol ' + symbol + ')');
}

const ruleProcessor = (process.env.RULE_PROCESSOR as Address | undefined) ?? DEFAULT_RULE_PROCESSOR;
const ruleId = process.env.RULE_ID ? BigInt(process.env.RULE_ID) : undefined;
const rulebook = buildRulebook();
const balance = await publicClient.getBalance({ address: deployer });

console.log('\ndeployer:  ' + deployer + '  (' + formatEther(balance) + ' OKB)');
console.log('chain:     X Layer mainnet (' + (await publicClient.getChainId()) + ')');
console.log('processor: ' + ruleProcessor);
if (ruleId === undefined) {
  const cost = await tapeoutCost(publicClient, ruleProcessor, BigInt(rulebook.gates.length), deployer);
  console.log('rulebook:  will be taped out (' + rulebook.gates.length + ' NAND gates), costing about ' + formatEther(cost.total) + ' OKB plus gas');
} else {
  console.log('rulebook:  existing circuit ' + ruleId);
}
console.log('limits:    demo limits (thresholds 5 and 20, 50 a day, 100 per account, 5,000 per pool)');
console.log('contracts: 2 verifier libraries, 2 verifiers (single payment and pay run), ' + tokens.length + ' pool(s). Gas is roughly 25M in total.');

if (!broadcast) {
  console.log('\nNothing was sent. Run again with --broadcast to deploy.');
  process.exit(0);
}

const deployment = await setup({ publicClient, wallet }, { tokens, ruleProcessor, ruleId, limits: DEMO_LIMITS, ruleDelay: BigInt(process.env.RULE_DELAY ?? '3600') }, (s) => console.log('  ' + s));
const out = path.join(root, 'deployments/xlayer.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(deployment, null, 2) + '\n');
console.log('\nwritten to deployments/xlayer.json');
await shutdown();
process.exit(0);
