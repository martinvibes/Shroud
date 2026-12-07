import { useEffect, useState } from 'react';
import { deployment, isLocal } from './lib/deployment.ts';
import { shortAddress } from './lib/format.ts';
import { scrollToTop, useReveal, useSmoothScroll } from './lib/motion.ts';
import { useStore } from './lib/store.tsx';
import { Auditor } from './pages/Auditor.tsx';
import { Docs } from './pages/Docs.tsx';
import { Home, OpenAccount, Unlock } from './pages/Home.tsx';
import { Landing } from './pages/Landing.tsx';
import { Move } from './pages/Move.tsx';
import { Pay } from './pages/Pay.tsx';
import { PayRun } from './pages/PayRun.tsx';
import { Rulebook } from './pages/Rulebook.tsx';
import { Backdrop, type BackdropLook } from './components/Backdrop.tsx';
import { ConnectDialog, Dock, Problem, ToastView, Token, WalletDialog, Wordmark, useRoute } from './ui.tsx';

/**
 * What sits behind the pages: the folds of a dark sheet everywhere, and chip traces behind the
 * rulebook, which is a chip. While developing, `?bg=veil`, `?bg=circuit` or `?bg=cloth` forces one.
 */
const forced = import.meta.env.DEV ? (new URLSearchParams(window.location.search).get('bg') as BackdropLook | null) : null;
const lookFor = (path: string): BackdropLook => forced ?? (path === '/rulebook' ? 'circuit' : 'cloth');

/** Pages that belong to an unlocked, registered account. Without a wallet they show the front page. */
const ACCOUNT_PAGES = ['/', '/pay', '/pay/run', '/move'];

/** True while the top of the screen is over a light section, so the top bar can stay legible. */
function useOverLight(): boolean {
  const [light, setLight] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const under = document.elementFromPoint(window.innerWidth / 2, 34);
      setLight(Boolean(under?.closest('.light')));
    };
    const on = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', on, { passive: true });
    check();
    return () => {
      window.removeEventListener('scroll', on);
      cancelAnimationFrame(frame);
    };
  }, []);
  return light;
}

export function App() {
  const { wallet, unlocked, view, dismiss, toast, error, poolIndex, choosePool } = useStore();
  const route = useRoute();
  const [connecting, setConnecting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const path = route.split('?')[0];
  const openConnect = () => setConnecting(true);
  const front = Boolean(deployment) && !wallet && ACCOUNT_PAGES.includes(path);
  const overLight = useOverLight();

  useSmoothScroll();
  useReveal();
  useEffect(() => scrollToTop(), [path, front]);

  let page: React.ReactNode;
  if (!deployment) {
    page = (
      <div className="page-head narrow">
        <span className="kicker">Not deployed</span>
        <h1>Shroud is not deployed yet</h1>
        <p className="lede">This build does not know a Shroud pool. Run the deploy script, or the local setup script for a fork, and reload.</p>
      </div>
    );
  } else if (path === '/rulebook') page = <Rulebook />;
  else if (path === '/auditor') page = <Auditor onConnect={openConnect} />;
  else if (path === '/docs') page = <Docs />;
  else if (!unlocked) page = <Unlock />;
  else if (view && !view.account.registered) page = <OpenAccount />;
  else if (path === '/pay') page = <Pay />;
  else if (path === '/pay/run') page = <PayRun />;
  else if (path === '/move') page = <Move start={route.includes('withdraw') ? 'withdraw' : 'deposit'} key={route} />;
  else page = <Home />;
  // The two screens before an account is open say what went wrong themselves, under their button.
  const gate = path !== '/rulebook' && path !== '/auditor' && path !== '/docs' && (!unlocked || Boolean(view && !view.account.registered));

  return (
    <>
      <header className={'top solid' + (overLight ? ' light' : '')}>
        <Wordmark />
        <div className="top-end">
          {deployment && deployment.pools.length > 1 ? (
            <div className="seg" role="group" aria-label="Stablecoin">
              {deployment.pools.map((p, i) => (
                <button key={p.address} aria-pressed={i === poolIndex} onClick={() => choosePool(i)} title={p.test ? 'Test dollars, no value. Free to mint, for trying Shroud.' : undefined}>
                  <Token symbol={p.symbol} />
                  {p.symbol}
                </button>
              ))}
            </div>
          ) : null}
          {wallet ? null : (
            <nav className="top-links" aria-label="Sections">
              <a href="#/rulebook" aria-current={path === '/rulebook' ? 'page' : undefined}>
                Rulebook
              </a>
              <a href="#/auditor" aria-current={path === '/auditor' ? 'page' : undefined}>
                Auditor
              </a>
              <a href="#/docs" aria-current={path === '/docs' ? 'page' : undefined}>
                Docs
              </a>
            </nav>
          )}
          {isLocal ? (
            <span className="pill warn">
              <span className="dot" />
              Local fork
            </span>
          ) : null}
          {wallet ? (
            <button className="pill addr" onClick={() => setLeaving(true)} title="Wallet" data-testid="wallet">
              <span className="dot" />
              {shortAddress(wallet.address)}
            </button>
          ) : (
            <button className="btn small" onClick={openConnect}>
              Connect
            </button>
          )}
        </div>
      </header>

      {front ? (
        <Landing onConnect={openConnect} />
      ) : (
        <div className="frame">
          <Backdrop look={lookFor(path)} />
          <main className="page" key={path + (unlocked ? '1' : '0')}>
            {wallet && !gate ? <Problem text={error} onClose={dismiss} /> : null}
            {page}
          </main>
        </div>
      )}

      {wallet ? <Dock path={path} /> : null}
      {connecting ? <ConnectDialog onClose={() => setConnecting(false)} /> : null}
      {leaving ? <WalletDialog onClose={() => setLeaving(false)} /> : null}
      {toast ? <ToastView toast={toast} key={toast.id} /> : null}
    </>
  );
}
