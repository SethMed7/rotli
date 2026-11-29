import { expect, test } from "bun:test";

import catalog from "../assets/welcome.json" with { type: "json" };
import {
  WELCOME_CATALOG,
  WELCOME_LESSONS,
  WELCOME_NOTE,
  welcomeCatalogForPlatform,
  withoutSystemShortcuts,
} from "./welcomeLessons";

test("the catalog is the root welcome note plus three uniquely titled lessons that read as plain notes", () => {
  expect(WELCOME_NOTE.filename).toBe("Welcome to Rotli.md");
  expect(WELCOME_NOTE.body).toMatch(/^# Welcome to Rotli\n/);
  expect(WELCOME_NOTE.body).toContain("Guided lessons");
  // three, not nine (tester feedback, 2026-09-29: the tutorial ran across too many files)
  expect(WELCOME_LESSONS.map((lesson) => lesson.title)).toEqual([
    "Writing",
    "Organizing and finding",
    "AI and privacy",
  ]);
  expect(new Set(WELCOME_CATALOG.map((entry) => entry.title)).size).toBe(4);
  for (const entry of WELCOME_CATALOG) {
    expect(entry.body.startsWith(`# ${entry.title}\n`)).toBe(true);
    // the old session tab and its Playground branding are gone
    expect(entry.body).not.toMatch(/Playground|Save lesson|Raw Markdown|app-owned/);
  }
});

test("web Welcome lessons describe clickable controls and supported creation", () => {
  const web = welcomeCatalogForPlatform("web");
  expect(web).toHaveLength(WELCOME_CATALOG.length);
  expect(web[0]?.body).toContain("tab strip");
  expect(web[2]?.body).not.toContain("Document");
  for (const entry of web) expect(entry.body).not.toMatch(/[⌘⌥]/);
  expect(web.find((entry) => entry.id === "privacy")?.body).not.toContain("Review the Librarian setting");
  expect(WELCOME_CATALOG.find((entry) => entry.id === "privacy")?.body).toContain(
    "Review the Librarian setting",
  );
});

test("the welcome note teaches autosave and the real new-note chords", () => {
  // ⌘S does nothing for a note (it saves as you type) and ⌘N opens the
  // new-tab chooser — ⌘T is the chord that creates a note
  expect(WELCOME_NOTE.body).not.toContain("⌘S");
  expect(WELCOME_NOTE.body).toContain("1. Change this sentence. Rotli saves as you type");
  expect(WELCOME_NOTE.body).toContain(
    "2. Press **⌘T** to create a note, or **⌘N** to choose what a new tab becomes.",
  );
});

test("standalone seeds exactly Rotli's catalog; a host its own set, or Rotli's in its name", async () => {
  const { welcomeCatalog } = await import("./welcomeLessons");
  expect(welcomeCatalog(null)).toBe(WELCOME_CATALOG);

  const named = welcomeCatalog({ words: { productName: "Sample App" } });
  expect(named.map((entry) => entry.title)).toEqual([
    "Welcome to Sample App",
    "Writing",
    "Organizing and finding",
    "AI and privacy",
  ]);
  expect(named[0]!.filename).toBe("Welcome to Sample App.md");
  expect(named[0]!.body).toContain("Sample App saves as you type");
  for (const entry of named) expect(`${entry.filename}\n${entry.body}`).not.toContain("Rotli");

  const own = welcomeCatalog({
    words: { productName: "Sample App" },
    welcome: {
      note: "# Begin\n\nA sample note.\n",
      lessons: [{ filename: "i · Gather.md", body: "# Gather\n\nKeep it.\n" }],
    },
  });
  expect(own.map((entry) => [entry.title, entry.filename])).toEqual([
    ["Begin", "Begin.md"],
    ["Gather", "i · Gather.md"],
  ]);
  // the same file name Rust's welcome_seed.rs gives a title
  expect(welcomeCatalog({ welcome: { note: "# Q/R: plan*\n" } })[0]!.filename).toBe("Q-R- plan-.md");
  expect(welcomeCatalog({ welcome: { lessons: [] } })).toHaveLength(1);
});

test("a build with no system-wide shortcuts seeds Rotli's welcome note without one", async () => {
  const { welcomeCatalog } = await import("./welcomeLessons");
  // the catalog's own replacement, which Rust reads too
  const reword = catalog[0]!.noSystemShortcutReplacements![0]!;
  expect(reword.desktop).toContain("⌥A");
  const named = { words: { productName: "Sample App" } };
  for (const host of [null, named]) {
    expect(welcomeCatalog(host, true)[0]!.body).toContain(reword.desktop);
    const [note, ...lessons] = welcomeCatalog(host, false);
    expect(note!.body).toContain(reword.plain);
    for (const entry of [note!, ...lessons]) expect(entry.body).not.toContain("⌥");
  }
  // a host's own words are its own
  const own = { welcome: { note: "# Begin\n\nPress ⌥J.\n" } };
  expect(welcomeCatalog(own, false)[0]!.body).toContain("Press ⌥J.");
});

test("a shortcut rewording whose line is gone fails loudly, so the chord can't slip back", () => {
  const drifted = { ...WELCOME_NOTE, body: WELCOME_NOTE.body.replace("to open Chat", "to open the chat") };
  expect(() => withoutSystemShortcuts([drifted])).toThrow("stale");
});
