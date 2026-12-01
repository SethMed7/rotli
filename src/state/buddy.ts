// Which buddy this install shows: Rotli's quokka, a host's own, or none. One
// app setting on this Mac (`buddy`, state/appExtras.ts), never part of a note
// or the vault. docs/architecture/host-seams.md, "The look".
//
// - A saved buddy this build offers, or "none": that.
// - A saved id this build doesn't offer (a newer build's, a removed host
//   buddy's): no buddy, and the saved value stays in the file untouched.
// - Nothing saved, on an install that finished first run before: the quokka,
//   so an existing install keeps the buddy it had whatever a host's default.
// - Nothing saved on a fresh install: the host's default (the quokka
//   standalone). A host build saves that default at the first load, so
//   finishing first run doesn't turn the install into an "existing" one that
//   reads as the quokka next launch.

import { useSyncExternalStore } from "react";
import { create } from "zustand";

import {
  type AppHost,
  appHost,
  BUILT_IN_BUDDY,
  buddyIds,
  hostBuddyDefault,
  NO_BUDDY,
} from "../host/registry";

/** The buddy to show (an id, or "none") from what is saved and the build. */
export function resolveBuddy(
  saved: unknown,
  finishedFirstRun: boolean,
  known: readonly string[],
  hostDefault: string,
): string {
  if (saved === NO_BUDDY) return NO_BUDDY;
  if (saved !== undefined) return typeof saved === "string" && known.includes(saved) ? saved : NO_BUDDY;
  if (finishedFirstRun && known.includes(BUILT_IN_BUDDY)) return BUILT_IN_BUDDY;
  return hostDefault;
}

/** Whether the app settings file says first run finished on this install
 * before: `onboarded`, a recorded `onboardingVersion`, or a file from before
 * `onboarded` existed (read as onboarded, as persist.ts parses it). */
export function finishedFirstRunBefore(data: Record<string, unknown>): boolean {
  if (typeof data.onboardingVersion === "string" && data.onboardingVersion !== "") return true;
  if (typeof data.onboarded === "boolean") return data.onboarded;
  return Object.keys(data).length > 0;
}

interface BuddyState {
  /** The raw saved value; undefined when the file has none. */
  saved: unknown;
  finishedFirstRun: boolean;
  choose: (id: string) => void;
}

export const useBuddy = create<BuddyState>((set) => ({
  saved: undefined,
  finishedFirstRun: false,
  choose: (id) => set({ saved: id }),
}));

/** Load the choice from the app settings file's parsed data. */
export function hydrateBuddy(data: Record<string, unknown>, host: AppHost | null = appHost()): void {
  const finishedFirstRun = finishedFirstRunBefore(data);
  const saved = Object.hasOwn(data, "buddy")
    ? data.buddy
    : host !== null && !finishedFirstRun
      ? hostBuddyDefault(host)
      : undefined;
  useBuddy.setState({ saved, finishedFirstRun });
}

/** A window other than the main one follows the main window's pick, from the
 * app settings it broadcasts (state/appearanceSync.ts). */
export function applyBuddyBroadcast(appSettings: string): void {
  try {
    const data: unknown = JSON.parse(appSettings);
    if (data && typeof data === "object")
      useBuddy.setState({ saved: (data as Record<string, unknown>).buddy });
  } catch {
    // an unreadable payload leaves the window's buddy as it was
  }
}

/** The value the app settings file keeps; undefined leaves the key out. */
export const buddySnapshot = (): unknown => useBuddy.getState().saved;

function activeIn(state: Pick<BuddyState, "saved" | "finishedFirstRun">, host: AppHost | null): string {
  return resolveBuddy(state.saved, state.finishedFirstRun, buddyIds(host), hostBuddyDefault(host));
}

/** The buddy shown now, outside React. */
export function activeBuddy(host: AppHost | null = appHost()): string {
  return activeIn(useBuddy.getState(), host);
}

const readActive = (): string => activeBuddy();

/** The buddy shown now, re-rendering when the choice changes. The same read
 * serves a static render, so it draws the current choice, not the store's
 * first state. */
export function useActiveBuddy(): string {
  return useSyncExternalStore(useBuddy.subscribe, readActive, readActive);
}

/** Whether Rotli's quokka is the buddy now: its mark, trails, studio and the
 * copy that names it follow this, not just any buddy. */
export const quokkaShown = (): boolean => activeBuddy() === BUILT_IN_BUDDY;
export const useQuokkaShown = (): boolean => useActiveBuddy() === BUILT_IN_BUDDY;
