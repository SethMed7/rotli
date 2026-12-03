// A plain Markdown file (no Rotli id — a vault's root MAP.md) opened in the
// file surface renders the way a note reads, with a Raw view beside it, and
// is never written: the bytes on disk are compared before and after every
// gesture. The tab is restored from the vault's saved layout at launch, one of
// the real ways a file tab reaches the surface.

import { expect, type Page, test } from "@playwright/test";

import { readOpfsBase64, startWithFolder } from "./support";

const MAP = [
  "# Vault map",
  "",
  "Start at **this file**, then read [[Hello]].",
  "",
  "## Areas",
  "",
  "- Projects",
  "- People",
  "  - [ ] call back",
  "",
  "| Area | Where |",
  "| --- | --- |",
  "| Work | wiki/work |",
  "| Home | wiki/home |",
  "",
  "```ts",
  "const answer = 42;",
  "```",
  "",
].join("\n");

const HELLO = "---\nid: 01TESTNOTE0000000000000001\ntitle: Hello\n---\n\n# Hello\n\nA note.\n";

const VIEWSTATE = JSON.stringify({
  v: 1,
  root: {
    kind: "leaf",
    id: "pane-1",
    tabs: [{ id: "tab-map", surfaceKind: "file", fileId: "MAP.md" }],
    activeTabId: "tab-map",
  },
  focusedPaneId: "pane-1",
  selectedFolderId: "",
  activeView: null,
  mru: [],
  itemTouchedAt: {},
  chatTouchedAt: {},
});

async function openMap(page: Page): Promise<void> {
  await startWithFolder(page, {
    "MAP.md": MAP,
    "notes/hello.md": HELLO,
    ".rotli/viewstate.json": VIEWSTATE,
    ".rotli/settings.json": JSON.stringify({ onboarded: true }),
  });
  await expect(page.locator(".file-head")).toContainText("MAP.md");
}

const modes = (page: Page) => page.locator(".file-head").getByRole("group", { name: "View mode" });
const rendered = (page: Page) => page.locator(".md-file-view .cm-content");

test("a plain .md renders like a note by default, and Raw shows its text", async ({ page }) => {
  await openMap(page);
  const before = await readOpfsBase64(page, "MAP.md");
  expect(before).not.toBe("");

  await expect(modes(page).getByRole("button", { name: "Rendered" })).toHaveAttribute("aria-pressed", "true");
  await expect(rendered(page)).toBeVisible();
  // headings, a table, code — rendered, the Markdown markers gone
  await expect(rendered(page).locator(".cm-line").first()).toHaveText("Vault map");
  await expect(rendered(page)).not.toContainText("**this file**");
  await expect(rendered(page).locator("table")).toContainText("wiki/work");
  await expect(rendered(page)).toContainText("const answer = 42;");
  // Open externally is a Mac action; e2e/plain-markdown-file.spec.ts sees it kept

  await modes(page).getByRole("button", { name: "Raw" }).click();
  await expect(modes(page).getByRole("button", { name: "Raw" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("pre.file-text")).toContainText("# Vault map");
  await expect(page.locator("pre.file-text")).toContainText("| Area | Where |");
  await expect(rendered(page)).toHaveCount(0);

  await modes(page).getByRole("button", { name: "Rendered" }).click();
  await expect(rendered(page)).toBeVisible();
  expect(await readOpfsBase64(page, "MAP.md")).toBe(before);
});

test("nothing in the rendered view writes the file", async ({ page }) => {
  await openMap(page);
  const before = await readOpfsBase64(page, "MAP.md");
  // a checkbox, a heading, typing: a note would take each; this file takes none
  const box = rendered(page).locator("input[type=checkbox], .cm-task, [role=checkbox]").first();
  if (await box.count()) await box.click({ force: true });
  await rendered(page).locator(".cm-line").nth(2).click();
  await page.keyboard.type("typed");
  await page.keyboard.press("Enter");
  await expect(rendered(page)).not.toContainText("typed");
  // past the editor's save debounce
  await page.waitForTimeout(1200);
  expect(await readOpfsBase64(page, "MAP.md")).toBe(before);
  await expect(page.locator(".file-head")).toContainText("MAP.md");
});

test("the Raw pick lasts for the session only: a reload opens it rendered again", async ({ page }) => {
  await openMap(page);
  await modes(page).getByRole("button", { name: "Raw" }).click();
  await expect(page.locator("pre.file-text")).toBeVisible();
  await page.reload();
  await expect(page.locator(".file-head")).toContainText("MAP.md");
  await expect(modes(page).getByRole("button", { name: "Rendered" })).toHaveAttribute("aria-pressed", "true");
  await expect(rendered(page)).toBeVisible();
});

test("a [[wikilink]] in the file opens its note, as it would from a note", async ({ page }) => {
  await openMap(page);
  const before = await readOpfsBase64(page, "MAP.md");
  await rendered(page).getByText("Hello", { exact: true }).click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("Hello");
  expect(await readOpfsBase64(page, "MAP.md")).toBe(before);
});
