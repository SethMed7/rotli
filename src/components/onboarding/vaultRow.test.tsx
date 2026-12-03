import { afterAll, expect, mock, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

// A plain first run's folder row (host/registry.ts HostFirstRun.plain): before
// a pick it says so and the step waits; after one it says Connected, in words,
// with the folder's path from ~, and offers another. The host is synthetic.
const registry = { ...(await import("../../host/registry")) };
await mock.module("../../host/registry", () => ({ ...registry, plainFirstRun: () => true }));
const { FOLDER_ROW_WORDS: WORDS, VaultActivation } = await import("./vaultActivation");
afterAll(async () => {
  await mock.module("../../host/registry", () => registry);
});

const row = (html: string) =>
  html.slice(html.indexOf('<div class="setup-row"'), html.indexOf("</button>") + 9);
const primary = (html: string) =>
  html.match(/<button[^>]*class="setup-button primary[^"]*"[^>]*>/)?.[0] ?? "";

test("before a pick: no folder yet, Choose folder…, and the step's primary waits", () => {
  const html = renderToStaticMarkup(<VaultActivation onboarding onPicked={() => {}} />);
  expect(row(html)).toContain('data-state="waiting"');
  expect(row(html)).toContain(WORDS.waiting);
  expect(row(html)).not.toContain(WORDS.connected);
  expect(row(html)).toContain(WORDS.choose);
  expect(primary(html)).toContain("disabled");
});

test("after a pick: Connected in words, the path from ~, and Choose another… beside it", () => {
  const html = renderToStaticMarkup(
    <VaultActivation
      onboarding
      onPicked={() => {}}
      picked="Notes"
      pickedPath="/Users/example/Documents/Notes"
    />,
  );
  expect(row(html)).toContain('data-state="connected"');
  expect(row(html)).toContain(WORDS.connected);
  expect(row(html)).toContain("●");
  expect(row(html)).toContain("~/Documents/Notes");
  expect(row(html)).not.toContain("/Users/example/Documents/Notes<");
  expect(row(html)).toContain(WORDS.another);
  expect(primary(html)).not.toContain("disabled");
});

test("a pick with no path, as an older caller gives it, shows the folder's name", () => {
  const html = renderToStaticMarkup(<VaultActivation onboarding onPicked={() => {}} picked="Notes" />);
  expect(row(html)).toContain(WORDS.connected);
  expect(row(html)).toContain(">Notes</span>");
});
