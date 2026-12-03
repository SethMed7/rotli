import { useSyncExternalStore } from "react";

// The Dock icon is native shell integration. Web keeps the availability
// explanation instead of offering choices that cannot change an icon there.
import appIconBlack from "../../assets/appIcons/black.png";
import appIconCharcoal from "../../assets/appIcons/charcoal.png";
import appIconClay from "../../assets/appIcons/clay.png";
import appIconDefault from "../../assets/appIcons/default.png";
import appIconPaper from "../../assets/appIcons/paper.png";
import appIconTesven from "../../assets/appIcons/tesven.png";
import { dockRow, type HostAppIcons, hostAppIcons } from "../../host/registry";
import { PLATFORM, type Platform } from "../../lib/featurePolicy";
import { setAppIcon } from "../../services/appIcon";
import { type AppIcon, useUiStore } from "../../state/ui";

/** Real Dock artwork, cut from the native variant by build-app-icons.mjs. */
const APP_ICONS: { id: AppIcon; label: string; src: string }[] = [
  { id: "default", label: "Default", src: appIconDefault },
  { id: "paper", label: "Paper", src: appIconPaper },
  { id: "charcoal", label: "Charcoal", src: appIconCharcoal },
  { id: "clay", label: "Clay", src: appIconClay },
  { id: "black", label: "Black", src: appIconBlack },
  { id: "tesven", label: "Tesven", src: appIconTesven },
];

const NO_SUBSCRIPTION = () => () => {};

/** One row of Dock tiles, Rotli's or a host's. */
function AppIconRow({
  choices,
  selected,
  onPick,
}: {
  choices: readonly { id: string; label: string; src: string }[];
  selected: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className="appicon-row" role="group" aria-label="App icon">
      {choices.map(({ id, label, src }) => (
        <button
          type="button"
          key={id}
          className={selected === id ? "appicon sel" : "appicon"}
          aria-pressed={selected === id}
          onClick={() => onPick(id)}
        >
          <img className="appicon-tile" src={src} alt="" draggable={false} />
          <span className="appicon-label">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** A host's choices: it saves the pick and shows it; Notes only draws them. */
function HostAppIconRow({ icons }: { icons: HostAppIcons }) {
  const selected = useSyncExternalStore(icons.subscribe ?? NO_SUBSCRIPTION, icons.selected, icons.selected);
  return <AppIconRow choices={icons.choices} selected={selected} onPick={icons.pick} />;
}

/** Rotli's own choices, saved in its settings and set through its shell. */
function RotliAppIconRow() {
  const appIcon = useUiStore((s) => s.appIcon);
  const setAppIconState = useUiStore((s) => s.setAppIcon);
  return (
    <AppIconRow
      choices={APP_ICONS}
      selected={appIcon}
      onPick={(id) => {
        setAppIconState(id as AppIcon);
        void setAppIcon(id);
      }}
    />
  );
}

export function AppIconSettings({ platform = PLATFORM }: { platform?: Platform }) {
  const hostIcons = hostAppIcons();
  // the line points at General's switch by the words it carries there
  const dock = dockRow();
  return (
    <>
      <h4 className="sethead">App icon</h4>
      {platform === "web" ? (
        <p className="setnote">In the Mac app.</p>
      ) : (
        <>
          <p className="lead">
            {dock ? (
              <>
                Pick the Dock icon — it shows when <b>{dock.label}</b> is on.
              </>
            ) : (
              "Pick the Dock icon."
            )}
          </p>
          {hostIcons ? <HostAppIconRow icons={hostIcons} /> : <RotliAppIconRow />}
        </>
      )}
    </>
  );
}
