// The front end's host seam. Standalone Rotli registers nothing and behaves
// exactly as it always has. A host build registers once, from a module its
// own entry imports before Rotli's `src/main.tsx`, and adds Settings panes
// and blocks, orders the nav, says whether notes are part of the app and
// whether Rotli's pane heads keep their quokka, offers its own buddies (or
// withdraws the quokka) and its own App icon choices (owning the Dock icon),
// draws its own scene and arrival around a plain first run, gives the app's
// chrome its own look (hostLook.ts), and supplies its own name and wording
// where Rotli's would read wrong. The registry locks on its first read, so
// what the app rendered with never changes under it.
// docs/architecture/host-seams.md

import type { ComponentType, ReactNode } from "react";

import { type TabsPrefs, validateHostTabs } from "../lib/tabsMode";
import { THEME_FAMILIES, type ThemeFamily } from "../state/themeChoices";
import { type HostContent, frozenThanksCard, validateHostContent } from "./hostContent";
import { type HostLook, frozenHostLook, validateHostLook } from "./hostLook";

/** A Settings row's glyph, the same shape as Rotli's own (components/glyphs). */
export type HostGlyph = (props: { size?: number }) => ReactNode;

/** What Settings hands a host pane's component. */
export interface HostPaneProps {
  /** Shows another Settings pane, Rotli's or the host's. A pane this build
   * doesn't show right now does nothing. An id no pane has throws under the
   * dev server and does nothing in a built app. */
  openPane: (id: string) => void;
}

/** One Settings pane a host adds. */
export interface HostSettingsPane {
  /** Unique among every pane, Rotli's included. */
  id: string;
  /** The nav row's name. */
  label: string;
  glyph: HostGlyph;
  /** The pane heading; the label when absent. A host pane's heading is the
   * banner's scenery with no character and no object. */
  title?: string;
  /** The built-in pane this one follows in the nav. Absent, or a pane this
   * build doesn't show: just before About. */
  after?: string;
  /** The pane's body, below its heading. */
  Pane: ComponentType<HostPaneProps>;
  /** Whether the pane shows right now; absent, always. False takes away its
   * nav row and every way to open it. Settings calls it while rendering, so it
   * must be cheap, change nothing and not throw. */
  visible?: () => boolean;
  /** For a `visible` that changes while Settings is open: call `onChange` when
   * it may answer differently, and return the unsubscribe. A zustand store's
   * `subscribe` is one. */
  subscribeVisible?: (onChange: () => void) => () => void;
}

/** The built-in panes a host can add blocks to. */
export const BLOCK_PANES = ["general", "connections", "about"] as const;
export type BlockPane = (typeof BLOCK_PANES)[number];

/** A block a host adds before or after the body of a built-in pane (below
 * its heading either way). Blocks in one place render in the order given. */
export interface HostPaneBlock {
  pane: BlockPane;
  place: "before" | "after";
  Block: ComponentType;
}

/** Sentences a host supplies; Rotli's defaults stand in for each. */
export interface HostWords {
  /** Where the standalone build offers "Check for updates". */
  updates?: string;
  /** The app's name wherever Rotli's copy says "Rotli" and means this app:
   * Settings, first run, Home, chat, dialogs and notices. */
  productName?: string;
  /** The name where Rotli writes its lower-case wordmark ("Message rotli…",
   * "read-only for rotli"); productName when absent. */
  inlineName?: string;
  /** The version beside that name; the bundle's version when absent. */
  version?: string;
  /** The About pane's nav row and heading, where Rotli says "About Rotli". */
  aboutLabel?: string;
  /** The Connections pane's opening paragraph; an empty string hides it. */
  connectionsLead?: string;
  /** A label on each of Rotli's own Connections section headings, to say they
   * belong to its notes; absent, no label. */
  notesSectionTag?: string;
  /** General's "Show in the Dock" switch: its label and its explanation (each
   * Rotli's when absent; an empty detail shows none), or null for no row. */
  dockRow?: { label?: string; detail?: string } | null;
  /** What the About pane says. A string is one paragraph in place of Rotli's
   * sentences, website link and feedback link; null or empty drops them. The
   * version row, the third-party credits and a host's own `feedback` link
   * stay either way. */
  aboutBody?: string | null;
  /** The last Settings nav group's label (hostLook.ts); "Advanced" when absent. */
  otherPanesGroup?: string;
}

/** First run's built-in steps, in Rotli's own order. */
export const SETUP_STEPS = ["you", "vault", "librarian", "shortcuts"] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];

/** A host's words for one step: the progress label, the heading, the lede
 * and the primary button. Each falls back to Rotli's. */
export interface HostStepWords {
  label?: string;
  title?: string;
  lede?: string;
  primary?: string;
}

/** Whether a step's own content lets setup move on yet, and how to hear that
 * it may have changed. Absent: always. */
interface HostReadiness {
  ready?: () => boolean;
  subscribeReady?: (onChange: () => void) => () => void;
}

/** A first-run step a host adds: a screen of its own between Rotli's. */
export interface HostSetupStep extends HostReadiness {
  /** Unique, and none of Rotli's step ids. */
  id: string;
  label: string;
  title: string;
  lede?: string;
  /** The primary button; "Continue", or "Finish setup" on the last step. */
  primary?: string;
  Body: ComponentType;
}

/** A block a host adds before or after the body of one of Rotli's steps. */
export interface HostStepBlock extends HostReadiness {
  step: SetupStepId;
  place: "before" | "after";
  Block: ComponentType;
}

/** What a plain first run hands a host's scene: the step showing now and
 * every step in order, so the scene can move with the steps and count them. */
export interface HostSceneProps {
  step: string;
  order: readonly string[];
}

/** What Rotli hands a host's arrival, the screen after Finish: Start now
 * (into the app, as the thank-you card's) and Take the tour. */
export interface HostArrivalProps {
  start: () => void;
  tour: () => void;
}

/** How first run goes under a host. Absent: Rotli's own four steps, as ever. */
export interface HostFirstRun {
  /** One centred column on the theme's flat ground: no scenery, no companion,
   * no intro; the thank-you card is words alone; a folder is a row with its
   * own button, and the step's primary moves on once one is chosen. */
  plain?: boolean;
  /** Step ids in order, Rotli's and the host's. It holds "you" and "vault",
   * and starts with "you" or a host's own step; absent, Rotli's four and then
   * the host's steps. */
  order?: readonly string[];
  steps?: readonly HostSetupStep[];
  blocks?: readonly HostStepBlock[];
  words?: Partial<Record<SetupStepId, HostStepWords>>;
  /** Whether the You step offers the theme, mode and accent. Default true. */
  themeChoice?: boolean;
  /** Drawn behind a plain first run, full window, across every step: one
   * mount from the first step to the folder step, so it can move between
   * them. Decoration only: it is hidden from assistive tech, and the steps
   * stay readable without it. Needs `plain`. */
  Scene?: ComponentType<HostSceneProps>;
  /** Drawn full window after Finish in place of the thank-you card, over the
   * app, until it calls `start` or `tour`. With `thanksCard: false` there is
   * neither. */
  Arrival?: ComponentType<HostArrivalProps>;
}

/** Rotli's own buddy, offered in every build. */
export const BUILT_IN_BUDDY = "quokka";
/** The choice of no buddy at all. */
export const NO_BUDDY = "none";

/** What Rotli hands a buddy's component: the pose it wants (a quokka pose
 * name, such as "waving"), the size in pixels and a class. Rotli may also pass
 * the quokka's own look options, which a host's buddy ignores. */
export interface HostBuddyProps {
  name: string;
  size?: number;
  className?: string;
}

/** A buddy a host adds beside Rotli's quokka. */
export interface HostBuddy {
  /** Lower-case letters, digits and -, starting with a letter or digit, at
   * most 40 characters; never "quokka" or "none". Saved in the app settings,
   * so it never changes once shipped. */
  id: string;
  /** The picker's name for it. */
  name: string;
  /** Draws the buddy where Rotli draws its quokka. */
  Character: ComponentType<HostBuddyProps>;
}

/** The buddies a host offers. */
export interface HostBuddies {
  /** Whether this build offers Rotli's quokka. Default true. False: it is
   * never shown and the picker leaves it out; a saved "quokka" then reads as
   * no buddy, and the saved value stays in the file untouched. */
  quokka?: boolean;
  /** The buddy a fresh install starts with: "quokka", "none" or one of
   * `extra`'s ids. Absent: "quokka". An install that finished first run before
   * keeps the quokka until the person picks another. */
  default?: string;
  /** The host's own buddies, after the quokka in the picker. */
  extra?: readonly HostBuddy[];
}

/** One Dock icon a host offers in Settings › Appearance › App icon. */
export interface HostAppIconChoice {
  /** Unique among the host's choices. */
  id: string;
  /** The name under the tile. */
  label: string;
  /** The tile's picture: an image URL the page can load. */
  src: string;
}

/** A host's own App icon row. Given, the host owns the Dock icon: Notes draws
 * these choices in place of its own and never sets or clears the Dock icon,
 * at launch or on a pick. */
export interface HostAppIcons {
  choices: readonly HostAppIconChoice[];
  /** The id chosen right now. Read while rendering, so cheap, changing
   * nothing and never throwing. */
  selected: () => string;
  /** For a choice that changes while Settings is open: call `onChange` when
   * `selected` may answer differently, and return the unsubscribe. */
  subscribe?: (onChange: () => void) => () => void;
  /** Someone picked `id`: the host saves it and shows it. */
  pick: (id: string) => void;
}

export interface AppHost extends HostContent, HostLook {
  /** Whether notes are part of this app. False: the window is Settings, with
   * no notes panes and no way back to notes. Default true. */
  notes?: boolean;
  settingsPanes?: readonly HostSettingsPane[];
  paneBlocks?: readonly HostPaneBlock[];
  /** Pane ids, built-in or the host's, in the order the nav shows them. The
   * named panes trade places among the slots they hold; the rest stay put. */
  navOrder?: readonly string[];
  words?: HostWords;
  /** The About row's glyph, where Rotli shows its quokka. */
  aboutGlyph?: HostGlyph;
  /** The theme family a fresh install, first run, Skip setup and Reset start
   * on: any of Rotli's family ids. Absent, the first of `themeFamilies`, or Rotli's ("warm"). */
  themeFamily?: ThemeFamily;
  /** Starting Tabs modes for Notes and Chat ("always", "multiple", "never"); absent, "always". */
  tabs?: Partial<TabsPrefs>;
  /** The buddies this build offers and the one a fresh install starts with.
   * Absent: Rotli's quokka, as standalone. */
  buddy?: HostBuddies;
  /** The host's own mark, where Rotli shows its quokka mark (the titlebar's
   * home mark, the search field). With another buddy or none, and no mark,
   * nothing. */
  productMark?: HostGlyph;
  firstRun?: HostFirstRun;
  /** Settings › Appearance › App icon's choices, and the host owning the Dock
   * icon. Absent: Rotli's own row, and Rotli sets the Dock icon. */
  appIcons?: HostAppIcons;
}

export const DEFAULT_UPDATES_WORDS = "Updates arrive with this app";
export const DEFAULT_PRODUCT_NAME = "Rotli";
export const DEFAULT_INLINE_NAME = "rotli";
export const DEFAULT_ABOUT_LABEL = "About Rotli";
const connectionsLeadFor = (name: string) =>
  `Choose the outside services ${name} can contact. Each connection is explicit and never changes destination after a failure.`;
export const DEFAULT_CONNECTIONS_LEAD = connectionsLeadFor(DEFAULT_PRODUCT_NAME);

const dockDetailFor = (name: string) => `Otherwise ${name} lives in the menu bar only.`;
export const DEFAULT_DOCK_ROW = {
  label: "Show in the Dock",
  detail: dockDetailFor(DEFAULT_PRODUCT_NAME),
} as const;

export interface HostRegistry {
  register(host: AppHost): void;
  read(): AppHost | null;
}

/** A registry: one host at most, registered before the first read. */
export function createHostRegistry(): HostRegistry {
  let host: AppHost | null = null;
  let locked = false;
  return {
    register(next) {
      if (locked) throw new Error("A host registers before the app starts");
      if (host) throw new Error("A host is already registered");
      const ids = (next.settingsPanes ?? []).map((pane) => pane.id);
      if (new Set(ids).size !== ids.length) throw new Error("Host Settings panes need unique ids");
      const blocks = next.paneBlocks ?? [];
      const takesBlocks = (pane: string) => (BLOCK_PANES as readonly string[]).includes(pane);
      if (blocks.some(({ pane, place }) => !takesBlocks(pane) || (place !== "before" && place !== "after")))
        throw new Error(`Host pane blocks go before or after ${BLOCK_PANES.join(", ")}`);
      if (next.themeFamily !== undefined && !(THEME_FAMILIES as readonly string[]).includes(next.themeFamily))
        throw new Error(`A host's theme family is one of ${THEME_FAMILIES.join(", ")}`);
      validateHostTabs(next.tabs);
      validateFirstRun(next.firstRun);
      if (next.productMark !== undefined && typeof next.productMark !== "function")
        throw new Error("A host's product mark is a component that takes a size");
      validateBuddies(next.buddy);
      validateAppIcons(next.appIcons);
      validateHostLook(next);
      // copied before it is checked, so the checked card is the kept one
      const kept =
        next.thanksCard === undefined ? next : { ...next, thanksCard: frozenThanksCard(next.thanksCard) };
      validateHostContent(kept, (text) => text.replaceAll(DEFAULT_PRODUCT_NAME, productName(next)));
      host = Object.freeze({
        ...kept,
        settingsPanes: Object.freeze([...(next.settingsPanes ?? [])]),
        paneBlocks: Object.freeze([...blocks]),
        ...(next.appIcons === undefined
          ? {}
          : {
              appIcons: Object.freeze({
                ...next.appIcons,
                choices: Object.freeze([...next.appIcons.choices]),
              }),
            }),
        ...(next.buddy === undefined
          ? {}
          : { buddy: Object.freeze({ ...next.buddy, extra: Object.freeze([...(next.buddy.extra ?? [])]) }) }),
        ...frozenHostLook(next),
      });
    },
    read() {
      locked = true;
      return host;
    },
  };
}

const BUDDY_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Throws when a host's buddies can't be offered. */
function validateBuddies(buddy: HostBuddies | undefined): void {
  if (buddy === undefined) return;
  const extra = buddy.extra ?? [];
  if (buddy.quokka !== undefined && typeof buddy.quokka !== "boolean")
    throw new Error("A host's quokka choice is true or false");
  for (const { id, name, Character } of extra) {
    if (typeof id !== "string" || !BUDDY_ID.test(id))
      throw new Error("A host's buddy id is lower-case letters, digits and -, at most 40 characters");
    if (id === BUILT_IN_BUDDY || id === NO_BUDDY) throw new Error(`A host's buddy can't take the id "${id}"`);
    if (typeof name !== "string" || !name.trim()) throw new Error(`A host's buddy needs a name: ${id}`);
    if (typeof Character !== "function") throw new Error(`A host's buddy needs a Character component: ${id}`);
  }
  const ids = extra.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) throw new Error("A host's buddies need unique ids");
  if (
    buddy.default !== undefined &&
    buddy.default !== NO_BUDDY &&
    !buddyIds({ buddy }).includes(buddy.default)
  )
    throw new Error(`A host's default buddy is "${NO_BUDDY}" or a buddy it offers: ${String(buddy.default)}`);
}

/** Throws when a host's App icon row can't be drawn or followed. */
function validateAppIcons(icons: HostAppIcons | undefined): void {
  if (icons === undefined) return;
  const choices = icons.choices ?? [];
  if (!choices.length) throw new Error("A host's App icon row needs at least one choice");
  for (const { id, label, src } of choices)
    if (![id, label, src].every((value) => typeof value === "string" && value.trim()))
      throw new Error("A host's App icon choice needs an id, a label and a picture");
  if (new Set(choices.map((choice) => choice.id)).size !== choices.length)
    throw new Error("A host's App icon choices need unique ids");
  if (typeof icons.selected !== "function" || typeof icons.pick !== "function")
    throw new Error("A host's App icon row needs selected() and pick(id)");
  if (icons.subscribe !== undefined && typeof icons.subscribe !== "function")
    throw new Error("A host's App icon subscribe is a function");
}

/** Throws when a host's first run can't be followed. */
function validateFirstRun(firstRun: HostFirstRun | undefined): void {
  if (!firstRun) return;
  const builtIn = SETUP_STEPS as readonly string[];
  const hostIds = (firstRun.steps ?? []).map((step) => step.id);
  if (new Set(hostIds).size !== hostIds.length || hostIds.some((id) => builtIn.includes(id)))
    throw new Error("A host's first-run steps need unique ids, none of them a built-in step's");
  // a step is saved as host:<id>, and only that shape reads back (onboardingPhase.ts)
  if (hostIds.some((id) => !/^[\w-]+$/.test(id)))
    throw new Error("A host's first-run step ids are letters, digits, _ and -");
  const order = setupOrder({ firstRun });
  if (new Set(order).size !== order.length) throw new Error("A first-run step is named twice");
  const unknown = order.filter((id) => !builtIn.includes(id) && !hostIds.includes(id));
  if (unknown.length) throw new Error(`Unknown first-run steps: ${unknown.join(", ")}`);
  // the first step sets up the first window (onboarding.tsx): You, or a
  // host's own screen before it
  if (!order.includes("you") || !order.includes("vault"))
    throw new Error('A first run holds "you" and "vault"');
  if (order[0] !== "you" && !hostIds.includes(order[0]!))
    throw new Error('A first run starts with "you" or a host\'s own step');
  const unplaced = hostIds.filter((id) => !order.includes(id));
  if (unplaced.length) throw new Error(`First-run steps left out of the order: ${unplaced.join(", ")}`);
  for (const { step, place } of firstRun.blocks ?? [])
    if (!order.includes(step) || (place !== "before" && place !== "after"))
      throw new Error(`A first-run block goes before or after a step in the order: ${step}`);
  for (const [name, part] of [
    ["scene", firstRun.Scene],
    ["arrival", firstRun.Arrival],
  ] as const)
    if (part !== undefined && typeof part !== "function")
      throw new Error(`A first run's ${name} is a component`);
  if (firstRun.Scene !== undefined && firstRun.plain !== true)
    throw new Error("A first run's scene goes behind a plain first run");
}

const registry = createHostRegistry();

/** Called by a host build's entry, before Rotli's main module runs. */
export const registerHost = (host: AppHost): void => registry.register(host);

/** The registered host, or null for standalone Rotli. */
export const appHost = (): AppHost | null => registry.read();

/** Whether notes are part of this app (always, without a host). */
export function notesOn(host: AppHost | null = appHost()): boolean {
  return host?.notes !== false;
}

/** The sentence where this build doesn't check the update feed. */
export function updatesWords(host: AppHost | null = appHost()): string {
  return host?.words?.updates ?? DEFAULT_UPDATES_WORDS;
}

/** The blocks a host puts in one place of a built-in pane, in order. */
export function paneBlocks(
  pane: BlockPane,
  place: "before" | "after",
  host: AppHost | null = appHost(),
): ComponentType[] {
  return (host?.paneBlocks ?? [])
    .filter((block) => block.pane === pane && block.place === place)
    .map((block) => block.Block);
}

/** The app's name where Settings says "Rotli" and means this app. The first
 * read locks the registry, so nothing may read it before the host registers.
 * After that it is safe, module loads included: a host registers before
 * main.tsx loads, and app.tsx reads it as it loads (the two action titles). */
export function productName(host: AppHost | null = appHost()): string {
  return host?.words?.productName ?? DEFAULT_PRODUCT_NAME;
}

/** The name where Rotli writes its lower-case wordmark: "rotli" standalone,
 * the host's inlineName or productName under a host. */
export function inlineName(host: AppHost | null = appHost()): string {
  return host?.words?.inlineName ?? host?.words?.productName ?? DEFAULT_INLINE_NAME;
}

/** The theme family a fresh start uses, or null for Rotli's own default. */
export function hostThemeFamily(host: AppHost | null = appHost()): ThemeFamily | null {
  return host?.themeFamily ?? host?.themeFamilies?.[0] ?? null;
}

/** Every buddy id this build offers: the quokka unless the host withdrew it,
 * then the host's own. */
export function buddyIds(host: AppHost | null = appHost()): readonly string[] {
  const quokka = host?.buddy?.quokka === false ? [] : [BUILT_IN_BUDDY];
  return [...quokka, ...(host?.buddy?.extra ?? []).map((entry) => entry.id)];
}

/** The host's own buddies, in its order. */
export function hostBuddies(host: AppHost | null = appHost()): readonly HostBuddy[] {
  return host?.buddy?.extra ?? [];
}

/** The buddy a fresh install starts with: the quokka unless a host names another. */
export function hostBuddyDefault(host: AppHost | null = appHost()): string {
  return host?.buddy?.default ?? BUILT_IN_BUDDY;
}

/** Whether Settings › Appearance offers the buddy picker: only under a host,
 * and only with a buddy to pick (not "None" alone). */
export function buddyPickerShown(host: AppHost | null = appHost()): boolean {
  return host !== null && buddyIds(host).length > 0;
}

/** The host's own mark, where Rotli shows its quokka mark; null for none. */
export function productMark(host: AppHost | null = appHost()): HostGlyph | null {
  return host?.productMark ?? null;
}

/** The host's App icon row, or null for Rotli's own. */
export function hostAppIcons(host: AppHost | null = appHost()): HostAppIcons | null {
  return host?.appIcons ?? null;
}

/** Whether Rotli sets the Dock icon, at launch and on a pick: not where a host
 * owns it. */
export function rotliSetsDockIcon(host: AppHost | null = appHost()): boolean {
  return host?.appIcons === undefined;
}

/** Whether links to Rotli's own project show: its repository, its site, its
 * feedback issues and its share lines. Standalone only: a host is another
 * app, and sends nobody to Rotli's pages in its own name. */
export function rotliLinks(host: AppHost | null = appHost()): boolean {
  return host === null;
}

/** The About pane's row and heading. */
export function aboutLabel(host: AppHost | null = appHost()): string {
  return host?.words?.aboutLabel ?? DEFAULT_ABOUT_LABEL;
}

/** The Connections pane's opening paragraph; empty means none. */
export function connectionsLead(host: AppHost | null = appHost()): string {
  return host?.words?.connectionsLead ?? connectionsLeadFor(productName(host));
}

/** The label a host puts on Rotli's own section headings, or null for none. */
export function notesSectionTag(host: AppHost | null = appHost()): string | null {
  return host?.words?.notesSectionTag || null;
}

/** Whether built-in pane heads drop the quokka and its object ("bare" too). */
export function plainPaneHeads(host: AppHost | null = appHost()): boolean {
  return host?.paneHeads === "plain" || host?.paneHeads === "bare";
}

/** The Dock switch's words, or null where a host retired the row. */
export function dockRow(host: AppHost | null = appHost()): { label: string; detail: string } | null {
  const row = host?.words?.dockRow;
  return row === null ? null : { ...DEFAULT_DOCK_ROW, detail: dockDetailFor(productName(host)), ...row };
}

/** What stands in for About's wording: undefined keeps Rotli's own. */
export function aboutBody(host: AppHost | null = appHost()): string | null | undefined {
  return host?.words?.aboutBody;
}

/** The version a host supplies, or null to show the bundle's own. */
export function hostVersion(host: AppHost | null = appHost()): string | null {
  return host?.words?.version ?? null;
}

/** The foot of Settings' nav: the app's name, and its version once known. */
export function navFootLabel(name: string, version: string | null): string {
  return version ? `${name} ${version}` : name;
}

/** First run's step ids in order: Rotli's four, or the host's order. */
export function setupOrder(host: AppHost | null = appHost()): readonly string[] {
  const firstRun = host?.firstRun;
  return firstRun?.order ?? [...SETUP_STEPS, ...(firstRun?.steps ?? []).map((step) => step.id)];
}

/** Whether first run is the plain one. */
export function plainFirstRun(host: AppHost | null = appHost()): boolean {
  return host?.firstRun?.plain === true;
}

/** A host's own step, by id, or null for one of Rotli's. */
export function hostSetupStep(id: string, host: AppHost | null = appHost()): HostSetupStep | null {
  return host?.firstRun?.steps?.find((step) => step.id === id) ?? null;
}

/** The blocks a host puts in one place of one of Rotli's steps, in order. */
export function setupStepBlocks(
  step: SetupStepId,
  place: "before" | "after",
  host: AppHost | null = appHost(),
): readonly HostStepBlock[] {
  return (host?.firstRun?.blocks ?? []).filter((block) => block.step === step && block.place === place);
}

/** A host's words for one of Rotli's steps; empty when it gave none. */
export function setupStepWords(step: SetupStepId, host: AppHost | null = appHost()): HostStepWords {
  return host?.firstRun?.words?.[step] ?? {};
}

/** Whether the You step offers the theme, mode and accent. */
export function setupThemeChoice(host: AppHost | null = appHost()): boolean {
  return host?.firstRun?.themeChoice !== false;
}

/** The host's scene behind a plain first run, or null for none. */
export function setupScene(host: AppHost | null = appHost()): ComponentType<HostSceneProps> | null {
  return host?.firstRun?.Scene ?? null;
}

/** The host's arrival after Finish, or null for the thank-you card. */
export function hostArrival(host: AppHost | null = appHost()): ComponentType<HostArrivalProps> | null {
  return host?.firstRun?.Arrival ?? null;
}
