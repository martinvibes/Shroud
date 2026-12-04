// A browser smoke test for the prover: prove one account transition and one hidden payment
// entirely in the page, and report how long it took. Open /smoke.html.
import { publicKey } from '@sdk/crypto.ts';
import { randomField } from '@sdk/field.ts';
import { verify, type CompiledCircuit } from '@sdk/prover.ts';
import { buildRulebook } from '@sdk/rulebook.ts';
import { EMPTY_STATE, proveAction, type PoolContext } from '@sdk/shroud.ts';

declare global {
  interface Window {
    __smoke?: { ok: boolean; error?: string; collectMs?: number; payMs?: number; threads?: number; isolated?: boolean };
  }
}

const out = document.getElementById('out')!;

try {
  const circuit = (await (await fetch('/circuits/action.json')).json()) as CompiledCircuit;
  const ctx: PoolContext = {
    pool: 0x5000n,
    auditorPk: await publicKey(randomField()),
    t1: 5_000_000n,
    t2: 20_000_000n,
    dailyLimit: 50_000_000n,
    paused: false,
    ruleGates: buildRulebook().gates,
  };
  const base = { ctx, account: 0xa11cen, today: 20000, senderVerified: false, senderFrozen: false, recipientVerified: false };

  let t = performance.now();
  const first = await proveAction(circuit, { ...base, state: EMPTY_STATE, newSalt: randomField(), incoming: [{ isPublic: true, amount: 40_000_000n }], withdraw: 0n });
  const collectMs = performance.now() - t;

  t = performance.now();
  const second = await proveAction(circuit, {
    ...base,
    state: first.next,
    newSalt: randomField(),
    incoming: [],
    pay: { amount: 3_000_000n, recipientPk: await publicKey(randomField()), memo: 0n, noteSalt: randomField(), eph: randomField() },
    withdraw: 0n,
  });
  const payMs = performance.now() - t;

  const ok = (await verify(circuit, first.proof)) && (await verify(circuit, second.proof));
  window.__smoke = { ok, collectMs, payMs, threads: navigator.hardwareConcurrency, isolated: crossOriginIsolated };
} catch (e) {
  window.__smoke = { ok: false, error: e instanceof Error ? e.message : String(e) };
}
out.textContent = JSON.stringify(window.__smoke, null, 2);
