import { expect, test } from "bun:test";

import { THEME_FAMILIES, type ThemeFamily } from "../state/themeChoices";
import { APPEARANCE_SECTIONS } from "./hostLook";
import {
  DEFAULT_OTHER_PANES_GROUP,
  appearanceShows,
  barePaneHeads,
  hostBackdrop,
  offeredThemeFamilies,
  offeredThemeFamily,
  otherPanesGroup,
  settingsGroups,
  sidebarLabels,
  singleThemeFamily,
} from "./look";
import { type AppHost, createHostRegistry, hostThemeFamily, plainPaneHeads } from "./registry";

// The look seams (docs/architecture/host-seams.md, "The look"): the families a
// host offers, Appearance's hidden sections, bare pane heads, a backdrop, the
// Settings nav's groups and the sidebar's labels. Every host here is
// synthetic.

const registered = (host: AppHost) => {
  const registry = createHostRegistry();
  registry.register(host);
  return registry.read();
};
const refuses = (host: AppHost) => () => createHostRegistry().register(host);

test("standalone Rotli keeps every family, every section, its heads, no backdrop, one nav list and caps", () => {
  expect(offeredThemeFamilies(null)).toEqual(THEME_FAMILIES);
  expect(singleThemeFamily(null)).toBe(false);
  for (const section of APPEARANCE_SECTIONS) expect(appearanceShows(section, null)).toBe(true);
  expect(barePaneHeads(null)).toBe(false);
  expect(plainPaneHeads(null)).toBe(false);
  expect(hostBackdrop(null)).toBeNull();
  expect(settingsGroups(null)).toBeNull();
  expect(otherPanesGroup(null)).toBe(DEFAULT_OTHER_PANES_GROUP);
  expect(sidebarLabels(null)).toBe("caps");
  // a saved family reads as itself, and an unknown one as Rotli's own
  expect(offeredThemeFamily("ocean", null)).toBe("ocean");
  expect(offeredThemeFamily("nope", null)).toBe("warm");
});

test("a host's families narrow what's offered, in Rotli's order, and a saved outsider reads as its own", () => {
  const host = registered({ themeFamilies: ["iris", "ocean"], themeFamily: "iris" });
  expect(offeredThemeFamilies(host)).toEqual(["ocean", "iris"]);
  expect(singleThemeFamily(host)).toBe(false);
  expect(offeredThemeFamily("ocean", host)).toBe("ocean");
  expect(offeredThemeFamily("warm", host)).toBe("iris");
  // the cycle stays while two families are left
  expect(appearanceShows("themeCycle", host)).toBe(true);
});

test("one family: the starting family is it, and the Theme button's cycle goes with the picker", () => {
  const host = registered({ themeFamilies: ["grove"] });
  expect(hostThemeFamily(host)).toBe("grove");
  expect(singleThemeFamily(host)).toBe(true);
  expect(appearanceShows("themeCycle", host)).toBe(false);
  expect(appearanceShows("buddy", host)).toBe(true);
  expect(offeredThemeFamily("midnight", host)).toBe("grove");
});

test("a host's families are refused unless they are Rotli's, named once, and hold its starting family", () => {
  expect(refuses({ themeFamilies: [] })).toThrow("at least one family");
  expect(refuses({ themeFamilies: ["neon" as ThemeFamily] })).toThrow("among");
  expect(refuses({ themeFamilies: ["ocean", "ocean"] })).toThrow("named once");
  expect(refuses({ themeFamilies: ["ocean"], themeFamily: "grove" })).toThrow("one it offers");
});

test("hidden Appearance sections are hidden, the rest stay, and an unknown section is refused", () => {
  const host = registered({ appearance: { hide: ["chatWelcome", "markdownSource", "navigator"] } });
  expect(appearanceShows("chatWelcome", host)).toBe(false);
  expect(appearanceShows("markdownSource", host)).toBe(false);
  expect(appearanceShows("navigator", host)).toBe(false);
  expect(appearanceShows("boardBackground", host)).toBe(true);
  expect(appearanceShows("buddy", host)).toBe(true);
  expect(host?.appearance?.hide).toEqual(["chatWelcome", "markdownSource", "navigator"]);
  expect(Object.isFrozen(host?.appearance?.hide)).toBe(true);
  expect(refuses({ appearance: { hide: ["sidebar" as never] } })).toThrow("Appearance sections");
});

test('"bare" pane heads drop the quokka and the scenery; "plain" keeps the scenery', () => {
  const bare = registered({ paneHeads: "bare" });
  expect(barePaneHeads(bare)).toBe(true);
  expect(plainPaneHeads(bare)).toBe(true);
  const plain = registered({ paneHeads: "plain" });
  expect(barePaneHeads(plain)).toBe(false);
  expect(plainPaneHeads(plain)).toBe(true);
  expect(refuses({ paneHeads: "flat" as never })).toThrow("pane heads are one of");
});

test("a backdrop is a component, and the host's", () => {
  const Backdrop = () => null;
  expect(hostBackdrop(registered({ Backdrop }))).toBe(Backdrop);
  expect(refuses({ Backdrop: "gradient" as never })).toThrow("backdrop is a component");
});

test("Settings groups keep their order and are frozen; the last group's label is the host's or Advanced", () => {
  const host = registered({
    settingsGroups: [
      { label: "Your account", panes: ["account", "general"] },
      { label: "Look", panes: ["appearance"] },
    ],
    words: { otherPanesGroup: "More" },
  });
  expect(settingsGroups(host)?.map((group) => group.label)).toEqual(["Your account", "Look"]);
  expect(Object.isFrozen(settingsGroups(host))).toBe(true);
  expect(Object.isFrozen(settingsGroups(host)?.[0]?.panes)).toBe(true);
  expect(otherPanesGroup(host)).toBe("More");
  expect(otherPanesGroup(registered({ settingsGroups: [] }))).toBe("Advanced");
});

test("Settings groups that can't be drawn are refused", () => {
  expect(refuses({ settingsGroups: [{ label: " ", panes: ["general"] }] })).toThrow("needs a label");
  expect(refuses({ settingsGroups: [{ label: "A", panes: [""] }] })).toThrow("lists pane ids");
  expect(
    refuses({
      settingsGroups: [
        { label: "A", panes: ["general"] },
        { label: "A", panes: ["about"] },
      ],
    }),
  ).toThrow("unique labels");
  expect(
    refuses({
      settingsGroups: [
        { label: "A", panes: ["general"] },
        { label: "B", panes: ["general"] },
      ],
    }),
  ).toThrow("one group");
  expect(refuses({ words: { otherPanesGroup: "" } })).toThrow("last Settings group needs a label");
});

test("sidebar labels are caps or sentence", () => {
  expect(sidebarLabels(registered({ sidebarLabels: "sentence" }))).toBe("sentence");
  expect(sidebarLabels(registered({ sidebarLabels: "caps" }))).toBe("caps");
  expect(sidebarLabels(registered({}))).toBe("caps");
  expect(refuses({ sidebarLabels: "upper" as never })).toThrow('"caps" or "sentence"');
});
