// What a host brings besides its words: the notes a new vault starts with, its
// own What's new, and the names it shows for Rotli's theme families. Types and
// the checks run at registration; the registry (./registry.ts) holds them.
// docs/architecture/host-seams.md, "The seed set", "What's new" and "The look"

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

export interface HostContent {
  welcome?: HostWelcome;
  whatsNew?: HostWhatsNew;
  /** The name shown for a theme family, by Rotli's family id. The ids, and
   * what is saved, stay Rotli's. */
  themeFamilyNames?: Partial<Record<ThemeFamily, string>>;
  words?: { version?: string };
}

/** Whether `body` is a note that names itself on its first line. */
export const namesItself = (body: string): boolean => /^# \S/.test(body.split(/\r?\n/, 1)[0] ?? "");

const titleOf = (body: string) => (body.split(/\r?\n/, 1)[0] ?? "").replace(/^#\s+/, "").trim();

/** Throws when what a host brings can't be used. */
export function validateHostContent(host: HostContent): void {
  const { welcome, whatsNew, themeFamilyNames } = host;
  if (welcome?.note !== undefined && !namesItself(welcome.note))
    throw new Error("A host's welcome note starts with a `# Title` line and has no frontmatter");
  if (welcome?.lessons) {
    const names = welcome.lessons.map((lesson) => lesson.filename.toLowerCase());
    const titles = welcome.lessons.map((lesson) => titleOf(lesson.body));
    const plain = (name: string) => name.endsWith(".md") && name.length > 3 && !/^\.|[/\\]/.test(name);
    if (
      !welcome.lessons.every((lesson) => plain(lesson.filename) && namesItself(lesson.body)) ||
      new Set(names).size !== names.length ||
      new Set(titles).size !== titles.length ||
      (welcome.note !== undefined && titles.includes(titleOf(welcome.note)))
    )
      throw new Error(
        "A host's lessons are `.md` files, each named once, each a `# Title` note with a title of its own",
      );
  }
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
