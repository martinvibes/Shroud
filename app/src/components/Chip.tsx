// The rulebook drawn as the circuit it is: eight facts on the left, NAND gates in the middle,
// one answer on the right. Wires and gates light up when they carry a 1.
import { useMemo } from 'react';
import { PINS, type Pin } from '@sdk/rulebook.ts';
import type { Gate } from '@sdk/tap02.ts';

const N = PINS.length;

/** Every signal's value: constants, inputs, then one per gate. */
export function signals(gates: Gate[], bits: number[]): number[] {
  const s = [0, 1, ...bits];
  for (const g of gates) s.push(1 - (s[g.a] & s[g.b]));
  return s;
}

const ROW = 36;
const TOP = 28;
const PIN_X = 138;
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
  return { depth, maxDepth, y, x, width: PIN_X + 34 + maxDepth * COL + 84, height: floor + TOP + 6 };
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

/**
 * `reach` is how far the answer has travelled through the chip, from 0 (only the facts are set)
 * to 1 (the output is known). Gates the answer has not reached yet are drawn faint. Leave it out
 * to draw the whole chip settled.
 */
export function Chip({ gates, bits, reach = 1 }: { gates: Gate[]; bits: number[]; reach?: number }) {
  const L = useMemo(() => layout(gates), [gates]);
  const s = signals(gates, bits);
  const out = 2 + N + gates.length - 1;
  const front = reach * (L.maxDepth + 1);
  const lit = (signal: number) => L.depth[signal] < front;
  const settled = reach >= 1;
  return (
    <svg className="chip" viewBox={`0 0 ${L.width} ${L.height}`} role="img" aria-label={'The rulebook circuit: ' + gates.length + ' NAND gates. With these facts it outputs ' + (s[out] ? 'allow' : 'refuse') + '.'}>
      {gates.map((g, i) => {
        const id = 2 + N + i;
        const gx = L.x(id);
        const gy = L.y[id];
        return [g.a, g.b].map((src, k) => {
          const sx = src < 2 + N ? PIN_X + 6 : L.x(src) + GATE_W + 7;
          const sy = L.y[src];
          const ty = gy + (k === 0 ? -6 : 6);
          const bend = Math.max(18, (gx - sx) / 2);
          return <path key={id + '-' + k} className={'wire' + (s[src] && lit(src) ? ' on' : '') + (lit(src) ? '' : ' unreached')} d={`M${sx} ${sy} C${sx + bend} ${sy} ${gx - bend} ${ty} ${gx} ${ty}`} />;
        });
      })}
      {PINS.map((p, i) => (
        <g key={p} className={'fact' + (bits[i] ? ' on' : '')}>
          <text x={PIN_X - 12} y={L.y[2 + i] + 4} textAnchor="end">
            {SHORT[p]}
          </text>
          <circle cx={PIN_X} cy={L.y[2 + i]} r="5" />
        </g>
      ))}
      {gates.map((_, i) => {
        const id = 2 + N + i;
        const x = L.x(id);
        const y = L.y[id] - GATE_H / 2;
        return (
          <g key={id} className={'gate' + (s[id] === 1 && lit(id) ? ' on' : '') + (lit(id) ? '' : ' unreached')}>
            <path d={`M${x} ${y} h${GATE_W - GATE_H / 2} a${GATE_H / 2} ${GATE_H / 2} 0 0 1 0 ${GATE_H} h-${GATE_W - GATE_H / 2} z`} />
            <circle cx={x + GATE_W + 3.5} cy={L.y[id]} r="3" />
          </g>
        );
      })}
      <text className={'answer ' + (s[out] ? 'allow' : 'refuse') + (settled ? '' : ' unreached')} x={L.x(out) + GATE_W + 16} y={L.y[out] + 4.5}>
        {s[out] ? 'ALLOW' : 'REFUSE'}
      </text>
    </svg>
  );
}
