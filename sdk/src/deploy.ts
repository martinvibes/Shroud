// Deploying Shroud's contracts with viem. Used by the end-to-end test and the deploy script.
import { keccak256, toHex, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { ActionVerifierAbi, ActionVerifierBytecode } from './abi/ActionVerifier.ts';
import { PayrollVerifierAbi, PayrollVerifierBytecode } from './abi/PayrollVerifier.ts';
import { RelationsLibAbi, RelationsLibBytecode } from './abi/RelationsLib.ts';
import { ZKTranscriptLibAbi, ZKTranscriptLibBytecode } from './abi/ZKTranscriptLib.ts';
import { ShroudPoolAbi, ShroudPoolBytecode } from './abi/ShroudPool.ts';
import { TAPEOUT_FACTORY } from './tapeout.ts';
import type { Point } from './crypto.ts';
import { toHex32 } from './field.ts';

export type Clients = { publicClient: PublicClient; wallet: WalletClient };

/** Deploy a contract and return its address. */
export async function deploy(c: Clients, abi: unknown, bytecode: Hex, args: unknown[] = []): Promise<Address> {
  const hash = await c.wallet.deployContract({
    abi: abi as never,
    bytecode,
    args: args as never,
    account: c.wallet.account!,
    chain: c.wallet.chain,
  });
  const receipt = await c.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('deployment failed');
  return receipt.contractAddress;
}

/** Replace a library placeholder in unlinked bytecode with the library's address. */
function link(bytecode: string, qualifiedName: string, address: Address): string {
  const tag = keccak256(toHex(qualifiedName)).slice(2, 36);
  const placeholder = ['__', tag, '__'].join('$');
  if (!bytecode.includes(placeholder)) throw new Error('no placeholder for ' + qualifiedName);
  return bytecode.split(placeholder).join(address.slice(2).toLowerCase());
}

export type Verifiers = { action: Address; payroll: Address };

/**
 * Deploy the two verifier libraries once, then the verifiers for a single action and for a pay
 * run, both linked against them.
 */
export async function deployVerifiers(c: Clients): Promise<Verifiers> {
  const relations = await deploy(c, RelationsLibAbi, RelationsLibBytecode);
  const transcript = await deploy(c, ZKTranscriptLibAbi, ZKTranscriptLibBytecode);
  const linked = (bytecode: string) => {
    let code = link(bytecode, 'src/verifiers/HonkBase.sol:RelationsLib', relations);
    code = link(code, 'src/verifiers/HonkBase.sol:ZKTranscriptLib', transcript);
    return code as Hex;
  };
  const action = await deploy(c, ActionVerifierAbi, linked(ActionVerifierBytecode));
  const payroll = await deploy(c, PayrollVerifierAbi, linked(PayrollVerifierBytecode));
  return { action, payroll };
}

export type PoolConfig = {
  token: Address;
  verifier: Address;
  payrollVerifier: Address;
  ruleProcessor: Address;
  ruleId: bigint;
  auditorPk: Point;
  t1: bigint;
  t2: bigint;
  dailyLimit: bigint;
  accountCap: bigint;
  poolCap: bigint;
  ruleDelay: bigint;
  operator: Address;
  factory?: Address;
};

export async function deployPool(c: Clients, cfg: PoolConfig): Promise<Address> {
  return deploy(c, ShroudPoolAbi, ShroudPoolBytecode, [
    {
      token: cfg.token,
      verifier: cfg.verifier,
      payrollVerifier: cfg.payrollVerifier,
      factory: cfg.factory ?? TAPEOUT_FACTORY,
      ruleProcessor: cfg.ruleProcessor,
      ruleId: cfg.ruleId,
      auditorPkX: toHex32(cfg.auditorPk[0]),
      auditorPkY: toHex32(cfg.auditorPk[1]),
      t1: cfg.t1,
      t2: cfg.t2,
      dailyLimit: cfg.dailyLimit,
      accountCap: cfg.accountCap,
      poolCap: cfg.poolCap,
      ruleDelay: cfg.ruleDelay,
      operator: cfg.operator,
    },
  ]);
}
