import { expect, test } from "bun:test";

import { type ChannelCheck, channelStatus } from "./updateChannelCard";

test("each check result has its own line, and an idle or failed check adds none", () => {
  const line = (check: ChannelCheck) => channelStatus(check, "Channel A");
  // a failure speaks through the alert line instead
  expect([line({ kind: "idle" }), line({ kind: "error" })]).toEqual([null, null]);
  expect(line({ kind: "checking" })).toContain("Channel A");
  expect(line({ kind: "available", version: "9.8.7" })).toContain("v9.8.7");
  expect(line({ kind: "available", version: null })).not.toContain(" v");
  const lines = (["checking", "current", "back"] as const).map((kind) => line({ kind }));
  expect(new Set(lines).size).toBe(3);
});
