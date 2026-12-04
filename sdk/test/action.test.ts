// Proves real account transitions off-chain: deposit, pay, collect, withdraw, and a refusal.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { publicKey } from '../src/crypto.ts';
import { randomField } from '../src/field.ts';
import { shutdown, verify, type CompiledCircuit } from '../src/prover.ts';
import { buildRulebook } from '../src/rulebook.ts';
import { EMPTY_STATE, RuleRefused, buildAction, openAsAuditor, openAsRecipient, proveAction, type PoolContext } from '../src/shroud.ts';

const circuit = JSON.parse(fs.readFileSync(new URL('../../circuits/target/action.json', import.meta.url), 'utf8')) as CompiledCircuit;
const USD = 1_000_000n; // 6 decimals

const alice = { address: 0xa11cen, sk: randomField() };
const bob = { address: 0xb0bn, sk: randomField() };
const auditorSk = randomField();
let ctx: PoolContext;
let bobPk: [bigint, bigint];

test('setup', async () => {
  bobPk = await publicKey(bob.sk);
  ctx = { pool: 0x5000n, auditorPk: await publicKey(auditorSk), t1: 1000n * USD, t2: 10_000n * USD, dailyLimit: 50_000n * USD, paused: false, ruleGates: buildRulebook().gates };
});

after(() => shutdown());

test('deposit, pay, collect and withdraw, with every proof verified', async () => {
  // Alice collects a public deposit of 500.
  const a1 = await proveAction(circuit, {
    ctx, account: alice.address, state: EMPTY_STATE, newSalt: randomField(), today: 20000,
    incoming: [{ isPublic: true, amount: 500n * USD }], withdraw: 0n,
    senderVerified: false, senderFrozen: false, recipientVerified: false,
  });
  assert.ok(await verify(circuit, a1.proof));
  assert.equal(a1.next.balance, 500n * USD);

  // Alice pays Bob 120, hidden.
  const a2 = await proveAction(circuit, {
    ctx, account: alice.address, state: a1.next, newSalt: randomField(), today: 20000, incoming: [],
    pay: { amount: 120n * USD, recipientPk: bobPk, memo: 0n, noteSalt: randomField(), eph: randomField() }, withdraw: 0n,
    senderVerified: false, senderFrozen: false, recipientVerified: false,
  });
  assert.ok(await verify(circuit, a2.proof));
  assert.equal(a2.next.balance, 380n * USD);
  assert.equal(a2.next.daySum, 120n * USD);

  // Bob and the auditor can read the amount. A stranger cannot.
  const opened = await openAsRecipient(bob.sk, a2.note!);
  assert.equal(opened.amount, 120n * USD);
  assert.equal((await openAsAuditor(auditorSk, a2.note!)).amount, 120n * USD);
  await assert.rejects(openAsRecipient(randomField(), a2.note!), /not encrypted to this key/);

  // Bob collects the hidden payment and withdraws 20 in the same action.
  const b1 = await proveAction(circuit, {
    ctx, account: bob.address, state: EMPTY_STATE, newSalt: randomField(), today: 20001,
    incoming: [{ isPublic: false, amount: opened.amount, salt: opened.salt, commitment: a2.note!.commitment }], withdraw: 20n * USD,
    senderVerified: false, senderFrozen: false, recipientVerified: false,
  });
  assert.ok(await verify(circuit, b1.proof));
  assert.equal(b1.next.balance, 100n * USD);
});

test('the rulebook refuses a large payment without verification and a memo, and allows it with them', async () => {
  const funded = { balance: 5000n * USD, salt: 7n, day: 20000, daySum: 0n };
  const state = { ...funded, commit: (await import('../src/shroud.ts').then((m) => m.stateCommitment(ctx.pool, alice.address, funded))) };
  const base = { ctx, account: alice.address, state, newSalt: 9n, today: 20000, incoming: [], withdraw: 0n, senderFrozen: false, recipientVerified: false };
  const big = { amount: 2000n * USD, recipientPk: bobPk, noteSalt: 11n, eph: 13n };

  await assert.rejects(buildAction({ ...base, senderVerified: false, pay: { ...big, memo: 0n } }), RuleRefused);
  await assert.rejects(buildAction({ ...base, senderVerified: true, pay: { ...big, memo: 0n } }), /memo for the auditor/);
  const ok = await proveAction(circuit, { ...base, senderVerified: true, pay: { ...big, memo: 0xfeedn } });
  assert.ok(await verify(circuit, ok.proof));
  assert.equal((await openAsAuditor(auditorSk, ok.note!)).memo, 0xfeedn);
});

test('the circuit itself refuses what the rulebook refuses, even if the client is bypassed', async () => {
  const funded = { balance: 5000n * USD, salt: 7n, day: 20000, daySum: 0n };
  const { stateCommitment } = await import('../src/shroud.ts');
  const state = { ...funded, commit: await stateCommitment(ctx.pool, alice.address, funded) };
  // Build with a permissive rulebook check by lying about verification, then flip the public flag back.
  const built = await buildAction({
    ctx, account: alice.address, state, newSalt: 9n, today: 20000, incoming: [], withdraw: 0n, senderFrozen: false, recipientVerified: false,
    senderVerified: true, pay: { amount: 2000n * USD, recipientPk: bobPk, memo: 1n, noteSalt: 11n, eph: 13n },
  });
  const { prove } = await import('../src/prover.ts');
  await assert.rejects(prove(circuit, { ...built.inputs, sender_verified: false }), /rulebook refused/);
});

test('an overdraft cannot be proved', async () => {
  const { prove } = await import('../src/prover.ts');
  const built = await buildAction({
    ctx, account: alice.address, state: EMPTY_STATE, newSalt: 3n, today: 20000,
    incoming: [{ isPublic: true, amount: 10n * USD }], withdraw: 10n * USD,
    senderVerified: false, senderFrozen: false, recipientVerified: false,
  });
  await assert.rejects(prove(circuit, { ...built.inputs, withdraw: (11n * USD).toString() }));
});
