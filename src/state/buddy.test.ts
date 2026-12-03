// Which buddy an install shows (state/buddy.ts; docs/architecture/
// host-seams.md, "The look"), and how the choice survives the app settings
// file. The hosts and their buddies are synthetic.

import { afterEach, describe, expect, test } from "bun:test";

import type { AppHost } from "../host/registry";
import { appExtrasSnapshot, hydrateAppExtras } from "./appExtras";
import { APP_SETTINGS_KEYS } from "./appSettingsKeys";
import { activeBuddy, finishedFirstRunBefore, hydrateBuddy, resolveBuddy, useBuddy } from "./buddy";
import { appSettingsSnapshot, unknownAppSettingsKeys } from "./persist";

const Otter = () => null;
const noBuddyHost: AppHost = { buddy: { default: "none" } };
const otterHost: AppHost = {
  buddy: { default: "otter", extra: [{ id: "otter", name: "Otter", Character: Otter }] },
};
const KNOWN = ["quokka", "otter"] as const;
const onDisk = () => JSON.parse(appSettingsSnapshot()) as Record<string, unknown>;

afterEach(() => useBuddy.setState({ saved: undefined, finishedFirstRun: false }));

describe("resolveBuddy", () => {
  test("a saved buddy this build offers, or none, is what shows", () => {
    expect(resolveBuddy("otter", true, KNOWN, "none")).toBe("otter");
    expect(resolveBuddy("quokka", false, KNOWN, "none")).toBe("quokka");
    expect(resolveBuddy("none", true, KNOWN, "quokka")).toBe("none");
  });

  test("a saved id this build doesn't offer shows no buddy", () => {
    expect(resolveBuddy("heron", true, KNOWN, "quokka")).toBe("none");
    expect(resolveBuddy(7, false, KNOWN, "quokka")).toBe("none");
    expect(resolveBuddy(null, false, KNOWN, "quokka")).toBe("none");
  });

  test("nothing saved on an install that finished first run before: the quokka, whatever the host's default", () => {
    expect(resolveBuddy(undefined, true, KNOWN, "none")).toBe("quokka");
    expect(resolveBuddy(undefined, true, KNOWN, "otter")).toBe("quokka");
    // only if this build offers the quokka at all
    expect(resolveBuddy(undefined, true, ["otter"], "otter")).toBe("otter");
  });

  test("nothing saved on a fresh install: the host's default", () => {
    expect(resolveBuddy(undefined, false, KNOWN, "none")).toBe("none");
    expect(resolveBuddy(undefined, false, KNOWN, "otter")).toBe("otter");
    expect(resolveBuddy(undefined, false, ["quokka"], "quokka")).toBe("quokka");
  });
});

test("an install finished first run before when its app settings say so", () => {
  expect(finishedFirstRunBefore({})).toBe(false);
  expect(finishedFirstRunBefore({ v: 1, onboarded: false })).toBe(false);
  expect(finishedFirstRunBefore({ onboarded: true })).toBe(true);
  // re-onboarding sets onboarded false but keeps the version it finished at
  expect(finishedFirstRunBefore({ onboarded: false, onboardingVersion: "1.7.1" })).toBe(true);
  // a file from before `onboarded` existed reads as onboarded (persist.ts)
  expect(finishedFirstRunBefore({ theme: "dark" })).toBe(true);
});

describe("on the app settings file", () => {
  test("standalone writes no buddy key until one is chosen, and shows the quokka", () => {
    expect(APP_SETTINGS_KEYS.has("buddy")).toBe(true);
    hydrateAppExtras("{}");
    expect(activeBuddy(null)).toBe("quokka");
    expect("buddy" in onDisk()).toBe(false);
    hydrateAppExtras(JSON.stringify({ onboarded: true, onboardingVersion: "1.9.6" }));
    expect(activeBuddy(null)).toBe("quokka");
    expect("buddy" in onDisk()).toBe(false);
    expect(appExtrasSnapshot().buddy).toBeUndefined();
  });

  test("an existing install under a host keeps the quokka, and writes nothing until a pick", () => {
    hydrateBuddy({ onboarded: true, onboardingVersion: "1.9.6" }, noBuddyHost);
    expect(activeBuddy(noBuddyHost)).toBe("quokka");
    expect("buddy" in onDisk()).toBe(false);
    useBuddy.getState().choose("none");
    expect(activeBuddy(noBuddyHost)).toBe("none");
    expect(onDisk().buddy).toBe("none");
  });

  test("a fresh install under a host starts on its default, and keeps it after first run", () => {
    hydrateBuddy({}, otterHost);
    expect(activeBuddy(otterHost)).toBe("otter");
    // first run finishes, the file is written, and the app launches again
    const written: Record<string, unknown> = { ...onDisk(), onboarded: true, onboardingVersion: "1.9.6" };
    expect(written.buddy).toBe("otter");
    hydrateBuddy(written, otterHost);
    expect(activeBuddy(otterHost)).toBe("otter");

    hydrateBuddy({}, noBuddyHost);
    const again = { ...onDisk(), onboarded: true };
    hydrateBuddy(again, noBuddyHost);
    expect(activeBuddy(noBuddyHost)).toBe("none");
  });

  test("an unknown buddy shows none and goes back to the file untouched", () => {
    for (const unknown of ["heron", 7, { id: "heron" }]) {
      const raw = JSON.stringify({ v: 1, onboarded: true, buddy: unknown });
      hydrateAppExtras(raw);
      expect(activeBuddy(otterHost)).toBe("none");
      expect(onDisk().buddy).toEqual(unknown);
      // a known key, so it travels with the snapshot, never as passthrough
      expect("buddy" in unknownAppSettingsKeys(raw)).toBe(false);
    }
  });

  test("a host that withdrew the quokka shows none for a saved quokka, and leaves it in the file", () => {
    const withdrawn: AppHost = { buddy: { default: "none", quokka: false } };
    hydrateBuddy({ onboarded: true, onboardingVersion: "1.9.6", buddy: "quokka" }, withdrawn);
    expect(activeBuddy(withdrawn)).toBe("none");
    expect(onDisk().buddy).toBe("quokka");
    // and an install that finished first run with nothing saved gets the host's default, not the quokka
    hydrateBuddy({ onboarded: true, onboardingVersion: "1.9.6" }, withdrawn);
    expect(activeBuddy(withdrawn)).toBe("none");
  });

  test("a choice round-trips through the file", () => {
    hydrateAppExtras(JSON.stringify({ onboarded: true }));
    useBuddy.getState().choose("otter");
    const raw = appSettingsSnapshot();
    useBuddy.setState({ saved: undefined });
    hydrateAppExtras(raw);
    expect(activeBuddy(otterHost)).toBe("otter");
  });
});
