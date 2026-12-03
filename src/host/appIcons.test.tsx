import { afterAll, beforeEach, expect, mock, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

// The App icon seam (docs/architecture/host-seams.md, "The Dock icon"):
// standalone Rotli draws its own six tiles and sets the Dock icon; a host that
// gives `appIcons` gets its own choices drawn in their place and Notes never
// sets the icon. The host and its pictures are synthetic.
const registry = { ...(await import("./registry")) };
let host: import("./registry").AppHost | null = null;
await mock.module("./registry", () => ({
  ...registry,
  appHost: () => host,
  hostAppIcons: () => registry.hostAppIcons(host),
  rotliSetsDockIcon: () => registry.rotliSetsDockIcon(host),
}));
const { AppIconSettings } = await import("../components/settings/appIconSettings");
afterAll(async () => {
  await mock.module("./registry", () => registry);
});

let chosen = "plain";
const picks: string[] = [];
const syntheticIcons: import("./registry").HostAppIcons = {
  choices: [
    { id: "plain", label: "Plain", src: "/synthetic/plain.png" },
    { id: "night", label: "Night", src: "/synthetic/night.png" },
  ],
  selected: () => chosen,
  pick: (id) => picks.push(id),
};

beforeEach(() => {
  host = null;
  chosen = "plain";
  picks.length = 0;
});

test("standalone Rotli keeps its own row and sets the Dock icon", () => {
  expect(registry.rotliSetsDockIcon(null)).toBe(true);
  expect(registry.hostAppIcons(null)).toBeNull();
  expect(registry.rotliSetsDockIcon({ words: { productName: "Synthetic" } })).toBe(true);
  const html = renderToStaticMarkup(<AppIconSettings platform="desktop" />);
  // Rotli's own six tiles (appIconSettings.test.tsx names them), none of the host's
  expect(html.match(/class="appicon-label"/g)).toHaveLength(6);
  expect(html).not.toContain("Night");
});

test("a host's row stands in Rotli's place, on its own selection, and Notes leaves the Dock alone", () => {
  host = { appIcons: syntheticIcons };
  expect(registry.rotliSetsDockIcon(host)).toBe(false);
  chosen = "night";
  const html = renderToStaticMarkup(<AppIconSettings platform="desktop" />);
  expect(html).toContain('role="group" aria-label="App icon"');
  expect(html.match(/class="appicon-label"/g)).toHaveLength(2);
  expect(html).toContain(
    '<button type="button" class="appicon sel" aria-pressed="true"><img class="appicon-tile" src="/synthetic/night.png"',
  );
  expect(html).not.toContain("Charcoal");
  // web keeps the availability note, as standalone
  expect(renderToStaticMarkup(<AppIconSettings platform="web" />)).toContain("In the Mac app.");
});

test("registration refuses an App icon row it can't draw or follow", () => {
  const icons = (patch: Partial<import("./registry").HostAppIcons>) => ({ ...syntheticIcons, ...patch });
  const refuses = (appIcons: import("./registry").HostAppIcons, message: RegExp) =>
    expect(() => registry.createHostRegistry().register({ appIcons })).toThrow(message);
  refuses(icons({ choices: [] }), /at least one choice/);
  refuses(icons({ choices: [{ id: "a", label: "", src: "/a.png" }] }), /an id, a label and a picture/);
  const twice = { id: "a", label: "A", src: "/a.png" };
  refuses(icons({ choices: [twice, twice] }), /unique ids/);
  refuses(icons({ pick: undefined as unknown as (id: string) => void }), /selected\(\) and pick/);

  const kept = registry.createHostRegistry();
  kept.register({ appIcons: syntheticIcons });
  const read = kept.read();
  expect(read?.appIcons?.choices.map((c) => c.id)).toEqual(["plain", "night"]);
  expect(Object.isFrozen(read?.appIcons?.choices)).toBe(true);
  read?.appIcons?.pick("night");
  expect(picks).toEqual(["night"]);
});
