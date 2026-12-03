// When a pane shows its tab strip (Settings › Appearance › Tabs). Notes and
// Chat each take one of three modes:
//
//   always    the strip shows, as it always has (the default)
//   multiple  the strip shows only while the pane holds two or more tabs
//   never     no strip; opening another item replaces the one in view, and
//             Back/Forward, ⌘K and the sidebar move between items
//
// A pane can hold notes and chats side by side, so the ACTIVE tab's kind picks
// the rule for its pane. Pure: the modes, their parser, and the two decisions
// the pane tree asks (show the strip? which tab does an open replace?).

import type { LeafNode, Tab } from "../types";

export const TABS_MODES = ["always", "multiple", "never"] as const;
export type TabsMode = (typeof TABS_MODES)[number];

/** Chat tabs are Chat; every other surface (notes, boards, files, the
 * browser, the New chooser) is Notes. */
export type TabFamily = "notes" | "chat";

export interface TabsPrefs {
  notes: TabsMode;
  chat: TabsMode;
}

/** Today's behaviour: every pane shows its strip. */
export const DEFAULT_TABS: TabsPrefs = { notes: "always", chat: "always" };

export const isTabsMode = (value: unknown): value is TabsMode =>
  (TABS_MODES as readonly unknown[]).includes(value);

/** The saved choice read tolerantly: each family falls back on its own. */
export function parseTabsPrefs(value: unknown, fallback: TabsPrefs = DEFAULT_TABS): TabsPrefs {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    notes: isTabsMode(raw.notes) ? raw.notes : fallback.notes,
    chat: isTabsMode(raw.chat) ? raw.chat : fallback.chat,
  };
}

/** A host's starting modes (`registerHost({ tabs })`): only notes and chat,
 * each a known mode. Throws at registration otherwise. */
export function validateHostTabs(value: Partial<TabsPrefs> | undefined): void {
  const ok = (entry: [string, unknown]) =>
    (entry[0] === "notes" || entry[0] === "chat") && isTabsMode(entry[1]);
  if (value !== undefined && !Object.entries(value).every(ok))
    throw new Error("A host's tabs are always, multiple or never, for notes and for chat");
}

/** The modes a fresh start uses: the host's where it set one, else Always. */
export function startingTabs(host: Partial<TabsPrefs> | undefined): TabsPrefs {
  return { ...DEFAULT_TABS, ...host };
}

export function tabFamily(tab: Pick<Tab, "surfaceKind"> | null | undefined): TabFamily {
  return tab?.surfaceKind === "chat" ? "chat" : "notes";
}

function activeOf(leaf: Pick<LeafNode, "tabs" | "activeTabId">): Tab | null {
  return leaf.tabs.find((t) => t.id === leaf.activeTabId) ?? leaf.tabs[0] ?? null;
}

/** The mode that rules a pane: its active tab's family (an empty pane is Notes). */
export function paneMode(prefs: TabsPrefs, leaf: Pick<LeafNode, "tabs" | "activeTabId">): TabsMode {
  return prefs[tabFamily(activeOf(leaf))];
}

/** Whether a pane shows its tab strip. */
export function stripShown(prefs: TabsPrefs, leaf: Pick<LeafNode, "tabs" | "activeTabId">): boolean {
  const mode = paneMode(prefs, leaf);
  if (mode === "always") return true;
  if (mode === "multiple") return leaf.tabs.length >= 2;
  return false;
}

/** The tab an open of `family` replaces in this pane under Never, or null to
 * add a tab as usual. The active tab wins when it is of that family; else the
 * pane's other tab of that family. A tab `keep` vetoes (a chat still
 * answering, an unsent draft, an item still being created) is never replaced. */
export function replaceSlot(
  prefs: TabsPrefs,
  leaf: Pick<LeafNode, "tabs" | "activeTabId">,
  family: TabFamily,
  keep: (tab: Tab) => boolean = () => false,
): Tab | null {
  if (prefs[family] !== "never") return null;
  const candidates = leaf.tabs.filter((t) => tabFamily(t) === family && !keep(t));
  return candidates.find((t) => t.id === leaf.activeTabId) ?? candidates[0] ?? null;
}
