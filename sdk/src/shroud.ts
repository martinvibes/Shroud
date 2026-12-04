// Building Shroud account transitions. This mirrors `circuits/action/src/main.nr` and
// `circuits/payroll/src/main.nr` exactly: everything a circuit checks is computed here first,
// so a proof can be made.
import { mod, toHex32 } from './field.ts';
import { mask, publicKey, sharedKey, type Point } from './crypto.ts';
import { poseidon2, prove, type CompiledCircuit, type Proof } from './prover.ts';
import { MAX_IN, evaluate, gateWords, type Gate } from './tap02.ts';
import { PINS, type Facts, bitsFromFacts, reasons } from './rulebook.ts';

/** Incoming payments an account can collect in one action. */
export const K = 4;

/** Hidden payments one pay run can carry. */
export const RUN_SIZE = 12;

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
  /** For a pay run: which line was refused, counting from 0. */
  readonly line?: number;
  constructor(why: string[], line?: number) {
    super(`The rulebook refused ${line === undefined ? 'this payment' : 'payment ' + (line + 1) + ' of this run'}. ${why.join(' ')}`);
    this.reasons = why;
    this.line = line;
  }
}

/** The eight facts the rulebook is asked about one payment. `daySumAfter` is the sender's total for today including it. */
export function paymentFacts(
  ctx: PoolContext,
  sender: { verified: boolean; frozen: boolean },
  payment: { amount: bigint; memo: bigint; recipientVerified: boolean },
  daySumAfter: bigint,
): Facts {
  return {
    OVER_T1: payment.amount > ctx.t1,
    OVER_T2: payment.amount > ctx.t2,
    SENDER_VERIFIED: sender.verified,
    RECIPIENT_VERIFIED: payment.recipientVerified,
    TRAVEL_MEMO: payment.memo !== 0n,
    SENDER_FROZEN: sender.frozen,
    PAUSED: ctx.paused,
    OVER_DAILY: daySumAfter > ctx.dailyLimit,
  };
}

/** Run the pool's rulebook chip on `facts`. */
export function ruleAllows(ctx: PoolContext, facts: Facts): boolean {
  return evaluate(ctx.ruleGates, PINS.length, 1, bitsFromFacts(facts))[0] === 1;
}

export type LineVerdict = { facts: Facts; allowed: boolean; reasons: string[]; daySumAfter: bigint };

/**
 * Ask the rulebook about each payment of a pay run, in order. The day's total grows line by
 * line, exactly as in the circuit, so the answers match what a proof would have to show.
 * `carried` is what the sender has already sent today.
 */
export function judgeRun(
  ctx: PoolContext,
  sender: { verified: boolean; frozen: boolean },
  carried: bigint,
  lines: { amount: bigint; memo: bigint; recipientVerified: boolean }[],
): LineVerdict[] {
  let total = carried;
  return lines.map((line) => {
    total += line.amount;
    const facts = paymentFacts(ctx, sender, line, total);
    const allowed = ruleAllows(ctx, facts);
    return { facts, allowed, reasons: allowed ? [] : reasons(facts), daySumAfter: total };
  });
}

/** Commit to a hidden payment and encrypt it to the recipient and the auditor. */
async function seal(pay: Payment, auditorPk: Point): Promise<NotePublic> {
  const keyR = await sharedKey(pay.eph, pay.recipientPk);
  const keyA = await sharedKey(pay.eph, auditorPk);
  return {
    commitment: await noteCommitment(pay.amount, pay.noteSalt),
    ephPub: await publicKey(pay.eph),
    ctRecipient: [await mask(keyR, 0, pay.amount), await mask(keyR, 1, pay.noteSalt)],
    ctAuditor: [await mask(keyA, 0, pay.amount), await mask(keyA, 1, pay.noteSalt), await mask(keyA, 2, pay.memo)],
  };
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
    const sender = { verified: r.senderVerified, frozen: r.senderFrozen };
    facts = paymentFacts(r.ctx, sender, { amount: payAmount, memo: r.pay.memo, recipientVerified: r.recipientVerified }, daySum);
    if (!ruleAllows(r.ctx, facts)) throw new RuleRefused(reasons(facts));
    note = await seal(r.pay, r.ctx.auditorPk);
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

export type RunLine = Payment & { recipientVerified: boolean };

export type PayRunRequest = {
  ctx: PoolContext;
  account: bigint;
  state: AccountState;
  newSalt: bigint;
  today: number;
  incoming: Incoming[];
  /** 1 to RUN_SIZE payments, in the order they will be stored. */
  lines: RunLine[];
  senderVerified: boolean;
  senderFrozen: boolean;
};

export type BuiltPayRun = { inputs: Record<string, unknown>; next: AccountState; notes: NotePublic[]; verdicts: LineVerdict[] };

/**
 * Compute the next state and every circuit input for a pay run: several hidden payments in one
 * proof. Throws `RuleRefused`, naming the line, if the rulebook says no to any of them.
 */
export async function buildPayRun(r: PayRunRequest): Promise<BuiltPayRun> {
  if (r.lines.length < 1 || r.lines.length > RUN_SIZE) throw new Error(`a pay run has 1 to ${RUN_SIZE} payments`);
  if (r.incoming.length > K) throw new Error(`at most ${K} incoming payments per action`);
  const incomingTotal = r.incoming.reduce((a, n) => a + n.amount, 0n);
  const spend = r.lines.reduce((a, l) => a + l.amount, 0n);
  const funds = r.state.balance + incomingTotal;
  if (funds < spend) throw new Error('insufficient balance');
  if (r.today < r.state.day) throw new Error('the clock went backwards');

  const carried = r.today === r.state.day ? r.state.daySum : 0n;
  const verdicts = judgeRun(r.ctx, { verified: r.senderVerified, frozen: r.senderFrozen }, carried, r.lines);
  const refused = verdicts.findIndex((v) => !v.allowed);
  if (refused !== -1) throw new RuleRefused(verdicts[refused].reasons, refused);

  const nextCore = { balance: funds - spend, salt: r.newSalt, day: r.today, daySum: carried + spend };
  const next: AccountState = { ...nextCore, commit: await stateCommitment(r.ctx.pool, r.account, nextCore) };
  const notes: NotePublic[] = [];
  for (const line of r.lines) notes.push(await seal(line, r.ctx.auditorPk));

  const slots = Array.from({ length: K }, (_, i) => r.incoming[i]);
  const lines = Array.from({ length: RUN_SIZE }, (_, i) => r.lines[i]);
  const hex2 = (p: Point): [string, string] => [toHex32(p[0]), toHex32(p[1])];
  const inputs = {
    balance: r.state.balance.toString(),
    salt: toHex32(r.state.salt),
    day: r.state.day,
    day_sum: r.state.daySum.toString(),
    new_salt: toHex32(r.newSalt),
    in_amount: slots.map((n) => (n ? n.amount.toString() : '0')),
    in_salt: slots.map((n) => toHex32(n && !n.isPublic ? n.salt : 0n)),
    pay_amount: lines.map((l) => (l ? l.amount.toString() : '0')),
    note_salt: lines.map((l) => toHex32(l?.noteSalt ?? 0n)),
    eph: lines.map((l) => toHex32(l?.eph ?? 0n)),
    memo: lines.map((l) => toHex32(l?.memo ?? 0n)),
    pool: toHex32(r.ctx.pool),
    account: toHex32(r.account),
    commit_old: toHex32(r.state.commit),
    commit_new: toHex32(next.commit),
    today: r.today,
    in_used: slots.map((n) => n !== undefined),
    in_public: slots.map((n) => n !== undefined && n.isPublic),
    in_value: slots.map((n) => toHex32(n ? (n.isPublic ? n.amount : n.commitment) : 0n)),
    lines: lines.map((l, i) => ({
      used: l !== undefined,
      note_commit: toHex32(notes[i]?.commitment ?? 0n),
      eph_pub: notes[i] ? hex2(notes[i].ephPub) : ZERO2,
      recipient_pk: l ? hex2(l.recipientPk) : ZERO2,
      ct_recipient: (notes[i]?.ctRecipient ?? [0n, 0n]).map(toHex32),
      ct_auditor: (notes[i]?.ctAuditor ?? [0n, 0n, 0n]).map(toHex32),
      recipient_verified: l?.recipientVerified ?? false,
    })),
    auditor_pk: hex2(r.ctx.auditorPk),
    t1: r.ctx.t1.toString(),
    t2: r.ctx.t2.toString(),
    daily_limit: r.ctx.dailyLimit.toString(),
    sender_verified: r.senderVerified,
    sender_frozen: r.senderFrozen,
    paused: r.ctx.paused,
    rule_g: r.ctx.ruleGates.length,
    rule_gates: gateWords(r.ctx.ruleGates).map(toHex32),
  };
  return { inputs, next, notes, verdicts };
}

/** Build and prove a pay run with the `payroll` circuit. */
export async function provePayRun(circuit: CompiledCircuit, r: PayRunRequest): Promise<BuiltPayRun & { proof: Proof }> {
  const built = await buildPayRun(r);
  return { ...built, proof: await prove(circuit, built.inputs) };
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
