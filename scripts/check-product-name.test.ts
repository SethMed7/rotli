import { describe, expect, test } from "bun:test";

import {
  isActionTitle,
  linksToRotli,
  moduleLoadReads,
  namesTheApp,
  productNameFailures,
  rotliLinkFailures,
  rustLiterals,
  scan,
  systemChords,
  tsLiterals,
  ungatedShortcutText,
} from "./check-product-name.mjs";

const texts = (found: { text: string }[]) => found.map((item) => item.text);

describe("check:product-name", () => {
  test("words that name the app count; code tokens don't", () => {
    for (const words of [
      "Make Rotli yours.",
      "is removed from Rotli.",
      "Message rotli…",
      "Rotli",
      "read-only for rotli",
    ])
      expect(namesTheApp(words)).toBe(true);
    for (const token of [
      "rotli",
      "rotli://open",
      "rotli:open-request",
      ".rotli/settings.json",
      "rotli-settings",
      "rotli.co",
      "ROTLI_APP_IDENTIFIER",
      "storage/rotli/a.docx",
      "com.rotli.app",
    ])
      expect(namesTheApp(token)).toBe(false);
    // a sentence that only mentions the dot-folder doesn't name the app
    expect(namesTheApp("They’re in .rotli/settings.json inside the vault folder")).toBe(false);
  });

  test("a new string, template part or JSX text naming the app is found", () => {
    const source = [
      'const a = "Rotli saved it";',
      "const b = `${n} files Rotli kept`;",
      "const c = <p>Open Rotli now</p>;",
      'const d = <p title="Search rotli">x</p>;',
    ].join("\n");
    expect(texts(tsLiterals("src/x.tsx", source))).toEqual([
      "Rotli saved it",
      "files Rotli kept",
      "Open Rotli now",
      "Search rotli",
    ]);
  });

  test("routed words, comments, imports, class names and console lines are not", () => {
    const source = [
      "// Rotli does this",
      'import { x } from "./rotli";',
      "const a = `${productName()} saved it`;",
      'const b = <p className="dashboard rotli">x</p>;',
      'console.warn("Rotli warns developers");',
      'type Section = "rotli" | "provider";',
    ].join("\n");
    expect(tsLiterals("src/x.tsx", source)).toEqual([]);
  });

  test("Rust: sentences count; tests, logs and printed lines don't", () => {
    const source = [
      'fn a() -> String { "Rotli opens a file here".into() }',
      'fn b() { eprintln!("Rotli is starting"); }',
      'fn c() -> String { format!("rotli: could not {x}") }',
      "#[cfg(test)]",
      "mod tests {",
      '    fn t() { let _ = "Rotli in a test"; }',
      "}",
      'fn d() -> String { "after the tests, Rotli again".into() }',
    ].join("\n");
    expect(texts(rustLiterals(source))).toEqual(["Rotli opens a file here", "after the tests, Rotli again"]);
  });

  test("an unlisted string fails, a listed one passes, and a stale or uncategorised entry fails", () => {
    const found = { "src/a.tsx": [{ text: "Rotli saved it", line: 3 }] };
    const categories = { "rotli-name": "Rotli's own names" };
    expect(productNameFailures(found, { categories, allowed: {} })[0]).toContain(
      'src/a.tsx:3: "Rotli saved it" names the app outside the host words',
    );
    expect(
      productNameFailures(found, {
        categories,
        allowed: { "src/a.tsx": { "Rotli saved it": "rotli-name" } },
      }),
    ).toEqual([]);
    expect(
      productNameFailures(
        {},
        { categories, allowed: { "src/a.tsx": { "Rotli saved it": "rotli-name" } } },
      )[0],
    ).toContain("is no longer in src/a.tsx");
    expect(
      productNameFailures(found, {
        categories,
        allowed: { "src/a.tsx": { "Rotli saved it": "made-up" } },
      })[0],
    ).toContain('has no category "made-up"');
  });

  test("a read of the host's name as a module loads is found; one inside a function or getter isn't", () => {
    const source = [
      "export const NOTICE = `Main changed outside ${productName()}`;",
      "const LABELS = { managed: `Managed by ${productName()}`, get fine() { return productName(); } };",
      "export const notice = () => `Main changed outside ${productName()}`;",
      "function later() { return inlineName(); }",
      "if (appHost()) document.title = 'x';",
    ].join("\n");
    expect(moduleLoadReads("src/x.ts", source)).toEqual([
      { call: "productName", line: 1 },
      { call: "productName", line: 2 },
      { call: "appHost", line: 5 },
    ]);
  });

  test("one listed text covers only as many copies as its count", () => {
    const twice = {
      "src/a.tsx": [
        { text: "Rotli", line: 3 },
        { text: "Rotli", line: 9 },
      ],
    };
    const categories = { "rotli-name": "Rotli's own names" };
    const once = productNameFailures(twice, {
      categories,
      allowed: { "src/a.tsx": { Rotli: "rotli-name" } },
    });
    expect(once).toHaveLength(1);
    expect(once[0]).toContain('src/a.tsx:9: "Rotli"');
    expect(
      productNameFailures(twice, {
        categories,
        allowed: { "src/a.tsx": { Rotli: { category: "rotli-name", count: 2 } } },
      }),
    ).toEqual([]);
    expect(
      productNameFailures(
        { "src/a.tsx": [{ text: "Rotli", line: 3 }] },
        { categories, allowed: { "src/a.tsx": { Rotli: { category: "rotli-name", count: 2 } } } },
      )[0],
    ).toContain("appears 1 time(s) in src/a.tsx, not 2");
  });

  // The strings a host's screens showed while the allowlist kept them
  // (2026-11-28): a category says why a word is Rotli's, not that a host never
  // draws it, and the Finder row was filed as standalone-only though a host
  // shows it. Each row is a Settings file, a theme family name or an action's
  // title, so the screen decides, whatever the category.
  test("on a screen a host shows, only defaults, keyed and parity-pinned keep a Rotli", () => {
    const allowlist = {
      categories: {
        "rotli-name": "",
        maintainers: "",
        "standalone-only": "",
        "web-only": "",
        "dev-only": "",
        defaults: "",
        keyed: "",
        "parity-pinned": "",
      },
      hostScreens: {
        files: [
          "src/components/settingsSurface.tsx",
          "src/components/settings/",
          "src/state/themeChoices.ts",
        ],
        categories: ["defaults", "keyed", "parity-pinned"],
      },
    };
    const missed: [file: string, text: string, category: string, actionTitle?: boolean][] = [
      [
        "src/components/settings/finderQuickActionSettings.tsx",
        "Open in Rotli from Finder",
        "standalone-only",
      ],
      ["src/components/settings/ambientSettings.tsx", "Quiet music from the Rotli studio", "rotli-name"],
      ["src/components/settings/linkFormatSettings.tsx", "Rotli’s own format.", "rotli-name"],
      ["src/state/themeChoices.ts", "Rotli", "rotli-name"],
      ["src/keys/appLinkActions.ts", "What’s new in Rotli", "rotli-name", true],
      [
        "src/components/settingsSurface.tsx",
        "Older versions of Rotli could leave a secure note",
        "maintainers",
      ],
      ["src/components/settingsSurface.tsx", "Rotli reviews these boundaries", "maintainers"],
      ["src/components/settingsSurface.tsx", "Rotli Web reads and saves them there.", "web-only"],
      ["src/components/settings/connectionsSettings.tsx", "Use Rotli for your docs", "dev-only"],
    ];
    for (const [file, text, category, actionTitle] of missed) {
      const found = { [file]: [{ text, line: 1, ...(actionTitle ? { actionTitle } : {}) }] };
      const failures = productNameFailures(found, {
        ...allowlist,
        allowed: { [file]: { [text]: category } },
      });
      expect(failures, `${file}: ${text}`).toHaveLength(1);
      expect(failures[0]).toContain(`so "${category}" can't keep it`);
    }
    // a host word's own default, and a matched sentence, stay
    for (const category of ["defaults", "keyed", "parity-pinned"]) {
      const found = { "src/components/settings/aboutPane.tsx": [{ text: "Rotli is a notes app", line: 1 }] };
      const allowed = { "src/components/settings/aboutPane.tsx": { "Rotli is a notes app": category } };
      expect(productNameFailures(found, { ...allowlist, allowed })).toEqual([]);
    }
    // off those screens a category still keeps its text
    const breve = { "src/components/breve/brevePdfTheme.tsx": [{ text: "Rotli linen", line: 1 }] };
    expect(
      productNameFailures(breve, {
        ...allowlist,
        allowed: { "src/components/breve/brevePdfTheme.tsx": { "Rotli linen": "rotli-name" } },
      }),
    ).toEqual([]);
    expect(
      productNameFailures({}, { ...allowlist, hostScreens: { files: [], categories: ["made-up"] } })[0],
    ).toContain('hostScreens names no category "made-up"');
  });

  test("an action's title is found wherever the action is registered", () => {
    const source = [
      'registerAction({ id: "a", title: "What’s new in Rotli", run });',
      'registerAction({ id: "b", title: `Open ${x} in Rotli`, run });',
      'const other = { title: "Rotli elsewhere" };',
      'registerAction({ id: "c", title: `${productName()} help`, detail: "Rotli detail", run });',
    ].join("\n");
    const found = tsLiterals("src/keys/x.ts", source);
    expect(found.filter((item) => item.actionTitle).map((item) => item.text)).toEqual([
      "What’s new in Rotli",
      "in Rotli",
    ]);
    expect(found.find((item) => item.text === "Rotli elsewhere")?.actionTitle).toBeUndefined();
    expect(found.find((item) => item.text === "Rotli detail")?.actionTitle).toBeUndefined();
    expect(typeof isActionTitle).toBe("function");
  });

  test("the tree passes with its allowlist", async () => {
    const allowlist = await Bun.file("scripts/product-name-allowlist.json").json();
    expect(productNameFailures(scan(process.cwd()), allowlist)).toEqual([]);
  });
});

describe("check:product-name — links to Rotli", () => {
  // the thank-you card's rows as they were, which a host showed as they are
  const card = [
    'import { ROTLI_REPO_URL } from "../lib/feedback";',
    "const a = <button onClick={() => openLink(ROTLI_REPO_URL)}>x</button>;",
    'const b = <span className="thanks-banner-site">rotli.co</span>;',
    'const c = "https://github.com/SethMed7/rotli/releases";',
    "// https://rotli.co in a comment is no link",
    'const d = "rotli://open";',
  ].join("\n");

  test("a Rotli URL and an import of one of Rotli's link names are both found", () => {
    expect(texts(linksToRotli("src/x.tsx", card))).toEqual([
      "ROTLI_REPO_URL",
      "rotli.co",
      "https://github.com/SethMed7/rotli/releases",
    ]);
  });

  test("the feedback lanes' names count as links: each can hand out Rotli's issue", () => {
    const source = 'import { feedbackTarget, feedbackUrl } from "../lib/feedback";';
    expect(texts(linksToRotli("src/x.tsx", source))).toEqual(["feedbackTarget", "feedbackUrl"]);
  });

  test("an unlisted link fails, and so does a listed one that is gone or unexplained", () => {
    const found = { "src/x.tsx": linksToRotli("src/x.tsx", card) };
    const listed = {
      "src/x.tsx": {
        ROTLI_REPO_URL: "gated",
        "rotli.co": "gated",
        "https://github.com/SethMed7/rotli/releases": "gated",
      },
    };
    expect(rotliLinkFailures(found, listed)).toEqual([]);
    expect(rotliLinkFailures(found, {})).toHaveLength(3);
    expect(rotliLinkFailures({}, { "src/x.tsx": { "rotli.co": "gated" } })).toHaveLength(1);
    expect(
      rotliLinkFailures(found, { "src/x.tsx": { ...listed["src/x.tsx"], "rotli.co": "" } }),
    ).toHaveLength(1);
  });
});

describe("check:product-name — system-wide shortcut text", () => {
  const actions = [
    'registerAction({ id: "a", defaultChord: "Alt+C", global: true, run() {} });',
    'registerAction({ id: "b", defaultChord: "Alt+Space", global: true, run() {} });',
    'registerAction({ id: "c", defaultChord: "Alt+T", run() {} });',
  ].join("\n");
  const chords = systemChords(actions);
  const found = (source: string) => texts(ungatedShortcutText("src/x.tsx", source, chords));

  test("the chords are the actions Rust registers system-wide, as copy writes them", () => {
    expect(chords).toEqual(["⌥C", "⌥Space"]);
  });

  test("chord text in a string, a template or JSX fails outside the gate", () => {
    // the rows as they were: Security, an empty state, the Quick window hint
    expect(found("const a = <b>⌥C</b>;")).toEqual(["⌥C"]);
    expect(found('const a = "Press ⌘T, or your Quick capture shortcut (⌥C), to start one.";')).toHaveLength(
      1,
    );
    expect(found('const a = SHOW_HOTKEYS ? " (the ⌥ Quick window)" : "";')).toHaveLength(1);
    expect(found("const a = `${name} takes no system-wide shortcuts`;")).toHaveLength(1);
    // promises with no chord in them: the Shortcuts step's lede, the Quick note's
    expect(found("const a = <p>They work from any app. Keep these.</p>;")).toHaveLength(1);
    expect(found('const a = "Chats, from anywhere.";')).toHaveLength(1);
    expect(found('const a = "Press it anywhere on your Mac.";')).toHaveLength(1);
    expect(found("const a = `A note you summon with ${chord}`;")).toHaveLength(1);
    // the wrong side of the gate, a negated gate and an either-or gate
    expect(found('const a = SYSTEM_SHORTCUTS ? "plain" : "⌥C";')).toHaveLength(1);
    expect(found('const a = !SYSTEM_SHORTCUTS && "⌥C";')).toHaveLength(1);
    expect(found('const a = (SYSTEM_SHORTCUTS || other) && "⌥C";')).toHaveLength(1);
  });

  test("gated text passes, and other chords are not system-wide ones", () => {
    for (const source of [
      'const a = SYSTEM_SHORTCUTS ? "Press ⌥C" : "Press the button";',
      'const a = SHOW_HOTKEYS && SYSTEM_SHORTCUTS ? " (the ⌥ Quick window)" : "";',
      "const a = <p>{SYSTEM_SHORTCUTS && <b>⌥C</b>}</p>;",
      'const a = !SYSTEM_SHORTCUTS ? "plain" : "⌥Space";',
      'const a = "⌥⌘F, ⌥T, ⌥-click";',
      "// ⌥C in a comment",
    ])
      expect(found(source)).toEqual([]);
  });
});
