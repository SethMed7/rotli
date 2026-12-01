// App-level actions that open something outside Rotli. Registered from
// ./actions.ts with everything else; kept here so actions.ts stays under its
// size ceiling.

import { guideOs } from "../ai/connectorGuides";
import { productName } from "../host/registry";
import { feedbackShown, feedbackTarget } from "../lib/feedback";
import { appVersion, openUrl } from "../lib/tauri";
import { latestHighlights, whatsNewSource } from "../lib/whatsNew";
import { stopAllSound } from "../services/ambient";
import { showWhatsNew } from "../state/whatsNew";
import { registerAction } from "./registry";

declare const __APP_VERSION__: string;

export function registerAppLinkActions(): void {
  // the same target as Settings → About: Rotli's prefilled issue (version + OS
  // only), or a host's own target as given; a host with none has no action
  if (feedbackShown())
    registerAction({
      id: "app.feedback",
      title: "Send feedback",
      defaultChord: null,
      run: () =>
        void appVersion()
          .catch(() => null)
          .then((version) => {
            const target = feedbackTarget(version, guideOs(navigator.platform || navigator.userAgent));
            return target ? openUrl(target) : undefined;
          }),
    });
  // the newest release's highlights again (the card shows once on its own);
  // a host that brings no What's new has neither action (lib/whatsNew.ts)
  const source = whatsNewSource(typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0");
  if (source)
    registerAction({
      id: "app.whatsNew",
      title: `What’s new in ${productName()}`,
      defaultChord: null,
      run: () => {
        const latest = latestHighlights(source.notes);
        if (latest) showWhatsNew(latest.version);
      },
    });
  const changelog = source?.changelogUrl;
  if (changelog)
    registerAction({
      id: "app.changelog",
      title: "Open the full changelog",
      defaultChord: null,
      run: () => void openUrl(changelog),
    });
  // the safety valve: whatever is sounding, from wherever, stops (2026-09-28)
  registerAction({
    id: "app.stopSound",
    title: "Stop all sound",
    defaultChord: null,
    run: stopAllSound,
  });
}
