// A host's look: what in-app chrome it keeps of Rotli's and what it draws
// itself. The theme families it offers, Appearance's sections it leaves out,
// the pane heads, a backdrop behind the chrome, Settings' nav in groups and
// the sidebar's eyebrow labels. Part of `AppHost` (registry.ts); each seam is
// optional, and absent is standalone Rotli exactly. The reads are in look.ts.
// docs/architecture/host-seams.md, "The look"

import type { ComponentType } from "react";

import { THEME_FAMILIES, type ThemeFamily } from "../state/themeChoices";

/** The Settings › Appearance sections a host can hide. */
export const APPEARANCE_SECTIONS = [
  "chatWelcome",
  "boardBackground",
  "markdownSource",
  "buddy",
  "navigator",
  "themeCycle",
] as const;
export type AppearanceSection = (typeof APPEARANCE_SECTIONS)[number];

/** What Rotli hands a host's backdrop. */
export interface HostBackdropProps {
  /** The mode the window shows now (System resolved). */
  theme: "light" | "dark";
  /** The Mac asks for reduced motion: draw it still. */
  reducedMotion: boolean;
}

/** One group of Settings' nav, under its label. */
export interface HostSettingsGroup {
  /** Sentence case: "Your account", not "YOUR ACCOUNT". */
  label: string;
  /** Pane ids, built-in or the host's, in the order the group lists them. A
   * pane this build doesn't show is skipped. */
  panes: readonly string[];
}

export interface HostLook {
  /** The heading of each built-in pane: Rotli's quokka and object ("rotli",
   * the default), or the scenery alone, as a host's own panes show ("plain").
   * "bare" is a plain headline on the sheet, with no scenery or decoration
   * anywhere on the pane: no banner art, nothing in the margins, no horizon
   * along the bottom, on Rotli's panes and the host's alike. */
  paneHeads?: "rotli" | "plain" | "bare";
  /** The theme families this build offers, by Rotli's family ids; absent,
   * every one. It holds `themeFamily` when both are given. The titlebar sun
   * and Appearance walk only these, and a saved family outside them reads as
   * the host's `themeFamily`. With one family left, Appearance hides the
   * Theme family grid, the Primary color row and the Theme button's cycle,
   * and the sun switches that family's light and dark. */
  themeFamilies?: readonly ThemeFamily[];
  /** Settings › Appearance's sections this build leaves out: not drawn, and
   * their saved values stay as they are and keep applying. */
  appearance?: { hide?: readonly AppearanceSection[] };
  /** Drawn once behind the app's chrome, fixed to the full window: under the
   * sidebar and the titlebar, which turn see-through to show it (the sidebar
   * keeps a tint, `--host-sidebar-tint`, which the host's stylesheet may
   * set). The content (notes, chat, boards, Settings' body) stays a solid
   * sheet with a rounded top corner and one hairline edge, so text never
   * sits on it. Decoration only: hidden from assistive tech, and replaced by
   * solid tones under Reduce transparency. */
  Backdrop?: ComponentType<HostBackdropProps>;
  /** Settings' nav in groups, under each group's label, in this order. The
   * panes no group names follow in a last group, "Advanced" unless
   * `words.otherPanesGroup` says otherwise. Absent: one list, as standalone. */
  settingsGroups?: readonly HostSettingsGroup[];
  /** The sidebar's eyebrow labels (System, Main, the overview cards' heads):
   * Rotli's small capitals ("caps", the default) or sentence case. */
  sidebarLabels?: "caps" | "sentence";
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** Throws when a host's look can't be followed. */
export function validateHostLook(
  host: HostLook & { themeFamily?: ThemeFamily; words?: { otherPanesGroup?: string } },
): void {
  const known = THEME_FAMILIES as readonly string[];
  const families = host.themeFamilies;
  if (families !== undefined) {
    if (!Array.isArray(families) || !families.length)
      throw new Error("A host's theme families are a list of at least one family");
    if (families.some((family) => !known.includes(family)))
      throw new Error(`A host's theme families are among ${THEME_FAMILIES.join(", ")}`);
    if (new Set(families).size !== families.length) throw new Error("A host's theme families are named once");
    if (host.themeFamily !== undefined && !families.includes(host.themeFamily))
      throw new Error(`A host's theme family is one it offers: ${host.themeFamily}`);
  }
  const hide = host.appearance?.hide;
  if (hide !== undefined) {
    const sections = APPEARANCE_SECTIONS as readonly string[];
    if (!Array.isArray(hide) || hide.some((section) => !sections.includes(section)))
      throw new Error(`A host hides Appearance sections among ${APPEARANCE_SECTIONS.join(", ")}`);
  }
  const heads = ["rotli", "plain", "bare"];
  if (host.paneHeads !== undefined && !heads.includes(host.paneHeads))
    throw new Error(`A host's pane heads are one of ${heads.join(", ")}`);
  if (host.Backdrop !== undefined && typeof host.Backdrop !== "function")
    throw new Error("A host's backdrop is a component");
  if (host.sidebarLabels !== undefined && host.sidebarLabels !== "caps" && host.sidebarLabels !== "sentence")
    throw new Error('A host\'s sidebar labels are "caps" or "sentence"');
  if (host.words?.otherPanesGroup !== undefined && !isText(host.words.otherPanesGroup))
    throw new Error("A host's last Settings group needs a label");
  const groups = host.settingsGroups;
  if (groups === undefined) return;
  if (!Array.isArray(groups)) throw new Error("A host's Settings groups are a list");
  for (const group of groups) {
    if (!isText(group?.label)) throw new Error("A host's Settings group needs a label");
    if (!Array.isArray(group.panes) || !group.panes.every(isText))
      throw new Error(`A host's Settings group lists pane ids: ${group.label}`);
  }
  const labels = groups.map((group) => group.label);
  if (new Set(labels).size !== labels.length) throw new Error("A host's Settings groups need unique labels");
  const panes = groups.flatMap((group) => group.panes);
  if (new Set(panes).size !== panes.length) throw new Error("A Settings pane sits in one group");
}

/** The look's lists, copied and frozen with the registered host. */
export function frozenHostLook(host: HostLook): Partial<HostLook> {
  return {
    ...(host.themeFamilies === undefined ? {} : { themeFamilies: Object.freeze([...host.themeFamilies]) }),
    ...(host.appearance === undefined
      ? {}
      : { appearance: Object.freeze({ hide: Object.freeze([...(host.appearance.hide ?? [])]) }) }),
    ...(host.settingsGroups === undefined
      ? {}
      : {
          settingsGroups: Object.freeze(
            host.settingsGroups.map((group) =>
              Object.freeze({ label: group.label, panes: Object.freeze([...group.panes]) }),
            ),
          ),
        }),
  };
}
