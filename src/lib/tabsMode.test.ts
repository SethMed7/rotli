import { describe, expect, test } from "bun:test";

import type { LeafNode, Tab } from "../types";
import {
  DEFAULT_TABS,
  parseTabsPrefs,
  paneMode,
  replaceSlot,
  startingTabs,
  stripShown,
  tabFamily,
} from "./tabsMode";

const note = (id: string): Tab => ({ id, surfaceKind: "note", noteId: `n-${id}` });
const chat = (id: string): Tab => ({ id, surfaceKind: "chat", chatSlug: `c-${id}` });
const pane = (tabs: Tab[], active = tabs[0]?.id ?? ""): Pick<LeafNode, "tabs" | "activeTabId"> => ({
  tabs,
  activeTabId: active,
});

describe("parseTabsPrefs", () => {
  test("nothing saved is Always for both, as before the setting existed", () => {
    expect(parseTabsPrefs(undefined)).toEqual({ notes: "always", chat: "always" });
    expect(DEFAULT_TABS).toEqual({ notes: "always", chat: "always" });
  });
  test("each family falls back on its own, to the host's start when given", () => {
    expect(parseTabsPrefs({ notes: "never", chat: "sometimes" })).toEqual({ notes: "never", chat: "always" });
    expect(parseTabsPrefs({}, { notes: "multiple", chat: "never" })).toEqual({
      notes: "multiple",
      chat: "never",
    });
    expect(parseTabsPrefs({ chat: "always" }, { notes: "multiple", chat: "never" })).toEqual({
      notes: "multiple",
      chat: "always",
    });
    expect(parseTabsPrefs("never")).toEqual(DEFAULT_TABS);
  });
});

test("a host's start fills only the families it names", () => {
  expect(startingTabs(undefined)).toEqual(DEFAULT_TABS);
  expect(startingTabs({ chat: "never" })).toEqual({ notes: "always", chat: "never" });
});

test("chat tabs are Chat; every other surface is Notes", () => {
  expect(tabFamily(chat("a"))).toBe("chat");
  for (const kind of ["note", "canvas", "file", "activity", "newItem", "browser"] as const)
    expect(tabFamily({ surfaceKind: kind })).toBe("notes");
  expect(tabFamily(null)).toBe("notes");
});

describe("stripShown — the active tab's kind picks the rule", () => {
  const cases: Array<[string, Parameters<typeof stripShown>[0], Tab[], string, boolean]> = [
    ["Always, one tab", DEFAULT_TABS, [note("a")], "a", true],
    ["Always, empty pane", DEFAULT_TABS, [], "", true],
    ["2+, one tab", { notes: "multiple", chat: "always" }, [note("a")], "a", false],
    ["2+, two tabs", { notes: "multiple", chat: "always" }, [note("a"), note("b")], "a", true],
    ["Never, one tab", { notes: "never", chat: "always" }, [note("a")], "a", false],
    ["Never, restored two tabs", { notes: "never", chat: "always" }, [note("a"), note("b")], "b", false],
    ["Notes Never, a chat active", { notes: "never", chat: "always" }, [note("a"), chat("c")], "c", true],
    ["Chat Never, a note active", { notes: "always", chat: "never" }, [note("a"), chat("c")], "a", true],
    ["Chat Never, the chat active", { notes: "always", chat: "never" }, [note("a"), chat("c")], "c", false],
    ["Chat 2+, one chat", { notes: "always", chat: "multiple" }, [chat("c")], "c", false],
  ];
  for (const [name, prefs, tabs, active, shown] of cases)
    test(name, () => expect(stripShown(prefs, pane(tabs, active))).toBe(shown));
  test("an empty pane follows Notes", () =>
    expect(paneMode({ notes: "never", chat: "always" }, pane([]))).toBe("never"));
});

describe("replaceSlot", () => {
  const never = { notes: "never", chat: "never" } as const;
  test("not Never: nothing is replaced", () => {
    expect(replaceSlot(DEFAULT_TABS, pane([note("a")]), "notes")).toBeNull();
    expect(replaceSlot({ notes: "multiple", chat: "always" }, pane([note("a")]), "notes")).toBeNull();
  });
  test("the active tab of the family wins", () => {
    expect(replaceSlot(never, pane([note("a"), note("b")], "b"), "notes")?.id).toBe("b");
  });
  test("with the other family active, the pane's tab of this family is replaced", () => {
    expect(replaceSlot(never, pane([note("a"), chat("c")], "c"), "notes")?.id).toBe("a");
    expect(replaceSlot(never, pane([note("a")], "a"), "chat")).toBeNull();
  });
  test("a tab holding work is never replaced", () => {
    const keep = (tab: Tab) => tab.id === "c";
    expect(replaceSlot(never, pane([chat("c")], "c"), "chat", keep)).toBeNull();
    expect(replaceSlot(never, pane([chat("c"), chat("d")], "c"), "chat", keep)?.id).toBe("d");
  });
});
