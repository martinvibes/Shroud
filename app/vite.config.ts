import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Cross-origin isolation lets the prover use several threads. Without these headers it still
// works, on one thread.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  // Relative asset paths, so one build runs from any folder or origin: a web host, a local
  // file server, or a DeWEB container. Routing uses the URL hash, so no server rules are needed.
  base: './',
  plugins: [react()],
  resolve: { alias: { '@sdk': path.resolve(here, '../sdk/src'), '@deployments': path.resolve(here, '../deployments') } },
  optimizeDeps: {
    exclude: ['@aztec/bb.js', '@noir-lang/noir_js', '@noir-lang/acvm_js', '@noir-lang/noirc_abi'],
    esbuildOptions: { target: 'esnext' },
  },
  build: { target: 'esnext' },
  worker: { format: 'es' },
  server: { port: 5199, strictPort: true, headers: isolation, fs: { allow: [path.resolve(here, '..')] } },
  preview: { port: 5199, strictPort: true, headers: isolation },
});
