// End to end on a local fork of X Layer mainnet, with nothing mocked on the TapeOut side.
//
//   anvil --fork-url https://rpc.xlayer.tech --port 8546 --chain-id 196
//   node scripts/e2e-fork.ts
//
// Tapes out the rulebook on a real TapeOut processor, deploys the verifiers and the pool, then
// runs deposit, hidden payment, collect, withdraw and a pay run with real proofs, and checks
// that the rulebook refuses what it should.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPublicClient, createWalletClient, http, parseEther, type Address, type PublicClient } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ShroudPoolAbi } from '../src/abi/ShroudPool.ts';
import { TestUSDAbi, TestUSDBytecode } from '../src/abi/TestUSD.ts';
import { publicKey } from '../src/crypto.ts';
import { deploy, deployPool, deployVerifiers } from '../src/deploy.ts';
import { randomField, toHex32 } from '../src/field.ts';
import { shutdown, type CompiledCircuit } from '../src/prover.ts';
import { buildRulebook } from '../src/rulebook.ts';
import { RuleRefused } from '../src/shroud.ts';
import { evalOnChain, readChip, xlayer } from '../src/tapeout.ts';
import { tapeout, tapeoutCost } from '../src/tapeout-write.ts';
import { unpackBits, evaluate } from '../src/tap02.ts';
import { act, auditInbox, loadWallet, payMany, readPool } from '../src/wallet.ts';

const RPC = process.env.FORK_RPC ?? 'http://127.0.0.1:8546';
// A processor on X Layer mainnet that sells transistors for OKB (#222, "9898").
const PROCESSOR: Address = (process.env.RULE_PROCESSOR as Address) ?? '0x60918C204F3c94630D3D793738Fc36293c8405D6';
const USD = 1_000_000n;

// Fresh throwaway keys for each run. Anvil's well-known keys are not used: on real mainnet state
// those addresses carry delegated code, which breaks receiving the transistor tokens.
const KEYS = [generatePrivateKey(), generatePrivateKey(), generatePrivateKey(), generatePrivateKey(), generatePrivateKey()] as const;

const transport = http(RPC);
const publicClient = createPublicClient({ chain: xlayer, transport }) as PublicClient;
const client = (key: `0x${string}`) => ({ publicClient, wallet: createWalletClient({ chain: xlayer, transport, account: privateKeyToAccount(key) }) });
const [deployer, alice, bob, carol, dan] = KEYS.map(client);
const addr = (c: ReturnType<typeof client>) => c.wallet.account!.address;
const load = (name: string) => JSON.parse(fs.readFileSync(new URL(`../../circuits/target/${name}.json`, import.meta.url), 'utf8')) as CompiledCircuit;
const circuit = load('action');
const payroll = load('payroll');
const step = (s: string) => console.log('\n- ' + s);

// Fund the test accounts with OKB on the fork.
for (const c of [deployer, alice, bob, carol, dan]) {
  await publicClient.request({ method: 'anvil_setBalance' as never, params: [addr(c), toHex32(parseEther('10'))] as never });
}

step('Tape out the rulebook on a real TapeOut processor');
const rulebook = buildRulebook();
const cost = await tapeoutCost(publicClient, PROCESSOR, BigInt(rulebook.gates.length), addr(deployer));
const ruleId = await tapeout(deployer, PROCESSOR, rulebook.netlist, rulebook.nIn, rulebook.nOut);
console.log(`  circuit #${ruleId} on ${PROCESSOR}, ${rulebook.gates.length} NAND gates, cost ${Number(cost.total) / 1e18} OKB`);
const chip = await readChip(publicClient, PROCESSOR, ruleId);
assert.deepEqual(chip.netlist, rulebook.netlist, 'the stored netlist is the one we built');
for (let v = 0; v < 256; v++) {
  const bits = unpackBits(BigInt(v), 8);
  assert.deepEqual(await evalOnChain(publicClient, chip, bits), evaluate(rulebook.gates, 8, 1, bits), `rulebook case ${v}`);
}
console.log('  the real processor agrees with our rulebook on all 256 cases');

step('Deploy the token, the verifiers and the pool');
const token = await deploy(deployer, TestUSDAbi, TestUSDBytecode);
const verifiers = await deployVerifiers(deployer);
const auditorSecret = randomField();
const poolAddress = await deployPool(deployer, {
  token,
  verifier: verifiers.action,
  payrollVerifier: verifiers.payroll,
  ruleProcessor: PROCESSOR,
  ruleId,
  auditorPk: await publicKey(auditorSecret),
  t1: 1000n * USD,
  t2: 10_000n * USD,
  dailyLimit: 50_000n * USD,
  accountCap: 100_000n * USD,
  poolCap: 1_000_000n * USD,
  ruleDelay: 3600n,
  operator: addr(deployer),
});
const pool = await readPool(publicClient, poolAddress);
console.log(`  pool ${poolAddress}, verifiers ${verifiers.action} and ${verifiers.payroll}`);

const write = async (c: ReturnType<typeof client>, address: Address, abi: unknown, functionName: string, args: unknown[]) => {
  const hash = await c.wallet.writeContract({ address, abi: abi as never, functionName: functionName as never, args: args as never, account: c.wallet.account!, chain: xlayer });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success', functionName);
  return receipt;
};
const balanceOf = (a: Address) => publicClient.readContract({ address: token, abi: TestUSDAbi, functionName: 'balanceOf', args: [a] });

step('Alice, Bob, Carol and Dan create Shroud accounts');
const aliceSecret = randomField();
const bobSecret = randomField();
const carolSecret = randomField();
const danSecret = randomField();
for (const [c, secret] of [[alice, aliceSecret], [bob, bobSecret], [carol, carolSecret], [dan, danSecret]] as const) {
  const pk = await publicKey(secret);
  await write(c, poolAddress, ShroudPoolAbi, 'register', [toHex32(pk[0]), toHex32(pk[1])]);
}

step('Alice deposits 5,000 (public)');
await write(deployer, token, TestUSDAbi, 'mint', [addr(alice), 5000n * USD]);
await write(alice, token, TestUSDAbi, 'approve', [poolAddress, 5000n * USD]);
await write(alice, poolAddress, ShroudPoolAbi, 'deposit', [addr(alice), 5000n * USD]);

step('Alice collects the deposit into her hidden balance');
let r = await act(alice, circuit, pool, aliceSecret, {});
console.log(`  proved in ${(r.provingMs / 1000).toFixed(2)}s, ${r.gasUsed} gas`);
assert.equal((await loadWallet(publicClient, pool, addr(alice), aliceSecret)).state.balance, 5000n * USD);

step('Alice pays Bob 120, hidden');
r = await act(alice, circuit, pool, aliceSecret, { pay: { to: addr(bob), amount: 120n * USD } });
console.log(`  proved in ${(r.provingMs / 1000).toFixed(2)}s, ${r.gasUsed} gas`);
let bobView = await loadWallet(publicClient, pool, addr(bob), bobSecret);
assert.equal(bobView.pendingTotal, 120n * USD, 'Bob can read the amount');
const stranger = await loadWallet(publicClient, pool, addr(bob), randomField());
assert.equal(stranger.pending[0].amount, undefined, 'a stranger cannot');

step('Bob collects it and withdraws 20 in one action');
r = await act(bob, circuit, pool, bobSecret, { withdraw: { amount: 20n * USD, to: addr(bob) } });
console.log(`  proved in ${(r.provingMs / 1000).toFixed(2)}s, ${r.gasUsed} gas`);
bobView = await loadWallet(publicClient, pool, addr(bob), bobSecret);
assert.equal(bobView.state.balance, 100n * USD);
assert.equal(await balanceOf(addr(bob)), 20n * USD);

step('The rulebook refuses 2,000 from an unverified sender');
await assert.rejects(act(alice, circuit, pool, aliceSecret, { pay: { to: addr(bob), amount: 2000n * USD, memo: 77n } }), RuleRefused);

step('The operator verifies Alice. Without a memo it is still refused, with a memo it passes');
await write(deployer, poolAddress, ShroudPoolAbi, 'setVerified', [addr(alice), true]);
await assert.rejects(act(alice, circuit, pool, aliceSecret, { pay: { to: addr(bob), amount: 2000n * USD } }), /memo for the auditor/);
r = await act(alice, circuit, pool, aliceSecret, { pay: { to: addr(bob), amount: 2000n * USD, memo: 77n } });
console.log(`  proved in ${(r.provingMs / 1000).toFixed(2)}s, ${r.gasUsed} gas`);

step('A wallet rebuilt from chain state alone has the right balance');
const aliceView = await loadWallet(publicClient, pool, addr(alice), aliceSecret);
assert.equal(aliceView.state.balance, (5000n - 120n - 2000n) * USD);
assert.equal(aliceView.sent.length, 2);
assert.equal(aliceView.sent[1].amount, 2000n * USD);

step('The auditor reads every hidden amount paid to Bob');
const audit = await auditInbox(publicClient, poolAddress, addr(bob), auditorSecret);
assert.deepEqual(audit.map((a) => [a.amount, a.memo]), [[120n * USD, 0n], [2000n * USD, 77n]]);
console.log('  ' + audit.map((a) => `${Number(a.amount) / 1e6} (memo ${a.memo})`).join(', '));

step('If the rulebook refuses one line of a run, nobody is paid');
const danInbox = (await loadWallet(publicClient, pool, addr(dan), danSecret)).inbox.length;
await assert.rejects(
  payMany(alice, payroll, pool, aliceSecret, [{ to: addr(dan), amount: 10n * USD }, { to: addr(bob), amount: 1200n * USD }]),
  (e: unknown) => e instanceof RuleRefused && e.line === 1 && /memo for the auditor/.test(e.message),
);
assert.equal((await loadWallet(publicClient, pool, addr(dan), danSecret)).inbox.length, danInbox);

step('Alice pays Bob, Carol and Dan in one pay run: one proof, one transaction');
const run = [
  { to: addr(bob), amount: 300n * USD },
  { to: addr(carol), amount: 1500n * USD, memo: 0x5a1a47n }, // over the first threshold, so it carries a memo
  { to: addr(dan), amount: 250n * USD },
  { to: addr(bob), amount: 100n * USD },
];
r = await payMany(alice, payroll, pool, aliceSecret, run);
console.log(`  4 payments proved in ${(r.provingMs / 1000).toFixed(2)}s, ${r.gasUsed} gas (${r.gasUsed / 4n} per payment)`);
const carolView = await loadWallet(publicClient, pool, addr(carol), carolSecret);
assert.equal(carolView.pendingTotal, 1500n * USD, 'Carol can read her amount');
assert.equal((await loadWallet(publicClient, pool, addr(dan), danSecret)).pendingTotal, 250n * USD, 'Dan can read his');
assert.equal((await loadWallet(publicClient, pool, addr(carol), danSecret)).pending[0].amount, undefined, 'Dan cannot read Carol\'s');
const afterRun = await loadWallet(publicClient, pool, addr(alice), aliceSecret);
assert.equal(afterRun.state.balance, (5000n - 120n - 2000n - 2150n) * USD, 'rebuilt from chain state after a pay run');
assert.equal(afterRun.sent.length, 6);
assert.deepEqual(afterRun.sent.slice(2).map((s) => s.amount / USD), [300n, 1500n, 250n, 100n]);
assert.equal(afterRun.account.actions, 4, 'the whole run was one action');
const carolAudit = await auditInbox(publicClient, poolAddress, addr(carol), auditorSecret);
assert.deepEqual(carolAudit.map((a) => [a.amount, a.memo]), [[1500n * USD, 0x5a1a47n]]);

step('Carol collects her pay and sends part of it on');
r = await act(carol, circuit, pool, carolSecret, { pay: { to: addr(dan), amount: 40n * USD } });
assert.equal((await loadWallet(publicClient, pool, addr(carol), carolSecret)).state.balance, 1460n * USD);

step('A full run: 12 payments with one proof');
const full = Array.from({ length: 12 }, (_, i) => ({ to: addr([bob, carol, dan][i % 3]), amount: BigInt(i + 1) * USD }));
r = await payMany(alice, payroll, pool, aliceSecret, full);
console.log(`  12 payments proved in ${(r.provingMs / 1000).toFixed(2)}s, ${r.gasUsed} gas (${r.gasUsed / 12n} per payment)`);
assert.equal((await loadWallet(publicClient, pool, addr(alice), aliceSecret)).sent.length, 18);

step('A frozen account cannot withdraw, and a paused pool refuses hidden payments');
await write(deployer, poolAddress, ShroudPoolAbi, 'setFrozen', [addr(bob), true]);
await assert.rejects(act(bob, circuit, pool, bobSecret, { withdraw: { amount: 1n * USD, to: addr(bob) } }));
await write(deployer, poolAddress, ShroudPoolAbi, 'setFrozen', [addr(bob), false]);
await write(deployer, poolAddress, ShroudPoolAbi, 'setPaused', [true]);
const pausedPool = await readPool(publicClient, poolAddress);
await assert.rejects(act(alice, circuit, pausedPool, aliceSecret, { pay: { to: addr(bob), amount: 1n * USD } }), RuleRefused);
await assert.rejects(payMany(alice, payroll, pausedPool, aliceSecret, [{ to: addr(bob), amount: 1n * USD }]), RuleRefused);

console.log('\nAll end-to-end checks passed.');
await shutdown();
process.exit(0);
