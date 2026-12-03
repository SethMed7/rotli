// Thank you (2026-09-28): the card after setup, before the guided tour. A
// short note, a thank-you banner — the person's name and quokka in their
// theme's scenery — and ways to pass Rotli on. Then the tour, or straight in
// (the owner, 2026-10-01: "Take tour" or "Start now", so skipping the tour is
// one click); closing the card is Start now.
//
// 2026-10-15 (the owner, after a fresh-onboarding pass): the banner is a full
// scene; Share opens the share sheet (Messages, Mail, AirDrop, Notes…) in
// place of the mail-draft invite; the GitHub and X logos stand on their own,
// no chip around them; the banner is no longer saved or downloaded; and Take
// the tour comes first, with Start now the primary on the right.

import { type ComponentType, useState } from "react";

import { type HostArrivalProps, hostArrival, plainFirstRun, productName } from "../host/registry";
import {
  type ThanksCardContent,
  type ThanksShare,
  shareOnXUrl,
  shareStatus,
  thanksCardContent,
} from "../lib/thanksBanner";
import { openLink, shareThanks } from "../services/thanksShare";
import { useOnboardingThanks } from "../state/onboardingThanks";
import { showSettingsHintNow } from "../state/settingsHint";
import { startTour } from "../state/tour";
import { GitHubMarkGlyph, ShareGlyph, XMarkGlyph } from "./onboarding/shareMarks";
import { PlainThanksBanner, ThanksBannerScene } from "./onboarding/thanksBannerScene";
import { WebDialogFrame } from "./webDialogFrame";

export function ThanksDialog() {
  const open = useOnboardingThanks((s) => s.open);
  const content = open ? thanksCardContent() : null;
  if (!content) return null;
  // a host's own arrival stands in for the card (HostFirstRun.Arrival)
  const Arrival = hostArrival();
  return Arrival ? <HostArrival Arrival={Arrival} /> : <ThanksCard content={content} />;
}

/** The card's two ways on, shared by the card and a host's arrival. */
function useThanksExits(): HostArrivalProps {
  const hide = useOnboardingThanks((s) => s.hide);
  return {
    start: () => {
      hide();
      showSettingsHintNow();
    },
    tour: () => {
      hide();
      startTour();
    },
  };
}

function HostArrival({ Arrival }: { Arrival: ComponentType<HostArrivalProps> }) {
  const { start, tour } = useThanksExits();
  return <Arrival start={start} tour={tour} />;
}

function ThanksCard({ content }: { content: ThanksCardContent }) {
  const { body, repoUrl, share, site } = content;
  const { start: startNow, tour: takeTour } = useThanksExits();
  const [status, setStatus] = useState("");
  const [sharing, setSharing] = useState(false);

  const passOn = async (button: HTMLElement, what: ThanksShare) => {
    setSharing(true);
    setStatus("");
    try {
      setStatus(shareStatus(await shareThanks(button, what), what.url));
    } finally {
      setSharing(false);
    }
  };

  return (
    <WebDialogFrame
      id="thanks"
      title={`Thank you for trying ${productName()}`}
      className="thanks-card"
      onClose={startNow}
      actions={
        <>
          {(share || repoUrl) && (
            <div className="thanks-actions" role="group" aria-label={`Share ${productName()}`}>
              {share && (
                <button
                  type="button"
                  className="rename-btn thanks-share"
                  disabled={sharing}
                  onClick={(event) => void passOn(event.currentTarget, share)}
                >
                  <ShareGlyph size={14} />
                  Share
                </button>
              )}
              {/* the brands' own logos, nothing around them: people know them */}
              {repoUrl && (
                <button
                  type="button"
                  className="thanks-logo"
                  aria-label={`Star ${productName()} on GitHub`}
                  title={`Star ${productName()} on GitHub`}
                  onClick={() => void openLink(repoUrl)}
                >
                  <GitHubMarkGlyph size={18} />
                </button>
              )}
              {share && (
                <button
                  type="button"
                  className="thanks-logo"
                  aria-label="Share on X"
                  title="Share on X"
                  onClick={() => void openLink(shareOnXUrl(share))}
                >
                  <XMarkGlyph size={16} />
                </button>
              )}
              <span className="thanks-status" role="status">
                {status}
              </span>
            </div>
          )}
          {/* then what's next, on its own row so neither button is squeezed */}
          <div className="thanks-next">
            <button type="button" className="rename-btn" onClick={takeTour}>
              Take the tour
            </button>
            <button type="button" className="rename-btn primary" onClick={startNow}>
              Start now
            </button>
          </div>
        </>
      }
    >
      {body && <p className="thanks-note">{body}</p>}
      {plainFirstRun() ? <PlainThanksBanner /> : <ThanksBannerScene site={site} />}
    </WebDialogFrame>
  );
}
