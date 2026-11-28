// What's new (2026-09-28): after an update, a short list of the release's top
// changes (src/assets/whats-new.json, bundled so Rotli Web needs no fetch),
// shown once. Pure: the dialog asks `whatsNewDecision` and records the version.

import bundled from "../assets/whats-new.json" with { type: "json" };
import { type AppHost, appHost } from "../host/registry";

export type Platform = "mac" | "web";

export interface Highlight {
  title: string;
  body: string;
  /** Only when the change lives on one platform; absent means both. */
  platform?: Platform;
}

export type WhatsNew = Record<string, readonly Highlight[]>;

/** Only well-formed highlights survive: a title and a body, and a platform
 * that is "mac" or "web" when present. */
export function parseWhatsNew(raw: unknown): WhatsNew {
  const out: Record<string, Highlight[]> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [version, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    out[version] = list.flatMap((item: unknown): Highlight[] => {
      if (!item || typeof item !== "object") return [];
      const { title, body, platform } = item as Record<string, unknown>;
      if (typeof title !== "string" || typeof body !== "string") return [];
      if (platform === "mac" || platform === "web") return [{ title, body, platform }];
      return platform === undefined ? [{ title, body }] : [];
    });
  }
  return out;
}

/** The highlights that ship with this build. */
export const WHATS_NEW: WhatsNew = parseWhatsNew(bundled);

/** Where "See everything new" goes: the full changelog on the site. */
export const CHANGELOG_URL = "https://rotli.co/changelog/";

export function compareVersions(a: string, b: string): number {
  const parts = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const [left, right] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function highlightsFor(notes: WhatsNew, version: string): readonly Highlight[] | null {
  const items = notes[version];
  return items && items.length > 0 ? items : null;
}

/** The newest release that has highlights (the palette command reopens it). */
export function latestHighlights(notes: WhatsNew): { version: string; items: readonly Highlight[] } | null {
  const version = Object.keys(notes)
    .filter((key) => (notes[key]?.length ?? 0) > 0)
    .sort(compareVersions)
    .at(-1);
  return version ? { version, items: notes[version]! } : null;
}

export function platformNote(platform: Platform | undefined): string | null {
  if (platform === "mac") return "Mac app only";
  if (platform === "web") return "Rotli Web only";
  return null;
}

/** The newest release with highlights after `since`, up to and including
 * `current`: an update from 1.5.0 straight to a 1.6.1 hotfix still shows
 * 1.6.0's card. */
export function unseenRelease(notes: WhatsNew, since: string, current: string): string | null {
  return (
    Object.keys(notes)
      .filter((version) => (notes[version]?.length ?? 0) > 0)
      .filter((version) => compareVersions(version, since) > 0 && compareVersions(version, current) <= 0)
      .sort(compareVersions)
      .at(-1) ?? null
  );
}

/** Show once after an update; never on a fresh install's first run. `version`
 * is the release whose card to show (null: none); `record` means "remember
 * this build as seen" — done as the card shows, so opening the changelog and
 * quitting never brings the same card back. */
export function whatsNewDecision(input: {
  current: string;
  lastSeen: string;
  onboarded: boolean;
  onboardingVersion: string;
  notes: WhatsNew;
}): { version: string | null; record: boolean } {
  // never over setup: a re-onboarding ends at the card itself
  // (services/firstRun.ts), and a first run has nothing "new"
  if (!input.onboarded) return { version: null, record: input.lastSeen !== input.current };
  // What's new is for an update; onboarding is a first run. Set up on this
  // very version (just now, or a re-run of setup), there is nothing "new" to
  // show — the two never land together (the owner, 2026-09-30)
  if (input.onboarded && input.onboardingVersion === input.current) {
    return { version: null, record: input.lastSeen !== input.current };
  }
  if (input.lastSeen) {
    return {
      version: unseenRelease(input.notes, input.lastSeen, input.current),
      record: input.lastSeen !== input.current,
    };
  }
  // never recorded: an update only for someone set up on an older build; a
  // first run, or settings that never kept a version, record it quietly
  const upgraded =
    input.onboarded &&
    !!input.onboardingVersion &&
    compareVersions(input.onboardingVersion, input.current) < 0;
  return {
    version: upgraded ? unseenRelease(input.notes, input.onboardingVersion, input.current) : null,
    record: true,
  };
}

/** What's new in this build: its highlights, the version they are read
 * against, and where the full changelog is. */
export interface WhatsNewSource {
  notes: WhatsNew;
  current: string;
  changelogUrl: string | null;
}

/** Rotli's own highlights at Rotli's version; under a host, the host's own
 * (`AppHost.whatsNew`, at its `words.version`), or null: Rotli's releases
 * aren't the host's, so a host that brings none shows none
 * (docs/architecture/host-seams.md, "What's new"). */
export function whatsNewSource(
  rotliVersion: string,
  host: AppHost | null = appHost(),
): WhatsNewSource | null {
  if (!host) return { notes: WHATS_NEW, current: rotliVersion, changelogUrl: CHANGELOG_URL };
  const version = host.words?.version;
  if (!host.whatsNew || !version) return null;
  // a host's card never says "Rotli Web only" (platformNote): no platform
  const notes = Object.fromEntries(
    Object.entries(parseWhatsNew(host.whatsNew.notes)).map(([at, items]) => [
      at,
      items.map(({ title, body }) => ({ title, body })),
    ]),
  );
  return {
    notes,
    current: version,
    changelogUrl: host.whatsNew.changelogUrl ?? null,
  };
}

/** The launch check under `source`. A host's `onboardingVersion` counts
 * Rotli's versions, not the host's, so under a host only the last version
 * seen decides: a first launch records quietly, a later update shows. */
export function whatsNewOnLaunch(
  source: WhatsNewSource,
  ui: { lastSeenVersion: string; onboarded: boolean; onboardingVersion: string },
  hosted: boolean,
): { version: string | null; record: boolean } {
  return whatsNewDecision({
    current: source.current,
    lastSeen: ui.lastSeenVersion,
    onboarded: ui.onboarded,
    onboardingVersion: hosted ? "" : ui.onboardingVersion,
    notes: source.notes,
  });
}
