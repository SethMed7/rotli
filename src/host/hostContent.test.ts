import { describe, expect, test } from "bun:test";

import { createHostRegistry } from "./registry";
import { themeFamilyName } from "./themeNames";

const register = (host: Parameters<ReturnType<typeof createHostRegistry>["register"]>[0]) =>
  createHostRegistry().register(host);

describe("what a host brings besides words (host-seams.md)", () => {
  test("a seed set is a welcome note and lessons that each name themselves", () => {
    expect(() =>
      register({
        welcome: {
          note: "# Open me\n\nSample.\n",
          lessons: [
            { filename: "a · One.md", body: "# One\n" },
            { filename: "b · Two.md", body: "# Two\n" },
          ],
        },
      }),
    ).not.toThrow();
    expect(() => register({ welcome: { lessons: [] } })).not.toThrow();
    expect(() => register({ welcome: { note: "Open me\n" } })).toThrow("welcome note");
    for (const lessons of [
      [{ filename: "x.txt", body: "# X\n" }],
      [{ filename: "../x.md", body: "# X\n" }],
      [{ filename: ".x.md", body: "# X\n" }],
      [{ filename: "x.md", body: "plain text" }],
      [
        { filename: "x.md", body: "# X\n" },
        { filename: "X.md", body: "# Y\n" },
      ],
      [
        { filename: "x.md", body: "# X\n" },
        { filename: "y.md", body: "# X\n" },
      ],
    ])
      expect(() => register({ welcome: { lessons } }), JSON.stringify(lessons)).toThrow("lessons");
    expect(() =>
      register({ welcome: { note: "# Twice\n", lessons: [{ filename: "t.md", body: "# Twice\n" }] } }),
    ).toThrow("lessons");
  });

  test("no two notes of the resolved set share a title or a file name", () => {
    // a welcome note titled like one of Rotli's lessons would stand in for it
    expect(() => register({ welcome: { note: "# Writing\n\nA host's first note.\n" } })).toThrow("title");
    // a lesson titled like Rotli's welcome note in the host's name
    expect(() =>
      register({
        words: { productName: "Sample App" },
        welcome: { lessons: [{ filename: "w.md", body: "# Welcome to Sample App\n" }] },
      }),
    ).toThrow("title");
    // a lesson named like the welcome note's own file
    expect(() =>
      register({
        welcome: { note: "# Open me\n", lessons: [{ filename: "Open me.md", body: "# Other\n" }] },
      }),
    ).toThrow("lessons");
  });

  test("a lesson's file name is one the vault's store would write, as Rust checks it", () => {
    for (const filename of ["Step: Two.md", "Tab\u0009.md", ".hidden.md"])
      expect(() => register({ welcome: { lessons: [{ filename, body: "# Two\n" }] } }), filename).toThrow(
        "lessons",
      );
  });

  test("a host's What's new its own version, and highlights with a title and a body", () => {
    const whatsNew = { notes: { "2.0.0": [{ title: "Synthetic", body: "A change." }] } };
    expect(() => register({ whatsNew, words: { version: "2.0.0" } })).not.toThrow();
    expect(() => register({ whatsNew })).toThrow("words.version");
    expect(() =>
      register({
        whatsNew: { notes: { "2.0.0": [{ title: "No body" } as never] } },
        words: { version: "2.0.0" },
      }),
    ).toThrow("title and a body");
  });

  test("a family keeps its id; a host may show its own name for it", () => {
    expect(themeFamilyName("warm", null)).toBe("Rotli");
    expect(themeFamilyName("ocean", null)).toBe("Ocean");
    expect(themeFamilyName("warm", {})).toBe("Warm");
    expect(themeFamilyName("warm", { themeFamilyNames: { warm: "Clay" } })).toBe("Clay");
    expect(themeFamilyName("ocean", { themeFamilyNames: { warm: "Clay" } })).toBe("Ocean");
    expect(() => register({ themeFamilyNames: { warm: "Clay" } })).not.toThrow();
    expect(() => register({ themeFamilyNames: { nope: "X" } as never })).toThrow("built-in ids");
    expect(() => register({ themeFamilyNames: { warm: " " } })).toThrow("built-in ids");
  });
});
