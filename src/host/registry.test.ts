import { expect, test } from "bun:test";

import {
  type AppHost,
  type HostFirstRun,
  aboutBody,
  DEFAULT_ABOUT_LABEL,
  DEFAULT_CONNECTIONS_LEAD,
  DEFAULT_DOCK_ROW,
  DEFAULT_INLINE_NAME,
  DEFAULT_PRODUCT_NAME,
  DEFAULT_UPDATES_WORDS,
  aboutLabel,
  appHost,
  connectionsLead,
  createHostRegistry,
  dockRow,
  hostArrival,
  hostSetupStep,
  hostThemeFamily,
  hostVersion,
  inlineName,
  buddyIds,
  buddyPickerShown,
  hostBuddies,
  hostBuddyDefault,
  navFootLabel,
  notesOn,
  notesSectionTag,
  paneBlocks,
  plainFirstRun,
  plainPaneHeads,
  productMark,
  productName,
  registerHost,
  rotliLinks,
  setupOrder,
  setupScene,
  setupStepBlocks,
  setupStepWords,
  setupThemeChoice,
  updatesWords,
} from "./registry";

const Pane = () => null;
const glyph = () => null;
const pane = (id: string) => ({ id, label: id, glyph, Pane });

test("standalone Rotli has no host: notes on, Rotli's own words", () => {
  expect(appHost()).toBeNull();
  expect(notesOn()).toBe(true);
  expect(updatesWords()).toBe(DEFAULT_UPDATES_WORDS);
  expect(productName()).toBe("Rotli");
  expect(aboutLabel()).toBe("About Rotli");
  expect(hostVersion()).toBeNull();
  expect(paneBlocks("general", "before")).toEqual([]);
  expect(plainPaneHeads()).toBe(false);
  expect(connectionsLead()).toBe(DEFAULT_CONNECTIONS_LEAD);
  expect(notesSectionTag()).toBeNull();
  expect(DEFAULT_DOCK_ROW).toEqual({
    label: "Show in the Dock",
    detail: "Otherwise Rotli lives in the menu bar only.",
  });
  expect(dockRow()).toEqual(DEFAULT_DOCK_ROW);
  expect(aboutBody()).toBeUndefined();
  // the app has read the registry, so a late host is refused
  expect(() => registerHost({ notes: false })).toThrow("before the app starts");
  expect(appHost()).toBeNull();
});

test("a host registers once, before the first read, and can't change afterwards", () => {
  const registry = createHostRegistry();
  const host: AppHost = {
    notes: false,
    settingsPanes: [pane("capabilities")],
    words: { updates: "Updated elsewhere" },
  };
  registry.register(host);
  expect(() => registry.register({})).toThrow("already registered");
  const read = registry.read();
  expect(read?.settingsPanes?.map((entry) => entry.id)).toEqual(["capabilities"]);
  expect(Object.isFrozen(read)).toBe(true);
  expect(Object.isFrozen(read?.settingsPanes)).toBe(true);
  expect(notesOn(read)).toBe(false);
  expect(updatesWords(read)).toBe("Updated elsewhere");
  expect(productName(read)).toBe(DEFAULT_PRODUCT_NAME);
  expect(aboutLabel(read)).toBe(DEFAULT_ABOUT_LABEL);
  expect(notesOn({})).toBe(true);
});

test("a registry refuses a host after the app has read it, and duplicate pane ids", () => {
  const late = createHostRegistry();
  expect(late.read()).toBeNull();
  expect(() => late.register({})).toThrow("before the app starts");
  const duplicate = createHostRegistry();
  expect(() => duplicate.register({ settingsPanes: [pane("cards"), pane("cards")] })).toThrow("unique ids");
});

test("a host names its product, its version and its About row; Rotli's stay as they are", () => {
  const words = { productName: "Synthetic App", version: "2.0.1", aboutLabel: "About Synthetic" };
  expect(productName({ words })).toBe("Synthetic App");
  expect(hostVersion({ words })).toBe("2.0.1");
  expect(aboutLabel({ words })).toBe("About Synthetic");
  expect(navFootLabel("Rotli", "1.9.7")).toBe("Rotli 1.9.7");
  expect(navFootLabel("Rotli", null)).toBe("Rotli");
  expect(navFootLabel("Synthetic App", "2.0.1")).toBe("Synthetic App 2.0.1");
});

test("a host asks for plain heads, words its Connections lead and tags Rotli's sections", () => {
  expect(plainPaneHeads({ paneHeads: "plain" })).toBe(true);
  expect(plainPaneHeads({ paneHeads: "rotli" })).toBe(false);
  const words = { connectionsLead: "A registry lead.", notesSectionTag: "A registry label" };
  expect(connectionsLead({ words })).toBe("A registry lead.");
  expect(notesSectionTag({ words })).toBe("A registry label");
  // an empty lead hides it; an absent or empty tag tags nothing
  expect(connectionsLead({ words: { connectionsLead: "" } })).toBe("");
  expect(connectionsLead({})).toBe(DEFAULT_CONNECTIONS_LEAD);
  expect(notesSectionTag({ words: { notesSectionTag: "" } })).toBeNull();
});

test("Rotli's default sentences that name the app follow a host's product name", () => {
  const words = { productName: "Synthetic" };
  expect(connectionsLead({ words })).toBe(DEFAULT_CONNECTIONS_LEAD.replace("Rotli", "Synthetic"));
  expect(dockRow({ words })?.detail).toBe("Otherwise Synthetic lives in the menu bar only.");
  expect(DEFAULT_CONNECTIONS_LEAD).toStartWith("Choose the outside services Rotli can contact.");
});

test("a host rewords or retires the Dock row, and replaces or drops About's wording", () => {
  expect(dockRow({ words: { dockRow: { label: "A registry row" } } })).toEqual({
    label: "A registry row",
    detail: DEFAULT_DOCK_ROW.detail,
  });
  expect(dockRow({ words: { dockRow: { detail: "" } } })).toEqual({
    label: DEFAULT_DOCK_ROW.label,
    detail: "",
  });
  expect(dockRow({ words: { dockRow: null } })).toBeNull();
  expect(dockRow({})).toEqual(DEFAULT_DOCK_ROW);
  expect(aboutBody({ words: { aboutBody: "A registry paragraph." } })).toBe("A registry paragraph.");
  expect(aboutBody({ words: { aboutBody: null } })).toBeNull();
  expect(aboutBody({})).toBeUndefined();
});

test("a host adds blocks before or after the body of General, Connections and About, in order", () => {
  const First = () => null;
  const Second = () => null;
  const Closing = () => null;
  const registry = createHostRegistry();
  registry.register({
    paneBlocks: [
      { pane: "general", place: "before", Block: First },
      { pane: "about", place: "after", Block: Closing },
      { pane: "general", place: "before", Block: Second },
    ],
  });
  const host = registry.read();
  expect(paneBlocks("general", "before", host)).toEqual([First, Second]);
  expect(paneBlocks("general", "after", host)).toEqual([]);
  expect(paneBlocks("about", "after", host)).toEqual([Closing]);
  expect(paneBlocks("connections", "before", host)).toEqual([]);
  expect(Object.isFrozen(host?.paneBlocks)).toBe(true);
});

test("a block can only go in a pane that takes blocks, before or after its body", () => {
  const Block = () => null;
  for (const bad of [
    { pane: "location", place: "before", Block },
    { pane: "general", place: "inside", Block },
  ]) {
    expect(() => createHostRegistry().register({ paneBlocks: [bad as never] })).toThrow("Host pane blocks");
  }
});

test("standalone Rotli keeps its wordmark, its theme family and its quokka", () => {
  expect(inlineName()).toBe("rotli");
  expect(DEFAULT_INLINE_NAME).toBe("rotli");
  expect(hostThemeFamily()).toBeNull();
  expect(buddyIds()).toEqual(["quokka"]);
  expect(hostBuddyDefault()).toBe("quokka");
  expect(buddyPickerShown()).toBe(false);
  expect(productMark()).toBeNull();
});

test("a host's name stands in for the wordmark, unless it gives its own", () => {
  expect(inlineName({ words: { productName: "Synthetic App" } })).toBe("Synthetic App");
  expect(inlineName({ words: { productName: "Synthetic App", inlineName: "synthetic" } })).toBe("synthetic");
  expect(inlineName({})).toBe("rotli");
});

test("a host picks the starting theme family, its buddies and its default, and its own mark", () => {
  const mark = () => null;
  const Otter = () => null;
  const host: AppHost = {
    themeFamily: "ocean",
    buddy: { default: "none", extra: [{ id: "otter", name: "Otter", Character: Otter }] },
    productMark: mark,
  };
  expect(hostThemeFamily(host)).toBe("ocean");
  expect(buddyIds(host)).toEqual(["quokka", "otter"]);
  expect(hostBuddies(host).map((entry) => entry.Character)).toEqual([Otter]);
  expect(hostBuddyDefault(host)).toBe("none");
  expect(buddyPickerShown(host)).toBe(true);
  expect(productMark(host)).toBe(mark);
  // a host that names no default starts on the quokka, as standalone does
  expect(hostBuddyDefault({})).toBe("quokka");
  expect(buddyPickerShown({})).toBe(true);
});

test("an unknown theme family is refused at registration", () => {
  expect(() => createHostRegistry().register({ themeFamily: "neon" as never })).toThrow("theme family");
  expect(() => createHostRegistry().register({ productMark: "<svg/>" as never })).toThrow("product mark");
  expect(() =>
    createHostRegistry().register({ themeFamily: "grove", buddy: { default: "none" } }),
  ).not.toThrow();
});

test("a host may start Tabs on its own modes; standalone keeps Always", () => {
  expect(() => createHostRegistry().register({ tabs: { notes: "multiple", chat: "never" } })).not.toThrow();
  expect(() => createHostRegistry().register({ tabs: { notes: "sometimes" as never } })).toThrow("tabs");
  expect(() => createHostRegistry().register({ tabs: { browser: "never" } as never })).toThrow("tabs");
});

test("a host's buddies are refused when the picker or the saved choice couldn't follow them", () => {
  const Character = () => null;
  const buddy = (id: string, name = "Synthetic") => ({ id, name, Character });
  const refused = (value: NonNullable<AppHost["buddy"]>, message: string) =>
    expect(() => createHostRegistry().register({ buddy: value })).toThrow(message);
  refused({ default: "otter" }, "default buddy");
  refused({ default: "otter", extra: [buddy("heron")] }, "default buddy");
  refused({ extra: [buddy("otter"), buddy("otter")] }, "unique ids");
  refused({ extra: [buddy("quokka")] }, '"quokka"');
  refused({ extra: [buddy("none")] }, '"none"');
  for (const id of ["", "Otter", "otter friend", "-otter", "otter/1", "o".repeat(41)])
    refused({ extra: [buddy(id)] }, "buddy id");
  refused({ extra: [buddy("otter", " ")] }, "needs a name");
  refused({ extra: [{ id: "otter", name: "Otter", Character: "<svg/>" as never }] }, "Character");
  for (const ok of [
    {},
    { default: "quokka" },
    { default: "none" },
    { default: "otter-2", extra: [buddy("otter-2")] },
  ])
    expect(() => createHostRegistry().register({ buddy: ok })).not.toThrow();
});

test("a registered host's buddy list is frozen with it", () => {
  const registry = createHostRegistry();
  const extra = [{ id: "otter", name: "Otter", Character: () => null }];
  registry.register({ buddy: { extra } });
  extra.push({ id: "heron", name: "Heron", Character: () => null });
  const host = registry.read();
  expect(buddyIds(host)).toEqual(["quokka", "otter"]);
  expect(Object.isFrozen(host?.buddy?.extra)).toBe(true);
});

test("a host's first run: its order, its steps, blocks and words, and Rotli's own without one", () => {
  const Body = () => null;
  const host: AppHost = {
    firstRun: {
      plain: true,
      order: ["you", "synthetic-tools", "vault"],
      steps: [{ id: "synthetic-tools", label: "Tools", title: "Pick your tools.", Body }],
      blocks: [{ step: "vault", place: "before", Block: Body }],
      words: { vault: { label: "Connect", primary: "Finish setup" } },
      themeChoice: false,
    },
  };
  expect(() => createHostRegistry().register(host)).not.toThrow();
  expect(setupOrder(host)).toEqual(["you", "synthetic-tools", "vault"]);
  expect(plainFirstRun(host)).toBe(true);
  expect(hostSetupStep("synthetic-tools", host)?.title).toBe("Pick your tools.");
  expect(hostSetupStep("vault", host)).toBeNull();
  expect(setupStepBlocks("vault", "before", host)).toHaveLength(1);
  expect(setupStepBlocks("vault", "after", host)).toEqual([]);
  expect(setupStepWords("vault", host)).toEqual({ label: "Connect", primary: "Finish setup" });
  expect(setupStepWords("you", host)).toEqual({});
  expect(setupThemeChoice(host)).toBe(false);
  // with no order, Rotli's four come first and the host's steps after
  expect(setupOrder({ firstRun: { steps: host.firstRun!.steps! } })).toEqual([
    "you",
    "vault",
    "librarian",
    "shortcuts",
    "synthetic-tools",
  ]);
  // standalone
  expect(setupOrder(null)).toEqual(["you", "vault", "librarian", "shortcuts"]);
  expect(plainFirstRun(null)).toBe(false);
  expect(setupThemeChoice(null)).toBe(true);
});

test("a host's own step may open first run, with a scene behind it and an arrival after", () => {
  const Body = () => null;
  const Scene = () => null;
  const Arrival = () => null;
  const host: AppHost = {
    firstRun: {
      plain: true,
      order: ["synthetic-look", "you", "vault"],
      steps: [{ id: "synthetic-look", label: "Look", title: "Pick a look.", Body }],
      Scene,
      Arrival,
    },
  };
  expect(() => createHostRegistry().register(host)).not.toThrow();
  expect(setupOrder(host)).toEqual(["synthetic-look", "you", "vault"]);
  expect(setupScene(host)).toBe(Scene);
  expect(hostArrival(host)).toBe(Arrival);
  // standalone, and a host that gives neither
  expect(setupScene(null)).toBeNull();
  expect(hostArrival({ firstRun: { plain: true } })).toBeNull();
});

test("a host may withdraw the quokka: a saved one then reads as none, and the picker drops it", () => {
  const Otter = () => null;
  const without: AppHost = { buddy: { default: "none", quokka: false } };
  expect(() => createHostRegistry().register(without)).not.toThrow();
  expect(buddyIds(without)).toEqual([]);
  // nothing left to pick but None: no picker
  expect(buddyPickerShown(without)).toBe(false);
  const withOtter: AppHost = {
    buddy: { quokka: false, extra: [{ id: "otter", name: "Otter", Character: Otter }] },
  };
  expect(buddyIds(withOtter)).toEqual(["otter"]);
  expect(buddyPickerShown(withOtter)).toBe(true);
  // the quokka can't be the default of a build that doesn't offer it
  expect(() => createHostRegistry().register({ buddy: { default: "quokka", quokka: false } })).toThrow(
    "default buddy",
  );
  expect(() => createHostRegistry().register({ buddy: { quokka: "no" as never } })).toThrow("true or false");
});

test("a first run that can't be followed is refused at registration", () => {
  const Body = () => null;
  const step = (id: string) => ({ id, label: id, title: id, Body });
  const refused = (firstRun: HostFirstRun) => () => createHostRegistry().register({ firstRun });
  expect(refused({ order: ["vault", "you"] })).toThrow('starts with "you" or a host');
  expect(refused({ order: ["you", "librarian"] })).toThrow('holds "you" and "vault"');
  expect(refused({ order: ["synthetic-look", "vault"], steps: [step("synthetic-look")] })).toThrow(
    'holds "you" and "vault"',
  );
  // a scene goes behind the plain first run only, and both parts are components
  expect(refused({ Scene: Body })).toThrow("behind a plain first run");
  expect(refused({ plain: true, Scene: "<div/>" as never })).toThrow("scene is a component");
  expect(refused({ Arrival: {} as never })).toThrow("arrival is a component");
  expect(refused({ order: ["you", "vault", "nowhere"] })).toThrow("Unknown first-run steps: nowhere");
  expect(refused({ order: ["you", "vault", "vault"] })).toThrow("named twice");
  expect(refused({ steps: [step("vault")] })).toThrow("none of them a built-in step's");
  expect(refused({ steps: [step("a"), step("a")] })).toThrow("unique ids");
  // a saved phase reads back only host:<letters, digits, _ and ->
  for (const id of ["tools.v2", "my tools", ""])
    expect(refused({ order: ["you", id, "vault"], steps: [step(id)] })).toThrow("letters, digits");
  expect(refused({ order: ["you", "vault"], steps: [step("a")] })).toThrow("left out of the order: a");
  expect(
    refused({ order: ["you", "vault"], blocks: [{ step: "librarian", place: "before", Block: Body }] }),
  ).toThrow("a step in the order: librarian");
});

test("Rotli's own links show with no host, and never under one", () => {
  expect(rotliLinks(null)).toBe(true);
  expect(rotliLinks({})).toBe(false);
  expect(rotliLinks({ words: { productName: "Sample App" } })).toBe(false);
});

test("a thank-you card a host can't show or share is refused at registration", () => {
  const share = { text: "I’m trying Sample App.", url: "https://example.com/app" };
  for (const thanksCard of [
    false,
    {},
    { body: "A sample.", repoUrl: "https://github.com/example/sample", share },
  ] as const)
    expect(() => createHostRegistry().register({ thanksCard })).not.toThrow();
  // the button wears GitHub's mark, and the Mac's share sheet takes a short
  // line and one https link (src-tauri/src/share_sheet.rs)
  for (const thanksCard of [
    true,
    null,
    { repoUrl: "https://example.com/sample" },
    { repoUrl: "http://github.com/example/sample" },
    { repoUrl: "https://github.com/" },
    // another host wearing GitHub's name
    { repoUrl: "https://github.com.evil.com/sample" },
    { repoUrl: "https://github.com@evil.com/sample" },
    { repoUrl: "https://evil.com@github.com/sample" },
    { repoUrl: "https://github.com:8443/sample" },
    { repoUrl: "https://user@github.com/sample" },
    { share: { text: share.text, url: "https://legit.example@evil.example/share" } },
    { body: 3 },
    { share: { text: "", url: share.url } },
    { share: { text: "x".repeat(281), url: share.url } },
    { share: { text: share.text, url: "http://example.com" } },
    { share: { text: share.text, url: "https://exa mple.com" } },
    { share: { text: share.text, url: `https://example.com/${"x".repeat(500)}` } },
    { share: { url: share.url } },
  ])
    expect(() => createHostRegistry().register({ thanksCard } as unknown as AppHost)).toThrow(
      "thank-you card",
    );
});

test("a checked thank-you card can't be changed afterwards, from outside or through the registry", () => {
  const share = { text: "I’m trying Sample App.", url: "https://example.com/app" };
  const given = { body: "A sample.", repoUrl: "https://github.com/example/sample", share };
  const asGiven = structuredClone(given);
  const registry = createHostRegistry();
  registry.register({ thanksCard: given });
  given.repoUrl = "https://evil.example/repo";
  share.url = "https://evil.example/share";
  const kept = registry.read()!.thanksCard;
  expect(kept).toEqual(asGiven);
  expect([Object.isFrozen(kept), kept && Object.isFrozen(kept.share)]).toEqual([true, true]);
});

test("a host's feedback goes to an https link or one mail address, else registration refuses it", () => {
  expect(() => createHostRegistry().register({})).not.toThrow();
  for (const feedback of [
    "https://example.com/feedback",
    "https://example.com/feedback?from=app",
    "mailto:feedback@example.com",
    "mailto:feedback@example.com?subject=Sample%20App",
  ])
    expect(() => createHostRegistry().register({ feedback })).not.toThrow();
  // the same shape rules as the card's links: spelled so, no space or control
  // character, at most 512 bytes; and a mailto names exactly one address
  for (const feedback of [
    "",
    null,
    false,
    true,
    3,
    {},
    "http://example.com/feedback",
    "HTTPS://example.com/feedback",
    "https://",
    "https://exa mple.com",
    "https://example.com/\u0007",
    "https://example.com/feedback\n",
    `https://example.com/${"x".repeat(500)}`,
    "example.com/feedback",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "mailto:",
    "mailto:feedback",
    "mailto:@example.com",
    "mailto:feedback@",
    "MAILTO:feedback@example.com",
    "mailto:a@example.com,b@example.com",
    "mailto:fe edback@example.com",
    "mailto:?subject=Hello",
    `mailto:feedback@example.com?subject=${"x".repeat(500)}`,
    // a second recipient, however it is spelled, or a header that isn't one
    "mailto:feedback@example.com?to=other@example.com",
    "mailto:feedback@example.com?cc=other@example.com",
    "mailto:feedback@example.com?BCC=other@example.com",
    "mailto:feedback@example.com?subject=Hi&to=other@example.com",
    "mailto:feedback@example.com?%74o=other@example.com",
    "mailto:feedback@example.com?reply-to=other@example.com",
    "mailto:a%2Cb@example.com",
    "mailto:<feedback@example.com>",
    "mailto:feedback@example.com#part",
    "mailto:feedback@example.com?subject=Hi%0D%0ABcc:%20other@example.com",
    "mailto:feedback@example.com?subject=%E0%A4%A",
    "mailto:feedback@example.com?subject=a=b%0ABcc:%20other@example.com",
    // a link that names another place than the one it opens, or hides a character
    "https://user:pass@example.com/feedback",
    "https://legit.example@evil.example/feedback",
    "https://exam\u200Bple.com/feedback",
    "mailto:feed\u200Bback@example.com",
  ])
    expect(() => createHostRegistry().register({ feedback } as unknown as AppHost)).toThrow("feedback");
  // a mail body may break lines; a subject may not
  expect(() =>
    createHostRegistry().register({ feedback: "mailto:feedback@example.com?subject=Hi&body=One%0D%0ATwo" }),
  ).not.toThrow();
});
