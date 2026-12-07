// What sits behind the account pages: dark, slow, and only just visible.
//
// Three looks, chosen by `data-backdrop` on the root element:
//   veil      the lines that cover an amount, loose across the whole page
//   circuit   traces like the rulebook chip's, with a signal passing now and then
//   cloth     the folds of a dark sheet, lit from one side
import { useMemo } from 'react';

export type BackdropLook = 'veil' | 'circuit' | 'cloth' | 'none';

/** A small repeatable random number source, so the traces are the same on every visit. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const CELL = 56;
const COLS = 30;
const ROWS = 18;

/** Wires that run along a grid and turn a few times, like the layer of a chip. */
function traces(): { d: string; end: [number, number]; pulse: boolean }[] {
  const rand = seeded(196);
  const out: { d: string; end: [number, number]; pulse: boolean }[] = [];
  for (let i = 0; i < 34; i++) {
    let x = Math.floor(rand() * COLS);
    let y = Math.floor(rand() * ROWS);
    let horizontal = rand() > 0.5;
    let d = `M${x * CELL} ${y * CELL}`;
    const turns = 2 + Math.floor(rand() * 3);
    for (let t = 0; t < turns; t++) {
      const step = (2 + Math.floor(rand() * 6)) * (rand() > 0.5 ? 1 : -1);
      if (horizontal) x = Math.max(0, Math.min(COLS, x + step));
      else y = Math.max(0, Math.min(ROWS, y + step));
      d += ` L${x * CELL} ${y * CELL}`;
      horizontal = !horizontal;
    }
    out.push({ d, end: [x * CELL, y * CELL], pulse: i % 5 === 0 });
  }
  return out;
}

export function Backdrop({ look }: { look: BackdropLook }) {
  const wires = useMemo(() => (look === 'circuit' ? traces() : []), [look]);
  if (look === 'none') return null;
  return (
    <div className={'backdrop ' + look} aria-hidden="true">
      {look === 'veil' ? (
        <>
          <i className="threads a" />
          <i className="threads b" />
          <i className="threads c" />
          <i className="glow" />
        </>
      ) : null}
      {look === 'circuit' ? (
        <>
          <svg viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`} preserveAspectRatio="xMidYMid slice" fill="none">
            {wires.map((w, i) => (
              <g key={i}>
                <path className="wire" d={w.d} />
                <rect className="pad" x={w.end[0] - 3.5} y={w.end[1] - 3.5} width="7" height="7" rx="1.5" />
                {w.pulse ? <path className="signal" d={w.d} pathLength={100} style={{ animationDelay: i * -1.7 + 's', animationDuration: 9 + (i % 4) * 2.5 + 's' }} /> : null}
              </g>
            ))}
          </svg>
          <i className="glow" />
        </>
      ) : null}
      {look === 'cloth' ? (
        <>
          <i className="folds" />
          <i className="leak" />
          <i className="grain" />
        </>
      ) : null}
    </div>
  );
}
