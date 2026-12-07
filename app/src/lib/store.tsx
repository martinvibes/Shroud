// App state: the pool, the connected wallet, the Shroud key (kept in memory only) and the
// account's hidden state rebuilt from the chain.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parseAbi, type Address, type Hex } from 'viem';
import { ShroudPoolAbi } from '@sdk/abi/ShroudPool.ts';
import { AUDITOR_MESSAGE, KEY_MESSAGE, publicKey, secretFromSignature } from '@sdk/crypto.ts';
import { toHex32 } from '@sdk/field.ts';
import type { CompiledCircuit } from '@sdk/prover.ts';
import { K } from '@sdk/shroud.ts';
import { loadWallet, prepareAction, preparePayRun, readPool, type ActOptions, type PayRunLine, type PoolInfo, type WalletView } from '@sdk/wallet.ts';
import { connectWallet, devWallet, publicClient, type Connected, type WalletOption } from './connect.ts';
import { deployment } from './deployment.ts';

const erc20 = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function mint(address to, uint256 amount)',
]);

/** How many test dollars one press gives: 100, the most an account can deposit. */
const TEST_MINT = 100_000_000n;

/** Where a money movement is up to. */
export type Stage = 'reading' | 'approving' | 'proving' | 'signing' | 'confirming' | 'done';

export type Receipt = { hash: Hex; provingMs?: number };

type Store = {
  /** The pool the app is showing, with its rulebook. Undefined until loaded. */
  pool?: PoolInfo;
  symbol: string;
  poolIndex: number;
  choosePool(index: number): void;
  /** True in the practice pool, whose token is a test dollar with no value. */
  practice: boolean;
  /** Where the practice pool is in the list, if this deployment has one. */
  practiceIndex?: number;
  /** Put 100 test dollars in the connected wallet. Only in the practice pool. */
  mintTest(): Promise<void>;
  wallet?: Connected;
  /** True once the wallet has signed the key message in this session. */
  unlocked: boolean;
  view?: WalletView;
  /** The connected wallet's public balance of the pool's token. */
  walletBalance?: bigint;
  busy: boolean;
  error?: string;
  toast?: string;
  say(message: string): void;
  connect(option: WalletOption): Promise<void>;
  disconnect(): void;
  unlock(): Promise<void>;
  register(): Promise<void>;
  refresh(): Promise<void>;
  deposit(amount: bigint, onStage: (s: Stage) => void): Promise<Receipt>;
  /** Collect, pay and withdraw all go through one account action. */
  act(opts: ActOptions, onStage: (s: Stage) => void): Promise<Receipt>;
  /** Pay several accounts with one proof and one transaction. */
  payRun(lines: PayRunLine[], onStage: (s: Stage) => void): Promise<Receipt>;
  /** The auditor key for the connected wallet, if it signs the auditor message. */
  auditorSecret(): Promise<bigint>;
};

const Ctx = createContext<Store | undefined>(undefined);

type CircuitName = 'action' | 'payroll';
const circuits: Partial<Record<CircuitName, Promise<CompiledCircuit>>> = {};

/** A compiled circuit, fetched once. `action` proves a single step, `payroll` a pay run. */
function circuit(name: CircuitName = 'action'): Promise<CompiledCircuit> {
  circuits[name] ??= fetch(import.meta.env.BASE_URL + 'circuits/' + name + '.json').then((r) => r.json());
  return circuits[name];
}

/** How many waiting payments the next proof should collect: as many as allowed, stopping at one this key cannot read. */
function collectable(view: WalletView): number {
  const unreadable = view.pending.findIndex((e) => e.amount === undefined);
  return Math.min(K, unreadable === -1 ? view.pending.length : unreadable);
}

/** Turn anything thrown into one sentence a person can act on. */
export function explain(e: unknown): string {
  const any = e as { shortMessage?: string; message?: string; code?: number; details?: string };
  if (any?.code === 4001 || /User rejected|denied/i.test(any?.message ?? '')) return 'You declined the request in your wallet.';
  const text = any?.shortMessage ?? any?.message ?? String(e);
  if (/insufficient funds/i.test(text + (any?.details ?? ''))) return 'This wallet does not have enough OKB to pay for gas.';
  return text.split('\n')[0];
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [poolIndex, setPoolIndex] = useState(0);
  const [pool, setPool] = useState<PoolInfo>();
  const [wallet, setWallet] = useState<Connected | undefined>(() => devWallet());
  const [view, setView] = useState<WalletView>();
  const [walletBalance, setWalletBalance] = useState<bigint>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<string>();
  const secret = useRef<bigint | undefined>(undefined);
  const [unlocked, setUnlocked] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const entry = deployment?.pools[poolIndex];

  const say = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(undefined), 5200);
  }, []);

  const loadPool = useCallback(async () => {
    if (!entry) return undefined;
    const p = await readPool(publicClient, entry.address);
    setPool(p);
    return p;
  }, [entry]);

  const refresh = useCallback(async () => {
    try {
      const p = await loadPool();
      if (!p || !wallet) return;
      const balance = publicClient.readContract({ address: p.token, abi: erc20, functionName: 'balanceOf', args: [wallet.address] });
      if (secret.current !== undefined) setView(await loadWallet(publicClient, p, wallet.address, secret.current));
      setWalletBalance(await balance);
      setError(undefined);
    } catch (e) {
      setError(explain(e));
    }
  }, [loadPool, wallet]);

  useEffect(() => {
    setPool(undefined);
    setView(undefined);
    void refresh();
  }, [refresh]);

  const connect = useCallback(async (option: WalletOption) => {
    setBusy(true);
    try {
      secret.current = undefined;
      setUnlocked(false);
      setView(undefined);
      setWallet(await connectWallet(option));
      setError(undefined);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const disconnect = useCallback(() => {
    secret.current = undefined;
    setUnlocked(false);
    setView(undefined);
    setWallet(undefined);
  }, []);

  const unlock = useCallback(async () => {
    if (!wallet) return;
    setBusy(true);
    try {
      const signature = await wallet.client.signMessage({ account: wallet.client.account!, message: KEY_MESSAGE });
      secret.current = secretFromSignature(signature);
      setUnlocked(true);
      const p = pool ?? (await loadPool());
      if (p) setView(await loadWallet(publicClient, p, wallet.address, secret.current));
      setError(undefined);
    } catch (e) {
      secret.current = undefined;
      setUnlocked(false);
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }, [wallet, pool, loadPool]);

  const send = useCallback(
    async (request: { address: Address; abi: unknown; functionName: string; args: unknown[] }) => {
      const hash = await wallet!.client.writeContract({ ...request, account: wallet!.client.account!, chain: wallet!.client.chain } as never);
      return hash;
    },
    [wallet],
  );

  const settle = useCallback(async (hash: Hex) => {
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error('The transaction was included but reverted. Nothing moved.');
  }, []);

  const register = useCallback(async () => {
    if (!wallet || !pool || secret.current === undefined) return;
    setBusy(true);
    try {
      const pk = await publicKey(secret.current);
      await settle(await send({ address: pool.address, abi: ShroudPoolAbi, functionName: 'register', args: [toHex32(pk[0]), toHex32(pk[1])] }));
      await refresh();
      say('Your Shroud account is open.');
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }, [wallet, pool, send, settle, refresh, say]);

  const deposit = useCallback(
    async (amount: bigint, onStage: (s: Stage) => void): Promise<Receipt> => {
      if (!wallet || !pool) throw new Error('Connect a wallet first.');
      onStage('reading');
      const allowance = await publicClient.readContract({ address: pool.token, abi: erc20, functionName: 'allowance', args: [wallet.address, pool.address] });
      if (allowance < amount) {
        onStage('approving');
        await settle(await send({ address: pool.token, abi: erc20, functionName: 'approve', args: [pool.address, amount] }));
      }
      onStage('signing');
      const hash = await send({ address: pool.address, abi: ShroudPoolAbi, functionName: 'deposit', args: [wallet.address, amount] });
      onStage('confirming');
      await settle(hash);
      onStage('done');
      await refresh();
      return { hash };
    },
    [wallet, pool, send, settle, refresh],
  );

  const mintTest = useCallback(async () => {
    if (!wallet || !pool || !entry?.test) return;
    setBusy(true);
    try {
      await settle(await send({ address: pool.token, abi: erc20, functionName: 'mint', args: [wallet.address, TEST_MINT] }));
      await refresh();
      say('100 test dollars are in your wallet.');
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }, [wallet, pool, entry, send, settle, refresh, say]);

  const act = useCallback(
    async (opts: ActOptions, onStage: (s: Stage) => void): Promise<Receipt> => {
      if (!wallet || secret.current === undefined) throw new Error('Unlock your Shroud account first.');
      onStage('reading');
      const p = (await loadPool())!;
      const fresh = await loadWallet(publicClient, p, wallet.address, secret.current);
      const collect = opts.collect ?? collectable(fresh);
      onStage('proving');
      const prepared = await prepareAction(publicClient, await circuit(), p, fresh, secret.current, { ...opts, collect });
      onStage('signing');
      const hash = await send({ address: p.address, abi: ShroudPoolAbi, functionName: 'act', args: [...prepared.args] });
      onStage('confirming');
      await settle(hash);
      onStage('done');
      await refresh();
      return { hash, provingMs: prepared.provingMs };
    },
    [wallet, loadPool, send, settle, refresh],
  );

  const payRun = useCallback(
    async (lines: PayRunLine[], onStage: (s: Stage) => void): Promise<Receipt> => {
      if (!wallet || secret.current === undefined) throw new Error('Unlock your Shroud account first.');
      onStage('reading');
      const p = (await loadPool())!;
      const fresh = await loadWallet(publicClient, p, wallet.address, secret.current);
      onStage('proving');
      const prepared = await preparePayRun(publicClient, await circuit('payroll'), p, fresh, secret.current, lines, { collect: collectable(fresh) });
      onStage('signing');
      const hash = await send({ address: p.address, abi: ShroudPoolAbi, functionName: 'payMany', args: [...prepared.args] });
      onStage('confirming');
      await settle(hash);
      onStage('done');
      await refresh();
      return { hash, provingMs: prepared.provingMs };
    },
    [wallet, loadPool, send, settle, refresh],
  );

  const auditorSecret = useCallback(async () => {
    if (!wallet) throw new Error('Connect the auditor wallet first.');
    const signature = await wallet.client.signMessage({ account: wallet.client.account!, message: AUDITOR_MESSAGE });
    return secretFromSignature(signature);
  }, [wallet]);

  const practiceAt = deployment?.pools.findIndex((p) => p.test) ?? -1;
  const practiceIndex = practiceAt === -1 ? undefined : practiceAt;

  const value = useMemo<Store>(
    () => ({
      pool,
      symbol: entry?.symbol ?? '',
      poolIndex,
      choosePool: setPoolIndex,
      practice: entry?.test === true,
      practiceIndex,
      mintTest,
      wallet,
      unlocked,
      view,
      walletBalance,
      busy,
      error,
      toast,
      say,
      connect,
      disconnect,
      unlock,
      register,
      refresh,
      deposit,
      act,
      payRun,
      auditorSecret,
    }),
    [pool, entry, poolIndex, practiceIndex, mintTest, wallet, unlocked, view, walletBalance, busy, error, toast, say, connect, disconnect, unlock, register, refresh, deposit, act, payRun, auditorSecret],
  );

  // Warm the prover's circuit while the person reads the page.
  useEffect(() => {
    void circuit().catch(() => {});
  }, []);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
