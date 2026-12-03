// Settings › Appearance › Tabs: when a pane shows its tab strip, set apart for
// Notes and for Chat (src/lib/tabsMode.ts has the rules; state/tabsPrefs.ts
// keeps them). How a crowded strip fits stays in General › Tab bar.

import type { TabFamily, TabsMode } from "../../lib/tabsMode";
import { useTabsPrefs } from "../../state/tabsPrefs";
import { SegField } from "./seg";

const MODE_OPTIONS: [TabsMode, string][] = [
  ["always", "Always"],
  ["multiple", "With 2 or more"],
  ["never", "Never"],
];

const FAMILY_LABEL: Record<TabFamily, string> = { notes: "Notes", chat: "Chat" };

export function TabsSettings() {
  const prefs = useTabsPrefs((s) => s.prefs);
  const setMode = useTabsPrefs((s) => s.setMode);
  return (
    <>
      <h4 className="sethead">Tabs</h4>
      <p className="lead">
        Always shows the tab bar. With 2 or more hides it while a pane holds one tab. Never shows one item at
        a time: opening another replaces it, and Back, Forward and search still move between them. A pane
        follows the setting for what it is showing.
      </p>
      {(["notes", "chat"] as const).map((family) => (
        <div key={family} role="group" aria-label={`${FAMILY_LABEL[family]} tabs`}>
          <SegField
            label={FAMILY_LABEL[family]}
            value={prefs[family]}
            options={MODE_OPTIONS}
            onPick={(mode) => setMode(family, mode)}
          />
        </div>
      ))}
    </>
  );
}
