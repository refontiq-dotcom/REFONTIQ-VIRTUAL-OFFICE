import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

/**
 * Configuration E2E — REFONTIQ Virtual Office 3D.
 *
 * Racine du projet : le répertoire de cette config (`frontend/e2e/`).
 * Les specs vivent à ce niveau (`*.spec.ts`), les deux serveurs sont montés
 * à partir du répertoire `frontend/` (d'où `cwd: '..'`).
 *
 * Deux serveurs sont montés par le bloc `webServer` (dans l'ordre) :
 *   1. le mock du backend (contrat REST + WebSocket), sur `E2E_API_PORT` (défaut 8899) ;
 *   2. le frontend en mode dev Vite, sur `E2E_APP_PORT` (défaut 5199), qui pointe
 *      vers le mock via `VITE_API_BASE` (consommé par `src/lib/api.ts`).
 *
 * Le vrai backend Rust n'est pas CI-able (il observe `~/.claude` et lance de
 * vrais processus `claude -p`) : le mock reproduit le même contrat, de façon
 * déterministe, pour tester le frontend seul.
 *
 * `fullyParallel: false` + `workers: 1` : le mock a un état mutable (missions),
 * les tests sont donc séquentiels et isolés via `POST /__test/reset`.
 */
const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_PORT = Number(process.env.E2E_API_PORT ?? 8899);
const APP_PORT = Number(process.env.E2E_APP_PORT ?? 5199);
const API_BASE = `http://127.0.0.1:${API_PORT}/api`;
const APP_BASE = `http://127.0.0.1:${APP_PORT}`;
const reuseExisting = process.env.CI ? false : undefined;

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: APP_BASE,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node e2e/mock-server.mjs',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      cwd: frontendDir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, E2E_API_PORT: String(API_PORT) },
      reuseExistingServer: reuseExisting,
    },
    {
      command: `npm run dev -- --port ${APP_PORT} --strictPort --host 127.0.0.1`,
      url: APP_BASE,
      cwd: frontendDir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, VITE_API_BASE: API_BASE },
      reuseExistingServer: reuseExisting,
    },
  ],
});
