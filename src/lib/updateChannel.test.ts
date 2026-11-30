// The refusals and the feed rule are shared with Rust through
// scripts/fixtures/parity.json (parity.test.ts "updateChannel"); these are the
// webview's own parts.

import { describe, expect, test } from "bun:test";

import fixture from "../../scripts/fixtures/parity.json";
import { DEFAULT_FEED, buildUpdateChannel, chosenFeed, consentTo, parseUpdateChannel } from "./updateChannel";

const CHANNEL = fixture.entries.updateChannel.value.channel;
const offer = parseUpdateChannel(CHANNEL);
if (!offer) throw new Error("the fixture's channel parses");

describe("the offer and the yes", () => {
  test("the offer carries the words and never the endpoints", () => {
    expect(Object.keys(offer).sort()).toEqual(["body", "id", "link", "title"]);
    expect(JSON.stringify(offer)).not.toContain("latest.json");
  });

  test("a yes names the offered channel, and only a build that carries it reads it", () => {
    const yes = consentTo(offer, new Date(Date.UTC(2026, 0, 2)));
    expect(yes.id).toBe(offer.id);
    expect(Number.isNaN(Date.parse(yes.consentedAt))).toBe(false);
    expect(chosenFeed(offer, yes)).toEqual({ kind: "channel", id: offer.id });
    expect(chosenFeed(null, yes)).toEqual(DEFAULT_FEED);
  });
});

describe("a channel from the build config", () => {
  test("read as Tauri reads it: the --config overlay merged over the base config", () => {
    const base = JSON.stringify({ identifier: "com.example.base", plugins: { updater: { endpoints: [] } } });
    expect(buildUpdateChannel(undefined, base)).toBeNull();
    const withChannel = JSON.stringify({ plugins: { updateChannel: CHANNEL } });
    expect(buildUpdateChannel(withChannel, base)?.id).toBe(offer.id);
    // an overlay can change one field of the base's channel, or take it away
    const renamed = JSON.stringify({ plugins: { updateChannel: { title: "Renamed" } } });
    expect(buildUpdateChannel(renamed, withChannel)?.title).toBe("Renamed");
    expect(buildUpdateChannel(JSON.stringify({ plugins: { updateChannel: null } }), withChannel)).toBeNull();
    // an unreadable overlay leaves the base as it is
    expect(buildUpdateChannel("{ not json", withChannel)?.id).toBe(offer.id);
  });
});
