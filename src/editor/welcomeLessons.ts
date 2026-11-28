import catalog from "../assets/welcome.json";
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

export const titleOf = (body: string): string => body.split("\n")[0]!.replace(/^#\s+/, "").trim();

/** A file name from a note's title, as Rust's welcome_seed.rs makes it. */
const fileFor = (title: string) => {
  const safe = [
    ...title
      .replace(/[\p{Cc}/\\:*?"<>|]/gu, "-")
      .trim()
      .replace(/^\.+/, ""),
  ]
    .slice(0, 100)
    .join("")
    .trim();
  return `${safe || "Welcome"}.md`;
};

/** The notes a new vault starts with in this build: Rotli's catalog, or under
 * a host its own set (`AppHost.welcome`), any part it leaves out Rotli's in
 * the host's name. Rust writes the same set into a vault on the Mac
 * (src-tauri/src/welcome_seed.rs); this one seeds the browser twin and gives
 * Settings its count. */
export function welcomeCatalog(host: AppHost | null = appHost()): readonly WelcomeEntry[] {
  if (!host) return WELCOME_CATALOG;
  const name = productName(host);
  const inName = (text: string) => text.replaceAll(DEFAULT_PRODUCT_NAME, name);
  const rotlis = (entry: WelcomeEntry): WelcomeEntry => ({
    ...entry,
    title: inName(entry.title),
    filename: inName(entry.filename),
    body: inName(entry.body),
  });
  const own = (filename: string, body: string, purpose = ""): WelcomeEntry => ({
    id: filename,
    title: titleOf(body),
    purpose,
    filename,
    body,
  });
  const note = host.welcome?.note;
  const welcome = note
    ? { ...own(fileFor(titleOf(note)), note, WELCOME_NOTE.purpose), id: WELCOME_NOTE.id }
    : rotlis(WELCOME_NOTE);
  const lessons =
    host.welcome?.lessons?.map((lesson) => own(lesson.filename, lesson.body)) ?? WELCOME_LESSONS.map(rotlis);
  return [welcome, ...lessons];
}
