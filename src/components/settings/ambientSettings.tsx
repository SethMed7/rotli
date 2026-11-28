// Settings → General → Ambient audio (the owner, 2026-09-28): the studio's
// ambient tracks, always there in the sidebar player when this is on. A tab
// playing a video (or any sound) takes over, and ambient comes back when it
// stops (src/lib/ambient.ts).

import type { CSSProperties } from "react";

import { appHost, productName } from "../../host/registry";
import {
  ambientSources,
  type AmbientPrefs,
  CLAUDE_FM,
  DEFAULT_AMBIENT,
  isStream,
  trackForFamily,
} from "../../lib/ambient";
import { PLATFORM } from "../../lib/featurePolicy";
import { useAmbient } from "../../state/ambient";
import { useUiStore } from "../../state/ui";
import { SpeakerGlyph } from "../glyphs";
import { Seg } from "./seg";
import { Toggle } from "./toggle";
import { YouTubeStations } from "./youtubeStations";

/** The switch's change: turning it on starts it (a click, so the Mac lets it
 * play) on the track that sounds like the current theme, unless one was
 * already picked; off stops it. */
export function toggledAmbient(prefs: AmbientPrefs, family: string): Partial<AmbientPrefs> {
  if (prefs.enabled) return { enabled: false, playing: false };
  const track = prefs.track === DEFAULT_AMBIENT.track ? trackForFamily(family) : prefs.track;
  return { enabled: true, playing: true, track };
}

/** The studio track's volume: a quiet slider (Settings and setup's Sound
 * step). Claude FM plays in its own page, at that page's volume. */
export function AmbientVolume({
  prefs,
  setPrefs,
  className = "ambient-volume",
}: {
  prefs: AmbientPrefs;
  setPrefs: (change: Partial<AmbientPrefs>) => void;
  className?: string;
}) {
  if (!prefs.enabled || isStream(prefs.track)) return null;
  const percent = Math.round(prefs.volume * 100);
  return (
    <label className={className}>
      <SpeakerGlyph size={13} />
      <input
        type="range"
        className="volume-range"
        style={{ "--fill": `${percent}%` } as CSSProperties}
        min="0"
        max="100"
        step="5"
        aria-label="Music volume"
        value={percent}
        onChange={(event) => setPrefs({ volume: Number(event.currentTarget.value) / 100 })}
      />
    </label>
  );
}

export function AmbientSettings() {
  const prefs = useAmbient((s) => s.prefs);
  const setPrefs = useAmbient((s) => s.setPrefs);
  const family = useUiStore((s) => s.themeFamily);
  return <AmbientSection prefs={prefs} setPrefs={setPrefs} family={family} />;
}

/** More sources than fit one pill row (the tracks, Claude FM, and stations). */
const SEG_MAX = 8;

/** What plays: a pill row, or a dropdown once stations make it too long. */
function SourcePicker({
  prefs,
  setPrefs,
}: {
  prefs: AmbientPrefs;
  setPrefs: (change: Partial<AmbientPrefs>) => void;
}) {
  // streams play in the Mac app's private browser, which Rotli Web hasn't
  const sources = ambientSources(prefs).filter((source) => PLATFORM !== "web" || !isStream(source.id));
  if (sources.length <= SEG_MAX)
    return (
      <Seg<string>
        value={prefs.track}
        options={sources.map((source) => [source.id, source.title])}
        onPick={(track) => setPrefs({ track })}
      />
    );
  return (
    <label className="setselect-row">
      <span>Playing</span>
      <select
        className="setselect"
        value={prefs.track}
        onChange={(event) => setPrefs({ track: event.target.value })}
      >
        {sources.map((source) => (
          <option key={source.id} value={source.id}>
            {source.title}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The section for one preference (tests render it directly). */
export function AmbientSection({
  prefs,
  setPrefs,
  family,
}: {
  prefs: AmbientPrefs;
  setPrefs: (change: Partial<AmbientPrefs>) => void;
  family: string;
}) {
  const toggle = () => setPrefs(toggledAmbient(prefs, family));
  return (
    <>
      <h4 className="sethead">Ambient audio</h4>
      <div className="swgroup">
        <Toggle
          on={prefs.enabled}
          title="Ambient audio"
          desc={`Quiet music${appHost() ? "" : ` from the ${productName()} studio`}, played from the player above the sidebar's footer. A video or anything else playing in a tab takes over, and the music comes back when it stops. Off: the player shows only while a tab is playing.`}
          onChange={toggle}
        />
      </div>
      {prefs.enabled && <SourcePicker prefs={prefs} setPrefs={setPrefs} />}
      <AmbientVolume prefs={prefs} setPrefs={setPrefs} />
      {prefs.enabled && prefs.track === CLAUDE_FM.id && (
        <p className="setnote">
          Claude FM is Anthropic’s live lo-fi stream on YouTube. It plays in a private browser page you don’t
          see, so it needs the internet; the six tracks play offline.
        </p>
      )}
      {/* the Mac app's private browser plays them; Rotli Web has none */}
      {prefs.enabled && PLATFORM !== "web" && <YouTubeStations prefs={prefs} setPrefs={setPrefs} />}
    </>
  );
}
