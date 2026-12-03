// The look seams in a real browser (docs/architecture/host-seams.md, "The
// look"): the backdrop behind see-through chrome with the content on a solid
// sheet, sentence-case sidebar labels, the grouped Settings nav, Appearance
// with one family and its optional sections hidden, bare heads with no
// scenery, and the first-run folder row's connected state. The host is
// synthetic (host-look.fixture.ts).

import { expect, type Page, test } from "@playwright/test";

import { gotoExampleHost } from "./support";

const FIXTURE = "/e2e/host-look.fixture.ts";
const asLookHost = (page: Page, path = "/") => gotoExampleHost(page, path, FIXTURE);

const background = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((node) => getComputedStyle(node).backgroundColor);

test("the backdrop sits behind clear chrome, and the content stays a solid rounded sheet", async ({
  page,
}) => {
  await asLookHost(page);
  const backdrop = page.locator(".host-backdrop");
  await expect(backdrop).toHaveAttribute("aria-hidden", "true");
  await expect(backdrop.locator("[data-sample-backdrop]")).toHaveCount(1);
  expect(await background(page, ".titlebar")).toBe("rgba(0, 0, 0, 0)");
  // the sidebar keeps a tint: some see-through, never fully clear
  const tint = await background(page, ".sidebar");
  expect(tint).toMatch(/^(rgba|color)\(/);
  expect(tint).not.toBe("rgba(0, 0, 0, 0)");
  const sheet = page.locator(".threepane > .panes");
  const look = await sheet.evaluate((node) => {
    const style = getComputedStyle(node);
    return { bg: style.backgroundColor, radius: style.borderTopLeftRadius, edge: style.borderTopWidth };
  });
  expect(look.bg).not.toBe("rgba(0, 0, 0, 0)");
  expect(look.bg).not.toMatch(/rgba\(.*, 0\.\d+\)$/);
  expect(look).toMatchObject({ radius: "10px", edge: "1px" });
});

test("under Reduce transparency the backdrop gives way to solid tones", async ({ page }) => {
  // Chromium takes the media feature over its DevTools protocol
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await asLookHost(page);
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
  await expect(page.locator(".host-backdrop")).toBeHidden();
  expect(await background(page, ".sidebar")).not.toMatch(/, 0\.\d+\)$/);
});

test("the sidebar's eyebrows are sentence case", async ({ page }) => {
  await asLookHost(page);
  await expect(page.locator(".sidebar")).toHaveAttribute("data-labels", "sentence");
  const eyebrow = page.locator(".sidebar .fsec").first();
  await expect(eyebrow).toBeVisible();
  expect(await eyebrow.evaluate((node) => getComputedStyle(node).textTransform)).toBe("none");
});

test("Settings: grouped nav, one family, hidden sections and a bare head with no scenery", async ({
  page,
}) => {
  await asLookHost(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  const groups = nav.getByRole("group");
  await expect(groups).toHaveCount(3);
  expect(await groups.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")))).toEqual([
    "Your account",
    "This Mac",
    "Advanced",
  ]);
  await nav.getByRole("group", { name: "This Mac" }).getByRole("button", { name: "Appearance" }).click();
  await expect(page.getByRole("heading", { name: "Appearance", level: 3 })).toHaveClass("set-bare-title");
  const body = page.locator(".set-body");
  await expect(body.getByText("Color scheme", { exact: true })).toBeVisible();
  for (const gone of [
    "Theme family",
    "Primary color",
    "Theme button",
    "Buddy",
    "Conversation navigator",
    "New chat welcome",
    "Board background",
    "Markdown source",
  ])
    await expect(body.getByRole("heading", { name: gone, exact: true })).toHaveCount(0);
  await expect(page.locator(".set-banner, .set-scenery, .set-sky-life")).toHaveCount(0);
  // the sun flips light and dark of the one family
  await expect(page.getByRole("button", { name: /Ocean Dark/ })).toBeVisible();
});

test("the folder row: a clear not-yet state, then Connected with its path from ~", async ({ page }) => {
  await asLookHost(page, "/?onboarding");
  await page.getByRole("button", { name: /^Choose where notes live/ }).click();
  const row = page.locator(".setup-row");
  await expect(row).toHaveAttribute("data-state", "waiting");
  await expect(row.getByText("No folder yet")).toBeVisible();
  const finish = page.getByRole("button", { name: /^Finish setup/ });
  await expect(finish).toBeDisabled();
  await row.getByRole("button", { name: "Choose folder…" }).click();
  await expect(row).toHaveAttribute("data-state", "connected");
  await expect(row.getByText("Connected")).toBeVisible();
  await expect(row.locator(".setup-row-path")).toHaveText(/^~\//);
  await expect(row.getByRole("button", { name: "Choose another…" })).toBeVisible();
  await expect(finish).toBeEnabled();
});
