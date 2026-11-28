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

  test("a host's What's new needs its own version, and highlights with a title and a body", () => {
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
