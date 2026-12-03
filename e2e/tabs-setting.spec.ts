// Settings › Appearance › Tabs: Always, With 2 or more, and Never, set apart
// for Notes and for Chat. Real controls only — the Settings pills, the
// sidebar's New note and New chat, a tab's close, and the titlebar's Back.

import { expect, type Page, test } from "@playwright/test";

import { gotoApp } from "./support";

async function setTabs(page: Page, family: "Notes" | "Chat", mode: "Always" | "With 2 or more" | "Never") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const group = page.getByRole("group", { name: `${family} tabs`, exact: true });
  await group.getByRole("button", { name: mode, exact: true }).click();
  await expect(group.getByRole("button", { name: mode, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Back to notes", exact: true }).click();
}

const strip = (page: Page) => page.locator(".tabstrip");
const tabs = (page: Page) => page.getByRole("tab");
const newNote = (page: Page) => page.getByRole("button", { name: "New note in Main" }).click();
const editorTitle = (page: Page) => page.locator(".pane .cm-content .cm-line").first();

test("Tabs starts on Always for both, and the strip shows with one tab", async ({ page }) => {
  await gotoApp(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  for (const family of ["Notes", "Chat"]) {
    const group = page.getByRole("group", { name: `${family} tabs`, exact: true });
    await expect(group.getByRole("button", { name: "Always", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
  await page.getByRole("button", { name: "Back to notes", exact: true }).click();
  await expect(strip(page)).toBeVisible();
  await expect(tabs(page)).toHaveCount(1);
});

test("Notes — With 2 or more: the strip comes with a second tab and goes with it, focus stays reachable", async ({
  page,
}) => {
  await gotoApp(page);
  await setTabs(page, "Notes", "With 2 or more");
  await expect(strip(page)).toHaveCount(0);

  await page.locator(".tabplus").waitFor({ state: "detached" });
  await newNote(page);
  await expect(strip(page)).toBeVisible();
  await expect(tabs(page)).toHaveCount(2);

  // close the keyboard-focused tab: the strip leaves, focus lands in the pane
  await tabs(page).last().focus();
  await tabs(page).last().click({ button: "middle" });
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator(".pane-body")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("body")).not.toBeFocused();
});

test("Notes — Never: one item at a time, and Back returns to the one before", async ({ page }) => {
  await gotoApp(page);
  const first = (await editorTitle(page).textContent()) ?? "";
  await setTabs(page, "Notes", "Never");
  await expect(strip(page)).toHaveCount(0);

  await newNote(page);
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator(".pane")).toHaveCount(1);
  await expect(editorTitle(page)).not.toHaveText(first);

  await page.getByRole("button", { name: /^Back — previous note/ }).click();
  await expect(editorTitle(page)).toHaveText(first);
  await expect(strip(page)).toHaveCount(0);

  // switching back to Always shows every tab the pane holds: still one
  await setTabs(page, "Notes", "Always");
  await expect(tabs(page)).toHaveCount(1);
});

test("Chat — each mode, set apart from Notes", async ({ page }) => {
  await gotoApp(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();

  // Never: a second New chat replaces the first; Notes keeps its strip
  await setTabs(page, "Chat", "Never");
  await page.locator(".sb-chatnew").click();
  await expect(page.locator(".chat-surface")).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  await page.locator(".sb-chatnew").click();
  await expect(strip(page)).toHaveCount(0);
  await setTabs(page, "Chat", "Always");
  // the seeded note and ONE chat
  await expect(tabs(page)).toHaveCount(2);
  await expect(page.getByRole("tab", { name: /New chat/ })).toHaveCount(1);

  // With 2 or more: a lone chat hides the strip, a second one shows it
  await page.getByRole("tab").first().click();
  await page.locator(".tab.active").getByRole("button", { name: "Close tab" }).click();
  await expect(tabs(page)).toHaveCount(1);
  await setTabs(page, "Chat", "With 2 or more");
  await expect(strip(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.locator(".sb-chatnew").click();
  await expect(strip(page)).toBeVisible();
  await expect(tabs(page)).toHaveCount(2);

  // Notes set to Never never touches a chat's strip
  await setTabs(page, "Notes", "Never");
  await expect(strip(page)).toBeVisible();
});

test("a split under Never keeps one item per pane, each without a strip", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await gotoApp(page);
  await setTabs(page, "Notes", "Never");
  await page.locator(".pane-body").first().click();
  await page.getByRole("button", { name: /Search notes and actions/ }).click();
  await page.getByPlaceholder(/Search notes/).fill("Split right");
  await page.locator(".prow", { hasText: "Split right" }).first().click();
  await expect(page.locator(".pane")).toHaveCount(2);
  await expect(strip(page)).toHaveCount(0);
  await newNote(page);
  await expect(page.locator(".pane")).toHaveCount(2);
  await expect(strip(page)).toHaveCount(0);
  // back on Always: each pane still holds exactly one tab
  await setTabs(page, "Notes", "Always");
  await expect(strip(page)).toHaveCount(2);
  await expect(tabs(page)).toHaveCount(2);
});
