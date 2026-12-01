import { afterAll, beforeEach, expect, mock, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

// The buddy seam (docs/architecture/host-seams.md, "The look"): the quokka
// standalone, a host's own buddy where it is chosen, and with "none" no quokka
// anywhere, the host's own mark where Rotli shows the quokka mark. The host,
// its buddy and its mark are synthetic.
const registry = { ...(await import("./registry")) };
let host: import("./registry").AppHost | null = null;
await mock.module("./registry", () => ({
  ...registry,
  appHost: () => host,
  buddyIds: () => registry.buddyIds(host),
  hostBuddies: () => registry.hostBuddies(host),
  hostBuddyDefault: () => registry.hostBuddyDefault(host),
  buddyPickerShown: () => registry.buddyPickerShown(host),
  productMark: () => registry.productMark(host),
}));
const { Character, QuokkaMark } = await import("../components/character");
const { BuddySettings } = await import("../components/settings/buddySettings");
const { useBuddy } = await import("../state/buddy");
afterAll(async () => {
  await mock.module("./registry", () => registry);
});

const Mark = ({ size }: { size?: number }) => <svg data-synthetic-mark={size} />;
const Otter = ({ name, size }: { name: string; size?: number }) => (
  <svg data-synthetic-buddy={name} width={size} />
);
const exampleHost: import("./registry").AppHost = {
  productMark: Mark,
  buddy: { default: "none", extra: [{ id: "otter", name: "Otter", Character: Otter }] },
};

beforeEach(() => {
  host = null;
  useBuddy.setState({ saved: undefined, finishedFirstRun: false });
});

test("standalone Rotli draws its quokka and its quokka mark, and offers no picker", () => {
  expect(renderToStaticMarkup(<Character name="waving" size={40} />)).toContain('class="quokka"');
  expect(renderToStaticMarkup(<QuokkaMark size={15} />)).toContain('class="quokka-mark"');
  const appearance = renderToStaticMarkup(<BuddySettings />);
  expect(appearance).not.toContain('aria-label="Buddy"');
  // the quokka's studio is still there, as before
  expect(appearance).toContain("quokka");
});

test("with no buddy, no quokka draws anywhere, and no mark without the host's own", () => {
  host = { buddy: { default: "none" } };
  expect(renderToStaticMarkup(<Character name="waving" size={40} />)).toBe("");
  expect(renderToStaticMarkup(<QuokkaMark size={15} />)).toBe("");
});

test("the host's own mark stands where the quokka mark was, at its size", () => {
  host = exampleHost;
  const html = renderToStaticMarkup(<QuokkaMark size={18} className="tb-home-mark" />);
  expect(html).toContain('class="host-product-mark tb-home-mark"');
  expect(html).toContain('data-synthetic-mark="18"');
  expect(html).not.toContain("quokka");
});

test("a host's buddy draws in the quokka's place, with the pose and size asked for", () => {
  host = exampleHost;
  useBuddy.getState().choose("otter");
  const html = renderToStaticMarkup(<Character name="waving" size={40} />);
  expect(html).toContain('data-synthetic-buddy="waving"');
  expect(html).not.toContain("quokka");
  // the quokka's mark is the quokka's: another buddy gets the host's mark
  expect(renderToStaticMarkup(<QuokkaMark size={15} />)).toContain("host-product-mark");
});

test("under a host the picker lists None, Quokka, then the host's buddies, highlighting the choice", () => {
  host = exampleHost;
  const picker = (html: string) => html.slice(html.indexOf('aria-label="Buddy"'));
  const none = renderToStaticMarkup(<BuddySettings />);
  expect(none).toContain('role="radiogroup" aria-label="Buddy"');
  expect([...picker(none).matchAll(/role="radio"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual([
    "None",
    "Quokka",
    "Otter",
  ]);
  expect(none).toContain('aria-checked="true" class="buddy-choice sel">None<');
  // no quokka studio while the quokka isn't the buddy
  expect(none).not.toContain("quokka-studio");
  useBuddy.getState().choose("quokka");
  const quokka = renderToStaticMarkup(<BuddySettings />);
  expect(quokka).toContain('aria-checked="true" class="buddy-choice sel">Quokka<');
  expect(quokka).toContain("quokka-studio");
});
