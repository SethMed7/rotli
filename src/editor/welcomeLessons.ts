import catalog from "../assets/welcome.json" with { type: "json" };
import { type SeedEntry, welcomeSetFor } from "../host/hostContent";
import { type AppHost, appHost, DEFAULT_PRODUCT_NAME, productName } from "../host/registry";
import { PLATFORM, type Platform } from "../lib/featurePolicy";

interface WelcomeEntry {
  id: string;
  title: string;
  purpose: string;
  filename: string;
  body: string;
  webReplacements?: readonly { desktop: string; web: string }[];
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

/** The notes a new vault starts with in this build: Rotli's catalog, or under
 * a host its own set (`AppHost.welcome`), any part it leaves out Rotli's in
 * the host's name. Rust writes the same set into a vault on the Mac
 * (src-tauri/src/welcome_seed.rs); this one seeds the browser twin and gives
 * Settings its count. */
export function welcomeCatalog(host: AppHost | null = appHost()): readonly SeedEntry[] {
  if (!host) return WELCOME_CATALOG;
  const name = productName(host);
  return welcomeSetFor(WELCOME_CATALOG, host.welcome, (text) => text.replaceAll(DEFAULT_PRODUCT_NAME, name));
}
