// A Shroud wallet: rebuild an account's hidden state from chain state and its key, and act.
//
// Nothing is kept in local storage. Every secret an account needs (state salts, one-time keys,
// note salts) is derived from the account key and a counter that the pool stores, so a wallet
// on a new device can recover its balance from the chain alone.
import { hexToBytes, toHex, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { ShroudPoolAbi } from './abi/ShroudPool.ts';
import { derive, sharedKey, unmask, type Point } from './crypto.ts';
import { fromBytes, toHex32 } from './field.ts';
import type { CompiledCircuit } from './prover.ts';
import { decodeNetlist, type Gate } from './tap02.ts';
import { EMPTY_STATE, K, noteCommitment, openAsRecipient, proveAction, stateCommitment, type AccountState, type Incoming, type NotePublic, type PoolContext } from './shroud.ts';

/** Purpose tags for secrets derived from the account key. */
const TAG_SALT = 1;
const TAG_EPH = 2;
const TAG_NOTE = 3;

const SECONDS_PER_DAY = 86400n;

export type PoolInfo = PoolContext & {
  address: Address;
  token: Address;
  ruleProcessor: Address;
  ruleId: bigint;
  ruleHash: Hex;
  ruleNetlist: Uint8Array;
  accountCap: bigint;
  poolCap: bigint;
  operator: Address;
};

const big = (h: Hex) => BigInt(h);

/** Read the pool's public configuration, including the rulebook netlist. */
export async function readPool(client: PublicClient, address: Address): Promise<PoolInfo> {
  const read = <T>(functionName: string) => client.readContract({ address, abi: ShroudPoolAbi, functionName: functionName as never }) as Promise<T>;
  const [poolId, token, ax, ay, t1, t2, dailyLimit, paused, ruleProcessor, ruleId, ruleHash, netlist, accountCap, poolCap, operator] = await Promise.all([
    read<Hex>('poolId'),
    read<Address>('token'),
    read<Hex>('auditorPkX'),
    read<Hex>('auditorPkY'),
    read<bigint>('t1'),
    read<bigint>('t2'),
    read<bigint>('dailyLimit'),
    read<boolean>('paused'),
    read<Address>('ruleProcessor'),
    read<bigint>('ruleId'),
    read<Hex>('ruleHash'),
    read<Hex>('ruleNetlist'),
    read<bigint>('accountCap'),
    read<bigint>('poolCap'),
    read<Address>('operator'),
  ]);
  const ruleNetlist = hexToBytes(netlist);
  return {
    address,
    pool: big(poolId),
    token,
    auditorPk: [big(ax), big(ay)],
    t1: BigInt(t1),
    t2: BigInt(t2),
    dailyLimit: BigInt(dailyLimit),
    paused,
    ruleProcessor,
    ruleId,
    ruleHash,
    ruleNetlist,
    ruleGates: decodeNetlist(ruleNetlist) as Gate[],
    accountCap,
    poolCap,
    operator,
  };
}

export type OnchainAccount = { commit: bigint; pk: Point; collected: number; actions: number; registered: boolean; verified: boolean; frozen: boolean };

export async function readAccount(client: PublicClient, pool: Address, account: Address): Promise<OnchainAccount> {
  const [commit, pkX, pkY, collected, actions, registered, verified, frozen] = await client.readContract({ address: pool, abi: ShroudPoolAbi, functionName: 'accounts', args: [account] });
  return { commit: big(commit), pk: [big(pkX), big(pkY)], collected, actions, registered, verified, frozen };
}

type RawNote = { value: Hex; ephX: Hex; ephY: Hex; ctR0: Hex; ctR1: Hex; ctA0: Hex; ctA1: Hex; ctA2: Hex; from: Address; time: number; isPublic: boolean };

/** One entry in an account's inbox, with its amount if this wallet can read it. */
export type InboxEntry = {
  index: number;
  from: Address;
  time: number;
  isPublic: boolean;
  collected: boolean;
  /** The amount. Undefined if a hidden payment could not be decrypted with this key. */
  amount?: bigint;
  note?: NotePublic;
  salt?: bigint;
};

export type SentEntry = { index: number; to: Address; time: number; amount: bigint; note: NotePublic };

export type WalletView = {
  address: Address;
  account: OnchainAccount;
  state: AccountState;
  inbox: InboxEntry[];
  sent: SentEntry[];
  /** Incoming payments not yet collected into the balance. */
  pending: InboxEntry[];
  pendingTotal: bigint;
  withdrawn: bigint;
  deposited: bigint;
};

export function noteFromRaw(n: RawNote): NotePublic {
  return { commitment: big(n.value), ephPub: [big(n.ephX), big(n.ephY)], ctRecipient: [big(n.ctR0), big(n.ctR1)], ctAuditor: [big(n.ctA0), big(n.ctA1), big(n.ctA2)] };
}

const PAGE = 100n;

/** Read every inbox entry of `account`, in order. */
export async function readInbox(client: PublicClient, pool: Address, account: Address): Promise<RawNote[]> {
  const length = await client.readContract({ address: pool, abi: ShroudPoolAbi, functionName: 'inboxLength', args: [account] });
  const out: RawNote[] = [];
  for (let from = 0n; from < length; from += PAGE) {
    const page = await client.readContract({ address: pool, abi: ShroudPoolAbi, functionName: 'inbox', args: [account, from, PAGE] });
    out.push(...(page as unknown as RawNote[]));
  }
  return out;
}

/** Rebuild this account's hidden state from the pool and the account key. */
export async function loadWallet(client: PublicClient, pool: PoolInfo, address: Address, secret: bigint): Promise<WalletView> {
  const [account, rawInbox, sentLength, withdrawn, deposited] = await Promise.all([
    readAccount(client, pool.address, address),
    readInbox(client, pool.address, address),
    client.readContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'sentLength', args: [address] }),
    client.readContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'withdrawn', args: [address] }),
    client.readContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'deposited', args: [address] }),
  ]);

  const inbox: InboxEntry[] = [];
  for (let i = 0; i < rawInbox.length; i++) {
    const n = rawInbox[i];
    const entry: InboxEntry = { index: i, from: n.from, time: n.time, isPublic: n.isPublic, collected: i < account.collected };
    if (n.isPublic) {
      entry.amount = big(n.value);
    } else {
      entry.note = noteFromRaw(n);
      try {
        const opened = await openAsRecipient(secret, entry.note);
        entry.amount = opened.amount;
        entry.salt = opened.salt;
      } catch {
        // Not readable with this key. It stays in the inbox and blocks collecting past it.
      }
    }
    inbox.push(entry);
  }

  const sent: SentEntry[] = [];
  if (sentLength > 0n) {
    const [refs, notes] = await client.readContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'sent', args: [address, 0n, sentLength] });
    for (let j = 0; j < refs.length; j++) {
      const raw = notes[j] as unknown as RawNote;
      const recipient = await readAccount(client, pool.address, refs[j].to);
      const eph = await derive(secret, TAG_EPH, BigInt(j));
      const key = await sharedKey(eph, recipient.pk);
      const amount = await unmask(key, 0, big(raw.ctR0));
      sent.push({ index: j, to: refs[j].to, time: raw.time, amount, note: noteFromRaw(raw) });
    }
  }

  const collectedTotal = inbox.filter((e) => e.collected).reduce((a, e) => a + (e.amount ?? 0n), 0n);
  const sentTotal = sent.reduce((a, s) => a + s.amount, 0n);
  let state: AccountState = EMPTY_STATE;
  if (account.commit !== 0n) {
    const last = sent[sent.length - 1];
    const day = last ? Number(BigInt(last.time) / SECONDS_PER_DAY) : 0;
    const daySum = last ? sent.filter((s) => Number(BigInt(s.time) / SECONDS_PER_DAY) === day).reduce((a, s) => a + s.amount, 0n) : 0n;
    const core = { balance: collectedTotal - sentTotal - withdrawn, salt: await derive(secret, TAG_SALT, BigInt(account.actions)), day, daySum };
    const commit = await stateCommitment(pool.pool, BigInt(address), core);
    if (commit !== account.commit) throw new Error('This key does not open this account. Was the account created with a different wallet signature?');
    state = { ...core, commit };
  }

  const pending = inbox.filter((e) => !e.collected);
  return { address, account, state, inbox, sent, pending, pendingTotal: pending.reduce((a, e) => a + (e.amount ?? 0n), 0n), withdrawn, deposited };
}

export type ActOptions = {
  /** How many pending inbox entries to collect. Defaults to as many as one action allows. */
  collect?: number;
  pay?: { to: Address; amount: bigint; memo?: bigint };
  withdraw?: { amount: bigint; to: Address };
};

export type Prepared = { args: readonly [Hex, Hex, bigint, PaymentArg, bigint, Address]; next: AccountState; provingMs: number };

type PaymentArg = { to: Address; commitment: Hex; ephX: Hex; ephY: Hex; ctR0: Hex; ctR1: Hex; ctA0: Hex; ctA1: Hex; ctA2: Hex };

const ZERO32 = toHex32(0n);
const NO_PAYMENT: PaymentArg = { to: '0x0000000000000000000000000000000000000000', commitment: ZERO32, ephX: ZERO32, ephY: ZERO32, ctR0: ZERO32, ctR1: ZERO32, ctA0: ZERO32, ctA1: ZERO32, ctA2: ZERO32 };

/** Build the proof and the arguments for `ShroudPool.act`. */
export async function prepareAction(client: PublicClient, circuit: CompiledCircuit, pool: PoolInfo, wallet: WalletView, secret: bigint, opts: ActOptions): Promise<Prepared> {
  const want = opts.collect ?? Math.min(K, wallet.pending.length);
  const batch = wallet.pending.slice(0, want);
  const incoming: Incoming[] = batch.map((e) => {
    if (e.amount === undefined) throw new Error('The next incoming payment cannot be read with this key, so it cannot be collected.');
    return e.isPublic ? { isPublic: true, amount: e.amount } : { isPublic: false, amount: e.amount, salt: e.salt!, commitment: e.note!.commitment };
  });

  const block = await client.getBlock();
  const today = Number(block.timestamp / SECONDS_PER_DAY);
  const sentIndex = BigInt(wallet.sent.length);
  let recipientVerified = false;
  let pay: Parameters<typeof proveAction>[1]['pay'];
  if (opts.pay) {
    const recipient = await readAccount(client, pool.address, opts.pay.to);
    if (!recipient.registered) throw new Error('The recipient has not created a Shroud account yet.');
    recipientVerified = recipient.verified;
    pay = {
      amount: opts.pay.amount,
      recipientPk: recipient.pk,
      memo: opts.pay.memo ?? 0n,
      eph: await derive(secret, TAG_EPH, sentIndex),
      noteSalt: await derive(secret, TAG_NOTE, sentIndex),
    };
  }

  const started = performance.now();
  const built = await proveAction(circuit, {
    ctx: pool,
    account: BigInt(wallet.address),
    state: wallet.state,
    newSalt: await derive(secret, TAG_SALT, BigInt(wallet.account.actions + 1)),
    today,
    incoming,
    pay,
    withdraw: opts.withdraw?.amount ?? 0n,
    senderVerified: wallet.account.verified,
    senderFrozen: wallet.account.frozen,
    recipientVerified,
  });
  const provingMs = performance.now() - started;

  const payment: PaymentArg = built.note
    ? {
        to: opts.pay!.to,
        commitment: toHex32(built.note.commitment),
        ephX: toHex32(built.note.ephPub[0]),
        ephY: toHex32(built.note.ephPub[1]),
        ctR0: toHex32(built.note.ctRecipient[0]),
        ctR1: toHex32(built.note.ctRecipient[1]),
        ctA0: toHex32(built.note.ctAuditor[0]),
        ctA1: toHex32(built.note.ctAuditor[1]),
        ctA2: toHex32(built.note.ctAuditor[2]),
      }
    : NO_PAYMENT;
  return {
    args: [toHex(built.proof.proof), toHex32(built.next.commit), BigInt(incoming.length), payment, opts.withdraw?.amount ?? 0n, opts.withdraw?.to ?? wallet.address],
    next: built.next,
    provingMs,
  };
}

/** Prove and send one action. Returns the transaction hash and how long proving took. */
export async function act(c: { publicClient: PublicClient; wallet: WalletClient }, circuit: CompiledCircuit, pool: PoolInfo, secret: bigint, opts: ActOptions): Promise<{ hash: Hex; provingMs: number; gasUsed: bigint }> {
  const address = c.wallet.account!.address;
  const view = await loadWallet(c.publicClient, pool, address, secret);
  const prepared = await prepareAction(c.publicClient, circuit, pool, view, secret, opts);
  const hash = await c.wallet.writeContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'act', args: prepared.args, account: c.wallet.account!, chain: c.wallet.chain });
  const receipt = await c.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('the action reverted');
  return { hash, provingMs: prepared.provingMs, gasUsed: receipt.gasUsed };
}

/** Read every hidden payment into `account`'s inbox as the auditor. */
export async function auditInbox(client: PublicClient, pool: Address, account: Address, auditorSecret: bigint): Promise<{ index: number; from: Address; time: number; amount: bigint; memo: bigint }[]> {
  const { openAsAuditor } = await import('./shroud.ts');
  const raw = await readInbox(client, pool, account);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i].isPublic) continue;
    const opened = await openAsAuditor(auditorSecret, noteFromRaw(raw[i]));
    out.push({ index: i, from: raw[i].from, time: raw[i].time, amount: opened.amount, memo: opened.memo });
  }
  return out;
}

export { fromBytes, noteCommitment };
