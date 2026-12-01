import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { releaseGuardFailures } from "./release-guard";

const read = (rel: string) =>
  JSON.parse(readFileSync(join(import.meta.dir, "..", rel), "utf8")) as Record<string, unknown>;
const conf = read("src-tauri/tauri.conf.json");
const pins = read("scripts/fixtures/egress-allowlist.json").tauriConf as {
  updaterEndpoints: unknown;
  updateChannel?: unknown;
};
const rehearsal = read("scripts/rehearsal/tauri.rehearsal.conf.json");
const base = { overlay: undefined, conf, pins, rehearsal, platformConfigs: [] };

/** RFC 7396 merge, as the Tauri CLI merges an overlay. */
function merge(target: unknown, patch: unknown): unknown {
  if (typeof patch !== "object" || patch === null || Array.isArray(patch)) return patch;
  const out: Record<string, unknown> =
    typeof target === "object" && target !== null && !Array.isArray(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) out[key] = merge(out[key], value);
  return out;
}

describe("the release guard", () => {
  test("the committed config releases", () => {
    expect(releaseGuardFailures(base)).toEqual([]);
  });

  test("an overlay in the environment refuses", () => {
    expect(releaseGuardFailures({ ...base, overlay: JSON.stringify(rehearsal) })).toHaveLength(1);
    expect(releaseGuardFailures({ ...base, overlay: "  " })).toEqual([]);
  });

  test("the rehearsal template copied into tauri.conf.json refuses on every count", () => {
    const failures = releaseGuardFailures({
      ...base,
      conf: merge(conf, rehearsal) as Record<string, unknown>,
    });
    expect(failures.join("\n")).toContain("com.example.rehearsal");
    expect(failures.join("\n")).toContain("rehearsal key");
    expect(failures.join("\n")).toContain("endpoints differ");
    expect(failures.join("\n")).toContain("updateChannel differs");
    expect(failures.join("\n")).toContain("example.invalid");
  });

  test("a platform config Tauri would merge refuses", () => {
    expect(releaseGuardFailures({ ...base, platformConfigs: ["tauri.macos.conf.json"] })).toHaveLength(1);
  });

  test("the template is a throwaway: another identity, a placeholder key, nothing but example.invalid", () => {
    expect(rehearsal.identifier).not.toBe("com.rotli.app");
    const text = JSON.stringify(rehearsal);
    for (const url of text.match(/https:\/\/[^"]+/g) ?? [])
      expect(new URL(url).hostname).toBe("example.invalid");
    expect(text).toContain("REHEARSAL-ONLY");
  });
});
