// Proves real pay runs off-chain: several hidden payments in one proof, and what the rulebook refuses.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { publicKey, type Point } from '../src/crypto.ts';
import { randomField } from '../src/field.ts';
import { prove, shutdown, verify, type CompiledCircuit } from '../src/prover.ts';
import { buildRulebook } from '../src/rulebook.ts';
import { EMPTY_STATE, RUN_SIZE, RuleRefused, buildPayRun, judgeRun, openAsAuditor, openAsRecipient, provePayRun, stateCommitment, type AccountState, type PoolContext, type RunLine } from '../src/shroud.ts';

const circuit = JSON.parse(fs.readFileSync(new URL('../../circuits/target/payroll.json', import.meta.url), 'utf8')) as CompiledCircuit;
const USD = 1_000_000n; // 6 decimals

const employer = 0xe111n;
const auditorSk = randomField();
const staff: { sk: bigint; pk: Point }[] = [];
let ctx: PoolContext;

/** A line paying staff member `who`. */
const line = (who: number, amount: bigint, extra: Partial<RunLine> = {}): RunLine => ({
  amount,
  recipientPk: staff[who].pk,
  recipientVerified: false,
  memo: 0n,
  noteSalt: randomField(),
  eph: randomField(),
  ...extra,
});

/** An account that already holds `balance`. */
async function funded(balance: bigint, daySum = 0n): Promise<AccountState> {
  const core = { balance, salt: 7n, day: 20000, daySum };
  return { ...core, commit: await stateCommitment(ctx.pool, employer, core) };
}

test('setup', async () => {
  for (let i = 0; i < 4; i++) {
    const sk = randomField();
    staff.push({ sk, pk: await publicKey(sk) });
  }
  ctx = { pool: 0x5000n, auditorPk: await publicKey(auditorSk), t1: 1000n * USD, t2: 10_000n * USD, dailyLimit: 50_000n * USD, paused: false, ruleGates: buildRulebook().gates };
});

after(() => shutdown());

test('a full run of 12 payments is one proof, and only the right keys can read each amount', async () => {
  const amounts = Array.from({ length: RUN_SIZE }, (_, i) => BigInt(100 + i * 10) * USD);
  const lines = amounts.map((amount, i) => line(i % staff.length, amount));
  const total = amounts.reduce((a, b) => a + b, 0n);

  const started = performance.now();
  const run = await provePayRun(circuit, {
    ctx, account: employer, state: EMPTY_STATE, newSalt: randomField(), today: 20000,
    incoming: [{ isPublic: true, amount: 5000n * USD }], lines, senderVerified: false, senderFrozen: false,
  });
  console.log(`  12 payments proved in ${((performance.now() - started) / 1000).toFixed(2)}s`);
  assert.ok(await verify(circuit, run.proof));
  assert.equal(run.next.balance, 5000n * USD - total);
  assert.equal(run.next.daySum, total);
  assert.equal(run.next.day, 20000);
  assert.equal(run.notes.length, RUN_SIZE);

  for (let i = 0; i < RUN_SIZE; i++) {
    const who = staff[i % staff.length];
    assert.equal((await openAsRecipient(who.sk, run.notes[i])).amount, amounts[i], `recipient of line ${i}`);
    assert.equal((await openAsAuditor(auditorSk, run.notes[i])).amount, amounts[i], `auditor, line ${i}`);
    const other = staff[(i + 1) % staff.length];
    await assert.rejects(openAsRecipient(other.sk, run.notes[i]), /not encrypted to this key/);
  }
});

test('a short run leaves the other lines empty, and carries today\'s earlier total', async () => {
  const state = await funded(900n * USD, 400n * USD);
  const run = await provePayRun(circuit, {
    ctx, account: employer, state, newSalt: randomField(), today: 20000, incoming: [],
    lines: [line(0, 50n * USD), line(1, 75n * USD, { memo: 0xbeefn }), line(0, 25n * USD)], senderVerified: false, senderFrozen: false,
  });
  assert.ok(await verify(circuit, run.proof));
  assert.equal(run.next.balance, 750n * USD);
  assert.equal(run.next.daySum, 550n * USD, 'added to what was already sent today');
  assert.equal((await openAsAuditor(auditorSk, run.notes[1])).memo, 0xbeefn);

  // The same run on a later day starts the day's total again.
  const tomorrow = await buildPayRun({
    ctx, account: employer, state, newSalt: 1n, today: 20001, incoming: [],
    lines: [line(0, 50n * USD)], senderVerified: false, senderFrozen: false,
  });
  assert.equal(tomorrow.next.daySum, 50n * USD);
  assert.equal(tomorrow.next.day, 20001);
});

test('each line is put to the rulebook on its own, and the refused line is named', async () => {
  const state = await funded(60_000n * USD);
  const base = { ctx, account: employer, state, newSalt: 9n, today: 20000, incoming: [], senderFrozen: false };

  // Line 2 is over the first threshold: the sender must be verified and attach a memo.
  const lines = [line(0, 500n * USD), line(1, 2000n * USD), line(2, 300n * USD)];
  await assert.rejects(buildPayRun({ ...base, lines, senderVerified: false }), (e: unknown) => e instanceof RuleRefused && e.line === 1);
  await assert.rejects(buildPayRun({ ...base, lines, senderVerified: true }), /payment 2 of this run.*memo for the auditor/);
  lines[1].memo = 0x5a1a47n;
  const ok = await provePayRun(circuit, { ...base, lines, senderVerified: true });
  assert.ok(await verify(circuit, ok.proof));

  // A line over the second threshold also needs a verified recipient.
  const large = [line(0, 12_000n * USD, { memo: 1n })];
  await assert.rejects(buildPayRun({ ...base, lines: large, senderVerified: true }), (e: unknown) => e instanceof RuleRefused && e.line === 0);
  large[0].recipientVerified = true;
  await buildPayRun({ ...base, lines: large, senderVerified: true });
});

test('the daily limit is counted line by line, as if the payments were sent one after another', async () => {
  const sender = { verified: true, frozen: false };
  const day = (amounts: bigint[]) => judgeRun(ctx, sender, 30_000n * USD, amounts.map((amount) => ({ amount: amount * USD, memo: 1n, recipientVerified: true })));

  // 30,000 already sent today, limit 50,000. The third line is the one that crosses it.
  const verdicts = day([9000n, 9000n, 9000n, 100n]);
  assert.deepEqual(verdicts.map((v) => v.allowed), [true, true, false, false]);
  assert.deepEqual(verdicts.map((v) => v.daySumAfter / USD), [39_000n, 48_000n, 57_000n, 57_100n]);
  assert.ok(verdicts[2].facts.OVER_DAILY);

  const state = await funded(60_000n * USD, 30_000n * USD);
  const lines = [9000n, 9000n, 9000n].map((a, i) => line(i, a * USD, { memo: 1n, recipientVerified: true }));
  await assert.rejects(buildPayRun({ ctx, account: employer, state, newSalt: 9n, today: 20000, incoming: [], lines, senderVerified: true, senderFrozen: false }), (e: unknown) => e instanceof RuleRefused && e.line === 2);
});

test('the circuit itself refuses what the rulebook refuses, even if the client is bypassed', async () => {
  const state = await funded(60_000n * USD);
  // Build with flags that make every line pass, then put the true public flags back.
  const built = await buildPayRun({
    ctx, account: employer, state, newSalt: 9n, today: 20000, incoming: [], senderVerified: true, senderFrozen: false,
    lines: [line(0, 500n * USD), line(1, 12_000n * USD, { memo: 1n, recipientVerified: true })],
  });
  await assert.rejects(prove(circuit, { ...built.inputs, sender_verified: false }), /rulebook refused/);

  const inputs = built.inputs as { lines: Record<string, unknown>[] };
  const unverifiedRecipient = inputs.lines.map((l, i) => (i === 1 ? { ...l, recipient_verified: false } : l));
  await assert.rejects(prove(circuit, { ...built.inputs, lines: unverifiedRecipient }), /rulebook refused/);

  await assert.rejects(prove(circuit, { ...built.inputs, paused: true }), /rulebook refused/);
});

test('a run cannot hide an amount in an unused line, pay nobody, or spend more than the account holds', async () => {
  const state = await funded(100n * USD);
  const request = { ctx, account: employer, state, newSalt: 9n, today: 20000, incoming: [], senderVerified: false, senderFrozen: false };
  const built = await buildPayRun({ ...request, lines: [line(0, 60n * USD), line(1, 40n * USD)] });
  const inputs = built.inputs as { pay_amount: string[]; lines: Record<string, unknown>[] };

  const smuggled = [...inputs.pay_amount];
  smuggled[5] = '1';
  await assert.rejects(prove(circuit, { ...built.inputs, pay_amount: smuggled }), /unused line must be empty/);

  const nobody = inputs.lines.map((l, i) => (i === 0 ? { ...l, used: false } : l));
  await assert.rejects(prove(circuit, { ...built.inputs, lines: nobody }), /at least one payment/);

  await assert.rejects(buildPayRun({ ...request, lines: [line(0, 60n * USD), line(1, 41n * USD)] }), /insufficient balance/);
  await assert.rejects(buildPayRun({ ...request, lines: [] }), /1 to 12 payments/);
  await assert.rejects(buildPayRun({ ...request, lines: Array.from({ length: 13 }, () => line(0, 1n * USD)) }), /1 to 12 payments/);
});
