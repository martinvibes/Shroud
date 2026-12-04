// The front page. It opens on one scene, pinned while you scroll: an amount woven into a field
// of lines, the lines lifting over it until it cannot be read, and then lifting away again for
// the person it was paid to. Below it, the same ideas one at a time, each something you can try.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { buildRulebook, factsFromBits, reasons } from '@sdk/rulebook.ts';
import { Chip, signals } from '../components/Chip.tsx';
import { Veil, type VeilDrive } from '../components/Veil.tsx';
import { deployment, EXPLORER, tapeName } from '../lib/deployment.ts';
import { money, shortAddress } from '../lib/format.ts';
import { span, useScrub } from '../lib/motion.ts';
import { useStore } from '../lib/store.tsx';
import { Arrow, Money, Stamp } from '../ui.tsx';

const SAMPLE = 1_240_000_000n; // 1,240.00
const SAMPLE_TEXT = '1,240.00';
// Made-up addresses, for the illustrations only.
const PAYER = '0xA11ce0000000000000000000000000000000c0de';
const TEAM = ['0xB0b0000000000000000000000000000000001a2b', '0xCa70000000000000000000000000000000007e11', '0xDa9e00000000000000000000000000000000f00d', '0xE1150000000000000000000000000000000042aa'];

type Beat = { lines: ReactNode[]; body: string };

const BEATS: Beat[] = [
  {
    lines: [
      'Everyone sees who.',
      <>
        Nobody sees <em className="serif">how much.</em>
      </>,
    ],
    body: 'Confidential stablecoin payments on X Layer.',
  },
  { lines: ['The amount', 'goes under.'], body: 'Sealed in your browser in half a second.' },
  { lines: ['Two keys', 'can lift it.'], body: 'The person you paid, and one named auditor.' },
];

/** Give a headline's lines an index, for the stagger in the stylesheet. */
function Lines({ children }: { children: ReactNode[] }) {
  return (
    <>
      {children.map((line, i) => (
        <span key={i} style={{ '--i': i } as React.CSSProperties}>
          <span>{line}</span>
        </span>
      ))}
    </>
  );
}

function Hero({ onConnect }: { onConnect: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drive = useRef<VeilDrive>({ relief: 0, soften: 0, glow: 1 });

  useScrub(track, (p) => {
    const el = stage.current;
    if (!el) return;
    // The cloth rises over the amount and softens until it cannot be read, then sharpens and
    // settles flat again for the person it was paid to.
    drive.current.relief = span(p, 0.2, 0.42) * (1 - span(p, 0.76, 0.94));
    drive.current.soften = span(p, 0.32, 0.52) * (1 - span(p, 0.66, 0.8));

    const windows = [
      [0, 0, 0.16, 0.26],
      [0.3, 0.42, 0.58, 0.66],
      [0.72, 0.84, 2, 3],
    ];
    el.querySelectorAll<HTMLElement>('.beat').forEach((beat, i) => {
      const [a, b, c, d] = windows[i];
      const shown = i === 0 ? 1 : span(p, a, b);
      const gone = span(p, c, d);
      beat.style.setProperty('--in', String(shown));
      beat.style.setProperty('--out', String(gone));
      beat.toggleAttribute('data-live', shown > 0.6 && gone < 0.4);
    });
    el.style.setProperty('--gone', String(span(p, 0, 0.05)));
  });

  return (
    <section ref={track} className="hero-track dark" aria-label="How Shroud covers a payment">
      <div ref={stage} className="hero-stage">
        <Veil text={SAMPLE_TEXT} drive={drive} center={[0.5, 0.73]} fade />

        {BEATS.map((beat, i) => {
          const Title = i === 0 ? 'h1' : 'h2';
          return (
            <div key={i} className="beat" style={i === 0 ? ({ '--in': 1 } as React.CSSProperties) : undefined}>
              <Title className="display">
                {beat.lines.map((line, k) => (
                  <span key={k}>
                    <span className="ch-line">{line}</span>
                  </span>
                ))}
              </Title>
              <p className="ch-fade">{beat.body}</p>
              {i === 0 ? (
                <div className="ch-fade row">
                  <button className="btn" onClick={onConnect}>
                    Connect a wallet <Arrow />
                  </button>
                  <a className="btn plain" href="#/rulebook">
                    Read the rulebook
                  </a>
                </div>
              ) : null}
            </div>
          );
        })}

        <span className="scroll-cue" aria-hidden="true" />
      </div>
    </section>
  );
}

type Viewer = 'public' | 'recipient' | 'auditor';

const SEEN_BY: { id: Viewer; label: string; line: string }[] = [
  { id: 'public', label: 'Anyone', line: 'Who paid whom is public. The amount and the memo are sealed.' },
  { id: 'recipient', label: 'The recipient', line: 'The person paid opens the amount with their own key.' },
  { id: 'auditor', label: 'The auditor', line: 'One named key reads every amount and every memo.' },
];

function Views({ unit }: { unit: string }) {
  const [viewer, setViewer] = useState<Viewer>('public');
  const seen = SEEN_BY.find((s) => s.id === viewer)!;
  return (
    <section className="act light" id="views">
      <div className="wrap split">
        <div className="stack" style={{ gap: 28 }}>
          <h2 className="lines">
            <Lines>
              {[
                'One payment.',
                <>
                  Three people <em className="serif">looking.</em>
                </>,
              ]}
            </Lines>
          </h2>
          <div className="seg" role="group" aria-label="Seen by" data-reveal style={{ justifySelf: 'start' }}>
            {SEEN_BY.map((s) => (
              <button key={s.id} aria-pressed={viewer === s.id} onClick={() => setViewer(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <p className="lede" aria-live="polite" data-reveal>
            {seen.line}
          </p>
        </div>

        <div className="console" data-reveal style={{ '--d': 1 } as React.CSSProperties}>
          <div className="console-body viewer-note">
            <div className="line">
              <span className="kicker">From</span>
              <span className="addr">{shortAddress(PAYER)}</span>
            </div>
            <div className="line">
              <span className="kicker">To</span>
              <span className="addr">{shortAddress(TEAM[0])}</span>
            </div>
            <div className="line">
              <span className="kicker">Amount</span>
              <span className="amount" key={viewer}>
                {viewer === 'public' ? <Money /> : <Money value={SAMPLE} unit={unit} marked={viewer === 'auditor'} />}
              </span>
            </div>
            <div className="line">
              <span className="kicker">Memo</span>
              <span key={viewer}>{viewer === 'auditor' ? <span className="marked">Invoice 114</span> : <span className="cover" role="img" aria-label="Covered memo" />}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const CASES: { label: string; bits: number[] }[] = [
  { label: 'A small payment', bits: [0, 0, 0, 0, 0, 0, 0, 0] },
  { label: 'A large one, no memo', bits: [1, 0, 1, 0, 0, 0, 0, 0] },
  { label: 'A large one, with a memo', bits: [1, 0, 1, 0, 1, 0, 0, 0] },
];

function Rules() {
  const { pool } = useStore();
  const [picked, setPicked] = useState(2);
  const gates = useMemo(() => pool?.ruleGates ?? buildRulebook().gates, [pool]);
  const bits = CASES[picked].bits;
  const allowed = signals(gates, bits).at(-1) === 1;
  const why = reasons(factsFromBits(bits));
  return (
    <section className="act dark">
      <div className="wrap">
        <div className="act-head">
          <h2 className="lines">
            <Lines>
              {[
                'The rules are a chip.',
                <>
                  Anyone can <em className="serif">read it.</em>
                </>,
              ]}
            </Lines>
          </h2>
          <p className="lede" data-reveal>
            {gates.length} logic gates, stored on X Layer through TapeOut and run inside every proof.
          </p>
        </div>

        <div className="console" data-reveal>
          <div className="console-bar">
            <div className="row">
              {CASES.map((c, i) => (
                <button key={c.label} className={'btn small ' + (i === picked ? '' : 'plain')} aria-pressed={i === picked} onClick={() => setPicked(i)}>
                  {c.label}
                </button>
              ))}
            </div>
            <Stamp allow={allowed} />
          </div>
          <div className="console-body stack" style={{ gap: 20 }}>
            <div style={{ overflowX: 'auto' }}>
              <div style={{ minWidth: 620 }}>
                <Chip gates={gates} bits={bits} />
              </div>
            </div>
            <div className="row between">
              <p className="muted" aria-live="polite">
                {allowed ? 'The chip answers allow, so a proof can be made.' : why.join(' ')}
              </p>
              <a className="btn plain small" href="#/rulebook">
                Try every case <Arrow />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Team() {
  return (
    <section className="act light">
      <div className="wrap split">
        <div className="stack" style={{ gap: 28 }}>
          <h2 className="lines">
            <Lines>
              {[
                'Pay the whole team',
                <>
                  with <em className="serif">one proof.</em>
                </>,
              ]}
            </Lines>
          </h2>
          <p className="lede" data-reveal>
            Up to 12 hidden payments in one transaction. Each person can open only their own.
          </p>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <span className="kicker" data-reveal>
            What the chain records, for example
          </span>
          <ul className="run-public">
            {TEAM.map((to, i) => (
              <li key={to} data-reveal style={{ '--d': i + 1 } as React.CSSProperties}>
                <span>
                  {shortAddress(PAYER)} <span className="muted">paid</span> {shortAddress(to)}
                </span>
                <Money />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Close({ unit, onConnect }: { unit: string; onConnect: () => void }) {
  const { pool } = useStore();
  const here = tapeName();
  return (
    <section className="act dark">
      <div className="wrap stack-lg" style={{ gap: 'clamp(64px, 10vw, 136px)' }}>
        <div className="stats">
          {[
            ['0.5s', 'to prove a payment'],
            ['12', 'payments in one proof'],
            ['15', 'gates in the rulebook'],
          ].map(([n, label], i) => (
            <div key={label} data-reveal style={{ '--d': i } as React.CSSProperties}>
              <b>{n}</b>
              <p>{label}</p>
            </div>
          ))}
        </div>

        {deployment && pool ? (
          <div className="split" style={{ alignItems: 'start' }}>
            <h2 className="lines">
              <Lines>{['On chain right now']}</Lines>
            </h2>
            <dl className="facts" data-reveal style={{ '--d': 1 } as React.CSSProperties}>
              <dt>Pool</dt>
              <dd>
                <a className="addr" href={EXPLORER + '/address/' + pool.address} target="_blank" rel="noreferrer">
                  {shortAddress(pool.address)}
                </a>
              </dd>
              <dt>Rulebook</dt>
              <dd>
                TapeOut circuit {pool.ruleId.toString()}, {pool.ruleGates.length} NAND gates
              </dd>
              <dt>Limits</dt>
              <dd className="num">
                Free up to {money(pool.t1)} {unit}. Verified above that, with a memo. {money(pool.dailyLimit)} a day.
              </dd>
              <dt>Deposit cap</dt>
              <dd className="num">
                {money(pool.accountCap)} {unit} per account, while unaudited
              </dd>
              {here ? (
                <>
                  <dt>This app</dt>
                  <dd>
                    Stored on X Layer at <span className="addr">tape://{here.name}</span>
                  </dd>
                </>
              ) : deployment.site ? (
                <>
                  <dt>This app</dt>
                  <dd>
                    Also on X Layer at <a href={deployment.site.url}>tape://{deployment.site.name}</a>
                  </dd>
                </>
              ) : null}
            </dl>
          </div>
        ) : null}
      </div>

      <div className="finale">
        <Veil />
        <h2 className="display lines">
          <Lines>
            {[
              'Cover your',
              <>
                next <em className="serif">payment.</em>
              </>,
            ]}
          </Lines>
        </h2>
        <div className="row" data-reveal>
          <button className="btn big" onClick={onConnect}>
            Connect a wallet <Arrow />
          </button>
        </div>
      </div>
    </section>
  );
}

export function Landing({ onConnect }: { onConnect: () => void }) {
  const { symbol } = useStore();
  const unit = symbol || 'USDG';
  return (
    <main>
      <Hero onConnect={onConnect} />
      <Views unit={unit} />
      <Rules />
      <Team />
      <Close unit={unit} onConnect={onConnect} />
      <footer className="foot dark">
        <div className="wrap">
          <p className="small">Built for X Layer TapeOut Accelerate. Unaudited, with capped deposits.</p>
          <a className="small addr" href="https://github.com/martinvibes/Shroud" target="_blank" rel="noreferrer">
            github.com/martinvibes/Shroud
          </a>
        </div>
      </footer>
    </main>
  );
}
