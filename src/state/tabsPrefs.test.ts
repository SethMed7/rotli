import { afterAll, expect, mock, test } from "bun:test";

// Settings › Appearance › Tabs is one app-settings key, `tabs`; a host may
// set the starting modes (docs/architecture/host-seams.md, "The look").
const registry = { ...(await import("../host/registry")) };
let hostTabsStart: {
  notes?: "always" | "multiple" | "never";
  chat?: "always" | "multiple" | "never";
} | null = null;
await mock.module("../host/registry", () => ({
  ...registry,
  appHost: () => (hostTabsStart ? { tabs: hostTabsStart } : null),
}));
const { appExtrasSnapshot, hydrateAppExtras } = await import("./appExtras");
const { APP_SETTINGS_KEYS } = await import("./appSettingsKeys");
const { applyTabsBroadcast, useTabsPrefs } = await import("./tabsPrefs");
afterAll(async () => {
  await mock.module("../host/registry", () => registry);
});

test("nothing saved starts on Always for both, exactly as before", () => {
  hostTabsStart = null;
  hydrateAppExtras("{}");
  expect(useTabsPrefs.getState().prefs).toEqual({ notes: "always", chat: "always" });
});

test("a pick saves under `tabs` and reads back", () => {
  hydrateAppExtras("{}");
  useTabsPrefs.getState().setMode("chat", "never");
  useTabsPrefs.getState().setMode("notes", "multiple");
  const saved = JSON.stringify(appExtrasSnapshot());
  expect(JSON.parse(saved).tabs).toEqual({ notes: "multiple", chat: "never" });
  expect(APP_SETTINGS_KEYS.has("tabs")).toBe(true);
  hydrateAppExtras("{}");
  hydrateAppExtras(saved);
  expect(useTabsPrefs.getState().prefs).toEqual({ notes: "multiple", chat: "never" });
});

test("a host's start fills what was never picked, and a saved pick still wins", () => {
  hostTabsStart = { notes: "multiple", chat: "never" };
  hydrateAppExtras("{}");
  expect(useTabsPrefs.getState().prefs).toEqual({ notes: "multiple", chat: "never" });
  hydrateAppExtras(JSON.stringify({ tabs: { chat: "always" } }));
  expect(useTabsPrefs.getState().prefs).toEqual({ notes: "multiple", chat: "always" });
  hostTabsStart = null;
});

test("the chat window takes the modes from main's broadcast, and ignores a bad one", () => {
  applyTabsBroadcast(JSON.stringify({ tabs: { notes: "always", chat: "multiple" } }));
  expect(useTabsPrefs.getState().prefs).toEqual({ notes: "always", chat: "multiple" });
  applyTabsBroadcast("not json");
  expect(useTabsPrefs.getState().prefs).toEqual({ notes: "always", chat: "multiple" });
});
