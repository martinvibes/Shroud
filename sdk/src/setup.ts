// Setting up Shroud on a chain: tape out the rulebook, deploy the verifiers and the pools.
// Shared by the mainnet deploy script, the local dev script and the end-to-end test.
import type { Address } from 'viem';
import { AUDITOR_MESSAGE, publicKey, secretFromSignature } from './crypto.ts';
import { deployPool, deployVerifiers, type Clients } from './deploy.ts';
import { buildRulebook } from './rulebook.ts';
import { tapeout } from './tapeout-write.ts';

/** A processor on X Layer mainnet that sells NAND transistors for OKB (number 222, "9898"). */
export const DEFAULT_RULE_PROCESSOR: Address = '0x60918C204F3c94630D3D793738Fc36293c8405D6';

/** Limits in the token's smallest unit. */
export type Limits = { t1: bigint; t2: bigint; dailyLimit: bigint; accountCap: bigint; poolCap: bigint };

/** Small limits for an unaudited demo with 6-decimal stablecoins. */
export const DEMO_LIMITS: Limits = {
  t1: 5_000_000n, // 5: above this the sender must be verified and attach a memo
  t2: 20_000_000n, // 20: above this the recipient must be verified too
  dailyLimit: 50_000_000n, // 50 a day per sender
  accountCap: 100_000_000n, // 100 deposited per account, ever
  poolCap: 5_000_000_000n, // 5,000 in the pool
};

/**
 * The cap for a practice pool. Its token is free to mint, so a real cap could be filled by anyone
 * and would close the pool to deposits. One mint is limited, so this figure cannot be reached.
 */
export const TEST_POOL_CAP = 10n ** 30n;

export type SetupOptions = {
  /** `test` marks a token anyone can mint. Its pool is for practice and is labelled so in the app. */
  tokens: { symbol: string; address: Address; test?: boolean }[];
  ruleProcessor?: Address;
  /** An already taped-out rulebook circuit. If absent, the default rulebook is taped out. */
  ruleId?: bigint;
  limits?: Limits;
  ruleDelay?: bigint;
};

export type Deployment = {
  chainId: number;
  block: number;
  operator: Address;
  verifier: Address;
  payrollVerifier: Address;
  rule: { processor: Address; id: number; gates: number };
  pools: { symbol: string; token: Address; address: Address; test?: boolean }[];
};

/** The auditor key of a wallet: derived from its signature over a fixed message. */
export async function auditorSecret(c: Clients): Promise<bigint> {
  const signature = await c.wallet.signMessage({ account: c.wallet.account!, message: AUDITOR_MESSAGE });
  return secretFromSignature(signature);
}

export async function setup(c: Clients, o: SetupOptions, log: (s: string) => void = () => {}): Promise<Deployment> {
  const operator = c.wallet.account!.address;
  const processor = o.ruleProcessor ?? DEFAULT_RULE_PROCESSOR;
  const rulebook = buildRulebook();
  let ruleId = o.ruleId;
  if (ruleId === undefined) {
    ruleId = await tapeout(c, processor, rulebook.netlist, rulebook.nIn, rulebook.nOut);
    log('rulebook taped out: circuit ' + ruleId + ' on ' + processor);
  }
  const verifiers = await deployVerifiers(c);
  log('verifiers deployed: ' + verifiers.action + ' (single payment), ' + verifiers.payroll + ' (pay run)');
  const auditorPk = await publicKey(await auditorSecret(c));
  const limits = o.limits ?? DEMO_LIMITS;
  const pools = [];
  for (const t of o.tokens) {
    const poolCap = t.test ? TEST_POOL_CAP : limits.poolCap;
    const address = await deployPool(c, { token: t.address, verifier: verifiers.action, payrollVerifier: verifiers.payroll, ruleProcessor: processor, ruleId, auditorPk, ...limits, poolCap, ruleDelay: o.ruleDelay ?? 3600n, operator });
    log(t.symbol + ' pool deployed: ' + address);
    pools.push({ symbol: t.symbol, token: t.address, address, ...(t.test ? { test: true } : {}) });
  }
  const block = await c.publicClient.getBlockNumber();
  return { chainId: c.publicClient.chain!.id, block: Number(block), operator, verifier: verifiers.action, payrollVerifier: verifiers.payroll, rule: { processor, id: Number(ruleId), gates: rulebook.gates.length }, pools };
}
