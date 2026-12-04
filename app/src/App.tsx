import { useState } from 'react';
import { deployment, isLocal } from './lib/deployment.ts';
import { shortAddress } from './lib/format.ts';
import { useStore } from './lib/store.tsx';
import { Auditor } from './pages/Auditor.tsx';
import { Home, OpenAccount, Unlock } from './pages/Home.tsx';
import { Landing } from './pages/Landing.tsx';
import { Move } from './pages/Move.tsx';
import { Pay } from './pages/Pay.tsx';
import { PayRun } from './pages/PayRun.tsx';
import { Rulebook } from './pages/Rulebook.tsx';
import { ConnectDialog, useRoute } from './ui.tsx';

const LINKS = [
  { href: '#/', path: '/', label: 'Account' },
  { href: '#/pay', path: '/pay', label: 'Pay' },
  { href: '#/move', path: '/move', label: 'Deposit and withdraw' },
  { href: '#/rulebook', path: '/rulebook', label: 'Rulebook' },
  { href: '#/auditor', path: '/auditor', label: 'Auditor' },
];

export function App() {
  const { wallet, unlocked, view, disconnect, toast, error, poolIndex, choosePool } = useStore();
  const route = useRoute();
  const [connecting, setConnecting] = useState(false);
  const path = route.split('?')[0];
  const openConnect = () => setConnecting(true);

  // Pages that need an unlocked, registered account.
  const account = (page: React.ReactNode) => {
    if (!wallet) return <Landing onConnect={openConnect} />;
    if (!unlocked) return <Unlock />;
    if (view && !view.account.registered) return <OpenAccount />;
    return page;
  };

  let page: React.ReactNode;
  if (!deployment) {
    page = (
      <div className="page-head narrow">
        <h1 style={{ fontSize: 'var(--step-4)' }}>Shroud is not deployed yet</h1>
        <p className="lede">This build does not know a Shroud pool. Run the deploy script, or the local setup script for a fork, and reload.</p>
      </div>
    );
  } else if (path === '/rulebook') page = <Rulebook />;
  else if (path === '/auditor') page = <Auditor onConnect={openConnect} />;
  else if (path === '/pay') page = account(<Pay />);
  else if (path === '/pay/run') page = account(<PayRun />);
  else if (path === '/move') page = account(<Move start={route.includes('withdraw') ? 'withdraw' : 'deposit'} key={route} />);
  else page = account(<Home />);

  const nav = (extra = '') => (
    <nav className={'nav' + extra} aria-label="Sections">
      {LINKS.map((l) => (
        <a key={l.href} href={l.href} aria-current={path === l.path || path.startsWith(l.path + '/') ? 'page' : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );

  return (
    <div className="frame">
      <header className="top">
        <a className="wordmark" href="#/">
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          Shroud
        </a>
        {nav()}
        <div className="top-end">
          {deployment && deployment.pools.length > 1 ? (
            <div className="seg" role="group" aria-label="Stablecoin">
              {deployment.pools.map((p, i) => (
                <button key={p.address} aria-pressed={i === poolIndex} onClick={() => choosePool(i)}>
                  {p.symbol}
                </button>
              ))}
            </div>
          ) : null}
          {isLocal ? <span className="pill warn"><span className="dot" />Local fork</span> : null}
          {wallet ? (
            <button className="pill addr" onClick={disconnect} title="Disconnect" style={{ border: 0, cursor: 'pointer' }}>
              <span className="dot" />
              {shortAddress(wallet.address)}
            </button>
          ) : (
            <button className="btn plain" onClick={openConnect}>
              Connect
            </button>
          )}
        </div>
      </header>
      {nav(' mobile')}
      <main>
        {error && wallet ? <p className="note refuse" role="alert">{error}</p> : null}
        {page}
      </main>
      {connecting ? <ConnectDialog onClose={() => setConnecting(false)} /> : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
