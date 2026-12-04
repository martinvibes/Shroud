// The rulebook: the TapeOut circuit that decides which hidden payments are allowed.
// The netlist shown and evaluated here is read live from the TapeOut processor on X Layer.
import { useMemo, useState } from 'react';
import { toHex } from 'viem';
import { PINS, factsFromBits, reasons, type Pin } from '@sdk/rulebook.ts';
import { packPins, unpackBits, type Gate } from '@sdk/tap02.ts';
import { processorAbi } from '@sdk/tapeout.ts';
import { publicClient } from '../lib/connect.ts';
import { EXPLORER } from '../lib/deployment.ts';
import { money } from '../lib/format.ts';
import { explain, useStore } from '../lib/store.tsx';
import { Stamp } from '../ui.tsx';

const N = PINS.length;

/** Over the second limit (bit 1) without being over the first (bit 0) cannot happen. */
const never = (v: number) => (v & 2) !== 0 && (v & 1) === 0;

/** Every signal's value: constants, inputs, then one per gate. */
function signals(gates: Gate[], bits: number[]): number[] {
  const s = [0, 1, ...bits];
  for (const g of gates) s.push(1 - (s[g.a] & s[g.b]));
  return s;
}

const ROW = 36;
const TOP = 28;
const PIN_X = 132;
const COL = 62;
const GATE_W = 30;
const GATE_H = 24;

/** Place inputs down the left and each gate in the column for its depth. */
function layout(gates: Gate[]) {
  const depth: number[] = Array(2 + N).fill(0);
  const y: number[] = [TOP, TOP, ...Array.from({ length: N }, (_, i) => TOP + i * ROW)];
  gates.forEach((g) => depth.push(Math.max(depth[g.a], depth[g.b]) + 1));
  const columns = new Map<number, number[]>();
  gates.forEach((_, i) => {
    const d = depth[2 + N + i];
    columns.set(d, [...(columns.get(d) ?? []), 2 + N + i]);
  });
  const floor = TOP + (N - 1) * ROW;
  for (const d of [...columns.keys()].sort((a, b) => a - b)) {
    const ids = columns.get(d)!;
    const want = ids.map((id) => ({ id, y: (y[gates[id - 2 - N].a] + y[gates[id - 2 - N].b]) / 2 })).sort((a, b) => a.y - b.y);
    // Keep gates in a column apart, then pull the column back inside the board.
    for (let k = 1; k < want.length; k++) want[k].y = Math.max(want[k].y, want[k - 1].y + ROW);
    const over = want.length ? want[want.length - 1].y - floor : 0;
    if (over > 0) want.forEach((w) => (w.y -= over));
    want.forEach((w) => (y[w.id] = w.y));
  }
  const maxDepth = Math.max(...depth);
  const x = (signal: number) => (signal < 2 + N ? PIN_X : PIN_X + 34 + (depth[signal] - 1) * COL);
  return { depth, y, x, width: PIN_X + 34 + maxDepth * COL + 78, height: floor + TOP + 6 };
}

const SHORT: Record<Pin, string> = {
  OVER_T1: 'Over first limit',
  OVER_T2: 'Over second limit',
  SENDER_VERIFIED: 'Sender verified',
  RECIPIENT_VERIFIED: 'Recipient verified',
  TRAVEL_MEMO: 'Memo attached',
  SENDER_FROZEN: 'Sender frozen',
  PAUSED: 'Pool paused',
  OVER_DAILY: 'Over daily limit',
};

function Chip({ gates, bits }: { gates: Gate[]; bits: number[] }) {
  const L = useMemo(() => layout(gates), [gates]);
  const s = signals(gates, bits);
  const on = '#a9b8ff';
  const off = 'rgba(255,255,255,0.2)';
  const out = 2 + N + gates.length - 1;
  return (
    <svg viewBox={`0 0 ${L.width} ${L.height}`} role="img" aria-label={'The rulebook circuit: ' + gates.length + ' NAND gates. With these facts it outputs ' + (s[out] ? 'allow' : 'refuse') + '.'}>
      {gates.map((g, i) => {
        const id = 2 + N + i;
        const gx = L.x(id);
        const gy = L.y[id];
        return [g.a, g.b].map((src, k) => {
          const sx = src < 2 + N ? PIN_X + 6 : L.x(src) + GATE_W + 7;
          const sy = L.y[src];
          const ty = gy + (k === 0 ? -6 : 6);
          const bend = Math.max(18, (gx - sx) / 2);
          return <path key={id + '-' + k} d={`M${sx} ${sy} C${sx + bend} ${sy} ${gx - bend} ${ty} ${gx} ${ty}`} fill="none" stroke={s[src] ? on : off} strokeWidth={s[src] ? 1.7 : 1.1} />;
        });
      })}
      {PINS.map((p, i) => (
        <g key={p}>
          <text x={PIN_X - 10} y={L.y[2 + i] + 4} textAnchor="end" fontSize="11.5" fill={bits[i] ? '#ffffff' : 'rgba(255,255,255,0.55)'} fontWeight={bits[i] ? 600 : 400}>
            {SHORT[p]}
          </text>
          <circle cx={PIN_X} cy={L.y[2 + i]} r="5" fill={bits[i] ? on : '#141c36'} stroke={bits[i] ? on : 'rgba(255,255,255,0.45)'} strokeWidth="1.4" />
        </g>
      ))}
      {gates.map((_, i) => {
        const id = 2 + N + i;
        const x = L.x(id);
        const y = L.y[id] - GATE_H / 2;
        const live = s[id] === 1;
        return (
          <g key={id}>
            <path d={`M${x} ${y} h${GATE_W - GATE_H / 2} a${GATE_H / 2} ${GATE_H / 2} 0 0 1 0 ${GATE_H} h-${GATE_W - GATE_H / 2} z`} fill={live ? '#2b44c7' : '#1d2748'} stroke={live ? on : 'rgba(255,255,255,0.4)'} strokeWidth="1.3" />
            <circle cx={x + GATE_W + 3.5} cy={L.y[id]} r="3" fill="#141c36" stroke={live ? on : 'rgba(255,255,255,0.4)'} strokeWidth="1.3" />
          </g>
        );
      })}
      <text x={L.x(out) + GATE_W + 14} y={L.y[out] + 5} fontSize="14" fontWeight="700" fill={s[out] ? '#7fe0b4' : '#ff9d92'} style={{ fontStretch: '118%' }}>
        {s[out] ? 'ALLOW' : 'REFUSE'}
      </text>
    </svg>
  );
}

export function Rulebook() {
  const { pool, symbol } = useStore();
  const [bits, setBits] = useState<number[]>(() => Array(N).fill(0));
  const [chain, setChain] = useState<string>();
  const table = useMemo(() => (pool ? Array.from({ length: 1 << N }, (_, v) => signals(pool.ruleGates, unpackBits(BigInt(v), N)).at(-1) === 1) : []), [pool]);
  if (!pool) return <p className="muted" style={{ padding: '48px 0' }}>Reading the rulebook from X Layer.</p>;

  const index = bits.reduce((a, b, i) => a | (b << i), 0);
  const verdict = table[index];
  const why = reasons(factsFromBits(bits));
  const allowed = table.filter(Boolean).length;
  const possibleAllowed = table.filter((ok, v) => ok && !never(v)).length;
  const flip = (i: number) => {
    setChain(undefined);
    setBits((b) => b.map((v, k) => (k === i ? 1 - v : v)));
  };

  const label: Record<Pin, string> = {
    OVER_T1: 'The amount is over ' + money(pool.t1) + ' ' + symbol,
    OVER_T2: 'The amount is over ' + money(pool.t2) + ' ' + symbol,
    SENDER_VERIFIED: 'The sender is verified',
    RECIPIENT_VERIFIED: 'The recipient is verified',
    TRAVEL_MEMO: 'A memo for the auditor is attached',
    SENDER_FROZEN: 'The sender is frozen',
    PAUSED: 'The pool is paused',
    OVER_DAILY: 'This takes the sender over ' + money(pool.dailyLimit) + ' ' + symbol + ' today',
  };

  const askChain = async () => {
    setChain('Asking the TapeOut processor.');
    try {
      const out = await publicClient.readContract({ address: pool.ruleProcessor, abi: processorAbi, functionName: 'eval', args: [pool.ruleId, toHex(packPins(bits))] });
      const theirs = (parseInt(out.slice(2, 4) || '0', 16) & 1) === 1;
      setChain(theirs === verdict ? 'The TapeOut processor on X Layer gives the same answer: ' + (theirs ? 'allow.' : 'refuse.') : 'The processor disagrees with this page. Do not trust this page.');
    } catch (e) {
      setChain(explain(e));
    }
  };

  return (
    <>
      <div className="page-head">
        <h1 style={{ fontSize: 'var(--step-4)' }}>The rulebook</h1>
        <p className="lede">
          Every hidden payment must pass this circuit. It takes eight yes or no facts and gives one answer. It is stored on X Layer through TapeOut, anyone can read it, and nobody can change it.
        </p>
      </div>

      <div className="stack-lg">
        <ol className="plain-rules">
          <li>
            A payment of {money(pool.t1)} {symbol} or less moves freely.
          </li>
          <li>Above that, the sender must be verified and must attach a memo that only the auditor can read.</li>
          <li>
            Above {money(pool.t2)} {symbol}, the recipient must be verified too.
          </li>
          <li>
            Nobody can send more than {money(pool.dailyLimit)} {symbol} in one day.
          </li>
          <li>Nothing moves from a frozen account, or while the pool is paused. Withdrawals are never paused.</li>
        </ol>
        <div className="chip-board">
          <Chip gates={pool.ruleGates} bits={bits} />
        </div>

        <div className="cols even">
          <section className="sheet">
            <div className="sheet-head">
              <h2>Set the facts</h2>
              <Stamp allow={verdict} />
            </div>
            <div className="sheet-pad">
              <div className="pins">
                {PINS.map((p, i) => (
                  <div className="pin" key={p}>
                    <span id={'pin-' + i}>{label[p]}</span>
                    <button className="switch" role="switch" aria-checked={bits[i] === 1} aria-labelledby={'pin-' + i} onClick={() => flip(i)} />
                  </div>
                ))}
              </div>
              {verdict ? (
                <p className="note allow" style={{ marginTop: 16 }}>
                  With these facts the payment is allowed.
                </p>
              ) : (
                <div className="note refuse" style={{ marginTop: 16 }}>
                  With these facts the payment is refused.
                  <ul>
                    {why.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn plain" onClick={askChain}>
                  Check this case on X Layer
                </button>
                <span className="small muted" aria-live="polite">
                  {chain}
                </span>
              </div>
            </div>
          </section>

          <div className="stack">
            <section className="sheet">
              <div className="sheet-head">
                <h2>All 256 cases</h2>
                <span className="small muted">
                  {allowed} allowed, {256 - allowed} refused
                </span>
              </div>
              <div className="sheet-pad stack">
                <div className="map" role="group" aria-label="Every combination of the eight facts">
                  {table.map((ok, v) => (
                    <button
                      key={v}
                      className={never(v) ? 'never' : ok ? 'allow' : ''}
                      aria-current={v === index}
                      aria-label={'Case ' + (v + 1) + ': ' + (never(v) ? 'cannot occur' : ok ? 'allowed' : 'refused')}
                      onClick={() => {
                        setChain(undefined);
                        setBits(unpackBits(BigInt(v), N));
                      }}
                    />
                  ))}
                </div>
                <p className="small muted">
                  Each square is one combination of the eight facts. Green is allowed. Striped squares cannot occur, because an amount over the second limit is always over the first. That leaves {possibleAllowed} allowed
                  and {192 - possibleAllowed} refused. Press a square to load it.
                </p>
              </div>
            </section>

            <section className="flat sheet-pad">
              <dl className="facts">
                <dt>Processor</dt>
                <dd>
                  <a href={EXPLORER + '/address/' + pool.ruleProcessor} target="_blank" rel="noreferrer">
                    {pool.ruleProcessor}
                  </a>
                </dd>
                <dt>Circuit</dt>
                <dd>
                  Number {pool.ruleId.toString()}, {pool.ruleGates.length} NAND gates, {pool.ruleNetlist.length} bytes
                </dd>
                <dt>Pinned hash</dt>
                <dd className="small">{pool.ruleHash}</dd>
              </dl>
              <details style={{ marginTop: 14 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>
                  Show the netlist bytes
                </summary>
                <p className="small num" style={{ overflowWrap: 'anywhere', marginTop: 8 }}>
                  {toHex(pool.ruleNetlist)}
                </p>
              </details>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
