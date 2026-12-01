/** The opt-in update channel (docs/operations/update-channels.md). A build may
 * carry one alternate update channel, set at build time in its Tauri config
 * (`plugins.updateChannel`). The app reads that channel's feed only after the
 * person says yes in Settings › Updates; until then, and after they switch
 * back, every check goes to the default feed. Rust applies the same rule to
 * pick the endpoints (src-tauri/src/update_channel.rs); this module is the
 * webview's side: what Settings may offer, and which feed a check names. Pure:
 * no Tauri, no stores. */

/** What Settings shows about a build's channel. The endpoints stay in Rust. */
export interface UpdateChannelOffer {
  id: string;
  title: string;
  body: string;
  link?: { label: string; url: string };
}

/** The person's yes, as the app settings file keeps it. A record whose id
 * names another channel is kept as it was written and read as no consent. */
export interface UpdateChannelConsent {
  id: string;
  consentedAt: string;
  [key: string]: unknown;
}

/** Which feed a check reads: the build's default, or the channel with this id. */
export type UpdateFeed = { kind: "default" } | { kind: "channel"; id: string };

export const DEFAULT_FEED: UpdateFeed = { kind: "default" };

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_ENDPOINTS = 4;
const MAX_TITLE = 120;
const MAX_BODY = 600;

function httpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

/** A channel from the build's Tauri config, or null when it is absent or any
 * part of it is malformed: a bad channel offers nothing rather than half of
 * itself. Endpoints are checked here (https only, one to four) so the webview
 * and Rust refuse the same configs, then dropped. */
export function parseUpdateChannel(raw: unknown): UpdateChannelOffer | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === "string" && ID.test(value.id) ? value.id : null;
  const endpoints = value.endpoints;
  const endpointsOk =
    Array.isArray(endpoints) &&
    endpoints.length > 0 &&
    endpoints.length <= MAX_ENDPOINTS &&
    endpoints.every(httpsUrl);
  const title = text(value.title, MAX_TITLE);
  const body = text(value.body, MAX_BODY);
  if (!id || !endpointsOk || !title || !body) return null;
  const offer: UpdateChannelOffer = { id, title, body };
  if (value.link !== undefined) {
    const link = isObject(value.link) ? value.link : {};
    const label = text(link.label, MAX_TITLE);
    const url = link.url;
    if (!label || !httpsUrl(url)) return null;
    offer.link = { label, url };
  }
  return offer;
}

/** The saved consent record, or null. Any extra fields ride along unchanged. */
export function parseUpdateChannelConsent(raw: unknown): UpdateChannelConsent | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || value.id.length === 0) return null;
  if (typeof value.consentedAt !== "string") return null;
  return value as UpdateChannelConsent;
}

/** The one rule: the channel's feed only when this build carries a channel and
 * the saved consent names that same channel. Anything else is the default. */
export function chosenFeed(
  offer: UpdateChannelOffer | null,
  consent: UpdateChannelConsent | null,
): UpdateFeed {
  if (!offer || !consent || consent.id !== offer.id) return DEFAULT_FEED;
  return { kind: "channel", id: offer.id };
}

/** The consent record a yes writes. */
export function consentTo(offer: UpdateChannelOffer, now: Date): UpdateChannelConsent {
  return { id: offer.id, consentedAt: now.toISOString() };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** RFC 7396 merge, as the Tauri CLI merges a `--config` overlay. */
function mergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const out: Record<string, unknown> = isObject(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = mergePatch(out[key], value);
  }
  return out;
}

/** The channel a build carries, read the way Tauri reads its config: the
 * `--config` overlay (`TAURI_CONFIG`) merged over `tauri.conf.json`.
 * vite.config.ts calls this at build time; Rust reads the same merged config
 * from its Tauri context. */
export function buildUpdateChannel(
  overlay: string | undefined,
  baseConfig: string,
): UpdateChannelOffer | null {
  const parse = (json: string | undefined): unknown => {
    if (!json) return {};
    try {
      return JSON.parse(json);
    } catch {
      return {};
    }
  };
  const merged = mergePatch(parse(baseConfig), parse(overlay));
  const plugins = isObject(merged) ? merged.plugins : null;
  return parseUpdateChannel(isObject(plugins) ? plugins.updateChannel : null);
}

// Vite replaces this at build time (vite.config.ts `define`).
declare const __ROTLI_UPDATE_CHANNEL__: UpdateChannelOffer | null | undefined;

/** The channel this build carries, or null (the public build carries none). */
export const BUILD_UPDATE_CHANNEL: UpdateChannelOffer | null =
  typeof __ROTLI_UPDATE_CHANNEL__ !== "undefined" ? __ROTLI_UPDATE_CHANNEL__ : null;
