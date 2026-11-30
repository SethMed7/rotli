// The release refuses to build under rehearsal settings
// (docs/operations/update-channels.md, "Rehearsing a channel"). A rehearsal
// build swaps the bundle ID, the updater's signing key and its feeds through a
// `--config` overlay (scripts/rehearsal/tauri.rehearsal.conf.json); none of
// that may reach a signed release. scripts/release.sh runs this first.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const STANDALONE_IDENTIFIER = "com.rotli.app";
/** Tauri merges these over tauri.conf.json without being asked. */
const PLATFORM_CONFIGS = ["macos", "linux", "windows", "android", "ios"].map((p) => `tauri.${p}.conf.json`);

interface Inputs {
  /** TAURI_CONFIG as the release shell sees it. */
  overlay: string | undefined;
  /** src-tauri/tauri.conf.json, parsed. */
  conf: Record<string, unknown>;
  /** The pinned snapshot (scripts/fixtures/egress-allowlist.json tauriConf). */
  pins: { updaterEndpoints: unknown; updateChannel?: unknown };
  /** The rehearsal template, parsed. */
  rehearsal: Record<string, unknown>;
  /** Platform config files present beside tauri.conf.json. */
  platformConfigs: string[];
}

function updater(conf: Record<string, unknown>): Record<string, unknown> {
  const plugins = (conf.plugins ?? {}) as Record<string, unknown>;
  return (plugins.updater ?? {}) as Record<string, unknown>;
}

/** Every reason the release must not build, or none. */
export function releaseGuardFailures(input: Inputs): string[] {
  const failures: string[] = [];
  if (input.overlay && input.overlay.trim().length > 0)
    failures.push("TAURI_CONFIG is set: a --config overlay would change the release; unset it.");
  for (const name of input.platformConfigs)
    failures.push(`src-tauri/${name} would be merged into the release; remove it.`);
  if (input.conf.identifier !== STANDALONE_IDENTIFIER)
    failures.push(
      `tauri.conf.json names ${JSON.stringify(input.conf.identifier)}, not ${STANDALONE_IDENTIFIER}.`,
    );
  const pubkey = updater(input.conf).pubkey;
  if (typeof pubkey !== "string" || pubkey.length === 0 || /rehearsal/i.test(pubkey))
    failures.push("the updater's public key is missing or a rehearsal key.");
  if (pubkey === updater(input.rehearsal).pubkey)
    failures.push("the updater's public key is the rehearsal template's.");
  if (JSON.stringify(updater(input.conf).endpoints) !== JSON.stringify(input.pins.updaterEndpoints))
    failures.push("the updater's endpoints differ from the pinned snapshot.");
  const plugins = (input.conf.plugins ?? {}) as Record<string, unknown>;
  if (JSON.stringify(plugins.updateChannel ?? null) !== JSON.stringify(input.pins.updateChannel ?? null))
    failures.push("plugins.updateChannel differs from the pinned snapshot.");
  if (JSON.stringify(input.conf).includes("example.invalid"))
    failures.push("tauri.conf.json names an example.invalid address.");
  return failures;
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const read = (rel: string) => JSON.parse(readFileSync(join(root, rel), "utf8")) as Record<string, unknown>;
  const failures = releaseGuardFailures({
    overlay: process.env.TAURI_CONFIG,
    conf: read("src-tauri/tauri.conf.json"),
    pins: read("scripts/fixtures/egress-allowlist.json").tauriConf as Inputs["pins"],
    rehearsal: read("scripts/rehearsal/tauri.rehearsal.conf.json"),
    platformConfigs: PLATFORM_CONFIGS.filter((name) => existsSync(join(root, "src-tauri", name))),
  });
  if (failures.length > 0) {
    console.error(
      `✗ release refused — rehearsal settings would be in effect:\n${failures.map((f) => `  - ${f}`).join("\n")}`,
    );
    process.exit(1);
  }
  console.log("✓ release guard: the standalone identity, key and feeds are in effect");
}
