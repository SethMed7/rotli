// A host's backdrop (host/registry.ts `Backdrop`): drawn once, fixed to the
// full window, behind the titlebar and the sidebar, which turn see-through
// over it (styles/app.css, `data-host-backdrop`). Decoration only.

import { useSyncExternalStore } from "react";

import { hostBackdrop } from "../host/look";
import { useIsDarkTheme } from "../state/theme";

const REDUCE_MOTION = "(prefers-reduced-motion: reduce)";

const motionQuery = (): MediaQueryList | null =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(REDUCE_MOTION)
    : null;

function watchMotion(onChange: () => void): () => void {
  const query = motionQuery();
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const motionReduced = (): boolean => motionQuery()?.matches ?? false;

// read as the module loads, as app.tsx reads the name: a host registers
// before main.tsx imports the app (host/registry.ts)
const Backdrop = hostBackdrop();

export function HostBackdrop() {
  const dark = useIsDarkTheme();
  const reducedMotion = useSyncExternalStore(watchMotion, motionReduced, () => false);
  if (!Backdrop) return null;
  return (
    <div className="host-backdrop" aria-hidden="true">
      <Backdrop theme={dark ? "dark" : "light"} reducedMotion={reducedMotion} />
    </div>
  );
}
