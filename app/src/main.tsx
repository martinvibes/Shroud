import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { useOwnReferenceString } from './lib/prover.ts';
import { StoreProvider } from './lib/store.tsx';
import './styles.css';

useOwnReferenceString();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
