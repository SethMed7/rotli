// The desktop twin's half of a plain Markdown file in the file surface (Rotli
// Web's lane renders real bytes: e2e/web/rotli-web-plain-markdown.spec.ts).
// Here the native header stays whole: Rendered ⇄ Raw sits beside Open
// externally, and the twin reads no file bytes, so the body is empty.

import { expect, test } from "@playwright/test";

import { gotoApp } from "./support";

test("a plain .md keeps Open externally beside its Rendered ⇄ Raw pick", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(async () => {
    // a reused Vite server may serve the mounted store under a stamped URL
    const panesPath = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .find((name) => new URL(name).pathname === "/src/state/panes.ts");
    if (!panesPath) throw new Error("the mounted panes module could not be located");
    const { usePanesStore } = await import(/* @vite-ignore */ panesPath);
    usePanesStore.getState().openFile("MAP.md", { newTab: true });
  });

  const header = page.locator(".pane-surface-slot.active .file-head");
  await expect(header).toContainText("MAP.md");
  const modes = header.getByRole("group", { name: "View mode" });
  await expect(modes.getByRole("button", { name: "Rendered" })).toHaveAttribute("aria-pressed", "true");
  await expect(header.getByRole("button", { name: /Open externally/ })).toBeVisible();
  await modes.getByRole("button", { name: "Raw" }).click();
  await expect(page.locator(".pane-surface-slot.active pre.file-text")).toHaveText("(empty file)");
  await expect(header.getByRole("button", { name: /Open externally/ })).toBeVisible();

  // a plain text file keeps its one raw view, with no pick
  await page.evaluate(async () => {
    const panesPath = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .find((name) => new URL(name).pathname === "/src/state/panes.ts");
    const { usePanesStore } = await import(/* @vite-ignore */ panesPath!);
    usePanesStore.getState().openFile("notes.txt", { newTab: true });
  });
  await expect(header).toContainText("notes.txt");
  await expect(header.getByRole("group", { name: "View mode" })).toHaveCount(0);
});
