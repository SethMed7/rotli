// What a host never shows (docs/architecture/host-seams.md, "The thank-you
// card" and "Shortcut lines"): a link or a share that points at Rotli, and a
// system-wide shortcut no one registered. A DOM scan and real clicks, because
// the destinations live in click handlers and the chords are formatted at run
// time. "Another app" here is the twin on the second dev server, built with a
// host's bundle ID (playwright.config.ts), as a host build is. The host is
// synthetic (host-identity.fixture.ts).

import { expect, type Locator, type Page, test } from "@playwright/test";

import { failOnPageErrors, gotoApp, gotoExampleHost, HOST_ID_URL } from "./support";

const ROTLI_LINK = /rotli\.co|github\.com\/SethMed7/i;
/** Words that promise a chord that works outside the app. */
const SYSTEM_WIDE_WORDS =
  /system-wide|⌥ Quick|from any app|from anywhere|anywhere on your Mac|you summon with/i;

/** Every system-wide chord, as the app formats it: the registry's own list. */
async function systemChords(page: Page): Promise<string[]> {
  const chords = await page.evaluate(
    async ([registry, chords]) => {
      const { allActions } = await import(registry!);
      const { formatChord } = await import(chords!);
      return (allActions() as { global?: boolean; defaultChord: string | null }[])
        .filter((action) => action.global && action.defaultChord)
        .map((action) => formatChord(action.defaultChord) as string);
    },
    ["/src/keys/registry.ts", "/src/keys/chords.ts"],
  );
  expect(chords.length).toBeGreaterThanOrEqual(5);
  return chords;
}

/** What the shell says under `root`: its words and its labels. Note bodies,
 * titles and snippets are synthetic vault content, so they are left out. */
function shellWords(root: Locator): Promise<string> {
  return root.evaluate((element) => {
    const clone = element.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll(".cm-editor, .tabstrip, .main-tree, [data-note-id], .sb-list")
      .forEach((node) => node.remove());
    const attributes = [...clone.querySelectorAll("[aria-label],[title],[placeholder],[href]")].map((node) =>
      ["aria-label", "title", "placeholder", "href"].map((name) => node.getAttribute(name) ?? "").join(" "),
    );
    // a newline after every element, so two elements never read as one word
    clone.querySelectorAll("*").forEach((node) => node.append("\n"));
    return [clone.textContent ?? "", ...attributes].join("\n");
  });
}

const linesWith = (text: string, pattern: RegExp): string[] =>
  text.split("\n").filter((line) => pattern.test(line));

async function expectNoRotliLink(root: Locator, where: string) {
  expect(linesWith(await shellWords(root), ROTLI_LINK), `${where}: a link to Rotli`).toEqual([]);
}

async function expectNoSystemShortcut(root: Locator, chords: string[], where: string) {
  const said = await shellWords(root);
  const named = new RegExp(`(?:${chords.join("|")})|${SYSTEM_WIDE_WORDS.source}`, "i");
  expect(linesWith(said, named), `${where}: a system-wide shortcut`).toEqual([]);
}

/** Rotli's own setup steps as far as the Librarian; `steps` is how many this
 * build has, which every screen, the folder step included, must count by. */
async function toTheLibrarian(page: Page, steps = 3) {
  const progress = page.locator(".setup-progress");
  await expect(progress).toContainText(`1 of ${steps}`);
  await page.getByPlaceholder("Your first name").fill("Ada");
  await page.getByRole("button", { name: "Choose where notes live" }).click();
  await expect(progress).toContainText(`2 of ${steps}`);
  await page.getByRole("button", { name: /^Choose a folder/ }).click();
  await expect(progress).toContainText(`3 of ${steps}`);
}

const finishSetup = (page: Page) => page.getByRole("button", { name: /^Finish setup/ }).click();

/** The whole setup in a build with no system-wide shortcuts, which has no
 * Shortcuts step: the Librarian is the last one. */
async function setUp(page: Page) {
  await toTheLibrarian(page);
  await finishSetup(page);
}

/** A Keybindings row by its exact name. */
const bindingRow = (page: Page, title: string) =>
  settings(page).locator(".hklabel", { hasText: new RegExp(`^${title}$`) });

const thanksCard = (page: Page) => page.getByRole("dialog", { name: "Thank you for trying Example Host" });

const settingsPanes = (page: Page) =>
  page
    .locator(".set-nav button:not(.set-back)")
    .evaluateAll((buttons) => buttons.map((b) => (b.textContent ?? "").trim()).filter(Boolean));

async function openPane(page: Page, name: string) {
  await page.locator(".set-nav").getByRole("button", { name, exact: true }).click();
}

const settings = (page: Page) => page.locator(".settings").first();

async function openPalette(page: Page, query: string) {
  await page.getByRole("button", { name: /Search notes and actions/ }).click();
  await page.getByPlaceholder("Search notes, files, chats, actions…").fill(query);
}

test.describe("another app's build, under a host", () => {
  test.use({ baseURL: HOST_ID_URL });

  test("setup has no Shortcuts step, and a host with no card of its own gets nothing of Rotli's", async ({
    page,
  }) => {
    await gotoExampleHost(page, "/?onboarding");
    const chords = await systemChords(page);
    await toTheLibrarian(page);
    await expectNoSystemShortcut(page.locator("body"), chords, "the Librarian step");
    await finishSetup(page);

    const card = thanksCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator(".thanks-note, .thanks-actions, .thanks-banner-site")).toHaveCount(0);
    await expect(card.getByRole("button", { name: /Share|GitHub/ })).toHaveCount(0);
    expect(await shellWords(card)).not.toMatch(/rotli/i);
    await expect(card.getByRole("button", { name: "Take the tour" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Start now" })).toBeVisible();
  });

  test("a host's own card says its words and shares its own link", async ({ page, context }) => {
    for (const site of ["https://x.com/**", "https://github.com/**"])
      await context.route(site, (route) =>
        route.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>" }),
      );
    await page.addInitScript(() => {
      const shared: ShareData[] = [];
      Object.assign(window, { shared });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data: ShareData) => void shared.push(data),
      });
    });
    await gotoExampleHost(page, "/?onboarding&thanks");
    await setUp(page);
    const card = thanksCard(page);
    await expect(card.locator(".thanks-note")).toHaveText(
      "Example Host is a synthetic app, kept as plain files.",
    );
    await expect(card.getByRole("group", { name: "Share Example Host" })).toBeVisible();
    await expectNoRotliLink(card, "the host's card");
    expect(await shellWords(card)).not.toMatch(/rotli/i);

    await card.getByRole("button", { name: "Share", exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared: ShareData[] }).shared))
      .toEqual([
        { title: "Example Host", text: "I’m trying Example Host.", url: "https://example.com/host" },
      ]);

    const post = page.waitForEvent("popup");
    await card.getByRole("button", { name: "Share on X" }).click();
    const intent = new URL((await post).url());
    expect(Object.fromEntries(intent.searchParams)).toEqual({
      text: "I’m trying Example Host.",
      url: "https://example.com/host",
    });

    const github = page.waitForEvent("popup");
    await card.getByRole("button", { name: "Star Example Host on GitHub" }).click();
    expect((await github).url()).toBe("https://github.com/example/example-host");
  });

  test("with no share sheet, the host's own line and link are copied and named", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true }),
    );
    await gotoExampleHost(page, "/?onboarding&thanks");
    await setUp(page);
    const card = thanksCard(page);
    await card.getByRole("button", { name: "Share", exact: true }).click();
    await expect(card.getByRole("status")).toHaveText(
      "The link to Example Host is copied. Paste it anywhere.",
    );
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "I’m trying Example Host. https://example.com/host",
    );
  });

  test("a host with a repository and no share line gets the GitHub mark alone", async ({ page }) => {
    await gotoExampleHost(page, "/?onboarding&thanks=repo");
    await setUp(page);
    const card = thanksCard(page);
    await expect(card.getByRole("button", { name: "Star Example Host on GitHub" })).toBeVisible();
    await expect(card.getByRole("button", { name: /Share/ })).toHaveCount(0);
    await expect(card.locator(".thanks-note")).toHaveCount(0);
  });

  test("a host that turns the card off ends setup as Start now does", async ({ page }) => {
    await gotoExampleHost(page, "/?onboarding&thanks=off");
    await setUp(page);
    await expect(page.getByRole("status", { name: "More in Settings" })).toBeVisible();
    await expect(thanksCard(page)).toHaveCount(0);
  });

  test("no Settings pane names a system-wide shortcut or links to Rotli", async ({ page }) => {
    await gotoExampleHost(page);
    const chords = await systemChords(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("button", { name: "About Example Host", exact: true })).toBeVisible();
    const panes = await settingsPanes(page);
    expect(panes.length).toBeGreaterThan(8);
    const leaks: string[] = [];
    const named = new RegExp(`(?:${chords.join("|")})|${SYSTEM_WIDE_WORDS.source}|${ROTLI_LINK.source}`, "i");
    for (const pane of panes) {
      await openPane(page, pane);
      leaks.push(...linesWith(await shellWords(settings(page)), named).map((line) => `${pane}: ${line}`));
    }
    expect(leaks).toEqual([]);
    // Keybindings lists what a build can bind: no system-wide row at all
    await openPane(page, "Keybindings");
    await expect(bindingRow(page, "Quick note")).toHaveCount(0);
    await expect(bindingRow(page, "Quick capture")).toHaveCount(0);
    await expect(settings(page).locator(".hkrow").first()).toBeVisible();
  });

  test("the shell has no Rotli link, no feedback lane and no system-wide chord hint", async ({ page }) => {
    await gotoExampleHost(page);
    const chords = await systemChords(page);
    await expect(page.getByRole("button", { name: "Feedback", exact: true })).toHaveCount(0);
    await expectNoRotliLink(page.locator("body"), "the workspace");

    const tabs = await page.getByRole("tab").count();
    for (let i = 0; i < tabs; i++) await page.locator(".tab .x").first().click();
    const empty = page.locator(".pane-empty");
    await expect(empty.getByText("All clear")).toBeVisible();
    await expect(empty.locator(".pane-empty-links")).toHaveCount(0);
    await expectNoRotliLink(empty, "the rest state");

    // the palette still runs the action; it teaches no chord for it
    for (const action of ["Quick capture", "Quick note"]) {
      await openPalette(page, action);
      const row = page.locator(".prow", { hasText: action }).first();
      await expect(row).toBeVisible();
      expect(await row.locator("kbd").allTextContents()).toEqual([]);
      await page.keyboard.press("Escape");
    }
    await openPalette(page, "Send feedback");
    await expect(page.locator(".prow", { hasText: "Send feedback" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expectNoSystemShortcut(page.locator(".sidebar").first(), chords, "the sidebar");
  });

  test("a host's feedback target opens, as given, from the sidebar, the palette and About", async ({
    page,
  }) => {
    // window.open is how the browser twin opens a link (lib/tauri openUrl)
    await page.addInitScript(() => {
      const opened: string[] = [];
      Object.assign(window, { opened });
      window.open = (url?: string | URL) => {
        opened.push(String(url));
        return null;
      };
    });
    const target = "mailto:feedback@example.com?subject=Example%20Host";
    const opened = () => page.evaluate(() => (window as unknown as { opened: string[] }).opened);
    await gotoExampleHost(page, "/?feedback=mail");

    const button = page.getByRole("button", { name: "Feedback", exact: true });
    await expect(button).toHaveAttribute("title", "Send feedback — opens your mail app");
    await button.click();
    await expect.poll(opened).toEqual([target]);

    await openPalette(page, "Send feedback");
    await page.locator(".prow", { hasText: "Send feedback" }).first().click();
    await expect.poll(opened).toEqual([target, target]);

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await openPane(page, "About Example Host");
    const link = settings(page).getByRole("link", { name: "Send feedback — opens your mail app" });
    await expect(link).toHaveAttribute("href", target);
    await link.click();
    await expect.poll(opened).toEqual([target, target, target]);
    await expectNoRotliLink(settings(page), "About");

    // the sidebar's switch for it is offered again, since there is a button
    await openPane(page, "Appearance");
    await expect(settings(page).locator(".swt", { hasText: /^Feedback$/ })).toHaveCount(1);
  });

  test("a host's web feedback target says it opens in the browser", async ({ page }) => {
    await gotoExampleHost(page, "/?feedback=web");
    await expect(page.getByRole("button", { name: "Feedback", exact: true })).toHaveAttribute(
      "title",
      "Send feedback — opens in your browser",
    );
  });

  test("a host that only names itself seeds a welcome note with no system-wide chord", async ({ page }) => {
    await gotoExampleHost(page, "/?onboarding&plain&thanks=off");
    await page.getByRole("button", { name: /^Connect Example Sync/ }).click();
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page.getByRole("button", { name: "Choose folder…" }).click();
    await page.getByRole("button", { name: /^Finish setup/ }).click();
    await expect(page.getByRole("tab", { selected: true })).toContainText("Welcome to Example Host");
    const note = page.locator(".cm-content").last();
    await expect(note).toContainText("Open Chat and ask about one of your notes.");
    await expect(note).not.toContainText("⌥");
  });
});

// The lines follow the shortcuts, not the host: with Rotli's own bundle ID the
// build registers them, host or not, and every line stays.
test("a host on a build that holds the shortcuts keeps their lines, and still shows no Rotli link", async ({
  page,
}) => {
  await gotoExampleHost(page, "/?onboarding");
  await toTheLibrarian(page, 4);
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Three shortcuts, yours to change." })).toBeVisible();
  await finishSetup(page);
  const card = thanksCard(page);
  await expect(card).toBeVisible();
  await expectNoRotliLink(card, "the card");
  await card.getByRole("button", { name: "Start now" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await openPane(page, "Security");
  await expect(settings(page)).toContainText("quick captures (⌥C) are secure at birth");
  await openPane(page, "Appearance");
  await expect(settings(page)).toContainText("⌥A from anywhere");
  await openPane(page, "General");
  await expect(settings(page)).toContainText("A floating note you summon with ⌥Q");
  await openPane(page, "Keybindings");
  await expect(bindingRow(page, "Quick note")).toHaveCount(1);
});

test.describe("another app's build, with no host registered", () => {
  test.use({ baseURL: HOST_ID_URL });

  test("the shortcut lines are gone all the same", async ({ page }) => {
    failOnPageErrors(page);
    await gotoApp(page);
    const chords = await systemChords(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    for (const pane of ["General", "Appearance", "Security", "Keybindings"]) {
      await openPane(page, pane);
      await expectNoSystemShortcut(settings(page), chords, pane);
    }
  });
});
