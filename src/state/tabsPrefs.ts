// Settings › Appearance › Tabs (src/lib/tabsMode.ts has the rules), kept in
// the app settings on this Mac as one key, `tabs` (state/appExtras.ts). A
// host's starting modes are read at hydration, never at module load, so a
// host registered later still counts.

import { create } from "zustand";

import { appHost } from "../host/registry";
import {
  DEFAULT_TABS,
  type TabFamily,
  type TabsMode,
  type TabsPrefs,
  parseTabsPrefs,
  startingTabs,
} from "../lib/tabsMode";

export const useTabsPrefs = create<{
  prefs: TabsPrefs;
  setMode: (family: TabFamily, mode: TabsMode) => void;
}>((set) => ({
  prefs: DEFAULT_TABS,
  setMode: (family, mode) => set((s) => ({ prefs: { ...s.prefs, [family]: mode } })),
}));

/** Load the saved modes; a family with none saved takes the host's, else "always". */
export function hydrateTabsPrefs(data: Record<string, unknown>): void {
  useTabsPrefs.setState({ prefs: parseTabsPrefs(data.tabs, startingTabs(appHost()?.tabs)) });
}

/** The chat window follows main's broadcast app settings text. */
export function applyTabsBroadcast(appSettings: string): void {
  try {
    const data: unknown = JSON.parse(appSettings);
    if (data && typeof data === "object") hydrateTabsPrefs(data as Record<string, unknown>);
  } catch {
    // an unreadable payload leaves the window's modes as they were
  }
}
