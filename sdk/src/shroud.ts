// Building Shroud account transitions. This mirrors `circuits/action/src/main.nr` exactly:
// everything the circuit checks is computed here first, so a proof can be made.
import { mod, toHex32 } from './field.ts';
import { mask, publicKey, sharedKey, type Point } from './crypto.ts';
import { poseidon2, prove, type CompiledCircuit, type Proof } from './prover.ts';
import { MAX_IN, evaluate, gateWords, type Gate } from './tap02.ts';
import { PINS, type Facts, bitsFromFacts, reasons } from './rulebook.ts';

/** Incoming payments an account can collect in one action. */
export const K = 4;

/** An account's hidden state. `commit` is 0 for an account that has never acted. */
export type AccountState = { balance: bigint; salt: bigint; day: number; daySum: bigint; commit: bigint };

export const EMPTY_STATE: AccountState = { balance: 0n, salt: 0n, day: 0, daySum: 0n, commit: 0n };

/** An incoming payment waiting in the account's inbox. */
export type Incoming =
  | { isPublic: true; amount: bigint }
  | { isPublic: false; amount: bigint; salt: bigint; commitment: bigint };

/** A hidden payment to send. */
export type Payment = { amount: bigint; recipientPk: Point; memo: bigint; noteSalt: bigint; eph: bigint };

/** What the pool knows and supplies as public inputs. */
export type PoolContext = {
  pool: bigint;
  auditorPk: Point;
  t1: bigint;
  t2: bigint;
  dailyLimit: bigint;
  paused: boolean;
  ruleGates: Gate[];
};

export type ActionRequest = {
  ctx: PoolContext;
  account: bigint;
  state: AccountState;
  newSalt: bigint;
  today: number;
  incoming: Incoming[];
  pay?: Payment;
  withdraw: bigint;
  senderVerified: boolean;
  senderFrozen: boolean;
  recipientVerified: boolean;
};

/** The public parts of a hidden payment, as the pool stores them. */
export type NotePublic = { commitment: bigint; ephPub: Point; ctRecipient: [bigint, bigint]; ctAuditor: [bigint, bigint, bigint] };

export type BuiltAction = { inputs: Record<string, unknown>; next: AccountState; note?: NotePublic; facts?: Facts };

export class RuleRefused extends Error {
  readonly reasons: string[];
  constructor(why: string[]) {
    super(`The rulebook refused this payment. ${why.join(' ')}`);
    this.reasons = why;
  }
}

export function stateCommitment(pool: bigint, account: bigint, s: Omit<AccountState, 'commit'>): Promise<bigint> {
  return poseidon2([pool, account, s.balance, s.salt, BigInt(s.day), s.daySum]);
}

export function noteCommitment(amount: bigint, salt: bigint): Promise<bigint> {
  return poseidon2([amount, salt]);
}

const ZERO2: [string, string] = [toHex32(0n), toHex32(0n)];

/** Compute the next state and every circuit input for one action. Throws `RuleRefused` if the rulebook says no. */
export async function buildAction(r: ActionRequest): Promise<BuiltAction> {
  if (r.incoming.length > K) throw new Error(`at most ${K} incoming payments per action`);
  const incomingTotal = r.incoming.reduce((a, n) => a + n.amount, 0n);
  const payAmount = r.pay?.amount ?? 0n;
  const funds = r.state.balance + incomingTotal;
  if (funds < payAmount + r.withdraw) throw new Error('insufficient balance');
  if (r.today < r.state.day) throw new Error('the clock went backwards');

  const balance = funds - payAmount - r.withdraw;
  const day = r.pay ? r.today : r.state.day;
  const daySum = r.pay ? (r.today === r.state.day ? r.state.daySum : 0n) + payAmount : r.state.daySum;
  const nextCore = { balance, salt: r.newSalt, day, daySum };
  const next: AccountState = { ...nextCore, commit: await stateCommitment(r.ctx.pool, r.account, nextCore) };

  let note: NotePublic | undefined;
  let facts: Facts | undefined;
  if (r.pay) {
    facts = {
      OVER_T1: payAmount > r.ctx.t1,
      OVER_T2: payAmount > r.ctx.t2,
      SENDER_VERIFIED: r.senderVerified,
      RECIPIENT_VERIFIED: r.recipientVerified,
      TRAVEL_MEMO: r.pay.memo !== 0n,
      SENDER_FROZEN: r.senderFrozen,
      PAUSED: r.ctx.paused,
      OVER_DAILY: daySum > r.ctx.dailyLimit,
    };
    const verdict = evaluate(r.ctx.ruleGates, PINS.length, 1, bitsFromFacts(facts))[0];
    if (verdict !== 1) throw new RuleRefused(reasons(facts));

    const keyR = await sharedKey(r.pay.eph, r.pay.recipientPk);
    const keyA = await sharedKey(r.pay.eph, r.ctx.auditorPk);
    note = {
      commitment: await noteCommitment(payAmount, r.pay.noteSalt),
      ephPub: await publicKey(r.pay.eph),
      ctRecipient: [await mask(keyR, 0, payAmount), await mask(keyR, 1, r.pay.noteSalt)],
      ctAuditor: [await mask(keyA, 0, payAmount), await mask(keyA, 1, r.pay.noteSalt), await mask(keyA, 2, r.pay.memo)],
    };
  }

  const slots = Array.from({ length: K }, (_, i) => r.incoming[i]);
  const hex2 = (p: Point): [string, string] => [toHex32(p[0]), toHex32(p[1])];
  const inputs = {
    balance: r.state.balance.toString(),
    salt: toHex32(r.state.salt),
    day: r.state.day,
    day_sum: r.state.daySum.toString(),
    new_salt: toHex32(r.newSalt),
    in_amount: slots.map((n) => (n ? n.amount.toString() : '0')),
    in_salt: slots.map((n) => toHex32(n && !n.isPublic ? n.salt : 0n)),
    pay_amount: payAmount.toString(),
    note_salt: toHex32(r.pay?.noteSalt ?? 0n),
    eph: toHex32(r.pay?.eph ?? 0n),
    memo: toHex32(r.pay?.memo ?? 0n),
    pool: toHex32(r.ctx.pool),
    account: toHex32(r.account),
    commit_old: toHex32(r.state.commit),
    commit_new: toHex32(next.commit),
    today: r.today,
    in_used: slots.map((n) => n !== undefined),
    in_public: slots.map((n) => n !== undefined && n.isPublic),
    in_value: slots.map((n) => toHex32(n ? (n.isPublic ? n.amount : n.commitment) : 0n)),
    has_pay: r.pay !== undefined,
    note_commit: toHex32(note?.commitment ?? 0n),
    eph_pub: note ? hex2(note.ephPub) : ZERO2,
    recipient_pk: r.pay ? hex2(r.pay.recipientPk) : ZERO2,
    auditor_pk: hex2(r.ctx.auditorPk),
    ct_recipient: (note?.ctRecipient ?? [0n, 0n]).map(toHex32),
    ct_auditor: (note?.ctAuditor ?? [0n, 0n, 0n]).map(toHex32),
    withdraw: r.withdraw.toString(),
    t1: r.ctx.t1.toString(),
    t2: r.ctx.t2.toString(),
    daily_limit: r.ctx.dailyLimit.toString(),
    sender_verified: r.senderVerified,
    recipient_verified: r.recipientVerified,
    sender_frozen: r.senderFrozen,
    paused: r.ctx.paused,
    rule_g: r.ctx.ruleGates.length,
    rule_gates: gateWords(r.ctx.ruleGates).map(toHex32),
  };
  return { inputs, next, note, facts };
}

/** Build and prove one action. */
export async function proveAction(circuit: CompiledCircuit, r: ActionRequest): Promise<BuiltAction & { proof: Proof }> {
  const built = await buildAction(r);
  return { ...built, proof: await prove(circuit, built.inputs) };
}

/** Recover a hidden payment's amount and note salt with the recipient's secret key. */
export async function openAsRecipient(secret: bigint, note: NotePublic): Promise<{ amount: bigint; salt: bigint }> {
  const { unmask } = await import('./crypto.ts');
  const key = await sharedKey(secret, note.ephPub);
  const amount = await unmask(key, 0, note.ctRecipient[0]);
  const salt = await unmask(key, 1, note.ctRecipient[1]);
  if ((await noteCommitment(amount, salt)) !== note.commitment) throw new Error('this payment was not encrypted to this key');
  return { amount, salt };
}

/** Recover a hidden payment's amount, note salt and memo with the auditor's secret key. */
export async function openAsAuditor(secret: bigint, note: NotePublic): Promise<{ amount: bigint; salt: bigint; memo: bigint }> {
  const { unmask } = await import('./crypto.ts');
  const key = await sharedKey(secret, note.ephPub);
  const amount = await unmask(key, 0, note.ctAuditor[0]);
  const salt = await unmask(key, 1, note.ctAuditor[1]);
  const memo = await unmask(key, 2, note.ctAuditor[2]);
  if ((await noteCommitment(amount, salt)) !== note.commitment) throw new Error('this is not the auditor key for this pool');
  return { amount, salt, memo };
}

export { mod, MAX_IN };
