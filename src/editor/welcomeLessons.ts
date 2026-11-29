import catalog from "../assets/welcome.json" with { type: "json" };
import { type SeedEntry, welcomeSetFor } from "../host/hostContent";
import { type AppHost, appHost, DEFAULT_PRODUCT_NAME, productName } from "../host/registry";
import { SYSTEM_SHORTCUTS } from "../lib/appIdentity";
import { PLATFORM, type Platform } from "../lib/featurePolicy";

interface WelcomeEntry {
  id: string;
  title: string;
  purpose: string;
  filename: string;
  body: string;
  webReplacements?: readonly { desktop: string; web: string }[];
  noSystemShortcutReplacements?: readonly { desktop: string; plain: string }[];
}

/** The one catalog: the root welcome note first, then the three lessons in the
 * order the Welcome folder in Main lists them. Rust seeds the same JSON
 * natively (and writes entry 0 at the vault root); the browser twin seeds it in
 * memory. */
export function welcomeCatalogForPlatform(platform: Platform): readonly WelcomeEntry[] {
  if (platform === "desktop") return catalog;
  return catalog.map((entry) => ({
    ...entry,
    body: (entry.webReplacements ?? []).reduce((body, replacement) => {
      if (!body.includes(replacement.desktop)) {
        throw new Error(`Welcome web wording is stale for ${entry.id}: ${replacement.desktop}`);
      }
      return body.replace(replacement.desktop, replacement.web);
    }, entry.body),
  }));
}

export const WELCOME_CATALOG: readonly WelcomeEntry[] = welcomeCatalogForPlatform(PLATFORM);
export const WELCOME_NOTE: WelcomeEntry = WELCOME_CATALOG[0]!;
export const WELCOME_LESSONS: readonly WelcomeEntry[] = WELCOME_CATALOG.slice(1);

export { titleOf } from "../host/hostContent";

/** Rotli's catalog as a build with no system-wide shortcuts seeds it: no line
 * teaches a chord nothing answers (`welcome_lessons.rs` is the Rust twin). */
function withoutSystemShortcuts(catalogForBuild: readonly WelcomeEntry[]): readonly WelcomeEntry[] {
  return catalogForBuild.map((entry) => ({
    ...entry,
    body: (entry.noSystemShortcutReplacements ?? []).reduce(
      (body, replacement) => body.replace(replacement.desktop, replacement.plain),
      entry.body,
    ),
  }));
}

/** The notes a new vault starts with in this build: Rotli's catalog, or under
 * a host its own set (`AppHost.welcome`), any part it leaves out Rotli's in
 * the host's name. Rust writes the same set into a vault on the Mac
 * (src-tauri/src/welcome_seed.rs); this one seeds the browser twin and gives
 * Settings its count. */
export function welcomeCatalog(
  host: AppHost | null = appHost(),
  systemShortcuts: boolean = SYSTEM_SHORTCUTS,
): readonly SeedEntry[] {
  const rotlis = systemShortcuts ? WELCOME_CATALOG : withoutSystemShortcuts(WELCOME_CATALOG);
  if (!host) return rotlis;
  const name = productName(host);
  return welcomeSetFor(rotlis, host.welcome, (text) => text.replaceAll(DEFAULT_PRODUCT_NAME, name));
}
