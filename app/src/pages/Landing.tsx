// The first screen: the privacy model, shown on one envelope.
import { useState } from 'react';
import { deployment, EXPLORER, tapeName } from '../lib/deployment.ts';
import { money, shortAddress } from '../lib/format.ts';
import { useStore } from '../lib/store.tsx';
import { Envelope, Money } from '../ui.tsx';

type Viewer = 'public' | 'recipient' | 'auditor';

const SEEN_BY: { id: Viewer; label: string; line: string }[] = [
  { id: 'public', label: 'Anyone', line: 'The chain shows who paid whom. The amount is covered.' },
  { id: 'recipient', label: 'The recipient', line: 'Only the person paid can open the amount.' },
  { id: 'auditor', label: 'The auditor', line: 'One named key can read every amount and memo. Nothing is anonymous.' },
];

const SAMPLE = 1_240_000_000n; // 1,240.00

// Made-up addresses for the illustration of a pay run.
const TEAM = ['0xB0b0000000000000000000000000000000001a2b', '0xCa70000000000000000000000000000000007e11', '0xDa9e00000000000000000000000000000000f00d', '0xE1150000000000000000000000000000000042aa'];

export function Landing({ onConnect }: { onConnect: () => void }) {
  const { pool, symbol } = useStore();
  const [viewer, setViewer] = useState<Viewer>('public');
  const unit = symbol || 'USDG';
  const seen = SEEN_BY.find((s) => s.id === viewer)!;
  const here = tapeName();

  return (
    <>
      <section className="hero">
        <div>
          <h1>
            <span>Everyone can see who you paid.</span> <span>Nobody can see how much.</span>
          </h1>
          <p className="lede">
            Shroud is confidential stablecoin payments on X Layer. Amounts and balances stay covered. A public rulebook decides what is allowed, and an auditor key can read every amount.
          </p>
          <div className="row" style={{ marginTop: 28 }}>
            <button className="btn big" onClick={onConnect}>
              Connect a wallet
            </button>
            <a className="btn big plain" href="#/rulebook">
              Read the rulebook
            </a>
          </div>
        </div>

        <div className="stack">
          <Envelope from={<>From {shortAddress('0xA11ce0000000000000000000000000000000c0de')}</>} postmark={<>X Layer<br />today</>}>
            <div className="small muted">Pay to</div>
            <div className="to addr">{shortAddress('0xB0b0000000000000000000000000000000001a2b')}</div>
            <div className="row between" style={{ marginTop: 6 }}>
              <div className="big">{viewer === 'public' ? <Money /> : <Money value={SAMPLE} unit={unit} marked={viewer === 'auditor'} />}</div>
            </div>
            {viewer === 'auditor' ? (
              <div className="small">
                Memo: <span className="marked">Invoice 114, November retainer</span>
              </div>
            ) : null}
          </Envelope>
          <div className="row between">
            <div className="seg" role="group" aria-label="Seen by">
              {SEEN_BY.map((s) => (
                <button key={s.id} aria-pressed={viewer === s.id} onClick={() => setViewer(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <p className="muted" aria-live="polite">
            {seen.line}
          </p>
        </div>
      </section>

      <section className="stack-lg">
        <h2>How one payment travels</h2>
        <ol className="journey">
          <li>
            <span className="n">1</span>
            <h3>You seal the amount</h3>
            <p className="muted">Your browser makes a zero-knowledge proof in about a second. The amount never leaves your device in the clear.</p>
          </li>
          <li>
            <span className="n">2</span>
            <h3>The rulebook is checked inside the proof</h3>
            <p className="muted">The rules are a small logic circuit stored on X Layer through TapeOut. The proof shows that exact circuit said allow.</p>
          </li>
          <li>
            <span className="n">3</span>
            <h3>X Layer records who paid whom</h3>
            <p className="muted">The pool checks the proof and files the payment. Sender and recipient are public. The amount is a sealed commitment.</p>
          </li>
          <li>
            <span className="n">4</span>
            <h3>The recipient and the auditor can open it</h3>
            <p className="muted">The amount is encrypted to the recipient and to the pool's auditor key. Nobody else can read it.</p>
          </li>
        </ol>
      </section>

      <section className="cols even team">
        <div className="stack">
          <h2>Paying a whole team</h2>
          <p className="muted">
            One proof and one transaction carry up to 12 hidden payments. The rulebook is asked about every payment on its own, each person can open only their own amount, and the chain shows the same covered line for all of them.
          </p>
        </div>
        <div className="flat sheet-pad stack">
          <div className="small muted">What X Layer records for a pay run</div>
          <ul className="run-public">
            {TEAM.map((to) => (
              <li key={to}>
                <span>
                  {shortAddress('0xA11ce0000000000000000000000000000000c0de')} paid <span className="addr">{shortAddress(to)}</span>
                </span>
                <Money />
              </li>
            ))}
          </ul>
        </div>
      </section>

      {deployment && pool ? (
        <section className="sheet" style={{ marginTop: 56 }}>
          <div className="sheet-head">
            <h2>On chain right now</h2>
            <span className="small muted">Read from X Layer</span>
          </div>
          <div className="sheet-pad">
            <dl className="facts">
              <dt>Pool</dt>
              <dd>
                <a href={EXPLORER + '/address/' + pool.address} target="_blank" rel="noreferrer">
                  {pool.address}
                </a>
              </dd>
              <dt>Rulebook</dt>
              <dd>
                TapeOut circuit {pool.ruleId.toString()} on processor {shortAddress(pool.ruleProcessor)}, {pool.ruleGates.length} NAND gates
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
        </section>
      ) : null}
    </>
  );
}
