// What's new (2026-09-28): after an update, the release's top changes in a
// small card, once. The palette's "What's new in …" reopens the newest.
// Which highlights and when is lib/whatsNew.ts (a host brings its own or
// none: whatsNewSource); this is the card.

import { useEffect } from "react";

import { appHost, productName } from "../host/registry";
import { dispatch } from "../keys/registry";
import { highlightsFor, platformNote, whatsNewOnLaunch, whatsNewSource } from "../lib/whatsNew";
import { useUiStore } from "../state/ui";
import { hideWhatsNew, showWhatsNew, useWhatsNew } from "../state/whatsNew";
import { WebDialogFrame } from "./webDialogFrame";

declare const __APP_VERSION__: string;
const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0";

/** The launch check, once per mount: note this build as seen, and show the
 * newest unseen release's card after an update (a fresh install never gets a
 * list of "new" things). */
function useWhatsNewOnLaunch(): void {
  useEffect(() => {
    const source = whatsNewSource(APP_VERSION);
    if (!source) return;
    const { version, record } = whatsNewOnLaunch(source, useUiStore.getState(), appHost() !== null);
    // seen as it shows: opening the changelog and quitting never repeats it
    if (record) useUiStore.setState({ lastSeenVersion: source.current });
    if (version) showWhatsNew(version);
  }, []);
}

export function WhatsNewDialog() {
  useWhatsNewOnLaunch();
  const version = useWhatsNew((s) => s.version);
  const source = whatsNewSource(APP_VERSION);
  const items = version && source ? highlightsFor(source.notes, version) : null;
  if (!version || !items) return null;

  const close = hideWhatsNew;

  return (
    <WebDialogFrame
      id="whats-new"
      title={`What’s new in ${productName()} ${version}`}
      className="whats-new-card"
      onClose={close}
      actions={
        <>
          {source?.changelogUrl && (
            <button type="button" className="rename-btn" onClick={() => dispatch("app.changelog")}>
              See everything new
            </button>
          )}
          <button type="button" className="rename-btn primary" onClick={close}>
            Got it
          </button>
        </>
      }
    >
      <ul className="whats-new-list">
        {items.map((item) => {
          const only = platformNote(item.platform);
          return (
            <li key={item.title}>
              <p className="whats-new-title">
                {item.title}
                {only && <span className="whats-new-platform">{only}</span>}
              </p>
              <p className="whats-new-body">{item.body}</p>
            </li>
          );
        })}
      </ul>
    </WebDialogFrame>
  );
}
