// A host's identity in a real browser (docs/architecture/host-seams.md, "The
// words" and "The look"): its name where Rotli's copy means the running app,
// its starting theme family, and no quokka anywhere. The host is synthetic
// (host-identity.fixture.ts). Standalone Rotli is the rest of the suite.

import { expect, type Page, test } from "@playwright/test";

import { failOnPageErrors } from "./support";

async function asHost(page: Page, path = "/") {
  failOnPageErrors(page);
  await page.route(/\/(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      '<script type="module" src="/src/main.tsx">',
      '<script type="module" src="/e2e/host-identity.fixture.ts">',
    );
    await route.fulfill({ response, body });
  });
  await page.goto(path);
  // A host's entry imports Rotli's Settings, chat and first-run modules before
  // the app, so a cold dev server on a small runner can take longer than an
  // assertion's 5 s to show anything. Wait for the app itself, as gotoApp
  // does, before asserting on it.
  await page
    .locator(path.includes("onboarding") ? ".setup-shell" : ".tabstrip")
    .first()
    .waitFor();
}

/** No quokka drawn, no quokka mark, no pose, and no quokka in the shell's
 * words. The demo vault's notes are synthetic content, not the shell, and one
 * of them is about the quokka, so note text and titles are left out. */
async function expectNoQuokka(page: Page) {
  await expect(page.locator(".quokka, .quokka-mark, [data-pose]")).toHaveCount(0);
  const shellText = await page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll(".cm-editor, .tabstrip, .main-tree, [data-note-id], .sb-list")
      .forEach((n) => n.remove());
    return clone.textContent ?? "";
  });
  expect(shellText).not.toMatch(/quokka/i);
}

test("the workspace names the host, starts on its family and draws no quokka", async ({ page }) => {
  await asHost(page);
  await page.locator(".tabstrip").first().waitFor();
  await expect(page).toHaveTitle("Example Host");
  await expect(page.locator("html")).toHaveAttribute("data-theme", /^ocean-/);
  await expect(page.locator(".sb-home-dashboard-head")).toContainText("Example Host activity");
  // the host's mark where the search field showed the quokka mark
  await expect(page.locator(".host-product-mark [data-host-mark]").first()).toBeVisible();
  await expectNoQuokka(page);

  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.locator(".sb-chatnew").first().click();
  // the twin has no vault for chat, so its empty state stands where the
  // composer would; the composer's own words are routed and checked by
  // check:product-name
  await expect(page.locator(".chat-surface .list-empty")).toBeVisible();
  await expectNoQuokka(page);
});

test("Settings › Appearance has no quokka studio and no quokka trails", async ({ page }) => {
  await asHost(page);
  await page.locator(".tabstrip").first().waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(
    page.getByRole("radiogroup", { name: "Conversation navigator" }).getByRole("radio"),
  ).toHaveCount(2);
  await expectNoQuokka(page);
  await page.getByRole("button", { name: "About Example Host", exact: true }).click();
  await expectNoQuokka(page);
});

test("first run names the host and shows no quokka on any screen", async ({ page }) => {
  // The island intro removes itself after a few seconds, and a loaded runner
  // can be slower than that, so note everything it ever mounted rather than
  // catching it on screen: it must play, and never with the quokka's shell.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const seen = { intro: false, quokka: false };
    Object.assign(window, { introSeen: seen });
    new MutationObserver(() => {
      seen.intro ||= !!document.querySelector("[data-testid='onboarding-intro']");
      seen.quokka ||= !!document.querySelector(".onb-intro-quokka");
    }).observe(document, { childList: true, subtree: true });
  });
  await asHost(page, "/?onboarding");
  await expect(page.getByRole("heading", { name: "Make Example Host yours." })).toBeVisible();
  await expect(page.getByText("What should Example Host call you?")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { introSeen: object }).introSeen))
    .toEqual({ intro: true, quokka: false });
  await expectNoQuokka(page);
  await page.getByRole("button", { name: "Skip setup" }).click();
  const prompt = page.getByRole("dialog", { name: "Example Host needs a folder for your notes" });
  await expect(prompt).toBeVisible();
  await expectNoQuokka(page);
  await prompt.getByRole("button", { name: /Choose a folder/ }).click();
  await expect(page.getByRole("dialog", { name: "Thank you for trying Example Host" })).toBeVisible();
  await expectNoQuokka(page);
});

test("a host's plain first run: its order and words, its blocks, and no scenery", async ({ page }) => {
  await asHost(page, "/?onboarding&plain");
  await expect(page.locator(".onb[data-look='plain']")).toBeVisible();
  await expect(page.getByText("1 of 2")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Make Example Host yours." })).toBeVisible();
  // the host's block, and no theme choice, companion, scenery or intro
  await expect(page.getByRole("group", { name: "Example Host tools" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Appearance mode" })).toHaveCount(0);
  await expect(page.locator(".setup-companion, .onb-scenery, [data-testid='onboarding-intro']")).toHaveCount(
    0,
  );
  await expectNoQuokka(page);

  await page.getByRole("button", { name: /^Connect Example Sync/ }).click();
  await expect(page.getByText("2 of 2")).toBeVisible();
  await expect(page.locator(".setup-progress")).toContainText("Connect");
  await expect(
    page.getByRole("heading", { name: "Connect Example Sync, then pick a folder." }),
  ).toBeVisible();
  // the step waits for the host's row and for a folder
  const finish = page.getByRole("button", { name: /^Finish setup/ });
  await expect(finish).toBeDisabled();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(finish).toBeDisabled();
  await page.getByRole("button", { name: "Choose folder…" }).click();
  await expect(page.getByRole("button", { name: "Choose another…" })).toBeVisible();
  await expect(finish).toBeEnabled();
  await expectNoQuokka(page);
  await finish.click();

  // the thank-you is words alone
  const thanks = page.getByRole("dialog", { name: "Thank you for trying Example Host" });
  await expect(thanks.locator(".thanks-banner--plain")).toBeVisible();
  await expect(thanks.locator("svg.thanks-banner-sky, .thanks-banner-horizon")).toHaveCount(0);
});

test("Back walks a host's order, and a host's own step sits where its order puts it", async ({ page }) => {
  await asHost(page, "/?onboarding&plain&hoststep");
  await expect(page.getByText("1 of 3")).toBeVisible();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "One more thing." })).toBeVisible();
  await expect(page.getByText("2 of 3")).toBeVisible();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByText("3 of 3")).toBeVisible();
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page.getByRole("heading", { name: "One more thing." })).toBeVisible();
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page.getByRole("heading", { name: "Make Example Host yours." })).toBeVisible();
});

test("Skip setup on a plain first run asks for a folder alone, with no scene", async ({ page }) => {
  await asHost(page, "/?onboarding&plain");
  await page.getByRole("button", { name: "Skip setup" }).click();
  const prompt = page.getByRole("dialog", { name: "Example Host needs a folder for your notes" });
  await expect(prompt).toBeVisible();
  await expect(
    page.locator(".vault-needed[data-look='plain'] .pane-scene, .vault-needed .pane-empty-scene"),
  ).toHaveCount(0);
  await expectNoQuokka(page);
});

test("a vault the build already has isn't a chosen folder: Finish waits for a pick", async ({ page }) => {
  await asHost(page, "/?onboarding&plain");
  await expect(page.getByRole("heading", { name: "Make Example Host yours." })).toBeVisible();
  // a host's first launch has its scratch vault bound already
  await page.evaluate(
    async (url) => (await import(url)).useVaultStore.getState().setStatus("configured"),
    "/src/state/vault.ts",
  );
  await page.getByRole("button", { name: /^Connect Example Sync/ }).click();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const finish = page.getByRole("button", { name: /^Finish setup/ });
  await expect(page.getByRole("button", { name: "Choose folder…" })).toBeVisible();
  await expect(finish).toBeDisabled();
  await page.getByRole("button", { name: "Choose folder…" }).click();
  await expect(finish).toBeEnabled();
  // a folder picked in this setup stays chosen through Back and on again
  await page.getByRole("button", { name: /^Back/ }).click();
  await page.getByRole("button", { name: /^Connect Example Sync/ }).click();
  await expect(page.getByRole("button", { name: "Choose another…" })).toBeVisible();
  await expect(finish).toBeEnabled();
});

test("Skip the rest on a host's step before the folder asks for a folder", async ({ page }) => {
  await asHost(page, "/?onboarding&plain&hoststep");
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "One more thing." })).toBeVisible();
  await page.getByRole("button", { name: "Skip the rest" }).click();
  // setup never ends without a vault: the one prompt for a folder
  await expect(
    page.getByRole("dialog", { name: "Example Host needs a folder for your notes" }),
  ).toBeVisible();
});

test("the folder step's keyboard chord waits for the host's blocks, like its button", async ({ page }) => {
  await asHost(page, "/?onboarding&gated");
  await page.getByRole("button", { name: "Choose where notes live" }).click();
  const choose = page.getByRole("button", { name: /^Choose a folder/ });
  await expect(choose).toBeDisabled();
  // the chord runs the step's primary action (setup.continue)
  const press = () =>
    page.evaluate(() =>
      (window as unknown as { __rotli: { dispatch: (id: string) => void } }).__rotli.dispatch(
        "setup.continue",
      ),
    );
  await press();
  await expect(page.getByText("2 of 4")).toBeVisible();
  await expect(choose).toBeDisabled();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(choose).toBeEnabled();
  await press();
  await expect(page.getByText("3 of 4")).toBeVisible();
});
