// What the app reads of a host's look (hostLook.ts): each answer is
// standalone Rotli's when no host registered, or when the host left that
// seam out. docs/architecture/host-seams.md, "The look"

import type { ComponentType } from "react";

import { THEME_FAMILIES, type ThemeFamily } from "../state/themeChoices";
import type { AppearanceSection, HostBackdropProps, HostSettingsGroup } from "./hostLook";
import { type AppHost, appHost, hostThemeFamily } from "./registry";

/** The theme families this build offers, in Rotli's catalog order: every one
 * standalone. */
export function offeredThemeFamilies(host: AppHost | null = appHost()): readonly ThemeFamily[] {
  const offered = host?.themeFamilies;
  return offered ? THEME_FAMILIES.filter((family) => offered.includes(family)) : THEME_FAMILIES;
}

/** A saved family as this build reads it: one it offers stays, anything else
 * is the host's starting family (or Rotli's). */
export function offeredThemeFamily(saved: unknown, host: AppHost | null = appHost()): ThemeFamily {
  const offered = offeredThemeFamilies(host);
  if ((offered as readonly unknown[]).includes(saved)) return saved as ThemeFamily;
  return hostThemeFamily(host) ?? offered[0] ?? "warm";
}

/** Whether this build offers a single family: no family to pick, no accent
 * to pick, and the sun switches light and dark. */
export function singleThemeFamily(host: AppHost | null = appHost()): boolean {
  return offeredThemeFamilies(host).length === 1;
}

/** Whether Settings › Appearance draws one of its sections. A single family
 * takes the Theme button's cycle with it. */
export function appearanceShows(section: AppearanceSection, host: AppHost | null = appHost()): boolean {
  if (section === "themeCycle" && singleThemeFamily(host)) return false;
  return !(host?.appearance?.hide ?? []).includes(section);
}

/** Whether every pane's head is a plain headline, with no scenery anywhere
 * on the pane. */
export function barePaneHeads(host: AppHost | null = appHost()): boolean {
  return host?.paneHeads === "bare";
}

/** The host's backdrop behind the chrome, or null for Rotli's solid ground. */
export function hostBackdrop(host: AppHost | null = appHost()): ComponentType<HostBackdropProps> | null {
  return host?.Backdrop ?? null;
}

/** The host's Settings nav groups, or null for one list. */
export function settingsGroups(host: AppHost | null = appHost()): readonly HostSettingsGroup[] | null {
  return host?.settingsGroups ?? null;
}

export const DEFAULT_OTHER_PANES_GROUP = "Advanced";

/** The label of the group that gathers the panes no group names. */
export function otherPanesGroup(host: AppHost | null = appHost()): string {
  return host?.words?.otherPanesGroup ?? DEFAULT_OTHER_PANES_GROUP;
}

/** How the sidebar writes its eyebrow labels. */
export function sidebarLabels(host: AppHost | null = appHost()): "caps" | "sentence" {
  return host?.sidebarLabels ?? "caps";
}
