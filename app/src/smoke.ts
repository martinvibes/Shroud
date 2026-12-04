// A browser smoke test for the prover: prove a collect, a hidden payment and a full pay run
// entirely in the page, and report how long each took. Open /smoke.html.
//
//   /smoke.html?threads=1     prove on one thread, as a page without cross-origin isolation does
//   /smoke.html?points=65000  trim the reference string, to see how many points are needed
import { publicKey } from '@sdk/crypto.ts';
import { randomField } from '@sdk/field.ts';
import { barretenberg, verify, type CompiledCircuit } from '@sdk/prover.ts';
import { buildRulebook } from '@sdk/rulebook.ts';
import { EMPTY_STATE, RUN_SIZE, proveAction, provePayRun, type PoolContext } from '@sdk/shroud.ts';
import { useOwnReferenceString } from './lib/prover.ts';

type Result = { ok: boolean; error?: string; startMs?: number; collectMs?: number; payMs?: number; runMs?: number; threads?: number; isolated?: boolean };

declare global {
  interface Window {
    __smoke?: Result;
  }
}

const out = document.getElementById('out')!;
const query = new URLSearchParams(location.search);
const threads = Number(query.get('threads')) || undefined;
const circuit = async (name: string) => (await (await fetch(import.meta.env.BASE_URL + 'circuits/' + name + '.json')).json()) as CompiledCircuit;

try {
  useOwnReferenceString(Number(query.get('points')) || undefined);
  let t = performance.now();
  await barretenberg(threads);
  const startMs = performance.now() - t;

  const action = await circuit('action');
  const payroll = await circuit('payroll');
  const ctx: PoolContext = {
    pool: 0x5000n,
    auditorPk: await publicKey(randomField()),
    t1: 5_000_000n,
    t2: 20_000_000n,
    dailyLimit: 50_000_000n,
    paused: false,
    ruleGates: buildRulebook().gates,
  };
  const base = { ctx, account: 0xa11cen, today: 20000, senderVerified: false, senderFrozen: false };
  const pk = await publicKey(randomField());

  t = performance.now();
  const first = await proveAction(action, { ...base, recipientVerified: false, state: EMPTY_STATE, newSalt: randomField(), incoming: [{ isPublic: true, amount: 40_000_000n }], withdraw: 0n });
  const collectMs = performance.now() - t;

  t = performance.now();
  const second = await proveAction(action, {
    ...base,
    recipientVerified: false,
    state: first.next,
    newSalt: randomField(),
    incoming: [],
    pay: { amount: 3_000_000n, recipientPk: pk, memo: 0n, noteSalt: randomField(), eph: randomField() },
    withdraw: 0n,
  });
  const payMs = performance.now() - t;

  t = performance.now();
  const lines = Array.from({ length: RUN_SIZE }, () => ({ amount: 1_000_000n, recipientPk: pk, recipientVerified: false, memo: 0n, noteSalt: randomField(), eph: randomField() }));
  const run = await provePayRun(payroll, { ...base, state: second.next, newSalt: randomField(), incoming: [], lines });
  const runMs = performance.now() - t;

  const ok = (await verify(action, first.proof)) && (await verify(action, second.proof)) && (await verify(payroll, run.proof));
  window.__smoke = { ok, startMs, collectMs, payMs, runMs, threads: threads ?? navigator.hardwareConcurrency, isolated: crossOriginIsolated };
} catch (e) {
  window.__smoke = { ok: false, error: e instanceof Error ? e.message : String(e) };
}
out.textContent = JSON.stringify(window.__smoke, null, 2);
