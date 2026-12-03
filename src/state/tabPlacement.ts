// Where an opened item lands in a pane (moved out of panes.ts, which sits at
// its size ceiling). Two rules meet here:
//
// • the preview tab: a plain open ACTIVATES the target's open tab if there is
//   one, and re-activating the preview tab's own target KEEPS it
//   (click-again-to-keep); otherwise the pane's one preview tab is REUSED in
//   place, so browsing never piles up tabs. `opts.newTab` (⌘T / ⌘-click)
//   always adds a permanent tab. `previewable: false` (chat/activity) keeps the
//   append-permanent path.
// • Settings › Appearance › Tabs (lib/tabsMode.ts): under Never, every fresh
//   tab REPLACES the pane's tab of its family instead of adding one. A tab
//   that would lose work if it went (a chat still answering, an unsent chat
//   draft, an item still being created) is kept and the new one is added.
//
// A replaced tab leaves exactly as a closed one does: `onTabReplaced`
// listeners (documents/draftComposition.ts) hear it after the store settles,
// so a blank note or an untouched new document is discarded the same way ⌘W
// would.

import { replaceSlot, tabFamily } from "../lib/tabsMode";
import type { LeafNode, PreviewableTab, Tab } from "../types";
import { useChatDrafts } from "./chatDrafts";
import { useChatRuns } from "./chatRuns";
import { useTabsPrefs } from "./tabsPrefs";

/** True for a tab a browse opened in the pane's preview slot. */
export function isPreviewTab(tab: Tab): tab is PreviewableTab {
  return "preview" in tab && tab.preview === true;
}

const replacedListeners = new Set<(tab: Tab) => void>();

/** Hear every tab a Never-mode open replaced. Returns the unsubscribe. */
export function onTabReplaced(listener: (tab: Tab) => void): () => void {
  replacedListeners.add(listener);
  return () => replacedListeners.delete(listener);
}

/** Work a replacement would throw away. */
function holdsWork(tab: Tab): boolean {
  if (tab.surfaceKind === "newItem") return !!tab.pendingLabel;
  if (tab.surfaceKind !== "chat") return false;
  const draft = useChatDrafts.getState().drafts[tab.id];
  if (draft && (draft.message.trim() || draft.images.length > 0 || draft.question)) return true;
  const runs = useChatRuns.getState().runs;
  return Object.entries(runs).some(
    ([key, state]) =>
      state === "running" &&
      (key === `unsaved:${tab.id}` || (!!tab.chatSlug && key.endsWith(`:${tab.chatSlug}`))),
  );
}

/** Put a fresh tab in the pane and make it active: added beside the others,
 * or, under Never, in place of the pane's tab of the same family. */
export function placeFresh(l: LeafNode, tab: Tab): LeafNode {
  const slot = replaceSlot(useTabsPrefs.getState().prefs, l, tabFamily(tab), holdsWork);
  if (!slot) return { ...l, tabs: [...l.tabs, tab], activeTabId: tab.id };
  queueMicrotask(() => replacedListeners.forEach((listener) => listener(slot)));
  return { ...l, tabs: l.tabs.map((t) => (t.id === slot.id ? tab : t)), activeTabId: tab.id };
}

/** The standard editor open (see the head of this file). */
export function placeTab(
  l: LeafNode,
  opts: { newTab?: boolean } | undefined,
  matches: (t: Tab) => boolean,
  make: () => Tab,
  previewable = false,
): LeafNode {
  if (!opts?.newTab) {
    const existing = l.tabs.find(matches);
    if (existing) {
      // clicking the item ALREADY showing in the preview tab = keep it
      if (isPreviewTab(existing) && l.activeTabId === existing.id) {
        return {
          ...l,
          tabs: l.tabs.map((t) => (t.id === existing.id ? { ...t, preview: false } : t)),
          activeTabId: existing.id,
        };
      }
      return { ...l, activeTabId: existing.id };
    }
    // FILL the pristine startup placeholder rather than leaving a ghost tab
    // beside the note: the real (fs) app boots with one note tab whose target
    // is "" (initialNoteId), and the startup effect opens the freshest note
    // into it. Only that uninitialized placeholder has an empty noteId, so this
    // never swallows a real note.
    const active = l.tabs.find((t) => t.id === l.activeTabId);
    if (active && active.surfaceKind === "note" && active.noteId === "") {
      const filled = previewable ? { ...make(), preview: true } : make();
      return { ...l, tabs: l.tabs.map((t) => (t.id === active.id ? filled : t)), activeTabId: filled.id };
    }
    // browsing reuses the pane's preview slot in place — unless Never already
    // keeps one tab of this family, which makes a preview slot moot
    const fresh = make();
    if (previewable && useTabsPrefs.getState().prefs[tabFamily(fresh)] !== "never") {
      const slot = l.tabs.find(isPreviewTab);
      const preview = { ...fresh, preview: true };
      if (slot) {
        return { ...l, tabs: l.tabs.map((t) => (t.id === slot.id ? preview : t)), activeTabId: preview.id };
      }
      return { ...l, tabs: [...l.tabs, preview], activeTabId: preview.id };
    }
    return placeFresh(l, fresh);
  }
  return placeFresh(l, make());
}
