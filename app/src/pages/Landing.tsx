// The front page. One scene, pinned while you scroll: an amount, the veil that covers it, the
// chip that allows it, the record the chain keeps, and the two keys that can lift the veil.
// Below it, the same ideas one at a time, each of them something you can try.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { buildRulebook, factsFromBits, reasons } from '@sdk/rulebook.ts';
import { Chip, signals } from '../components/Chip.tsx';
import { Veil, type VeilDrive } from '../components/Veil.tsx';
import { deployment, EXPLORER, tapeName } from '../lib/deployment.ts';
import { money, shortAddress } from '../lib/format.ts';
import { scrollToId, span, useScrub } from '../lib/motion.ts';
import { useStore } from '../lib/store.tsx';
import { Arrow, Money, Stamp } from '../ui.tsx';

const SAMPLE = 1_240_000_000n; // 1,240.00
const SAMPLE_TEXT = '1,240.00';
const PAYER = '0xA11ce0000000000000000000000000000000c0de';
const TEAM = ['0xB0b0000000000000000000000000000000001a2b', '0xCa70000000000000000000000000000000007e11', '0xDa9e00000000000000000000000000000000f00d', '0xE1150000000000000000000000000000000042aa'];

/** A step marker like "01 — Seal", without the dash. */
function Kicker({ n, children }: { n?: string; children: ReactNode }) {
  return (
    <span className="kicker">
      {n ? <span style={{ color: 'var(--ember)' }}>{n}</span> : null}
      {children}
    </span>
  );
}

type Chapter = { side: 'left' | 'right'; n?: string; kicker: string; lines: ReactNode[]; body: string };

const CHAPTERS: Chapter[] = [
  {
    side: 'left',
    kicker: 'Confidential payments on X Layer',
    lines: [
      'Everyone sees who.',
      <>
        Nobody sees <em className="serif">how much.</em>
      </>,
    ],
    body: 'Stablecoin payments on X Layer with the amount covered. A public rulebook decides what is allowed, and one auditor key can read every amount.',
  },
  { side: 'right', n: '01', kicker: 'Seal', lines: ['The amount', 'goes under.'], body: 'Your browser proves the payment in about half a second. The number never leaves your device in the clear.' },
  { side: 'left', n: '02', kicker: 'Rule', lines: ['A chip says', 'allow.'], body: 'The rules are 15 logic gates stored on X Layer through TapeOut. Your proof shows that exact chip said yes, on facts nobody else gets to see.' },
  { side: 'right', n: '03', kicker: 'Record', lines: ['The chain keeps', 'the names.'], body: 'X Layer records who paid whom. Where the amount would be, it holds a sealed commitment.' },
  { side: 'left', n: '04', kicker: 'Open', lines: ['Two keys', 'can lift it.'], body: 'The person you paid, and one named auditor. Nobody else, ever.' },
];
const SPAN = 1 / CHAPTERS.length;

// The payment the chip is shown judging: over the first limit, from a verified sender, with a memo.
const SCENE_FACTS = [1, 0, 1, 0, 1, 0, 0, 0];

function Hero({ onConnect, unit }: { onConnect: () => void; unit: string }) {
  const { pool } = useStore();
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drive = useRef<VeilDrive>({ relief: 0, soften: 0, glow: 1 });
  const [reach, setReach] = useState(0);
  const gates = useMemo(() => pool?.ruleGates ?? buildRulebook().gates, [pool]);

  useScrub(track, (p) => {
    const el = stage.current;
    if (!el) return;
    // The veil: it rises over the amount, softens until the amount cannot be read, calms while
    // the chip and the record have the stage, then sharpens and lifts for the person paid.
    const cover = span(p, 0.2, 0.31);
    const lift = span(p, 0.88, 0.975);
    const busy = span(p, 0.4, 0.46) * (1 - span(p, 0.78, 0.84));
    drive.current.relief = cover * (1 - lift) * (1 - 0.5 * busy);
    drive.current.soften = span(p, 0.26, 0.4) * (1 - span(p, 0.8, 0.9));
    drive.current.glow = 1 - 0.78 * busy;

    // The caption under the amount is only true while the amount can be read.
    el.querySelector<HTMLElement>('.hero-unit')!.style.opacity = String(Math.max(1 - span(p, 0.2, 0.3), span(p, 0.9, 0.975)));

    const bits = Math.round(64 * Math.min(span(p, 0.2, 0.4), 1 - span(p, 0.86, 0.975)));
    el.querySelector<HTMLElement>('.counter b')!.textContent = String(bits).padStart(2, '0');

    el.querySelectorAll<HTMLElement>('.chapter').forEach((ch, i) => {
      const at = i * SPAN;
      const out = i < CHAPTERS.length - 1 ? span(p, at + SPAN * 0.72, at + SPAN * 0.96) : 0;
      const fade = i === 0 ? 1 : span(p, at + SPAN * 0.06, at + SPAN * 0.34);
      ch.style.setProperty('--in', String(fade));
      ch.style.setProperty('--out', String(out));
      ch.toggleAttribute('data-live', fade > 0.6 && out < 0.4);
      ch.querySelectorAll<HTMLElement>('.ch-line').forEach((line, k) => {
        line.style.setProperty('--in', String(i === 0 ? 1 : span(p, at + k * 0.012, at + SPAN * 0.3 + k * 0.012)));
        line.style.setProperty('--out', String(i < CHAPTERS.length - 1 ? span(p, at + SPAN * 0.72 + k * 0.01, at + SPAN * 0.95 + k * 0.01) : 0));
      });
    });

    el.querySelector<HTMLElement>('.hero-scene.chip')!.style.setProperty('--on', String(span(p, 0.42, 0.47) * (1 - span(p, 0.565, 0.6))));
    const next = Math.round(span(p, 0.45, 0.55) * 14) / 14;
    setReach((r) => (r === next ? r : next));

    const ledger = el.querySelector<HTMLElement>('.hero-scene.ledger')!;
    ledger.style.setProperty('--on', String(1 - span(p, 0.765, 0.8)));
    ledger.querySelectorAll<HTMLElement>(':scope > div').forEach((row, k) => row.style.setProperty('--row', String(span(p, 0.615 + k * 0.022, 0.67 + k * 0.022))));

    el.style.setProperty('--gone', String(span(p, 0, 0.04)));
  });

  return (
    <section ref={track} className="hero-track dark" aria-label="Shroud, in five steps">
      <div ref={stage} className="hero-stage">
        <Veil text={SAMPLE_TEXT} drive={drive} center={[0.5, 0.72]} fade />

        <div className="hero-edge">
          <span className="kicker">Public rules, private amounts</span>
          <span className="kicker">{pool ? 'Rulebook circuit ' + pool.ruleId.toString() + ' on TapeOut' : 'X Layer'}</span>
        </div>

        <div className="counter" aria-hidden="true">
          <b>00</b>
          <span className="kicker">of 64 bits covered</span>
        </div>

        <span className="hero-unit kicker">
          An example: {SAMPLE_TEXT} {unit} paid to {shortAddress(TEAM[0])}
        </span>

        <div className="hero-scene chip" aria-hidden="true">
          <Chip gates={gates} bits={SCENE_FACTS} reach={reach} />
        </div>

        <div className="hero-scene ledger" aria-hidden="true">
          {TEAM.slice(0, 3).map((to, i) => (
            <div key={to}>
              <span className="muted">Payment</span>
              <span>
                {shortAddress(i === 2 ? TEAM[0] : PAYER)} <span className="muted">paid</span> {shortAddress(i === 2 ? TEAM[3] : to)}
              </span>
              <Money />
            </div>
          ))}
        </div>

        {CHAPTERS.map((ch, i) => {
          const Title = i === 0 ? 'h1' : 'h2';
          return (
            <div key={ch.kicker} className={'chapter ' + ch.side} style={i === 0 ? ({ '--in': 1 } as React.CSSProperties) : undefined}>
              <span className="ch-fade">
                <Kicker n={ch.n}>{ch.kicker}</Kicker>
              </span>
              <Title className="display">
                {ch.lines.map((line, k) => (
                  <span key={k}>
                    <span className="ch-line" style={i === 0 ? ({ '--in': 1 } as React.CSSProperties) : undefined}>
                      {line}
                    </span>
                  </span>
                ))}
              </Title>
              <p className="ch-fade">{ch.body}</p>
              {i === 0 ? (
                <div className="ch-fade row" style={{ marginTop: 6 }}>
                  <button className="btn" onClick={onConnect}>
                    Connect a wallet <Arrow />
                  </button>
                  <a className="btn plain" href="#/rulebook">
                    Read the rulebook
                  </a>
                </div>
              ) : null}
              {i === CHAPTERS.length - 1 ? (
                <div className="ch-fade row" style={{ marginTop: 6 }}>
                  <button className="btn" onClick={onConnect}>
                    Open the app <Arrow />
                  </button>
                  <button className="btn plain" onClick={() => scrollToId('views')}>
                    See who reads what <Arrow down />
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}

        <span className="scroll-cue kicker" aria-hidden="true">
          Scroll to seal it
        </span>
      </div>
    </section>
  );
}

type Viewer = 'public' | 'recipient' | 'auditor';

const SEEN_BY: { id: Viewer; label: string; line: string }[] = [
  { id: 'public', label: 'Anyone', line: 'Anyone reading X Layer sees that a payment was made, and between whom. The amount and the memo are sealed.' },
  { id: 'recipient', label: 'The recipient', line: 'The person paid can open the amount with their own key. They cannot read the memo, which is for the auditor.' },
  { id: 'auditor', label: 'The auditor', line: 'One named key can read every amount and every memo. That is what makes Shroud confidential and not anonymous.' },
];

function Views({ unit }: { unit: string }) {
  const [viewer, setViewer] = useState<Viewer>('public');
  const seen = SEEN_BY.find((s) => s.id === viewer)!;
  return (
    <section className="act light" id="views">
      <div className="wrap split">
        <div className="stack" style={{ gap: 26 }}>
          <span data-reveal>
            <Kicker>Who can read what</Kicker>
          </span>
          <h2 className="lines">
            <span>
              <span>One payment.</span>
            </span>
            <span style={{ '--i': 1 } as React.CSSProperties}>
              <span>
                Three people <em className="serif">looking.</em>
              </span>
            </span>
          </h2>
          <div className="seg" role="group" aria-label="Seen by" data-reveal style={{ justifySelf: 'start' }}>
            {SEEN_BY.map((s) => (
              <button key={s.id} aria-pressed={viewer === s.id} onClick={() => setViewer(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <p className="lede" aria-live="polite" data-reveal style={{ minHeight: '4.6em' }}>
            {seen.line}
          </p>
        </div>

        <div className="console" data-reveal style={{ '--d': 2 } as React.CSSProperties}>
          <div className="console-bar">
            <span>
              <i />
              <i />
              <i />
            </span>
            <span className="kicker">Seen by {seen.label.toLowerCase()}</span>
          </div>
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
              <span key={viewer}>{viewer === 'auditor' ? <span className="marked">Invoice 114, November retainer</span> : <span className="cover" role="img" aria-label="Covered memo" />}</span>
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
  { label: 'While the pool is paused', bits: [0, 0, 0, 0, 0, 0, 1, 0] },
];

function Rules({ unit }: { unit: string }) {
  const { pool } = useStore();
  const [picked, setPicked] = useState(2);
  const gates = useMemo(() => pool?.ruleGates ?? buildRulebook().gates, [pool]);
  const bits = CASES[picked].bits;
  const allowed = signals(gates, bits).at(-1) === 1;
  const why = reasons(factsFromBits(bits));
  const t1 = pool ? money(pool.t1) + ' ' + unit : 'the first limit';
  const t2 = pool ? money(pool.t2) + ' ' + unit : 'the second limit';
  return (
    <section className="act dark">
      <div className="wrap">
        <div className="act-head">
          <span data-reveal>
            <Kicker>The rulebook</Kicker>
          </span>
          <h2 className="lines">
            <span>
              <span>The rules are a chip.</span>
            </span>
            <span style={{ '--i': 1 } as React.CSSProperties}>
              <span>
                Anyone can <em className="serif">read it.</em>
              </span>
            </span>
          </h2>
          <p className="lede" data-reveal>
            Up to {t1} moves freely. Above that the sender must be verified and attach a memo for the auditor. Above {t2} the person paid must be verified too. The chip below is those rules, stored on X Layer through TapeOut and run inside every proof.
          </p>
        </div>

        <div className="console" data-reveal>
          <div className="console-bar">
            <span className="kicker">{pool ? 'Circuit ' + pool.ruleId.toString() + ', ' + gates.length + ' NAND gates, read from X Layer' : gates.length + ' NAND gates'}</span>
            <Stamp allow={allowed} />
          </div>
          <div className="console-body stack" style={{ gap: 22 }}>
            <div className="row">
              {CASES.map((c, i) => (
                <button key={c.label} className={'btn ' + (i === picked ? '' : 'plain')} style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }} aria-pressed={i === picked} onClick={() => setPicked(i)}>
                  {c.label}
                </button>
              ))}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <div style={{ minWidth: 620 }}>
                <Chip gates={gates} bits={bits} />
              </div>
            </div>
            <div className="row between">
              <p className="muted" aria-live="polite" style={{ maxWidth: '44em' }}>
                {allowed ? 'With these facts the chip answers allow, and a proof can be made.' : 'The chip answers refuse, so no proof exists and nothing can be sent. ' + why.join(' ')}
              </p>
              <a className="btn plain" href="#/rulebook">
                Try all 256 cases <Arrow />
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
        <div className="stack" style={{ gap: 26 }}>
          <span data-reveal>
            <Kicker>Pay runs</Kicker>
          </span>
          <h2 className="lines">
            <span>
              <span>Pay the whole team</span>
            </span>
            <span style={{ '--i': 1 } as React.CSSProperties}>
              <span>
                with <em className="serif">one proof.</em>
              </span>
            </span>
          </h2>
          <p className="lede" data-reveal>
            One proof and one transaction carry up to 12 hidden payments. The rulebook is asked about every payment on its own, and each person can open only their own amount.
          </p>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <span className="kicker" data-reveal>
            What X Layer records for a pay run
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
          <p className="small muted" data-reveal style={{ '--d': 5 } as React.CSSProperties}>
            Every cover is the same width, so the list does not hint at who was paid more.
          </p>
        </div>
      </div>
    </section>
  );
}

function Numbers({ unit, onConnect }: { unit: string; onConnect: () => void }) {
  const { pool } = useStore();
  const here = tapeName();
  return (
    <section className="act dark">
      <div className="wrap stack-lg" style={{ gap: 'clamp(56px, 9vw, 120px)' }}>
        <div className="stats">
          {[
            ['0.5s', 'to prove one payment, in Chrome on a laptop'],
            ['12', 'payments in a single proof and a single transaction'],
            ['15', 'NAND gates in the rulebook, every one of them public'],
            ['2', 'keys that can read an amount: the recipient and the auditor'],
          ].map(([n, label], i) => (
            <div key={label} data-reveal style={{ '--d': i } as React.CSSProperties}>
              <b>{n}</b>
              <p>{label}</p>
            </div>
          ))}
        </div>

        {deployment && pool ? (
          <div className="split" style={{ alignItems: 'start' }}>
            <div className="stack" style={{ gap: 22 }}>
              <span data-reveal>
                <Kicker>
                  <span className="dot" />
                  Read from X Layer
                </Kicker>
              </span>
              <h2 className="lines">
                <span>
                  <span>On chain right now</span>
                </span>
              </h2>
              <p className="lede" data-reveal>
                Nothing on this page is a mock-up of the rules. These are the pool and the rulebook this app is talking to.
              </p>
            </div>
            <dl className="facts" data-reveal style={{ '--d': 1 } as React.CSSProperties}>
              <dt>Pool</dt>
              <dd>
                <a className="addr" href={EXPLORER + '/address/' + pool.address} target="_blank" rel="noreferrer">
                  {pool.address}
                </a>
              </dd>
              <dt>Rulebook</dt>
              <dd>
                TapeOut circuit {pool.ruleId.toString()} on processor <span className="addr">{shortAddress(pool.ruleProcessor)}</span>, {pool.ruleGates.length} NAND gates
              </dd>
              <dt>Limits</dt>
              <dd className="num">
                Free to move up to {money(pool.t1)} {unit}. Verified sender and a memo above that. Verified recipient above {money(pool.t2)}. {money(pool.dailyLimit)} a day.
              </dd>
              <dt>Deposit cap</dt>
              <dd className="num">
                {money(pool.accountCap)} {unit} per account while Shroud is unaudited
              </dd>
              {here ? (
                <>
                  <dt>This app</dt>
                  <dd>
                    Every file of it is stored on X Layer, at <span className="addr">tape://{here.name}</span>
                    {here.circuit === pool.ruleId ? ', in the container that belongs to the rulebook circuit' : ''}
                  </dd>
                </>
              ) : deployment.site ? (
                <>
                  <dt>This app</dt>
                  <dd>
                    Also stored on X Layer itself, at <a href={deployment.site.url}>tape://{deployment.site.name}</a>
                  </dd>
                </>
              ) : null}
            </dl>
          </div>
        ) : null}

        <div className="stack" style={{ gap: 30, justifyItems: 'start' }}>
          <h2 className="display lines" style={{ fontSize: 'clamp(2.6rem, 7.4vw, 7rem)' }}>
            <span>
              <span>Cover your</span>
            </span>
            <span style={{ '--i': 1 } as React.CSSProperties}>
              <span>
                next <em className="serif">payment.</em>
              </span>
            </span>
          </h2>
          <div className="row" data-reveal>
            <button className="btn big" onClick={onConnect}>
              Connect a wallet <Arrow />
            </button>
            <a className="btn big plain" href="#/rulebook">
              Read the rulebook
            </a>
          </div>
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
      <Hero onConnect={onConnect} unit={unit} />
      <Views unit={unit} />
      <Rules unit={unit} />
      <Team />
      <Numbers unit={unit} onConnect={onConnect} />
      <footer className="foot dark">
        <div className="wrap">
          <div className="stack" style={{ gap: 8, maxWidth: 520 }}>
            <span style={{ fontFamily: 'var(--serif)', fontSize: '1.6rem', color: 'var(--ink)' }}>shroud</span>
            <p className="small">Built for X Layer TapeOut Accelerate. Unaudited: deposits are capped, and you should not put in more than you can lose.</p>
          </div>
          <a className="small addr" href="https://github.com/martinvibes/Shroud" target="_blank" rel="noreferrer">
            github.com/martinvibes/Shroud
          </a>
        </div>
      </footer>
    </main>
  );
}
