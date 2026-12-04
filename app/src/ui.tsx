// Shared interface pieces.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Veil } from './components/Veil.tsx';
import { money } from './lib/format.ts';
import { discoverWallets, type WalletOption } from './lib/connect.ts';
import { useStore, type Stage } from './lib/store.tsx';

/** How long a revealed amount stays visible before the cover returns. */
const PEEK_MS = 8000;

/**
 * An amount of money.
 *  - `value` undefined: nobody on this screen can read it, so it is always covered.
 *  - `covered`: readable, but shown under the veil until pressed.
 *  - `marked`: shown with the auditor's highlighter.
 */
export function Money({ value, unit, covered = false, marked = false }: { value?: bigint; unit?: string; covered?: boolean; marked?: boolean }) {
  const [shown, setShown] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (value === undefined) return <span className="cover" role="img" aria-label="Covered amount. Only the recipient and the auditor can read it." />;

  const amount = (
    <span className={'money num' + (marked ? ' marked' : '')}>
      {money(value)}
      {unit ? <span className="unit">{unit}</span> : null}
    </span>
  );
  if (!covered) return amount;

  const toggle = () => {
    window.clearTimeout(timer.current);
    setShown((s) => {
      if (!s) timer.current = window.setTimeout(() => setShown(false), PEEK_MS);
      return !s;
    });
  };
  if (shown) {
    return (
      <button type="button" className="peek" onClick={toggle} title="Cover again">
        {amount}
      </button>
    );
  }
  return <button type="button" className="cover" onClick={toggle} aria-label="Covered amount. Press to show it for a few seconds." title="Show" />;
}

/** A note: who it is for is printed on it, and the amount sits under the veil. */
export function Envelope({ from, postmark, children }: { from: ReactNode; postmark?: ReactNode; children: ReactNode }) {
  return (
    <div className="envelope">
      <Veil />
      <div className="from">{from}</div>
      {postmark ? <div className="postmark">{postmark}</div> : null}
      <div className="window">{children}</div>
    </div>
  );
}

export function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg className="arrow" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={down ? { rotate: '90deg' } : undefined}>
      <path d="M2.5 8h10.5M9 3.5 13.5 8 9 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The switch at the top of the two pay screens. */
export function PayModes({ current }: { current: 'one' | 'run' }) {
  return (
    <nav className="seg" aria-label="How many people to pay">
      <a href="#/pay" aria-current={current === 'one' ? 'page' : undefined}>
        One person
      </a>
      <a href="#/pay/run" aria-current={current === 'run' ? 'page' : undefined}>
        Several people
      </a>
    </nav>
  );
}

export function Stamp({ allow }: { allow: boolean }) {
  return <span className={'stamp ' + (allow ? 'allow' : 'refuse')}>{allow ? 'ALLOW' : 'REFUSE'}</span>;
}

const ORDER: Stage[] = ['reading', 'approving', 'proving', 'signing', 'confirming', 'done'];

/** Progress through a money movement. `labels` picks which stages apply and what to call them. */
export function Steps({ stage, labels }: { stage: Stage; labels: Partial<Record<Stage, string>> }) {
  const at = ORDER.indexOf(stage);
  return (
    <ol className="steps" aria-live="polite">
      {ORDER.filter((s) => labels[s]).map((s) => {
        const i = ORDER.indexOf(s);
        const state = stage === 'done' || i < at ? 'done' : i === at ? 'doing' : 'todo';
        return (
          <li key={s} data-state={state}>
            <span className="tick" aria-hidden="true">
              {state === 'done' ? '✓' : ''}
            </span>
            <span>{labels[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The mark: a coin drawn in the same stripes as a covered amount, with one stripe lit. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <clipPath id="shroud-mark">
          <circle cx="32" cy="32" r="26" />
        </clipPath>
      </defs>
      <g clipPath="url(#shroud-mark)">
        <rect y="7" width="64" height="7" fill="currentColor" />
        <rect y="18" width="64" height="7" fill="currentColor" />
        <rect y="29" width="64" height="7" fill="var(--ember)" />
        <rect y="40" width="64" height="7" fill="currentColor" />
        <rect y="51" width="64" height="7" fill="currentColor" />
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <a className="wordmark" href="#/" aria-label="Shroud, home">
      <Mark />
      Shroud
    </a>
  );
}

const ICONS: Record<string, ReactNode> = {
  account: <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM7.5 10.5q2.25-1.8 4.5 0t4.5 0M7.5 14q2.25-1.8 4.5 0t4.5 0" />,
  pay: <path d="M6 18 18 6M9 6h9v9" />,
  move: <path d="M8 4v15m0 0-3.5-3.5M8 19l3.5-3.5M16 20V5m0 0-3.5 3.5M16 5l3.5 3.5" />,
  rulebook: <path d="M8 8h8v8H8zM10 4v4m4-4v4m-4 8v4m4-4v4M4 10h4m-4 4h4m8-4h4m-4 4h4" />,
  auditor: <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.75a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5z" />,
};

const PLACES = [
  { href: '#/', path: '/', label: 'Account', icon: 'account' },
  { href: '#/pay', path: '/pay', label: 'Pay', icon: 'pay' },
  { href: '#/move', path: '/move', label: 'Move', icon: 'move' },
  { href: '#/rulebook', path: '/rulebook', label: 'Rulebook', icon: 'rulebook' },
  { href: '#/auditor', path: '/auditor', label: 'Auditor', icon: 'auditor' },
];

/** Every place in the app, on a bar that floats at the bottom of the screen. */
export function Dock({ path }: { path: string }) {
  return (
    <nav className="dock" aria-label="Sections">
      {PLACES.map((p, i) => (
        <span key={p.href} style={{ display: 'contents' }}>
          {i === 3 ? <i className="sep" aria-hidden="true" /> : null}
          <a href={p.href} aria-current={path === p.path || path.startsWith(p.path + '/') ? 'page' : undefined} title={p.label}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONS[p.icon]}
            </svg>
            <span>{p.label}</span>
          </a>
        </span>
      ))}
    </nav>
  );
}

export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const { connect, busy } = useStore();
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  useEffect(() => discoverWallets(setWallets), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet dialog" role="dialog" aria-modal="true" aria-labelledby="connect-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="connect-title">Connect a wallet</h2>
          <button className="btn quiet" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="sheet-pad stack">
          {wallets.length === 0 ? (
            <p className="muted">No wallet was found in this browser. Install OKX Wallet or MetaMask, then reload this page.</p>
          ) : (
            wallets.map((w) => (
              <button
                key={w.id}
                className="btn plain block"
                style={{ justifyContent: 'flex-start' }}
                disabled={busy}
                onClick={async () => {
                  await connect(w);
                  onClose();
                }}
              >
                {w.icon ? <img src={w.icon} alt="" width={22} height={22} style={{ borderRadius: 5 }} /> : null}
                {w.name}
              </button>
            ))
          )}
          <p className="small muted">Shroud never sees your wallet key. You will be asked to switch to X Layer.</p>
        </div>
      </div>
    </div>
  );
}

/** The current hash route, like "/pay". */
export function useRoute(): string {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
