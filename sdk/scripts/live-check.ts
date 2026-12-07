// Check a deployment end to end, with real proofs and real transactions in small amounts.
//
//   node scripts/live-check.ts               show the plan, send nothing
//   node scripts/live-check.ts --broadcast   run it
//
//   --pool USDT0   which pool; the default is the practice pool, whose test dollars are free
//   --deposit 1    deposit this much instead of 12, for a wallet that holds only a little. The
//                  payments shrink to fit, and the refused payment is left out if it cannot fit.
//   --local        the local fork set up by dev-fork.ts
//
// The operator's wallet deposits and pays a second wallet, which collects and withdraws. Then the
// rulebook is seen to refuse a payment and allow it once the sender is verified, a pay run goes
// out, and the auditor reads the amounts back. The second wallet's key is kept in
// deployments/check.key and is sent a little OKB for gas. It costs about 0.0005 OKB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createWalletClient, formatEther, parseAbi, type Address, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ShroudPoolAbi } from '../src/abi/ShroudPool.ts';
import { KEY_MESSAGE, publicKey, secretFromSignature } from '../src/crypto.ts';
import type { Clients } from '../src/deploy.ts';
import { randomField, toHex32 } from '../src/field.ts';
import { shutdown, type CompiledCircuit } from '../src/prover.ts';
import { auditorSecret } from '../src/setup.ts';
import { RuleRefused } from '../src/shroud.ts';
import { xlayer } from '../src/tapeout.ts';
import { act, auditInbox, loadWallet, payMany, readAccount, readPool } from '../src/wallet.ts';
import { broadcast, fail, open, option, root } from './signer.ts';

const USD = 1_000_000n;
const cents = (n: number) => BigInt(Math.round(n * 100)) * (USD / 100n);
const show = (v: bigint) => (Number(v) / 1e6).toFixed(2);
const FULL = cents(12);
const asked = option('--deposit') === undefined ? undefined : Number(option('--deposit'));
if (asked !== undefined && !(asked >= 0.2)) fail('--deposit takes an amount of 0.2 or more, like 1.');
const DEPOSIT = asked === undefined ? FULL : cents(asked);
// A deposit under the usual 12 is shared out in the same order: a quarter, a tenth, and two small ones.
const small = DEPOSIT < FULL;
const FIRST = small ? DEPOSIT / 4n : cents(1.25);
const WITHDRAW = small ? DEPOSIT / 10n : cents(0.5);
const RUN = small ? [DEPOSIT / 20n, (DEPOSIT * 3n) / 50n] : [cents(0.25), cents(0.3)];
const MEMO = 0x5a1a47n;

const token = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function mint(address to, uint256 amount)',
]);

const { deployment, transport, publicClient, wallet } = open();
const symbol = option('--pool') ?? (deployment.pools.find((p) => p.test) ?? deployment.pools[0]).symbol;
const entry = deployment.pools.find((p) => p.symbol === symbol) ?? fail('There is no ' + symbol + ' pool. The pools are: ' + deployment.pools.map((p) => p.symbol).join(', ') + '.');
const pool = await readPool(publicClient, entry.address);

// The circuits the app ships, so this checks the same files a browser would use.
const load = (name: string) => JSON.parse(fs.readFileSync(path.join(root, 'app/public/circuits', name + '.json'), 'utf8')) as CompiledCircuit;
const circuit = load('action');
const payroll = load('payroll');

const keyFile = path.join(root, 'deployments/check.key');
const secondKey = (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : generatePrivateKey()) as Hex;
fs.writeFileSync(keyFile, secondKey + '\n', { mode: 0o600 });
const first: Clients = { publicClient, wallet };
const second: Clients = { publicClient, wallet: createWalletClient({ chain: xlayer, transport, account: privateKeyToAccount(secondKey) }) };
const addr = (c: Clients) => c.wallet.account!.address;
const isOperator = pool.operator.toLowerCase() === addr(first).toLowerCase();
// The bigger payment has to be over the first threshold and inside the daily limit to mean anything.
const BIG = pool.t1 + USD;
const fits = BIG + FIRST + RUN[0] + RUN[1] <= DEPOSIT;
const canTestRule = isOperator && fits && BIG <= pool.t2 && BIG + FIRST + RUN[0] + RUN[1] <= pool.dailyLimit;

const balanceOf = (a: Address) => publicClient.readContract({ address: pool.token, abi: token, functionName: 'balanceOf', args: [a] });
const [okb, held] = await Promise.all([publicClient.getBalance({ address: addr(first) }), balanceOf(addr(first))]);
console.log('pool:    ' + symbol + (entry.test ? ' (test dollars)' : '') + '  ' + pool.address);
console.log('chain:   ' + (await publicClient.getChainId()) + ', block ' + (await publicClient.getBlockNumber()));
console.log('payer:   ' + addr(first) + '  (' + formatEther(okb) + ' OKB, ' + show(held) + ' ' + symbol + ')' + (isOperator ? ', the operator' : ''));
console.log('second:  ' + addr(second));
console.log('plan:    deposit ' + show(DEPOSIT) + ', pay ' + show(FIRST) + ' hidden, collect and withdraw ' + show(WITHDRAW) + (canTestRule ? ', a refused and then an allowed payment of ' + show(BIG) : '') + ', a pay run of ' + RUN.length + ', and an audit');
if (isOperator && !fits) console.log('         the refused payment of ' + show(BIG) + ' is left out: it does not fit in a deposit of ' + show(DEPOSIT));
if (!broadcast) {
  console.log('\nNothing was sent. Run again with --broadcast.');
  process.exit(0);
}

const step = (s: string) => console.log('\n- ' + s);
const write = async (c: Clients, address: Address, abi: unknown, functionName: string, args: unknown[]) => {
  const hash = await c.wallet.writeContract({ address, abi: abi as never, functionName: functionName as never, args: args as never, account: c.wallet.account!, chain: xlayer });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success', functionName + ' reverted');
  return receipt;
};
const done = (r: { hash: Hex; provingMs: number; gasUsed: bigint }) => console.log('  proved in ' + (r.provingMs / 1000).toFixed(2) + 's, ' + r.gasUsed + ' gas, ' + r.hash);
// A wallet's Shroud key, derived the way the app derives it, so the same account opens there.
const secretOf = async (c: Clients) => secretFromSignature(await c.wallet.signMessage({ account: c.wallet.account!, message: KEY_MESSAGE }));
const [firstSecret, secondSecret] = [await secretOf(first), await secretOf(second)];
const spent = { okb };

step('Give the second wallet gas, and open both accounts');
// Enough for its two transactions about three times over, at today's gas price.
const gasForSecond = 12_000_000n * (await publicClient.getGasPrice());
if ((await publicClient.getBalance({ address: addr(second) })) < gasForSecond / 2n) {
  const hash = await wallet.sendTransaction({ to: addr(second), value: gasForSecond, account: wallet.account!, chain: xlayer });
  await publicClient.waitForTransactionReceipt({ hash });
}
for (const [c, secret] of [[first, firstSecret], [second, secondSecret]] as const) {
  if ((await readAccount(publicClient, pool.address, addr(c))).registered) continue;
  const pk = await publicKey(secret);
  await write(c, pool.address, ShroudPoolAbi, 'register', [toHex32(pk[0]), toHex32(pk[1])]);
}

step('Deposit ' + show(DEPOSIT) + ' ' + symbol + ' (public)');
let view = await loadWallet(publicClient, pool, addr(first), firstSecret);
const needed = FIRST + RUN[0] + RUN[1] + (canTestRule ? BIG : 0n);
if (view.state.balance + view.pendingTotal >= needed) {
  console.log('  skipped: the account already holds ' + show(view.state.balance + view.pendingTotal));
} else {
  if (held < DEPOSIT) {
    if (!entry.test) fail('The payer holds ' + show(held) + ' ' + symbol + ' and the check deposits ' + show(DEPOSIT) + '.');
    await write(first, pool.token, token, 'mint', [addr(first), 2n * DEPOSIT]);
  }
  const allowance = await publicClient.readContract({ address: pool.token, abi: token, functionName: 'allowance', args: [addr(first), pool.address] });
  if (allowance < DEPOSIT) await write(first, pool.token, token, 'approve', [pool.address, DEPOSIT]);
  const before = await balanceOf(pool.address);
  await write(first, pool.address, ShroudPoolAbi, 'deposit', [addr(first), DEPOSIT]);
  assert.equal((await balanceOf(pool.address)) - before, DEPOSIT, 'the pool received exactly what was deposited');
}

step('Pay the second wallet ' + show(FIRST) + ', hidden, collecting the deposit in the same action');
const inboxBefore = (await loadWallet(publicClient, pool, addr(second), secondSecret)).inbox.length;
done(await act(first, circuit, pool, firstSecret, { pay: { to: addr(second), amount: FIRST } }));
let secondView = await loadWallet(publicClient, pool, addr(second), secondSecret);
assert.equal(secondView.inbox.length, inboxBefore + 1);
assert.equal(secondView.pending.at(-1)!.amount, FIRST, 'the recipient can read the amount');
assert.equal((await loadWallet(publicClient, pool, addr(second), randomField())).pending.at(-1)!.amount, undefined, 'a stranger cannot');
console.log('  the recipient reads ' + show(FIRST) + '; a stranger reads nothing');

step('The second wallet collects it and withdraws ' + show(WITHDRAW));
const walletBefore = await balanceOf(addr(second));
const hiddenBefore = secondView.state.balance + secondView.pendingTotal;
done(await act(second, circuit, pool, secondSecret, { withdraw: { amount: WITHDRAW, to: addr(second) } }));
assert.equal((await balanceOf(addr(second))) - walletBefore, WITHDRAW, 'the withdrawal arrived in full');
secondView = await loadWallet(publicClient, pool, addr(second), secondSecret);
assert.equal(secondView.state.balance + secondView.pendingTotal, hiddenBefore - WITHDRAW);

const expected: [bigint, bigint][] = [[FIRST, 0n]];
if (canTestRule) {
  const wasVerified = (await readAccount(publicClient, pool.address, addr(first))).verified;
  if (wasVerified) await write(first, pool.address, ShroudPoolAbi, 'setVerified', [addr(first), false]);
  step('The rulebook refuses ' + show(BIG) + ' from an unverified sender');
  await assert.rejects(act(first, circuit, pool, firstSecret, { pay: { to: addr(second), amount: BIG, memo: MEMO } }), RuleRefused);
  step('The operator verifies the sender. Without a memo it is still refused, with one it passes');
  await write(first, pool.address, ShroudPoolAbi, 'setVerified', [addr(first), true]);
  await assert.rejects(act(first, circuit, pool, firstSecret, { pay: { to: addr(second), amount: BIG } }), RuleRefused);
  done(await act(first, circuit, pool, firstSecret, { pay: { to: addr(second), amount: BIG, memo: MEMO } }));
  expected.push([BIG, MEMO]);
  if (!wasVerified) await write(first, pool.address, ShroudPoolAbi, 'setVerified', [addr(first), false]);
}

step('A pay run of ' + RUN.length + ': one proof, one transaction');
done(await payMany(first, payroll, pool, firstSecret, RUN.map((amount) => ({ to: addr(second), amount }))));
expected.push(...RUN.map((amount): [bigint, bigint] => [amount, 0n]));

step('A wallet rebuilt from chain state alone agrees');
const sentBefore = view.sent.length;
view = await loadWallet(publicClient, pool, addr(first), firstSecret);
assert.deepEqual(view.sent.slice(sentBefore).map((s) => s.amount), expected.map((e) => e[0]));
console.log('  hidden balance ' + show(view.state.balance) + ' ' + symbol + ', ' + view.sent.length + ' payments sent');

if (isOperator) {
  step('The auditor reads every amount paid to the second wallet');
  const audit = await auditInbox(publicClient, pool.address, addr(second), await auditorSecret(first));
  assert.deepEqual(audit.slice(-expected.length).map((a) => [a.amount, a.memo]), expected);
  console.log('  ' + audit.slice(-expected.length).map((a) => show(a.amount) + (a.memo ? ' (memo ' + a.memo + ')' : '')).join(', '));
}

console.log('\nAll checks passed. It cost ' + formatEther(spent.okb - (await publicClient.getBalance({ address: addr(first) }))) + ' OKB.');
await shutdown();
process.exit(0);
