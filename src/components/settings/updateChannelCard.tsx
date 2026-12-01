// Settings › Updates: the opt-in update channel (docs/operations/update-channels.md).
// Shown only when this build carries a channel; its words come from the same
// build config as its feed. Nothing reads that feed until the person chooses
// Switch, and Switch back returns every check to the default feed.

import { useState } from "react";

import type { UpdateChannelOffer } from "../../lib/updateChannel";
import {
  checkForUpdateNow,
  chooseUpdateChannel,
  offeredUpdateChannel,
  openUpdateChannelLink,
  updateFeed,
} from "../../services/updateCheck";
import { useUiStore } from "../../state/ui";
import { useUpdateChannel } from "../../state/updateChannel";

export type ChannelCheck =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "current" }
  | { kind: "available"; version: string | null }
  | { kind: "error" }
  | { kind: "back" };

export function channelStatus(check: ChannelCheck, title: string): string | null {
  switch (check.kind) {
    case "checking":
      return `Checking ${title}…`;
    case "current":
      return "Up to date on this channel.";
    case "available":
      return `${check.version ? `Update available: v${check.version}` : "Update available"}. Install it at the foot of this menu.`;
    case "back":
      return "Updates come from the default channel again.";
    default:
      return null;
  }
}

/** The card, or nothing when the build carries no channel. */
export function UpdateChannelCard() {
  const offer = offeredUpdateChannel();
  return offer ? <ChannelCard offer={offer} /> : null;
}

function ChannelCard({ offer }: { offer: UpdateChannelOffer }) {
  // subscribe so the card follows the saved answer
  useUpdateChannel((s) => s.consent);
  const setUpdateAvailable = useUiStore((s) => s.setUpdateAvailable);
  const setUpdateVersion = useUiStore((s) => s.setUpdateVersion);
  const [check, setCheck] = useState<ChannelCheck>({ kind: "idle" });
  const [later, setLater] = useState(false);
  const on = updateFeed().kind === "channel";
  const busy = check.kind === "checking";

  const switchTo = () => {
    chooseUpdateChannel(true);
    setCheck({ kind: "checking" });
    void checkForUpdateNow()
      .then((status) => {
        const version = status.version ?? null;
        setUpdateAvailable(status.available);
        setUpdateVersion(status.available ? version : null);
        setCheck(status.available ? { kind: "available", version } : { kind: "current" });
      })
      .catch(() => setCheck({ kind: "error" }));
  };

  const switchBack = () => {
    chooseUpdateChannel(false);
    setCheck({ kind: "back" });
  };

  if (later && !on) return null;
  const status = channelStatus(check, offer.title);
  const link = offer.link;

  return (
    <section
      className="set-channel"
      aria-labelledby="set-channel-title"
      data-update-channel={on ? "on" : "off"}
    >
      <h5 id="set-channel-title" className="set-channel-title">
        {on ? `Updates come from ${offer.title}` : offer.title}
      </h5>
      <p className="set-channel-body">{offer.body}</p>
      {link && (
        <p className="set-channel-body">
          <a
            className="about-inline-link"
            href={link.url}
            onClick={(event) => {
              event.preventDefault();
              void openUpdateChannelLink(link.url);
            }}
          >
            {link.label}
          </a>
        </p>
      )}
      {status && (
        <p className="setnote set-channel-status" role="status">
          {status}
        </p>
      )}
      {check.kind === "error" && (
        <p className="setnote err" role="alert">
          Couldn’t reach this channel. You’re still switched to it; Check for updates tries again.
        </p>
      )}
      <div className="memex-actions">
        {/* one button in one place, never `disabled` (that drops focus), so the
            keyboard stays on it while a check runs and as its words change */}
        <button
          type="button"
          className={on ? "ghostbtn" : "ghostbtn primary"}
          aria-disabled={busy}
          onClick={busy ? undefined : on ? switchBack : switchTo}
        >
          {on ? "Switch back" : "Switch"}
        </button>
        {!on && (
          <button type="button" className="ghostbtn" disabled={busy} onClick={() => setLater(true)}>
            Not now
          </button>
        )}
      </div>
    </section>
  );
}
