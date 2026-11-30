import { expect, test } from "bun:test";

import { appExtrasSnapshot, hydrateAppExtras, subscribeAppExtras } from "./appExtras";
import { useGraphStore } from "./graph";
import { usePinnedSites } from "./pinnedSites";
import { useSidebarLook } from "./sidebarLook";
import { useUpdateChannel } from "./updateChannel";

test("the extras survive a save and a load, and a damaged file loads the defaults", () => {
  useSidebarLook.getState().setLook({ icons: "color" });
  const saved = JSON.stringify(appExtrasSnapshot());
  useSidebarLook.getState().setLook({ icons: "neutral" });
  hydrateAppExtras(saved);
  expect(useSidebarLook.getState().look).toEqual({ icons: "color" });
  expect(JSON.parse(JSON.stringify(appExtrasSnapshot()))).toEqual(JSON.parse(saved));

  hydrateAppExtras("{ not json");
  expect(useSidebarLook.getState().look).toEqual({ icons: "neutral" });
});

test("a file saved before the scenery was removed loads, and the next save drops it", () => {
  hydrateAppExtras(JSON.stringify({ sidebarLook: { scenery: "both", icons: "color" } }));
  expect(useSidebarLook.getState().look).toEqual({ icons: "color" });
  expect(appExtrasSnapshot().sidebarLook).toEqual({ icons: "color" });
});

test("a change saves; opening a pin's panel doesn't", () => {
  let saves = 0;
  const stop = subscribeAppExtras(() => saves++);
  useSidebarLook.getState().setLook({ icons: "color" });
  expect(saves).toBe(1);
  usePinnedSites.getState().setOpen("pin-x");
  expect(saves).toBe(1);
  stop();
});

test("the Graph's Librarian switch is remembered, on unless switched off; the scope never saves", () => {
  hydrateAppExtras("{}");
  expect(useGraphStore.getState().librarianLinks).toBe(true);
  hydrateAppExtras(JSON.stringify({ graphLibrarianLinks: false }));
  expect(useGraphStore.getState().librarianLinks).toBe(false);
  expect(appExtrasSnapshot().graphLibrarianLinks).toBe(false);

  let saves = 0;
  const stop = subscribeAppExtras(() => saves++);
  useGraphStore.getState().setScope({ kind: "around", noteId: "n", depth: 1 });
  expect(saves).toBe(0);
  useGraphStore.getState().setLibrarianLinks(true);
  expect(saves).toBe(1);
  stop();
});

test("the yes to an update channel round-trips; none writes no key; another channel's yes survives a save", () => {
  hydrateAppExtras("{}");
  expect(useUpdateChannel.getState().consent).toBeNull();
  expect("updateChannel" in JSON.parse(JSON.stringify(appExtrasSnapshot()))).toBe(false);

  const yes = { id: "example", consentedAt: "2026-01-02T03:04:05.000Z" };
  hydrateAppExtras(JSON.stringify({ updateChannel: yes }));
  expect(useUpdateChannel.getState().consent).toEqual(yes);
  expect(JSON.parse(JSON.stringify(appExtrasSnapshot())).updateChannel).toEqual(yes);

  const foreign = { id: "another", consentedAt: "2026-01-01T00:00:00Z", extra: [1, 2] };
  hydrateAppExtras(JSON.stringify({ updateChannel: foreign }));
  expect(JSON.parse(JSON.stringify(appExtrasSnapshot())).updateChannel).toEqual(foreign);

  hydrateAppExtras(JSON.stringify({ updateChannel: "yes" }));
  expect(useUpdateChannel.getState().consent).toBeNull();
  hydrateAppExtras("{}");
});
