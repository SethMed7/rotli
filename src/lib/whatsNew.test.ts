import { describe, expect, test } from "bun:test";

import {
  CHANGELOG_URL,
  compareVersions,
  highlightsFor,
  latestHighlights,
  parseWhatsNew,
  platformNote,
  WHATS_NEW,
  whatsNewDecision,
  whatsNewOnLaunch,
  whatsNewSource,
} from "./whatsNew";

const notes = {
  "1.6.0": [{ title: "Hand to AI", body: "A prompt from your note." }],
  "1.5.0": [{ title: "Blossom", body: "A seventh theme.", platform: "mac" as const }],
};

describe("What's new — when it shows", () => {
  test("versions compare by number, not by text", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.6.0", "1.6.0")).toBe(0);
    expect(compareVersions("1.5.0", "1.6.0")).toBeLessThan(0);
  });

  test("once after an update, then never again for that version", () => {
    const base = { current: "1.6.0", onboarded: true, onboardingVersion: "1.2.0", notes };
    expect(whatsNewDecision({ ...base, lastSeen: "1.5.0" })).toEqual({ version: "1.6.0", record: true });
    expect(whatsNewDecision({ ...base, lastSeen: "1.6.0" })).toEqual({ version: null, record: false });
  });

  test("never over setup: mid re-onboarding the launch card stays shut (setup's end shows it)", () => {
    const base = { current: "1.6.0", onboarded: false, onboardingVersion: "1.2.0", notes };
    expect(whatsNewDecision({ ...base, lastSeen: "1.5.0" }).version).toBeNull();
    expect(whatsNewDecision({ ...base, lastSeen: "" }).version).toBeNull();
  });

  test("a fresh install records the version quietly; it never opens on first run", () => {
    expect(
      whatsNewDecision({
        current: "1.6.0",
        lastSeen: "",
        onboarded: true,
        onboardingVersion: "1.6.0",
        notes,
      }),
    ).toEqual({ version: null, record: true });
    expect(
      whatsNewDecision({ current: "1.6.0", lastSeen: "", onboarded: false, onboardingVersion: "", notes }),
    ).toEqual({ version: null, record: true });
  });

  test("What's new never follows onboarding: set up on this version, it's recorded, not shown", () => {
    // a re-run of setup on 1.6.0, with an older version last seen
    expect(
      whatsNewDecision({
        current: "1.6.0",
        lastSeen: "1.5.0",
        onboarded: true,
        onboardingVersion: "1.6.0",
        notes,
      }),
    ).toEqual({ version: null, record: true });
  });

  test("someone set up on an older build sees it on their first updated launch", () => {
    expect(
      whatsNewDecision({
        current: "1.6.0",
        lastSeen: "",
        onboarded: true,
        onboardingVersion: "1.5.0",
        notes,
      }),
    ).toEqual({ version: "1.6.0", record: true });
  });

  test("a hotfix after a highlighted release still shows that release's card", () => {
    const base = { onboarded: true, onboardingVersion: "1.2.0", notes };
    expect(whatsNewDecision({ ...base, current: "1.6.1", lastSeen: "1.5.0" })).toEqual({
      version: "1.6.0",
      record: true,
    });
    // already seen at 1.6.0: the hotfix shows nothing new
    expect(whatsNewDecision({ ...base, current: "1.6.1", lastSeen: "1.6.0" }).version).toBeNull();
  });

  test("settings that never kept a version record it quietly (no guessing)", () => {
    expect(
      whatsNewDecision({ current: "1.6.0", lastSeen: "", onboarded: true, onboardingVersion: "", notes }),
    ).toEqual({ version: null, record: true });
  });

  test("a version without highlights never opens, but is still recorded", () => {
    expect(
      whatsNewDecision({
        current: "1.6.1",
        lastSeen: "1.6.0",
        onboarded: true,
        onboardingVersion: "1.2.0",
        notes,
      }),
    ).toEqual({ version: null, record: true });
  });

  test("the highlights for a version, the newest ones, and the platform words", () => {
    expect(highlightsFor(notes, "1.6.0")?.[0]?.title).toBe("Hand to AI");
    expect(highlightsFor(notes, "1.7.0")).toBeNull();
    expect(latestHighlights(notes)?.version).toBe("1.6.0");
    expect(platformNote("mac")).toMatch(/^Mac\b.* only$/);
    expect(platformNote("web")).toMatch(/\bWeb only$/);
    expect(platformNote(undefined)).toBeNull();
  });
});

describe("the bundled highlights", () => {
  // up to twelve (the owner, 2026-09-28: the 1.6.0 card covers the whole
  // Round Three batch); the card's list scrolls, never the card
  test("every release lists three to twelve well-formed changes", () => {
    const releases = Object.entries(WHATS_NEW);
    expect(releases.length).toBeGreaterThan(0);
    for (const [version, items] of releases) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(items.length).toBeGreaterThanOrEqual(3);
      expect(items.length).toBeLessThanOrEqual(12);
      expect(new Set(items.map((item) => item.title)).size).toBe(items.length);
    }
  });

  test("a malformed entry is dropped, never shown half-built", () => {
    expect(
      parseWhatsNew({
        "2.0.0": [
          { title: "Kept", body: "ok", platform: "web" },
          { title: "Bad platform", body: "x", platform: "linux" },
          { title: 3 },
        ],
        "2.1.0": "not a list",
      }),
    ).toEqual({ "2.0.0": [{ title: "Kept", body: "ok", platform: "web" }] });
  });
});

describe("What's new under a host (host-seams.md)", () => {
  const hostNotes = { "2.0.0": [{ title: "Synthetic", body: "A host's change." }] };
  const ui = (lastSeenVersion: string, onboardingVersion: string) => ({
    lastSeenVersion,
    onboarded: true,
    onboardingVersion,
  });

  test("standalone keeps Rotli's highlights, at Rotli's version", () => {
    expect(whatsNewSource("1.9.7", null)).toEqual({
      notes: WHATS_NEW,
      current: "1.9.7",
      changelogUrl: CHANGELOG_URL,
    });
  });

  test("a host that brings no What's new shows none, so Rotli's card never pops over its Home", () => {
    // every exit reads this source: the launch card, setup's end, the palette
    // and the changelog action (whatsNewDialog.tsx, firstRun.ts, appLinkActions.ts)
    expect(whatsNewSource("1.9.7", {})).toBeNull();
    expect(whatsNewSource("1.9.7", { words: { productName: "Example Host", version: "2.0.0" } })).toBeNull();
    // what used to decide it: Rotli's notes, read against saved versions that
    // a host's first run leaves behind, showed Rotli's newest release
    expect(
      whatsNewDecision({
        current: "1.9.7",
        lastSeen: "1.9.6",
        onboarded: true,
        onboardingVersion: "1.9.6",
        notes: WHATS_NEW,
      }).version,
    ).toBe("1.9.7");
  });

  test("a host's own highlights at its own version: quiet on its first launch, shown after its update", () => {
    const host = { words: { version: "2.0.0" }, whatsNew: { notes: hostNotes } };
    const source = whatsNewSource("1.9.7", host)!;
    expect(source).toEqual({ notes: hostNotes, current: "2.0.0", changelogUrl: null });
    // Rotli's onboardingVersion counts Rotli's versions; it never decides a host's card
    expect(whatsNewOnLaunch(source, ui("", "1.9.6"), true)).toEqual({ version: null, record: true });
    expect(whatsNewOnLaunch(source, ui("", "2.0.0"), true)).toEqual({ version: null, record: true });
    expect(whatsNewOnLaunch(source, ui("1.0.0", "1.9.6"), true)).toEqual({ version: "2.0.0", record: true });
    expect(whatsNewOnLaunch(source, ui("2.0.0", "1.9.6"), true)).toEqual({ version: null, record: false });
    expect(
      whatsNewSource("1.9.7", {
        ...host,
        whatsNew: { notes: hostNotes, changelogUrl: "https://example.com/changes" },
      })?.changelogUrl,
    ).toBe("https://example.com/changes");
    // a host's card never says "Rotli Web only": its highlights carry no platform
    const marked = { "2.0.0": [{ title: "Web", body: "A web change.", platform: "web" as const }] };
    const stripped = whatsNewSource("1.9.7", { ...host, whatsNew: { notes: marked } })?.notes["2.0.0"];
    expect(stripped).toEqual([{ title: "Web", body: "A web change." }]);
    expect(platformNote(stripped?.[0]?.platform)).toBeNull();
  });
});
