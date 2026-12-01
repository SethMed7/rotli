// The regression layer's browser-mode E2E lane (docs/architecture/code-audit.md,
// "Regression-layer handoff"). Every spec drives the SAME browser twin the rest
// of the app targets: isTauri() is false under `vite dev`, so the UI renders
// against the seeded in-memory demo corpus (src/services/notes.ts) with no Rust
// shell, no onboarding gate, and no real filesystem/network/Keychain access.
// Chromium only — this proves pointer-drag/DOM behavior, not native titlebar,
// menu-bar, or OS-level drag; that stays a human/native check (AGENTS.md).

import { defineConfig, devices } from "@playwright/test";

import {
  HOST_ID_PORT,
  HOST_ID_URL,
  UPDATE_CHANNEL_OVERLAY,
  UPDATE_CHANNEL_PORT,
  UPDATE_CHANNEL_URL,
} from "./e2e/support";

// ROTLI_E2E_PORT lets a second checkout (a git worktree) run the lane beside
// a dev server already on 1420 — Playwright would otherwise reuse that
// server and prove the OTHER checkout's code.
const PORT = Number(process.env.ROTLI_E2E_PORT) || 1420;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  // e2e/web/ is Rotli Web's lane (playwright.web.config.ts): it needs the web
  // bundle under /app/, which `vite dev` does not serve. e2e/site/ is the
  // website's lane (playwright.site.config.ts), on the built site.
  testIgnore: /e2e\/(web|site)\//,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // fullyParallel was configured but never granted: CI ran 103 specs on ONE
  // worker (~6 min). Four workers on the hosted runner; local keeps the default.
  ...(process.env.CI ? { workers: 4 } : {}),
  // the github reporter annotates a retried-then-passed spec in the run
  // summary, so a flake is visible without opening the HTML artifact
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // `vite` (via `bun run dev`) — the same browser twin every other regression
  // layer targets. `strictPort` in vite.config.ts fails fast if 1420 is busy
  // rather than silently drifting to another port Playwright wouldn't find.
  webServer: [
    {
      command: `bun run dev -- --port ${PORT} --strictPort`,
      url: baseURL,
      // An occupied port may belong to another checkout. Always prove this tree.
      reuseExistingServer: false,
      timeout: 60_000,
    },
    // The same twin built as another app (host-shortcuts-links.spec.ts): what a
    // build shows about shared state follows its bundle ID, which only a build
    // sets. Its own Vite cache, so the two servers never rewrite each other's.
    {
      command: `bun run dev -- --port ${HOST_ID_PORT} --strictPort`,
      url: HOST_ID_URL,
      // Playwright adds these to the environment it was run with
      env: {
        ROTLI_APP_IDENTIFIER: "com.example.host",
        ROTLI_VITE_CACHE_DIR: "node_modules/.vite-host-identity",
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    // The same twin built with an opt-in update channel (update-channel.spec.ts):
    // only the build config carries one, so only a build can show its card.
    {
      command: `bun run dev -- --port ${UPDATE_CHANNEL_PORT} --strictPort`,
      url: UPDATE_CHANNEL_URL,
      env: {
        TAURI_CONFIG: UPDATE_CHANNEL_OVERLAY,
        ROTLI_VITE_CACHE_DIR: "node_modules/.vite-update-channel",
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
