// What a host brings besides its words: the notes a new vault starts with, its
// own What's new, and the names it shows for Rotli's theme families. Types and
// the checks run at registration; the registry (./registry.ts) holds them.
// docs/architecture/host-seams.md, "The seed set", "What's new" and "The look"

import catalog from "../assets/welcome.json" with { type: "json" };
import { THEME_FAMILIES, type ThemeFamily } from "../state/themeChoices";

/** One note a host seeds into a new vault's Welcome folder: its file name
 * there and its whole Markdown body, `# Title` first and no frontmatter. */
export interface HostSeedNote {
  filename: string;
  body: string;
}

/** The notes a new vault starts with: the same set the host hands Rust
 * (`HostWords::welcome_note`, `welcome_lessons`), which writes the vault. The
 * page reads it for the browser twin's vault and for Settings' count. A part
 * left out is Rotli's own, in `words.productName`'s name. */
export interface HostWelcome {
  note?: string;
  lessons?: readonly HostSeedNote[];
}

/** One highlight of a release, as Rotli's own `src/assets/whats-new.json`. */
export interface HostHighlight {
  title: string;
  body: string;
}

/** A host's own What's new: highlights keyed by its own version
 * (`words.version`), and where "See everything new" goes. Without it a host
 * shows no What's new at all: Rotli's releases aren't the host's. */
export interface HostWhatsNew {
  notes: Readonly<Record<string, readonly HostHighlight[]>>;
  changelogUrl?: string;
}

/** A host's thank-you card after first run. Rotli's own paragraph and links
 * never show under a host: each part is the host's, and absent means gone. */
export interface HostThanksCard {
  /** The card's paragraph; absent or empty, none. */
  body?: string;
  /** The host's own repository on GitHub, behind the GitHub mark; absent, no
   * button. */
  repoUrl?: string;
  /** The line and https link that Share and X pass on; absent, neither. */
  share?: { text: string; url: string };
}

export interface HostContent {
  /** The thank-you card: the host's own parts, or false for no card at all
   * (setup then ends as "Start now" does). Absent: a thank-you with no
   * paragraph and no links. */
  thanksCard?: HostThanksCard | false;
  /** Where the feedback lanes (the sidebar's button, the "Send feedback"
   * action, About's link) send people: an https link, or a mailto with one
   * address. Opened as given. Absent: no feedback lane, since Rotli's own
   * opens an issue on Rotli's repository. */
  feedback?: string;
  welcome?: HostWelcome;
  whatsNew?: HostWhatsNew;
  /** The name shown for a theme family, by Rotli's family id. The ids, and
   * what is saved, stay Rotli's. */
  themeFamilyNames?: Partial<Record<ThemeFamily, string>>;
  words?: { version?: string };
}

/** Whether `body` is a note that names itself on its first line. */
export const namesItself = (body: string): boolean => /^# \S/.test(body.split(/\r?\n/, 1)[0] ?? "");

export const titleOf = (body: string): string =>
  (body.split(/\r?\n/, 1)[0] ?? "").replace(/^#\s+/, "").trim();

/** A file name from a note's title, as Rust's welcome_seed.rs makes it. */
export const fileFor = (title: string): string => {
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

/** A file name the vault's store writes, as Rust checks a host's lesson
 * (`welcome_seed::usable_lessons`, `corpus::validate_component`). */
export const writableNoteName = (name: string): boolean =>
  name.endsWith(".md") && name.length > 3 && !/^\.|[/\\:\p{Cc}]/u.test(name);

/** One note of a seed set, shaped like `src/assets/welcome.json`'s entries. */
export interface SeedEntry {
  id: string;
  title: string;
  purpose: string;
  filename: string;
  body: string;
}

/** The set a new vault gets from `rotlis` (Rotli's catalog, welcome note
 * first) and a host's `welcome`: any part the host leaves out is Rotli's,
 * passed through `inName` (Rotli's name to the host's). Rust's twin is
 * `welcome_seed::seed_for`. */
export function welcomeSetFor<E extends SeedEntry>(
  rotlis: readonly E[],
  welcome: HostWelcome | undefined,
  inName: (text: string) => string,
): (E | SeedEntry)[] {
  const named = (entry: E): E => ({
    ...entry,
    title: inName(entry.title),
    filename: inName(entry.filename),
    body: inName(entry.body),
  });
  const own = (filename: string, body: string, purpose = ""): SeedEntry => ({
    id: filename,
    title: titleOf(body),
    purpose,
    filename,
    body,
  });
  const first = rotlis[0]!;
  const note = welcome?.note;
  const opening = note ? { ...own(fileFor(titleOf(note)), note, first.purpose), id: first.id } : named(first);
  const lessons =
    welcome?.lessons?.map((lesson) => own(lesson.filename, lesson.body)) ?? rotlis.slice(1).map(named);
  return [opening, ...lessons];
}

/** No two notes share a title or (case aside) a file name: a vault finds each
 * note by its title, so a welcome note titled like a lesson would stand in for
 * it and the lesson would never be written. */
export function seedSetIsDistinct(set: readonly SeedEntry[]): boolean {
  const titles = new Set(set.map((entry) => titleOf(entry.body)));
  const names = new Set(set.map((entry) => entry.filename.toLowerCase()));
  return titles.size === set.length && names.size === set.length;
}

/** What the Mac's share sheet takes (src-tauri/src/share_sheet.rs): a short
 * line and one https link. */
const SHARE_TEXT_MAX = 280;
const SHARE_URL_MAX = 512;
/** Within the byte limit, with no space, control or invisible format
 * character (a zero-width space would make two links look alike). */
const plainText = (url: string): boolean =>
  !/[\s\p{Cc}\p{Cf}]/u.test(url) && new TextEncoder().encode(url).length <= SHARE_URL_MAX;

/** An https link to the place it names: no user part, so
 * `https://a.example@b.example/` (which opens b.example) is refused. */
const httpsLink = (url: unknown): url is string => {
  if (typeof url !== "string" || !url.startsWith("https://") || !plainText(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname !== "" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};

/** The fields a feedback mail may carry: a subject on one line, and a body,
 * which may break lines. A recipient field (to, cc, bcc) would add a second
 * address, and any other header is not the host's to set. */
const MAIL_FIELDS = new Set(["subject", "body"]);

/** One mail address, spelled plainly (no `%` escape, so no hidden second
 * address), then optional subject and body, within the link byte limit. */
const mailLink = (url: unknown): url is string => {
  if (typeof url !== "string" || !plainText(url)) return false;
  const match = /^mailto:[^@,;?#/%<>]+@[^@,;?#/%<>]+(?:\?([^#]*))?$/u.exec(url);
  if (!match) return false;
  for (const field of (match[1] ?? "").split("&").filter(Boolean)) {
    const equals = field.indexOf("=");
    const [rawName, rawValue] = equals < 0 ? [field, ""] : [field.slice(0, equals), field.slice(equals + 1)];
    let name: string, value: string;
    try {
      name = decodeURIComponent(rawName).toLowerCase();
      value = decodeURIComponent(rawValue);
    } catch {
      return false;
    }
    if (!MAIL_FIELDS.has(name)) return false;
    // a line break in the subject could start a header of its own
    if (name === "subject" && /\p{Cc}/u.test(value)) return false;
  }
  return true;
};

function usableThanksCard(card: unknown): boolean {
  if (card === undefined || card === false) return true;
  if (typeof card !== "object" || card === null) return false;
  const { body, repoUrl, share } = card as Record<keyof HostThanksCard, unknown>;
  if (body !== undefined && typeof body !== "string") return false;
  // the button wears GitHub's mark, so it goes to GitHub
  if (repoUrl !== undefined && !(httpsLink(repoUrl) && /^https:\/\/github\.com\/[^/]/.test(repoUrl)))
    return false;
  if (share === undefined) return true;
  const { text, url } = (share ?? {}) as { text?: unknown; url?: unknown };
  const length = typeof text === "string" ? [...text.trim()].length : 0;
  return length > 0 && length <= SHARE_TEXT_MAX && httpsLink(url);
}

/** A host's card as registration keeps it: its own frozen copy, so what was
 * checked is what the card shows and opens, whatever the host does to its
 * object afterwards. */
export function frozenThanksCard(card: HostThanksCard | false): HostThanksCard | false {
  if (!card || typeof card !== "object") return card;
  return Object.freeze({ ...card, ...(card.share ? { share: Object.freeze({ ...card.share }) } : {}) });
}

/** Throws when what a host brings can't be used. `inName` writes Rotli's
 * catalog in the host's name, so its set is checked as the vault gets it. */
export function validateHostContent(
  host: HostContent,
  inName: (text: string) => string = (text) => text,
): void {
  const { welcome, whatsNew, themeFamilyNames, thanksCard, feedback } = host;
  if (!usableThanksCard(thanksCard))
    throw new Error(
      `A host's thank-you card is false or { body?, repoUrl? (starting https://github.com/, spelled so), share?: { text (1–${SHARE_TEXT_MAX} characters), url (https) } }`,
    );
  if (feedback !== undefined && !httpsLink(feedback) && !mailLink(feedback))
    throw new Error(
      `A host's feedback is an https link with no user part, or a mailto with one plainly spelled address and at most a subject and a body; spelled so, no space or invisible character, at most ${SHARE_URL_MAX} bytes`,
    );
  if (welcome?.note !== undefined && !namesItself(welcome.note))
    throw new Error("A host's welcome note starts with a `# Title` line and has no frontmatter");
  if (
    welcome?.lessons &&
    (!welcome.lessons.every((lesson) => writableNoteName(lesson.filename) && namesItself(lesson.body)) ||
      !seedSetIsDistinct(welcomeSetFor(catalog, welcome, inName)))
  )
    throw new Error(
      "A host's lessons are `.md` files the vault can write (no `:`), each named once, each a `# Title` note with a title of its own",
    );
  if (welcome && !seedSetIsDistinct(welcomeSetFor(catalog, welcome, inName)))
    throw new Error(
      "A host's welcome note needs a title and file name no lesson has, the built-in lessons included",
    );
  if (whatsNew) {
    if (!host.words?.version)
      throw new Error("A host's What's new is keyed by its own version: give words.version too");
    for (const list of Object.values(whatsNew.notes))
      if (!list.every((item) => typeof item.title === "string" && typeof item.body === "string"))
        throw new Error("A host's What's new highlights each have a title and a body");
  }
  for (const [family, name] of Object.entries(themeFamilyNames ?? {}))
    if (!(THEME_FAMILIES as readonly string[]).includes(family) || typeof name !== "string" || !name.trim())
      throw new Error(
        `A host names theme families by their built-in ids (${THEME_FAMILIES.join(", ")}), with a name`,
      );
}
