// Shared E2E helpers. Every spec drives the browser twin (isTauri() === false
// under `vite dev`): the seeded in-memory demo corpus from src/services/notes.ts,
// deterministic across page loads (a fresh navigation re-runs the module-level
// seed). Selectors below reuse the data-* attributes and roles the surfaces
// already expose (see the components under src/components/) — no test-only
// markup was added for these flows.

import type { Locator, Page } from "@playwright/test";

const E2E_PORT = Number(process.env.ROTLI_E2E_PORT) || 1420;

/** The second dev server: the same twin built as another app
 * (`ROTLI_APP_IDENTIFIER`, as a host build is), so it holds no shared state
 * and registers no system-wide shortcut. playwright.config.ts starts it. */
export const HOST_ID_PORT = Number(process.env.ROTLI_E2E_HOST_PORT) || E2E_PORT + 3;
export const HOST_ID_URL = `http://localhost:${HOST_ID_PORT}`;

/** The third dev server: the same twin built with an opt-in update channel in
 * its Tauri config, passed as the Tauri CLI passes a `--config` overlay
 * (docs/operations/update-channels.md). Synthetic, and never reachable. */
export const UPDATE_CHANNEL_PORT = Number(process.env.ROTLI_E2E_CHANNEL_PORT) || E2E_PORT + 5;
export const UPDATE_CHANNEL_URL = `http://localhost:${UPDATE_CHANNEL_PORT}`;
export const UPDATE_CHANNEL_OVERLAY = JSON.stringify({
  plugins: {
    updateChannel: {
      id: "example",
      title: "Example channel",
      body: "Updates for this build can come from another channel. Nothing changes until you choose Switch.",
      endpoints: ["https://example.invalid/channel/latest.json"],
      link: { label: "About this channel", url: "https://example.invalid/about" },
    },
  },
});

const guarded = new WeakSet<Page>();

/** Fail the running test on any uncaught error in the page — an exception or
 * an unhandled rejection the app never surfaced (production-readiness audit
 * 2026-08-10). A throw inside a Playwright event handler fails the test that
 * owns the page. Measured 2026-11-11: the whole desktop-twin and Rotli Web
 * suites raise none, so any that appears is new. Wired into gotoApp and the
 * web lane's startWithVault, which nearly every spec opens with. */
export function failOnPageErrors(page: Page): void {
  if (guarded.has(page)) return;
  guarded.add(page);
  page.on("pageerror", (error) => {
    throw new Error(`uncaught error in the page: ${error.message}`, { cause: error });
  });
}

/** Load the app and wait for the pane tree (the always-present tab strip) to
 * mount — the signal that the seeded corpus has rendered its first tab. */
export async function gotoApp(page: Page): Promise<void> {
  failOnPageErrors(page);
  // ROTLI_E2E_APP_PATH=/app/ runs the same specs against the web build
  // served under its sub-path (bun run dev:web), so a shell fix is proved on
  // both twins with one spec.
  await page.goto(process.env.ROTLI_E2E_APP_PATH ?? "/");
  await page.locator(".tabstrip").first().waitFor();
}

/** The app's entry in the served page. Once a source file has changed under a
 * running dev server, Vite serves it as `main.tsx?t=<stamp>` for the rest of
 * that server's life, so the stamp is optional here. */
const APP_ENTRY_TAG = /<script type="module" src="\/src\/main\.tsx(?:\?t=\d+)?">/;

/** The served page with its entry tag rewritten, as every synthetic host's
 * spec does it. It throws when there is no entry: a swap that matched nothing
 * would load standalone Rotli and test that in silence. */
export function rewriteAppEntry(html: string, rewrite: (entryTag: string) => string): string {
  if (!APP_ENTRY_TAG.test(html))
    throw new Error(
      `no app entry to swap: ${html.match(/<script[^>]*main\.tsx[^>]*>/)?.[0] ?? "no main.tsx"}`,
    );
  return html.replace(APP_ENTRY_TAG, rewrite);
}

/** Open `path` as the synthetic "Example Host" (host-identity.fixture.ts is
 * the page's entry, as a host build's own entry is), or as another synthetic
 * host's `fixture`. */
export async function gotoExampleHost(
  page: Page,
  path = "/",
  fixture = "/e2e/host-identity.fixture.ts",
): Promise<void> {
  failOnPageErrors(page);
  let swapped = false;
  await page.route(/\/(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = rewriteAppEntry(await response.text(), () => `<script type="module" src="${fixture}">`);
    swapped = true;
    await route.fulfill({ response, body });
  });
  await page.goto(path);
  if (!swapped) throw new Error(`the host's entry was never swapped in: no route saw ${page.url()}`);
  // A host's entry imports Rotli's Settings, chat and first-run modules before
  // the app, so a cold dev server on a small runner can take longer than an
  // assertion's 5 s to show anything. Wait for the app itself, as gotoApp
  // does, before asserting on it.
  await page
    .locator(path.includes("onboarding") ? ".setup-shell" : ".tabstrip")
    .first()
    .waitFor();
}

/** Set Appearance → Theme button to All 16 through the real control, so a
 * spec can walk every environment with the titlebar sun (its default flips
 * light and dark inside one family), then come back to the notes. */
export async function cycleEveryTheme(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "All 16", exact: true }).click();
  await page.getByRole("button", { name: "Back to notes", exact: true }).click();
}

/** The environment the titlebar sun names as current ("Theme — Paper · click
 * for Charcoal" → "Paper"). */
export function themeNow(label: string | null): string {
  return (label ?? "").replace(/^Theme — /, "").split(" · ")[0] ?? "";
}

/** Drive the app's ONE pointer-drag gesture (src/lib/pointerDrag.ts) — real
 * mouse events, not HTML5 DnD, because HTML5 drag is dead in the macOS
 * WKWebView shell the app ships in, so the app never listens for it. Presses
 * on `from`, crosses the 5px Manhattan threshold that turns a press into a
 * drag, moves to the drop point, then releases. */
export async function pointerDrag(page: Page, from: Locator, to: { x: number; y: number }): Promise<void> {
  await from.scrollIntoViewIfNeeded();
  const box = await from.boundingBox();
  if (!box) throw new Error("drag source has no bounding box — is it visible?");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // clear the threshold first so the session's onStart fires before any
  // hit-testing move is read as a real drag
  await page.mouse.move(startX + 8, startY, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

/** The point Manhattan-nearest a locator's left edge (drop "before" it) or
 * right edge (drop "after"/"past" it) — mirrors the app's own midpoint hit-
 * tests (stripIndex in src/lib/tabDrag.ts, the after-half check in
 * BoardSurface's startCardDrag). */
export async function edgePoint(locator: Locator, side: "left" | "right"): Promise<{ x: number; y: number }> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("target has no bounding box — is it visible?");
  const y = box.y + box.height / 2;
  return side === "left" ? { x: box.x + 2, y } : { x: box.x + box.width - 2, y };
}

/** A locator's own center point, in viewport coordinates. Scrolls it into
 * view first — the sidebar's Main section can sit below the fold. */
export async function centerOf(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("target has no bounding box — is it visible?");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
