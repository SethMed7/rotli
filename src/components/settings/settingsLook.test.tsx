import { afterAll, expect, mock, test } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import type { AppHost } from "../../host/registry";

// Settings under a host's look (docs/architecture/host-seams.md, "The look"):
// one family, hidden Appearance sections, bare heads with no scenery, and the
// nav in groups. The host is synthetic; nothing here names a real product.
const registry = { ...(await import("../../host/registry")) };
const react = { ...(await import("react")) };
const identity = { ...(await import("../../lib/appIdentity")) };
const Account = () => <p className="setnote">Synthetic account body.</p>;
const LOOK: AppHost = {
  notes: false,
  words: { productName: "Synthetic App" },
  themeFamilies: ["ocean"],
  paneHeads: "bare",
  appearance: { hide: ["chatWelcome", "boardBackground", "markdownSource", "buddy", "navigator"] },
  settingsPanes: [{ id: "account", label: "Account", glyph: () => null, Pane: Account }],
  settingsGroups: [
    { label: "Your account", panes: ["account"] },
    { label: "This Mac", panes: ["general", "appearance"] },
  ],
};
let active: AppHost | null = LOOK;
let selectedPane = "appearance";
const withActive =
  <A extends unknown[], R>(fn: (...args: [...A, AppHost | null]) => R, arity: number) =>
  (...args: unknown[]) =>
    fn(...([...args.slice(0, arity), args.length > arity ? args[arity] : active] as [...A, AppHost | null]));
await mock.module("../../host/registry", () => ({
  ...registry,
  appHost: () => active,
  notesOn: withActive(registry.notesOn, 0),
  productName: withActive(registry.productName, 0),
  aboutLabel: withActive(registry.aboutLabel, 0),
  plainPaneHeads: withActive(registry.plainPaneHeads, 0),
  buddyPickerShown: withActive(registry.buddyPickerShown, 0),
  rotliLinks: withActive(registry.rotliLinks, 0),
}));
await mock.module("../../lib/appIdentity", () => ({ ...identity, OWNS_SHARED_STATE: false }));
// SSR runs no effects, so the surface starts on the pane under test
const startOn = (initial: unknown) => (initial === "general" ? selectedPane : initial);
await mock.module("react", () => ({
  ...react,
  useState: (initial: unknown) => react.useState(startOn(initial)),
}));
const { SettingsSurface } = await import("../settingsSurface");
afterAll(async () => {
  await mock.module("react", () => react);
  await mock.module("../../host/registry", () => registry);
  await mock.module("../../lib/appIdentity", () => identity);
});
const render = () =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsSurface />
    </QueryClientProvider>,
  );

test("one family: Appearance has no family grid, no primary color and no theme cycle", () => {
  const html = render();
  expect(html).toContain("Color scheme");
  expect(html).not.toContain("Theme family");
  expect(html).not.toContain("Primary color");
  expect(html).not.toContain("Theme button");
});

test("hidden Appearance sections aren't drawn, and the others are", () => {
  const html = render();
  for (const gone of ["New chat welcome", "Board background", "Markdown source", "Conversation navigator"])
    expect(html).not.toContain(gone);
  expect(html).not.toContain('aria-label="Buddy"');
  expect(html).toContain("Images in notes");
  expect(html).toContain("Sidebar");
});

test("bare heads: a plain headline and no scenery, banner art or horizon anywhere on the pane", () => {
  const html = render();
  expect(html).toContain('<h3 class="set-bare-title">Appearance</h3>');
  expect(html).toContain('data-heads="bare"');
  // no banner, banner quokka, page scenery or sky life
  expect(html).not.toMatch(/class="set-(banner|scenery|sky-life)/);
  selectedPane = "account";
  try {
    expect(render()).toContain('<h3 class="set-bare-title">Account</h3>');
  } finally {
    selectedPane = "appearance";
  }
});

test("the nav is one landmark with labelled groups, in the host's order, then Advanced", () => {
  const page = render();
  expect(page.match(/<nav /g)).toHaveLength(1);
  const html = page.slice(page.indexOf("<nav "), page.indexOf("</nav>"));
  const groups = [...html.matchAll(/role="group" aria-label="([^"]+)"/g)].map((m) => m[1]);
  expect(groups).toEqual(["Your account", "This Mac", "Advanced"]);
  const rows = [...html.matchAll(/<span class="fname">([^<]+)<\/span>/g)].map((m) => m[1]);
  expect(rows).toEqual(["Account", "General", "Appearance", "Connections", "About Rotli"]);
});

test("standalone: every Appearance section, the banner head, its scenery and one ungrouped nav", () => {
  active = null;
  try {
    const html = render();
    for (const shown of [
      "Theme family",
      "Primary color",
      "Theme button",
      "New chat welcome",
      "Board background",
      "Markdown source",
      "Conversation navigator",
    ])
      expect(html).toContain(shown);
    expect(html).toMatch(/class="set-banner-title/);
    expect(html).toMatch(/class="set-scenery/);
    expect(html).not.toContain("set-bare-title");
    expect(html).not.toContain("set-nav-group");
  } finally {
    active = LOOK;
  }
});
