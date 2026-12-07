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
import { allowedAccounts, askPermission, connectWallet, devWallet, publicClient, releaseWallet, useXLayer, withAccount, type Connected, type WalletOption } from './connect.ts';
import { deployment } from './deployment.ts';
import { shortAddress } from './format.ts';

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

/** A short message that appears over the page and leaves by itself. */
export type Toast = { id: number; kind: 'ok' | 'info' | 'bad'; text: string };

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
  /** How much of that token the wallet has already allowed the pool to take. */
  allowance?: bigint;
  /** The connected wallet's OKB, which pays network fees, and the gas price on X Layer now. */
  okb?: bigint;
  gasPrice?: bigint;
  /** Read the wallet's OKB and the gas price again. */
  readGas(): Promise<void>;
  busy: boolean;
  error?: string;
  /** Clear the error on screen. */
  dismiss(): void;
  toast?: Toast;
  say(message: string, kind?: Toast['kind']): void;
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

/** The wallet's own error number, wherever the libraries in between have put it. */
function codeOf(e: unknown): number | undefined {
  for (let at = e as { code?: unknown; cause?: unknown } | undefined, depth = 0; at && depth < 4; at = at.cause as typeof at, depth++) {
    if (typeof at.code === 'number') return at.code;
  }
  return undefined;
}

/** Turn anything thrown into one sentence a person can act on. */
export function explain(e: unknown): string {
  const any = e as { shortMessage?: string; message?: string; code?: number; details?: string; name?: string; cause?: { code?: number } };
  const code = codeOf(e);
  const text = any?.shortMessage ?? any?.message ?? String(e);
  const all = text + ' ' + (any?.details ?? '') + ' ' + (any?.name ?? '');
  if (code === 4001 || /User rejected|denied|cancell?ed/i.test(any?.message ?? '')) return 'You declined the request in your wallet.';
  if (code === 4100 || /not been authorized/i.test(all)) {
    const said = any?.details && !/not been authorized/i.test(any.details) ? ' Your wallet said: "' + any.details.slice(0, 140) + '".' : '';
    return 'Your wallet would not sign for this account. Disconnect here, then connect again and choose the account in the window your wallet opens.' + said;
  }
  if (code === -32002 || /already pending/i.test(all)) return 'Your wallet already has a request open. Open your wallet and answer it.';
  if (code === 4900 || code === 4901 || /ChainMismatch|does not match the target chain|chain mismatch/i.test(all)) return 'Your wallet is not on X Layer. Switch its network to X Layer and try again.';
  if (/insufficient funds/i.test(all)) return 'This wallet does not have enough OKB to pay for gas.';
  if (/HttpRequestError|TimeoutError|Failed to fetch|fetch failed|timed out|took too long|NetworkError|status code 429|rate limit/i.test(all)) return 'X Layer did not answer. Check your connection and try again in a moment.';
  return text.split('\n')[0];
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [poolIndex, setPoolIndex] = useState(0);
  const [loaded, setPool] = useState<PoolInfo>();
  const [wallet, setWallet] = useState<Connected | undefined>(() => devWallet());
  const [view, setView] = useState<WalletView>();
  const [walletBalance, setWalletBalance] = useState<bigint>();
  const [allowance, setAllowance] = useState<bigint>();
  const [okb, setOkb] = useState<bigint>();
  const [gasPrice, setGasPrice] = useState<bigint>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<Toast>();
  const secret = useRef<bigint | undefined>(undefined);
  const [unlocked, setUnlocked] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const entry = deployment?.pools[poolIndex];
  // Reading a pool takes a moment, and the person may pick another one meanwhile. A pool is only
  // ever used while it is the one selected, and an answer that arrives late is dropped.
  const pool = loaded && entry && loaded.address.toLowerCase() === entry.address.toLowerCase() ? loaded : undefined;
  const selected = useRef(entry?.address);
  selected.current = entry?.address;
  const who = useRef(wallet?.address);
  who.current = wallet?.address;

  const say = useCallback((message: string, kind: Toast['kind'] = 'ok') => {
    setToast({ id: Date.now(), kind, text: message });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(undefined), kind === 'bad' ? 9000 : 5200);
  }, []);
  const dismiss = useCallback(() => setError(undefined), []);

  const loadPool = useCallback(async () => {
    if (!entry) return undefined;
    const p = await readPool(publicClient, entry.address);
    if (selected.current !== entry.address) return undefined;
    setPool(p);
    return p;
  }, [entry]);

  const readGas = useCallback(async () => {
    const address = wallet?.address;
    try {
      const [price, held] = await Promise.all([publicClient.getGasPrice(), address ? publicClient.getBalance({ address }) : undefined]);
      if (who.current !== address) return;
      setGasPrice(price);
      setOkb(held);
    } catch {
      // The fee is a guide. If it cannot be read now, the next read will have it.
    }
  }, [wallet]);

  const refresh = useCallback(async () => {
    // A read that started for one pool or one account must not land on another. The key in memory
    // is the connected account's, so a read for an account the wallet has left is dropped too.
    const mine = (p: PoolInfo) => who.current === wallet?.address && selected.current?.toLowerCase() === p.address.toLowerCase();
    try {
      const p = await loadPool();
      if (!p || !wallet || !mine(p)) return;
      const [fresh, held, allowed] = await Promise.all([
        secret.current !== undefined ? loadWallet(publicClient, p, wallet.address, secret.current) : undefined,
        publicClient.readContract({ address: p.token, abi: erc20, functionName: 'balanceOf', args: [wallet.address] }),
        publicClient.readContract({ address: p.token, abi: erc20, functionName: 'allowance', args: [wallet.address, p.address] }),
        readGas(),
      ]);
      if (!mine(p)) return;
      if (fresh) setView(fresh);
      setWalletBalance(held);
      setAllowance(allowed);
    } catch (e) {
      if (who.current === wallet?.address) setError(explain(e));
    }
  }, [loadPool, wallet, readGas]);

  useEffect(() => {
    setPool(undefined);
    setView(undefined);
    setAllowance(undefined);
    setOkb(undefined);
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
    if (wallet) void releaseWallet(wallet);
    secret.current = undefined;
    setUnlocked(false);
    setView(undefined);
    setWallet(undefined);
    setError(undefined);
  }, [wallet]);

  /** Follow the wallet to another of its accounts. The key in memory belonged to the old one, so it goes. */
  const adopt = useCallback(
    (next: Connected) => {
      secret.current = undefined;
      setUnlocked(false);
      setView(undefined);
      setWallet(next);
      setError(undefined);
      say('Your wallet is on ' + shortAddress(next.address) + ' now, so Shroud switched to it.', 'info');
    },
    [say],
  );

  /** The wallet to sign with: the connected one, or the account the wallet has moved to since. */
  const current = useCallback(async (): Promise<Connected> => {
    if (!wallet) throw new Error('Connect a wallet first.');
    const accounts = await allowedAccounts(wallet);
    if (accounts.some((a) => a.toLowerCase() === wallet.address.toLowerCase())) return wallet;
    if (!accounts.length) throw new Error('Your wallet is no longer connected to this site. Connect it again.');
    const next = withAccount(wallet, accounts[0]);
    adopt(next);
    return next;
  }, [wallet, adopt]);

  /**
   * Sign a message with the connected account. If the wallet says the site may not use the
   * account, it is asked to open its connect window, and the signature is tried once more.
   */
  const sign = useCallback(
    async (message: string): Promise<{ signer: Connected; signature: Hex }> => {
      let signer = await current();
      try {
        return { signer, signature: await signer.client.signMessage({ account: signer.client.account!, message }) };
      } catch (e) {
        if (codeOf(e) !== 4100 || !signer.provider) throw e;
        await askPermission(signer.provider);
        signer = await current();
        return { signer, signature: await signer.client.signMessage({ account: signer.client.account!, message }) };
      }
    },
    [current],
  );

  // A wallet says when the person picks another account in it, or disconnects the site.
  useEffect(() => {
    const provider = wallet?.provider as unknown as { on?: (event: string, f: (a: Address[]) => void) => void; removeListener?: (event: string, f: (a: Address[]) => void) => void } | undefined;
    if (!wallet || !provider?.on) return;
    const onAccounts = (accounts: Address[]) => {
      if (!accounts?.length) {
        disconnect();
        say('Your wallet disconnected from Shroud.', 'info');
      } else if (!accounts.some((a) => a.toLowerCase() === wallet.address.toLowerCase())) {
        adopt(withAccount(wallet, accounts[0]));
      }
    };
    provider.on('accountsChanged', onAccounts);
    return () => provider.removeListener?.('accountsChanged', onAccounts);
  }, [wallet, disconnect, adopt, say]);

  const unlock = useCallback(async () => {
    if (!wallet) return;
    setBusy(true);
    try {
      const { signer, signature } = await sign(KEY_MESSAGE);
      secret.current = secretFromSignature(signature);
      setUnlocked(true);
      const p = pool ?? (await loadPool());
      if (p) {
        const fresh = await loadWallet(publicClient, p, signer.address, secret.current);
        if (selected.current?.toLowerCase() === p.address.toLowerCase()) setView(fresh);
      }
      setError(undefined);
    } catch (e) {
      secret.current = undefined;
      setUnlocked(false);
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }, [wallet, pool, loadPool, sign]);

  const send = useCallback(
    async (request: { address: Address; abi: unknown; functionName: string; args: unknown[] }) => {
      const signer = await current();
      // The key in memory, and the proof made with it, belong to the account that was connected.
      if (signer !== wallet) throw new Error('Your wallet moved to another account, so nothing was sent. Sign to unlock that account.');
      if (signer.provider) await useXLayer(signer.provider);
      const hash = await signer.client.writeContract({ ...request, account: signer.client.account!, chain: signer.client.chain } as never);
      return hash;
    },
    [wallet, current],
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
    return secretFromSignature((await sign(AUDITOR_MESSAGE)).signature);
  }, [wallet, sign]);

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
      allowance,
      okb,
      gasPrice,
      readGas,
      busy,
      error,
      dismiss,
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
    [pool, entry, poolIndex, practiceIndex, mintTest, wallet, unlocked, view, walletBalance, allowance, okb, gasPrice, readGas, busy, error, dismiss, toast, say, connect, disconnect, unlock, register, refresh, deposit, act, payRun, auditorSecret],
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
