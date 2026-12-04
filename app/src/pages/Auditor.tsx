// The auditor view: every hidden payment in the pool. Covered for the public, readable with
// the auditor key.
import { useEffect, useState } from 'react';
import type { Address, Hex } from 'viem';
import { ShroudPoolAbi } from '@sdk/abi/ShroudPool.ts';
import { publicKey } from '@sdk/crypto.ts';
import { openAsAuditor } from '@sdk/shroud.ts';
import { noteFromRaw } from '@sdk/wallet.ts';
import { publicClient } from '../lib/connect.ts';
import { fieldToMemo, shortAddress, when } from '../lib/format.ts';
import { explain, useStore } from '../lib/store.tsx';
import { Money } from '../ui.tsx';

type RawNote = { value: Hex; ephX: Hex; ephY: Hex; ctR0: Hex; ctR1: Hex; ctA0: Hex; ctA1: Hex; ctA2: Hex; from: Address; time: number; isPublic: boolean };
type Row = { key: string; from: Address; to: Address; time: number; raw: RawNote; amount?: bigint; memo?: string };

const PAGE = 100n;

export function Auditor({ onConnect }: { onConnect: () => void }) {
  const { pool, symbol, wallet, auditorSecret } = useStore();
  const [rows, setRows] = useState<Row[]>();
  const [unlocked, setUnlocked] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!pool) return;
    let live = true;
    setUnlocked(false);
    (async () => {
      const length = await publicClient.readContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'hiddenLength' });
      const all: Row[] = [];
      for (let from = 0n; from < length; from += PAGE) {
        const [refs, notes] = await publicClient.readContract({ address: pool.address, abi: ShroudPoolAbi, functionName: 'hidden', args: [from, PAGE] });
        refs.forEach((r, i) => {
          const raw = notes[i] as unknown as RawNote;
          all.push({ key: r.to + ':' + r.index, from: raw.from, to: r.to, time: raw.time, raw });
        });
      }
      if (live) setRows(all.reverse());
    })().catch((e) => live && setProblem(explain(e)));
    return () => {
      live = false;
    };
  }, [pool]);

  if (!pool) return <p className="muted" style={{ padding: '48px 0' }}>Reading the pool from X Layer.</p>;

  const unlock = async () => {
    setProblem(undefined);
    setWorking(true);
    try {
      const secret = await auditorSecret();
      const pk = await publicKey(secret);
      if (pk[0] !== pool.auditorPk[0] || pk[1] !== pool.auditorPk[1]) {
        setProblem("This wallet is not this pool's auditor. Its signature does not match the auditor key the pool was created with.");
        return;
      }
      const opened: Row[] = [];
      for (const r of rows ?? []) {
        const o = await openAsAuditor(secret, noteFromRaw(r.raw));
        opened.push({ ...r, amount: o.amount, memo: fieldToMemo(o.memo) });
      }
      setRows(opened);
      setUnlocked(true);
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setWorking(false);
    }
  };

  const total = unlocked ? (rows ?? []).reduce((a, r) => a + (r.amount ?? 0n), 0n) : undefined;

  return (
    <>
      <div className="page-head">
        <span className="kicker">One key reads everything</span>
        <h1>
          The auditor's <em className="serif">view.</em>
        </h1>
        <p className="lede">
          Every hidden payment in this pool is listed here for anyone. The amounts stay covered unless you hold the auditor key, which belongs to the wallet that created the pool.
        </p>
        <div className="row" style={{ marginTop: 8 }}>
          {unlocked ? (
            <span className="pill">
              <span className="dot" />
              Auditor key unlocked
            </span>
          ) : wallet ? (
            <button className="btn" onClick={unlock} disabled={working || !rows} data-testid="audit-unlock">
              {working ? 'Opening every payment' : 'Unlock with the auditor wallet'}
            </button>
          ) : (
            <button className="btn" onClick={onConnect}>
              Connect the auditor wallet
            </button>
          )}
          {total !== undefined ? (
            <span className="muted">
              Total carried: <Money value={total} unit={symbol} marked />
            </span>
          ) : null}
        </div>
        {problem ? <p className="hint bad">{problem}</p> : null}
      </div>

      <section className="sheet">
        <div className="sheet-head">
          <h2>Hidden payments</h2>
          <span className="small muted">{rows ? rows.length + (rows.length === 1 ? ' payment' : ' payments') : 'Loading'}</span>
        </div>
        {rows && rows.length === 0 ? (
          <p className="empty">No hidden payments have been made in this pool yet.</p>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th className="hide-sm">When</th>
                <th className="hide-sm">Memo</th>
                <th className="end">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((r) => (
                <tr key={r.key}>
                  <td className="addr">{shortAddress(r.from)}</td>
                  <td className="addr">{shortAddress(r.to)}</td>
                  <td className="hide-sm small muted num">{when(r.time)}</td>
                  <td className="hide-sm">{unlocked ? r.memo ? <span className="marked">{r.memo}</span> : <span className="muted">None</span> : <span className="muted">Covered</span>}</td>
                  <td className="end">
                    <Money value={r.amount} marked={unlocked} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
