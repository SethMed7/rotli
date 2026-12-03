import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Tab } from "../types";
import { useChatDrafts } from "./chatDrafts";
import { useChatRuns } from "./chatRuns";
import { findLeaf, isPreviewTab, leaves, usePanesStore } from "./panes";
import { onTabReplaced } from "./tabPlacement";
import { useTabsPrefs } from "./tabsPrefs";

const pane = () => findLeaf(usePanesStore.getState().root, "p1");
const ids = (tabs: Tab[] | undefined) =>
  (tabs ?? []).map((t) =>
    t.surfaceKind === "note" ? t.noteId : t.surfaceKind === "chat" ? `chat:${t.chatSlug}` : t.surfaceKind,
  );

beforeEach(() => {
  usePanesStore.setState({
    root: {
      kind: "leaf",
      id: "p1",
      tabs: [{ id: "A", surfaceKind: "note", noteId: "n-A" }],
      activeTabId: "A",
    },
    focusedPaneId: "p1",
    closedTabs: [],
  });
  useChatDrafts.setState({ drafts: {} });
  useChatRuns.setState({ runs: {} });
});
afterEach(() => useTabsPrefs.setState({ prefs: { notes: "always", chat: "always" } }));

describe("Always (the default) keeps today's behaviour", () => {
  test("a browse uses the preview slot, ⌘-click adds a tab", () => {
    usePanesStore.getState().openNote("n-B");
    usePanesStore.getState().openNote("n-C", { newTab: true });
    expect(ids(pane()?.tabs)).toEqual(["n-A", "n-B", "n-C"]);
    expect(pane()?.tabs.filter(isPreviewTab)).toHaveLength(1);
  });
});

describe("Never for Notes", () => {
  beforeEach(() => useTabsPrefs.setState({ prefs: { notes: "never", chat: "always" } }));

  test("every open replaces the item in view — plain, ⌘-click, board, file", () => {
    const panes = usePanesStore.getState();
    panes.openNote("n-B");
    expect(ids(pane()?.tabs)).toEqual(["n-B"]);
    panes.openNote("n-C", { newTab: true });
    expect(ids(pane()?.tabs)).toEqual(["n-C"]);
    panes.openCanvas("b.excalidraw");
    panes.openFile("storage/a.pdf");
    expect(pane()?.tabs).toHaveLength(1);
    expect(pane()?.tabs[0]?.surfaceKind).toBe("file");
    expect(pane()?.tabs.some(isPreviewTab)).toBe(false);
  });

  test("⌘T's New chooser, a pending item, the browser and ⌘⇧T replace too", () => {
    const panes = usePanesStore.getState();
    panes.openNewItemTab();
    expect(pane()?.tabs.map((t) => t.surfaceKind)).toEqual(["newItem"]);
    panes.openNote("n-B");
    const { tabId } = panes.openPendingItemTab("Note", { note: true });
    expect(pane()?.tabs.map((t) => t.id)).toEqual([tabId]);
    // a pending item is still being created: the next open does not replace it
    panes.openBrowser();
    expect(pane()?.tabs.map((t) => t.surfaceKind)).toEqual(["newItem", "browser"]);
    panes.resolvePendingItemTab(tabId, { surfaceKind: "note", noteId: "n-new" });
    panes.openNote("n-C");
    // the browser was in view, so the note took its place
    expect(ids(pane()?.tabs)).toEqual(["n-new", "n-C"]);
    // ⌘⇧T brings the closed item back in place of the one in view
    panes.closeTab();
    panes.reopenClosedTab();
    expect(ids(pane()?.tabs)).toEqual(["n-C"]);
  });

  test("an open of an item already in the pane activates it", () => {
    usePanesStore.setState({
      root: {
        kind: "leaf",
        id: "p1",
        tabs: [
          { id: "A", surfaceKind: "note", noteId: "n-A" },
          { id: "B", surfaceKind: "note", noteId: "n-B" },
        ],
        activeTabId: "B",
      },
    });
    usePanesStore.getState().openNote("n-A");
    expect(pane()?.activeTabId).toBe("A");
    expect(pane()?.tabs).toHaveLength(2);
  });

  test("chats are their own family: a chat beside a note is added, not replacing it", () => {
    usePanesStore.getState().openChat("c-1");
    expect(ids(pane()?.tabs)).toEqual(["n-A", "chat:c-1"]);
    usePanesStore.getState().openNote("n-B");
    expect(ids(pane()?.tabs)).toEqual(["n-B", "chat:c-1"]);
  });

  test("the replaced tab is announced like a close, after the store settles", async () => {
    const heard: Tab[] = [];
    const stop = onTabReplaced((tab) => heard.push(tab));
    usePanesStore.getState().openNote("n-B");
    expect(heard).toHaveLength(0);
    await Promise.resolve();
    stop();
    expect(heard.map((t) => t.id)).toEqual(["A"]);
  });

  test("a split still carves a pane with one item each", () => {
    // bun's window has no layout — give the column-fit guard a wide viewport
    (window as { innerWidth: number }).innerWidth = 2400;
    usePanesStore.getState().splitRight();
    usePanesStore.getState().openNote("n-B");
    expect(leaves(usePanesStore.getState().root).map((l) => ids(l.tabs))).toEqual([["n-A"], ["n-B"]]);
  });
});

describe("Never for Chat", () => {
  beforeEach(() => {
    useTabsPrefs.setState({ prefs: { notes: "always", chat: "never" } });
    usePanesStore.setState({
      root: {
        kind: "leaf",
        id: "p1",
        tabs: [{ id: "C", surfaceKind: "chat", chatSlug: "c-1" }],
        activeTabId: "C",
      },
    });
  });

  test("a saved chat and a New chat replace the chat in view", () => {
    usePanesStore.getState().openChat("c-2");
    expect(ids(pane()?.tabs)).toEqual(["chat:c-2"]);
    usePanesStore.getState().openChat(null);
    expect(ids(pane()?.tabs)).toEqual(["chat:null"]);
  });

  test("a chat with an unsent draft or a reply on its way keeps its tab", () => {
    useChatDrafts.getState().setMessage("C", "half a thought");
    usePanesStore.getState().openChat("c-2");
    expect(ids(pane()?.tabs)).toEqual(["chat:c-1", "chat:c-2"]);
    useChatDrafts.setState({ drafts: {} });
    useChatRuns.setState({ runs: { "corpus:c-2": "running" } });
    usePanesStore.getState().openChat("c-3");
    // c-2 is answering; c-1 (no work) is the one replaced
    expect(ids(pane()?.tabs)).toEqual(["chat:c-3", "chat:c-2"]);
  });

  test("notes still add tabs as usual", () => {
    usePanesStore.getState().openNote("n-B", { newTab: true });
    usePanesStore.getState().openNote("n-C", { newTab: true });
    expect(ids(pane()?.tabs)).toEqual(["chat:c-1", "n-B", "n-C"]);
  });
});
