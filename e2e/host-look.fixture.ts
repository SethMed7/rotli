// A synthetic host for host-look.spec.ts and the review captures: every look
// seam on (docs/architecture/host-seams.md, "The look"). One theme family,
// Appearance's optional sections hidden, bare pane heads, a gradient backdrop
// behind the chrome, a grouped Settings nav, sentence-case sidebar labels,
// and a plain two-step first run. It is the page's entry in place of
// main.tsx, as a host build's own entry is. Nothing here names a real product.

import { createElement as h } from "react";

import type { HostBackdropProps } from "../src/host/hostLook";
import { registerHost } from "../src/host/registry";

/** A soft two-tone gradient, one pair of tones per mode. */
function GradientBackdrop({ theme }: HostBackdropProps) {
  const tones =
    theme === "dark"
      ? "radial-gradient(120% 90% at 0% 0%, #1d3b4f 0%, transparent 60%), radial-gradient(90% 80% at 100% 100%, #3a2a55 0%, transparent 65%), #111827"
      : "radial-gradient(120% 90% at 0% 0%, #b9dcf0 0%, transparent 60%), radial-gradient(90% 80% at 100% 100%, #e3d4f5 0%, transparent 65%), #eef3f8";
  return h("div", {
    "data-sample-backdrop": theme,
    style: { position: "absolute", inset: 0, background: tones },
  });
}

const Account = () => h("p", { className: "setnote" }, "Signed in as an example account.");
const glyph = () => null;

registerHost({
  words: { productName: "Example Look", aboutLabel: "About Example Look", otherPanesGroup: "Advanced" },
  themeFamily: "ocean",
  themeFamilies: ["ocean"],
  buddy: { default: "none" },
  appearance: {
    hide: ["chatWelcome", "boardBackground", "markdownSource", "buddy", "navigator", "themeCycle"],
  },
  paneHeads: "bare",
  Backdrop: GradientBackdrop,
  sidebarLabels: "sentence",
  settingsPanes: [{ id: "account", label: "Account", glyph, Pane: Account, after: "general" }],
  settingsGroups: [
    { label: "Your account", panes: ["account"] },
    { label: "This Mac", panes: ["general", "appearance", "hotkeys"] },
  ],
  firstRun: { plain: true, order: ["you", "vault"], themeChoice: false },
});

const APP_ENTRY = "/src/main.tsx";
await import(/* @vite-ignore */ APP_ENTRY);
