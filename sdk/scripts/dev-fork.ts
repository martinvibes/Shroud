// Set up Shroud on a local fork of X Layer for developing the app.
//
//   anvil --fork-url https://rpc.xlayer.tech --port 8546 --chain-id 196
//   node scripts/dev-fork.ts 0xYourWalletAddress [0xAnotherAddress ...]
//
// Tapes out the rulebook on a real TapeOut processor, deploys a test stablecoin, the verifiers and
// a pool, and gives each listed address OKB for gas and 1,000 test dollars. Writes
// deployments/local.json, which the app reads when it is pointed at the fork.
//
// If the fork still holds the rulebook circuit from the last run, it is used again. That saves a
// tape-out, and it keeps the circuit's DeWEB container, so a site published there stays put.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, parseEther, toHex, type Address, type PublicClient } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { TestUSDAbi, TestUSDBytecode } from '../src/abi/TestUSD.ts';
import { deploy } from '../src/deploy.ts';
import { toHex32 } from '../src/field.ts';
import { shutdown } from '../src/prover.ts';
import { buildRulebook } from '../src/rulebook.ts';
import { setup } from '../src/setup.ts';
import { processorAbi, xlayer } from '../src/tapeout.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RPC = process.env.FORK_RPC ?? 'http://127.0.0.1:8546';
const transport = http(RPC);
const publicClient = createPublicClient({ chain: xlayer, transport }) as PublicClient;

// The operator key for the local fork. It is saved so the same wallet can act as operator and
// auditor in the app. It only ever holds test funds on your own machine.
const keyFile = path.join(root, 'deployments/local-operator.key');
fs.mkdirSync(path.dirname(keyFile), { recursive: true });
const operatorKey = fs.existsSync(keyFile) ? (fs.readFileSync(keyFile, 'utf8').trim() as `0x${string}`) : generatePrivateKey();
fs.writeFileSync(keyFile, operatorKey + '\n');
const wallet = createWalletClient({ chain: xlayer, transport, account: privateKeyToAccount(operatorKey) });
const c = { publicClient, wallet };

const fund = (a: Address) => publicClient.request({ method: 'anvil_setBalance' as never, params: [a, toHex32(parseEther('10'))] as never });
await fund(wallet.account.address);

/** The rulebook circuit of the last run, if this fork still has it and this operator still owns it. */
async function lastRulebook(): Promise<{ processor: Address; id: bigint } | undefined> {
  const file = path.join(root, 'deployments/local.json');
  if (!fs.existsSync(file)) return undefined;
  const { rule } = JSON.parse(fs.readFileSync(file, 'utf8')) as { rule: { processor: Address; id: number } };
  try {
    const [netlist, owner] = await Promise.all([
      publicClient.readContract({ address: rule.processor, abi: processorAbi, functionName: 'netlist', args: [BigInt(rule.id)] }),
      publicClient.readContract({ address: rule.processor, abi: parseAbi(['function ownerOf(uint256) view returns (address)']), functionName: 'ownerOf', args: [BigInt(rule.id)] }),
    ]);
    const same = netlist === toHex(buildRulebook().netlist) && owner.toLowerCase() === wallet.account.address.toLowerCase();
    return same ? { processor: rule.processor, id: BigInt(rule.id) } : undefined;
  } catch {
    return undefined;
  }
}

const reuse = await lastRulebook();
if (reuse) console.log('using the rulebook circuit from the last run: ' + reuse.id);
const token = await deploy(c, TestUSDAbi, TestUSDBytecode);
const deployment = await setup(c, { tokens: [{ symbol: 'tUSD', address: token, test: true }], ruleDelay: 60n, ruleProcessor: reuse?.processor, ruleId: reuse?.id }, (s) => console.log(s));

for (const a of process.argv.slice(2).map((s) => getAddress(s.toLowerCase()))) {
  await fund(a);
  const hash = await wallet.writeContract({ address: token, abi: TestUSDAbi, functionName: 'mint', args: [a, 1_000_000_000n] });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log('funded ' + a + ' with 10 OKB and 1,000 tUSD');
}

fs.writeFileSync(path.join(root, 'deployments/local.json'), JSON.stringify({ ...deployment, rpc: RPC }, null, 2) + '\n');
console.log('\nwritten to deployments/local.json');
console.log('operator and auditor wallet key saved to deployments/local-operator.key (test funds only)');
await shutdown();
process.exit(0);
