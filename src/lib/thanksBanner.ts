// The thank-you card after onboarding (2026-09-28): what it says and where
// its buttons go, standalone Rotli's or a host's. Pure: the card draws and
// the services open.
//
// Shares carry ONLY a fixed line and the site — never the person's name or
// any choice they made (that would be personal data leaving through a link
// or a share sheet).

import { type AppHost, appHost, productName, rotliLinks } from "../host/registry";
import { ROTLI_REPO_URL } from "./feedback";

export const SITE_URL = "https://rotli.co";

export const SHARE_CAPTION =
  "I just set up Rotli: a calm, local-first workspace for notes, tasks, and AI, in one folder I own.";

/** The line the share sheet carries beside the link (Messages, Mail…). */
export const SHARE_MESSAGE =
  "I’ve started using Rotli for notes. It keeps everything in a folder on your Mac, no account needed.";

/** What Share and X pass on: the share sheet's line, X's caption, one link. */
export interface ThanksShare {
  message: string;
  caption: string;
  url: string;
}

/** The card's parts; a part that is null isn't drawn. */
export interface ThanksCardContent {
  body: string | null;
  repoUrl: string | null;
  share: ThanksShare | null;
  /** The site printed on the scenic banner. */
  site: string | null;
}

const ROTLI_CARD: ThanksCardContent = {
  body: "Rotli is made in the open. If it earns a place on your Mac, a star on GitHub helps other people find it, and sharing it with a friend helps even more.",
  repoUrl: ROTLI_REPO_URL,
  share: { message: SHARE_MESSAGE, caption: SHARE_CAPTION, url: SITE_URL },
  site: "rotli.co",
};

/** This build's card, or null where a host turned it off. Under a host every
 * part is the host's own (`AppHost.thanksCard`). */
export function thanksCardContent(host: AppHost | null = appHost()): ThanksCardContent | null {
  if (rotliLinks(host)) return ROTLI_CARD;
  if (host?.thanksCard === false) return null;
  const { body, repoUrl, share } = host?.thanksCard ?? {};
  const text = share?.text.trim();
  return {
    body: body || null,
    repoUrl: repoUrl ?? null,
    share: share && text ? { message: text, caption: text, url: share.url } : null,
    site: null,
  };
}

export function shareOnXUrl(share: ThanksShare): string {
  const params = new URLSearchParams({ text: share.caption, url: share.url });
  return `https://x.com/intent/post?${params.toString()}`;
}

/** How a Share click ended: a share sheet opened, the line went on the
 * clipboard instead, the person closed the sheet, or nothing worked. */
export type ShareOutcome = "sheet" | "copied" | "cancelled" | "failed";

/** What the card says after Share. A sheet speaks for itself. */
export function shareStatus(outcome: ShareOutcome, url: string = SITE_URL): string {
  switch (outcome) {
    case "copied":
      return `The link to ${productName()} is copied. Paste it anywhere.`;
    case "failed":
      return `Couldn’t share from here. ${productName()} lives at ${url.replace("https://", "")}.`;
    default:
      return "";
  }
}

export interface BannerText {
  headline: string;
  subline: string;
}

const NAME_LIMIT = 24;

/** First name, trimmed to fit the headline. */
function shortName(userName: string): string {
  const first = userName.trim().split(/\s+/)[0] ?? "";
  return first.length > NAME_LIMIT ? `${first.slice(0, NAME_LIMIT - 1)}…` : first;
}

/** A thank-you, by first name (the owner, 2026-10-02: "more of a thank you
 * message, less of a welcome", and no badges for the choices made). */
export function bannerText(userName: string): BannerText {
  const name = shortName(userName);
  return {
    headline: name ? `Thank you, ${name}` : "Thank you",
    subline: `for trying ${productName()}. We’re so glad you’re here.`,
  };
}
