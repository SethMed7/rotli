// A host's identity in a real browser (docs/architecture/host-seams.md, "The
// words" and "The look"): its name where Rotli's copy means the running app,
// its starting theme family, and no quokka anywhere. The host is synthetic
// (host-identity.fixture.ts). Standalone Rotli is the rest of the suite.

import { expect, type Page, test } from "@playwright/test";

import { gotoExampleHost as asHost } from "./support";

/** No quokka drawn, no quokka mark, no pose, and no quokka in the shell's
 * words. The demo vault's notes are synthetic content, not the shell, and one
 * of them is about the quokka, so note text and titles are left out; `skip`
 * leaves out more (the buddy picker, which offers the quokka by name). */
async function expectNoQuokka(page: Page, skip = "") {
  await expect(page.locator(".quokka, .quokka-mark, [data-pose]")).toHaveCount(0);
  const shellText = await page.evaluate((more) => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll(
        `.cm-editor, .tabstrip, .main-tree, [data-note-id], .sb-list${more ? `, ${more}` : ""}`,
      )
      .forEach((n) => n.remove());
    return clone.textContent ?? "";
  }, skip);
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
  await expectNoQuokka(page, ".buddy-picker");
  await page.getByRole("button", { name: "About Example Host", exact: true }).click();
  await expectNoQuokka(page);
});

test("Settings › Appearance › Buddy picks the quokka, the host's own buddy, or none, live", async ({
  page,
}) => {
  await asHost(page);
  await page.locator(".tabstrip").first().waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const picker = page.getByRole("radiogroup", { name: "Buddy" });
  const trails = page.getByRole("radiogroup", { name: "Conversation navigator" }).getByRole("radio");
  await expect(picker.getByRole("radio")).toHaveText(["None", "Quokka", "Dot"]);
  await expect(picker.getByRole("radio", { name: "None" })).toHaveAttribute("aria-checked", "true");

  // keyboard: the choice is a button in the tab order
  await picker.getByRole("radio", { name: "Quokka" }).focus();
  await page.keyboard.press("Enter");
  await expect(picker.getByRole("radio", { name: "Quokka" })).toHaveAttribute("aria-checked", "true");
  await expect(picker.locator(".buddy-choice.sel")).toHaveText("Quokka");
  await expect(page.getByTestId("chat-buddy-preview")).toBeVisible();
  await expect(trails).toHaveCount(4);

  await picker.getByRole("radio", { name: "Dot" }).click();
  // the host's buddy stands where the pane head's quokka stood
  await expect(page.locator("[data-host-buddy]").first()).toBeVisible();
  await expect(page.getByTestId("chat-buddy-preview")).toHaveCount(0);
  await expect(trails).toHaveCount(2);
  await expectNoQuokka(page, ".buddy-picker");

  await picker.getByRole("radio", { name: "None" }).click();
  await expect(page.locator("[data-host-buddy]")).toHaveCount(0);
  await expectNoQuokka(page, ".buddy-picker");
});

test("Settings › Appearance › App icon shows a host's own choices and hands it the pick", async ({
  page,
}) => {
  await asHost(page, "/?appicons");
  await page.locator(".tabstrip").first().waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const row = page.getByRole("group", { name: "App icon" });
  await expect(row.getByRole("button")).toHaveText(["Light tile", "Dark tile"]);
  await expect(row.getByRole("button", { name: "Light tile" })).toHaveAttribute("aria-pressed", "true");
  await row.getByRole("button", { name: "Dark tile" }).click();
  await expect(row.getByRole("button", { name: "Dark tile" })).toHaveAttribute("aria-pressed", "true");
  await expect(row.getByRole("button", { name: "Light tile" })).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(() => (window as unknown as { __hostIconPicks: string[] }).__hostIconPicks),
  ).toEqual(["dark"]);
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

test("a host's own step can open first run, under one scene, with its arrival after Finish", async ({
  page,
}) => {
  await asHost(page, "/?onboarding&plain&hostfirst");
  const scene = page.getByTestId("synthetic-scene");
  await expect(page.getByRole("heading", { name: "Pick a look." })).toBeVisible();
  await expect(page.getByText("1 of 3")).toBeVisible();
  await expect(scene).toHaveAttribute("data-step", "synthetic-look");
  // the first step says Skip setup and has no Back
  await expect(page.getByRole("button", { name: "Skip setup" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Back/ })).toHaveCount(0);
  const mounted = await scene.getAttribute("data-mounted");

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Make Example Host yours." })).toBeVisible();
  await expect(page.getByText("2 of 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip the rest" })).toBeVisible();
  await expect(scene).toHaveAttribute("data-count", "2/3");

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByText("3 of 3")).toBeVisible();
  await expect(scene).toHaveAttribute("data-step", "vault");
  // one scene from the first step to the folder step, never remade
  await expect(scene).toHaveAttribute("data-mounted", mounted!);
  // Back to You, then back to the host's first step
  await page.getByRole("button", { name: /^Back/ }).click();
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page.getByRole("heading", { name: "Pick a look." })).toBeVisible();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();

  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByRole("button", { name: "Choose folder…" }).click();
  await page.getByRole("button", { name: /^Finish setup/ }).click();
  // the host's arrival in place of the thank-you card, and the scene gone with setup
  const arrival = page.getByRole("dialog", { name: "Welcome to Example Host" });
  await expect(arrival).toBeVisible();
  await expect(page.locator(".thanks-card")).toHaveCount(0);
  await expect(scene).toHaveCount(0);
  await arrival.getByRole("button", { name: "Start now" }).click();
  await expect(arrival).toHaveCount(0);
  await expectNoQuokka(page);
});

// A saved "quokka" under such a host is buddy.test.ts's: the browser build
// keeps no app settings from one load to the next.
test("a host that withdrew the quokka draws none and offers no buddy picker", async ({ page }) => {
  await asHost(page, "/?noquokka");
  await page.locator(".tabstrip").first().waitFor();
  await expect(page.locator(".host-product-mark [data-host-mark]").first()).toBeVisible();
  await expectNoQuokka(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "Buddy" })).toHaveCount(0);
  await expect(page.getByTestId("chat-buddy-preview")).toHaveCount(0);
  await expectNoQuokka(page);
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

/** A host's plain first run, start to finish, into a new vault. */
async function firstRunIntoNewVault(page: Page, path: string) {
  await asHost(page, path);
  await page.getByRole("button", { name: /^Connect Example Sync/ }).click();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByRole("button", { name: "Choose folder…" }).click();
  await page.getByRole("button", { name: /^Finish setup/ }).click();
  const thanks = page.getByRole("dialog", { name: "Thank you for trying Example Host" });
  await thanks.getByRole("button").last().click();
  await expect(thanks).toHaveCount(0);
}

/** The rows of Main's Welcome folder, opened if it isn't. */
async function welcomeFolderRows(page: Page): Promise<string[]> {
  const folder = page.locator(".main-tree [data-main-folder='1']", { hasText: "Welcome" });
  await expect(folder).toBeVisible();
  if ((await folder.getAttribute("aria-expanded")) !== "true") await folder.click();
  return page
    .locator(".main-tree [data-main-id][data-note-id]")
    .evaluateAll((rows) => rows.map((row) => (row.textContent ?? "").trim()));
}

test("a new vault under a host starts with the host's own seed notes, and no Rotli What's new", async ({
  page,
}) => {
  await firstRunIntoNewVault(page, "/?onboarding&plain&seed");
  await expect(page.getByRole("tab", { selected: true })).toContainText("Start here");
  const rows = await welcomeFolderRows(page);
  expect(rows).toEqual(expect.arrayContaining(["Start here", "Capture", "Find"]));
  expect(rows.join("\n")).not.toMatch(/Welcome to Rotli|Writing|Organizing and finding/);
  // nothing pops over Home, and the palette has no Rotli What's new to open
  await expect(page.getByRole("dialog", { name: /What’s new/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Search notes and actions/ }).click();
  await page.getByPlaceholder("Search notes, files, chats, actions…").fill("What’s new");
  await expect(page.locator(".prow", { hasText: "What’s new" })).toHaveCount(0);
});

test("a host that only names itself gets Rotli's welcome set in its own name", async ({ page }) => {
  await firstRunIntoNewVault(page, "/?onboarding&plain");
  await expect(page.getByRole("tab", { selected: true })).toContainText("Welcome to Example Host");
  await expect(page.locator(".cm-content").last()).toContainText("Example Host saves as you type");
  await expect(page.locator(".cm-content").last()).not.toContainText("Rotli");
  const rows = await welcomeFolderRows(page);
  expect(rows).toEqual(
    expect.arrayContaining([
      "Welcome to Example Host",
      "Writing",
      "Organizing and finding",
      "AI and privacy",
    ]),
  );
  expect(rows.join("\n")).not.toContain("Rotli");
});

test("a host's own What's new opens from the palette at its own version", async ({ page }) => {
  await asHost(page, "/?whatsnew");
  await page.getByRole("button", { name: /Search notes and actions/ }).click();
  await page.getByPlaceholder("Search notes, files, chats, actions…").fill("What’s new");
  await page.locator(".prow", { hasText: "What’s new in Example Host" }).first().click();
  const dialog = page.getByRole("dialog", { name: "What’s new in Example Host 2.0.0" });
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog).toContainText("Synthetic tools");
  // no changelog of its own given, so no link to Rotli's
  await expect(dialog.getByRole("button", { name: "See everything new" })).toHaveCount(0);
});

test("no Settings pane names Rotli under a host", async ({ page }) => {
  await asHost(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("button", { name: "About Example Host", exact: true })).toBeVisible();
  const panes = await page
    .locator(".set-nav button:not(.set-back)")
    .evaluateAll((buttons) => buttons.map((b) => (b.textContent ?? "").trim()).filter(Boolean));
  expect(panes.length).toBeGreaterThan(8);
  for (const pane of panes) {
    await page.getByRole("button", { name: pane, exact: true }).first().click();
    const said = await page.evaluate(() => {
      const root = document.querySelector(".settings") ?? document.body;
      const attributes = [...root.querySelectorAll("[aria-label],[title],[placeholder]")].map((el) =>
        ["aria-label", "title", "placeholder"].map((name) => el.getAttribute(name) ?? "").join(" "),
      );
      return [(root as HTMLElement).innerText, ...attributes].join("\n");
    });
    expect(said.match(/.*rotli.*/gi) ?? [], pane).toEqual([]);
  }
});
