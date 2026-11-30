// The "Send feedback" link: a new GitHub issue, prefilled. The repository is
// public and so is every issue, so the body carries ONLY the app version and
// the OS family — never a vault path, a note title, a model, or a token. The
// person writes the rest themselves and sees all of it before it is posted.
// Under a host the issue is never offered: the host's own target is, as given,
// or no lane at all (docs/architecture/host-seams.md, "Feedback").

import { type AppHost, appHost } from "../host/registry";

export const ROTLI_REPO_URL = "https://github.com/SethMed7/rotli";

export type FeedbackOs = "mac" | "windows" | "linux";

const OS_LABEL: Record<FeedbackOs, string> = { mac: "macOS", windows: "Windows", linux: "Linux" };

/** `version` is null in Rotli Web, which has no bundle. */
export function feedbackUrl(version: string | null, os: FeedbackOs): string {
  const build = version ? `Rotli ${version}` : "Rotli Web";
  const body = `<!-- What happened, or what would you like to see? -->\n\n\n---\n${build} · ${OS_LABEL[os]}\n`;
  return `${ROTLI_REPO_URL}/issues/new?labels=feedback&body=${encodeURIComponent(body)}`;
}

/** Where the feedback lanes go: Rotli's prefilled issue with no host, else the
 * host's own target exactly as it registered it, or null for no lane. */
export function feedbackTarget(
  version: string | null,
  os: FeedbackOs,
  host: AppHost | null = appHost(),
): string | null {
  return host ? (host.feedback ?? null) : feedbackUrl(version, os);
}

/** Whether this build has a feedback lane at all. */
export function feedbackShown(host: AppHost | null = appHost()): boolean {
  return host === null || host.feedback !== undefined;
}

/** A host's feedback button, saying where its target opens. */
export function hostFeedbackLabel(target: string): string {
  return `Send feedback — ${target.startsWith("mailto:") ? "opens your mail app" : "opens in your browser"}`;
}
