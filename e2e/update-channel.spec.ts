// The opt-in update channel's card in Settings › Updates
// (docs/operations/update-channels.md). A build shows it only when its Tauri
// config carries a channel. The browser twin proves what the card shows and
// what a yes saves; it reads no feed, so which feed a check reads is proven by
// the Rust and unit tests, and the install itself only in a signed build.

import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { gotoApp, UPDATE_CHANNEL_URL } from "./support";

const card = (page: import("@playwright/test").Page) => page.locator("section.set-channel");

async function openUpdates(page: import("@playwright/test").Page) {
  await gotoApp(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const auto = page.getByRole("switch", { name: /^Check for updates automatically / });
  await auto.scrollIntoViewIfNeeded();
  await expect(auto).toBeVisible();
}

// The default server builds from tauri.conf.json alone: whether it shows a
// card follows whether that file carries a channel.
const baseCarriesChannel =
  (JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as { plugins?: Record<string, unknown> })
    .plugins?.updateChannel !== undefined;

test("a build shows the card only when its config carries a channel", async ({ page }) => {
  await openUpdates(page);
  await expect(card(page)).toHaveCount(baseCarriesChannel ? 1 : 0);
});

test.describe("a build that carries a channel", () => {
  test.use({ baseURL: UPDATE_CHANNEL_URL });

  test("offers it, switches on a yes, and switches back", async ({ page }) => {
    await openUpdates(page);
    await expect(card(page)).toHaveAttribute("data-update-channel", "off");
    await expect(card(page).getByRole("heading", { name: "Example channel", exact: true })).toBeVisible();
    await expect(card(page)).toContainText("Nothing changes until you choose Switch.");
    await expect(card(page).getByRole("link", { name: "About this channel" })).toBeVisible();

    const main = card(page).getByRole("button", { name: "Switch", exact: true });
    await main.click();
    await expect(card(page)).toHaveAttribute("data-update-channel", "on");
    await expect(
      card(page).getByRole("heading", { name: "Updates come from Example channel" }),
    ).toBeVisible();
    // the twin reads no feed: its check finds nothing newer
    await expect(card(page).getByRole("status")).toHaveText("Up to date on this channel.");
    await expect(card(page).getByRole("button", { name: "Not now" })).toHaveCount(0);
    // one button in one place: focus stays on it as it becomes Switch back
    const back = card(page).getByRole("button", { name: "Switch back", exact: true });
    await expect(back).toBeFocused();

    await back.click();
    await expect(card(page)).toHaveAttribute("data-update-channel", "off");
    await expect(card(page).getByRole("status")).toHaveText("Updates come from the default channel again.");
    await expect(card(page).getByRole("button", { name: "Switch", exact: true })).toBeFocused();
  });

  test("Not now puts the card away and changes nothing", async ({ page }) => {
    await openUpdates(page);
    await card(page).getByRole("button", { name: "Not now", exact: true }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByRole("switch", { name: /^Check for updates automatically / })).toBeVisible();
  });
});
