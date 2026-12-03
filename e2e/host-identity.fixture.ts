// A synthetic host for host-identity.spec.ts and the review captures. It is
// the page's entry in place of main.tsx, as a host build's own entry is: its
// name, a starting theme family, no buddy to start with (the quokka and a
// buddy of its own on offer) and a mark of its own. Nothing here names a real
// product.

import { createElement as h } from "react";

import { registerHost } from "../src/host/registry";
import { syntheticFirstRun } from "./host-first-run.fixture";

// A real host's registration module imports its panes, and they import
// Rotli's components and stores before it registers; none of them may read the
// host's name as it loads, or registering would throw (check:product-name
// keeps it so). Then the app's entry, as a host's own entry imports it. By URL,
// so the e2e typecheck doesn't compile the app.
const ROTLI_MODULES = [
  "/src/components/settingsSurface.tsx",
  "/src/components/chat/chatSurface.tsx",
  "/src/components/onboarding/onboarding.tsx",
  "/src/state/main.ts",
  "/src/state/views.ts",
];
for (const module of ROTLI_MODULES) await import(/* @vite-ignore */ module);

/** A plain ring: the host's mark, nothing like a quokka. */
const ExampleMark = ({ size = 16 }: { size?: number }) =>
  h(
    "svg",
    { width: size, height: size, viewBox: "0 0 16 16", "data-host-mark": "", "aria-hidden": "true" },
    h("circle", { cx: 8, cy: 8, r: 6, fill: "none", stroke: "currentColor", strokeWidth: 2 }),
  );

/** A plain dot: the host's own buddy, drawn where Rotli draws its quokka. */
const ExampleBuddy = ({ name, size = 40 }: { name: string; size?: number }) =>
  h(
    "svg",
    { width: size, height: size, viewBox: "0 0 16 16", "data-host-buddy": name, "aria-hidden": "true" },
    h("circle", { cx: 8, cy: 8, r: 5, fill: "currentColor" }),
  );

/** `?seed`: the host's own notes for a new vault (host-seams.md, "The seed set"). */
const SEED = {
  note: "# Start here\n\nExample Host keeps every note as a plain file in the folder you chose.\n\n- [ ] Write a first note\n",
  lessons: [
    { filename: "1 · Capture.md", body: "# Capture\n\nWrite it down before it slips away.\n" },
    { filename: "2 · Find.md", body: "# Find\n\nSearch finds every note by its words.\n" },
  ],
};

/** `?whatsnew`: the host's own What's new, at its own version. */
const WHATS_NEW = {
  notes: {
    "2.0.0": [
      { title: "Synthetic tools", body: "Example Host's tools switch on in Settings." },
      { title: "A calmer start", body: "Setup asks only what it needs." },
    ],
  },
};

/** `?thanks`: the host's own thank-you card (host-seams.md, "The thank-you
 * card"). `?thanks=repo` gives only a repository, `?thanks=off` no card. */
const THANKS = {
  body: "Example Host is a synthetic app, kept as plain files.",
  repoUrl: "https://github.com/example/example-host",
  share: { text: "I’m trying Example Host.", url: "https://example.com/host" },
};

/** `?feedback=mail` or `?feedback=web`: where the host's feedback lanes go
 * (host-seams.md, "Feedback"). Absent, it has none. */
const FEEDBACK = {
  mail: "mailto:feedback@example.com?subject=Example%20Host",
  web: "https://example.com/host/feedback",
} as const;

/** `?appicons`: the host's own App icon row (host-seams.md, "The Dock
 * icon"). Plain tiles as data URIs; the pick is kept in memory and told back
 * through `subscribe`, as a host's own store would. */
const tile = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" rx="2" fill="${fill}"/></svg>`)}`;
let iconChoice = "light";
const iconListeners = new Set<() => void>();
const APP_ICONS = {
  choices: [
    { id: "light", label: "Light tile", src: tile("#eeeeee") },
    { id: "dark", label: "Dark tile", src: tile("#222222") },
  ],
  selected: () => iconChoice,
  subscribe: (onChange: () => void) => {
    iconListeners.add(onChange);
    return () => iconListeners.delete(onChange);
  },
  pick: (id: string) => {
    iconChoice = id;
    (window as unknown as { __hostIconPicks: string[] }).__hostIconPicks.push(id);
    iconListeners.forEach((listener) => listener());
  },
};
(window as unknown as { __hostIconPicks: string[] }).__hostIconPicks = [];

const params = new URLSearchParams(location.search);
const thanks = params.get("thanks");
const feedback = FEEDBACK[params.get("feedback") as keyof typeof FEEDBACK];
registerHost({
  words: {
    productName: "Example Host",
    aboutLabel: "About Example Host",
    aboutBody: "Example Host keeps your notes as plain Markdown files in a folder you choose.",
    ...(params.has("whatsnew") ? { version: "2.0.0" } : {}),
  },
  ...(params.has("seed") ? { welcome: SEED } : {}),
  ...(params.has("whatsnew") ? { whatsNew: WHATS_NEW } : {}),
  ...(thanks === null
    ? {}
    : {
        thanksCard: thanks === "off" ? false : thanks === "repo" ? { repoUrl: THANKS.repoUrl } : THANKS,
      }),
  ...(feedback ? { feedback } : {}),
  themeFamily: "ocean",
  // `?noquokka`: the host withdraws the quokka, so a saved one shows no buddy
  buddy: params.has("noquokka")
    ? { default: "none", quokka: false }
    : { default: "none", extra: [{ id: "example-dot", name: "Dot", Character: ExampleBuddy }] },
  productMark: ExampleMark,
  aboutGlyph: ExampleMark,
  // `?plain` or `?gated` adds the host's own first run (host-first-run.fixture.ts)
  ...(params.has("plain") || params.has("gated") ? { firstRun: syntheticFirstRun(params) } : {}),
  ...(params.has("appicons") ? { appIcons: APP_ICONS } : {}),
});

const APP_ENTRY = "/src/main.tsx";
await import(/* @vite-ignore */ APP_ENTRY);
