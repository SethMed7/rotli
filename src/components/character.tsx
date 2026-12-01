// The rotli quokka character set — full-body illustrations that appear ONLY in
// three places: Chat (the chat buddy), Settings, and first-run setup (never the
// editor, empty states, or notifications — the brand placement law).
// Full-body poses can keep their original currentColor line art or use one of
// the filled treatments derived from that exact geometry. The compact mark is
// intentionally always the original line drawing.
//
// The full-size poses live in characterArt.ts behind a dynamic import (perf
// audit 2026-07-30, #6: ~450 KB of inlined markup was 29% of the entry chunk).
// They stay ?raw inline SVG — tinting survives; only the LOADING moved. The
// wrapper span reserves its box, so the one async tick never shifts layout.
// The detailed logo mark stays eager: it's ~6 KB and sits in the titlebar at
// first paint.

import { createElement, type CSSProperties, useEffect, useState } from "react";

import logoMark from "../assets/characters/_logo.svg?raw";
import {
  quokkaAccessoryColor,
  quokkaAccessoryPlacement,
  quokkaCustomColor,
  quokkaFill,
  resolveQuokkaLook,
  type QuokkaAccessory,
  type QuokkaAccessoryPlacement,
  type QuokkaStyle,
} from "../brand/quokka";
import { BUILT_IN_BUDDY, hostBuddies, NO_BUDDY, productMark } from "../host/registry";
import { useActiveBuddy } from "../state/buddy";
import { useDataTheme } from "../state/theme";
import { useUiStore } from "../state/ui";
import type {
  AccessoryCharacterArt,
  AccessoryCharacterArtSet,
  AccessoryCharacterName,
  CanonicalCharacterName,
  CharacterName,
  ConceptCharacterName,
  LayeredCharacterArt,
  LayeredCharacterName,
} from "./characterArt";

export type { CharacterName } from "./characterArt";

interface CharacterArtBundle {
  line: Record<CanonicalCharacterName, string>;
  masks: Record<CanonicalCharacterName, string>;
  layered: Record<LayeredCharacterName, LayeredCharacterArt>;
  accessories: Record<AccessoryCharacterName, AccessoryCharacterArtSet>;
}

let artCache: CharacterArtBundle | null = null;
let artPromise: Promise<CharacterArtBundle> | null = null;

function loadArt(): Promise<CharacterArtBundle> {
  artPromise ??= import("./characterArt").then((m) => {
    artCache = { line: m.SVGS, masks: m.MASKS, layered: m.LAYERED_ART, accessories: m.ACCESSORY_ART };
    return artCache;
  });
  return artPromise;
}

interface CharacterProps {
  name: CharacterName;
  size?: number;
  className?: string;
  /** Small ambient placements use crisp semantic line art rather than fading
   * a personalized body/accessory composite until its details turn muddy. */
  appearance?: "personalized" | "quiet-line";
  treatment?: QuokkaStyle;
  /** Explicit accessory for previews. */
  accessory?: QuokkaAccessory;
  /** Use the user's chosen accessory on this eligible product placement. */
  accessorized?: boolean;
}

function maskStyle(source: string): CSSProperties {
  return {
    maskImage: `url("${source}")`,
    WebkitMaskImage: `url("${source}")`,
  };
}

function accessoryMaskStyle(source: string, placement: QuokkaAccessoryPlacement, inset = 1): CSSProperties {
  return {
    ...maskStyle(source),
    transformOrigin: `${(placement.originX / 512) * 100}% ${(placement.originY / 512) * 100}%`,
    transform: `translate(${(placement.translateX / 512) * 100}%, ${(placement.translateY / 512) * 100}%) rotate(${placement.rotate}deg) scale(${placement.scaleX * inset}, ${placement.scaleY * inset})`,
    ...accessoryClipStyle(placement),
  };
}

function accessoryClipStyle(placement: QuokkaAccessoryPlacement): CSSProperties {
  const pct = (value: number) => `${((value / 512) * 100).toFixed(2)}%`;
  const { clipXMin, clipXMax, clipBand } = placement;
  if (clipXMax !== undefined && clipBand) {
    // Keep everything left of the cut plus a thin band beyond it — the
    // bridge bar continuing over the nose without the far lens's rim.
    const points = [
      "0% 0%",
      `${pct(clipXMax)} 0%`,
      `${pct(clipXMax)} ${pct(clipBand.yMin)}`,
      `${pct(clipBand.toX)} ${pct(clipBand.yMin)}`,
      `${pct(clipBand.toX)} ${pct(clipBand.yMax)}`,
      `${pct(clipXMax)} ${pct(clipBand.yMax)}`,
      `${pct(clipXMax)} 100%`,
      "0% 100%",
    ];
    return { clipPath: `polygon(${points.join(", ")})` };
  }
  if (clipXMin !== undefined || clipXMax !== undefined) {
    return {
      clipPath: `inset(0 ${clipXMax !== undefined ? pct(512 - clipXMax) : "0%"} 0 ${clipXMin !== undefined ? pct(clipXMin) : "0%"})`,
    };
  }
  return {};
}

/** The raster color layer sits a hair proud of its ink outlines; tucking it
 * slightly beneath the ink keeps a contrasting accessory hue from haloing
 * around frames and hinges. */
const ACCESSORY_COLOR_INSET = 0.965;

const BUCKET_HAT_OCCLUSION_EDGE = {
  front: [
    [116, 58],
    [155, 92],
    [156, 105],
    [200, 124],
    [256, 130],
    [312, 124],
    [356, 105],
    [357, 92],
    [396, 58],
  ],
  "three-quarter": [
    [132, 92],
    [162, 107],
    [207, 128],
    [258, 132],
    [316, 128],
    [364, 112],
    [366, 100],
  ],
  side: [
    [152, 93],
    [186, 94],
    [194, 111],
    [241, 130],
    [292, 132],
    [345, 128],
    [383, 111],
    [381, 99],
  ],
} as const;

function bucketHatAngle(pose: CharacterName): keyof typeof BUCKET_HAT_OCCLUSION_EDGE {
  if (pose === "walking") return "side";
  if (pose === "thoughtful" || pose === "listening") return "three-quarter";
  return "front";
}

function placedAccessoryPoint(
  [x, y]: readonly [number, number],
  placement: QuokkaAccessoryPlacement,
): readonly [number, number] {
  const radians = (placement.rotate * Math.PI) / 180;
  const scaledX = (x - placement.originX) * placement.scaleX;
  const scaledY = (y - placement.originY) * placement.scaleY;
  return [
    placement.originX + placement.translateX + scaledX * Math.cos(radians) - scaledY * Math.sin(radians),
    placement.originY + placement.translateY + scaledX * Math.sin(radians) + scaledY * Math.cos(radians),
  ];
}

function clipPoint([x, y]: readonly [number, number]): string {
  return `${((x / 512) * 100).toFixed(2)}% ${((y / 512) * 100).toFixed(2)}%`;
}

/** A worn hat fully covers the ears and crown. Clip every body treatment along
 * the selected brim's curved lower edge so neither fill, ink, nor preserved
 * raster detail can poke back through the accessory. */
function bucketHatBodyClip(placement: QuokkaAccessoryPlacement, pose: CharacterName): string {
  const edge = BUCKET_HAT_OCCLUSION_EDGE[bucketHatAngle(pose)].map((point) =>
    placedAccessoryPoint(point, placement),
  );
  const first = edge[0]!;
  const last = edge[edge.length - 1]!;
  const boundary = edge.map(clipPoint).join(", ");
  return `polygon(0 0, ${((first[0] / 512) * 100).toFixed(2)}% 0, ${boundary}, ${((last[0] / 512) * 100).toFixed(2)}% 0, 100% 0, 100% 100%, 0 100%)`;
}

function poseAccessoryArt(set: AccessoryCharacterArtSet, pose: CharacterName): AccessoryCharacterArt | null {
  if (set.poses && pose in set.poses) return set.poses[pose] ?? null;
  return set;
}

/** The buddy, in the pose the caller picks. The quokka (Rotli's own) wears
 * the person's chosen look (Settings → Appearance) unless given a treatment,
 * and a theme lock (brand/quokka.ts quokkaThemeLock) overrides both. A host's
 * buddy draws itself from the same props; with no buddy, nothing draws
 * (docs/architecture/host-seams.md, "The look"). */
export function Character(props: CharacterProps) {
  const id = useActiveBuddy();
  if (id === NO_BUDDY) return null;
  if (id === BUILT_IN_BUDDY) return <QuokkaCharacter {...props} />;
  const buddy = hostBuddies().find((entry) => entry.id === id);
  return buddy ? createElement(buddy.Character, props) : null;
}

function QuokkaCharacter({
  name,
  size = 120,
  className,
  appearance = "personalized",
  treatment,
  accessory,
  accessorized = true,
}: CharacterProps) {
  const preferredTreatment = useUiStore((s) => s.quokkaStyle);
  const customHue = useUiStore((s) => s.quokkaCustomHue);
  const lineColor = useUiStore((s) => s.quokkaLineColor);
  const preferredAccessory = useUiStore((s) => s.quokkaAccessory);
  const accessoryHue = useUiStore((s) => s.quokkaAccessoryHue);
  const quietLine = appearance === "quiet-line";
  const look = resolveQuokkaLook(useDataTheme(), {
    style: quietLine ? "line" : (treatment ?? preferredTreatment),
    accessory: quietLine ? "none" : (accessory ?? (accessorized ? preferredAccessory : "none")),
    line: lineColor,
  });
  // a theme lock names its own ink, so it also outranks the quiet muted line
  const quiet = quietLine && !look.locked;
  const resolvedTreatment = look.style;
  const resolvedAccessory = look.accessory;
  const resolvedName = name;
  const fill = quokkaFill(resolvedTreatment);
  const [art, setArt] = useState(artCache);
  useEffect(() => {
    if (art) return;
    let live = true;
    void loadArt().then((a) => {
      if (live) setArt(a);
    });
    return () => {
      live = false;
    };
  }, [art]);

  const canonicalName = resolvedName as CanonicalCharacterName;
  const canonicalLine = art?.line[canonicalName];
  const layeredName: LayeredCharacterName | null = canonicalLine
    ? null
    : (resolvedName as ConceptCharacterName);
  const layered = layeredName ? art?.layered[layeredName] : null;
  const accessoryArtSet =
    resolvedAccessory === "none" ? null : art?.accessories[resolvedAccessory as AccessoryCharacterName];
  const accessoryArt: AccessoryCharacterArt | null = accessoryArtSet
    ? poseAccessoryArt(accessoryArtSet, resolvedName)
    : null;
  const accessoryPlacement = quokkaAccessoryPlacement(resolvedName, resolvedAccessory);
  const bodyHatClip =
    resolvedAccessory === "bucket-hat"
      ? { clipPath: bucketHatBodyClip(accessoryPlacement, resolvedName) }
      : undefined;
  const style = {
    width: size,
    height: size,
    "--quokka-custom-color": quokkaCustomColor(customHue),
    "--quokka-accessory-color": quokkaAccessoryColor(accessoryHue),
    // "auto" follows the environment only where there is no body fill to
    // guarantee contrast (the Line treatment); filled treatments keep their
    // designed dark ink on every theme.
    ...(quiet
      ? {}
      : {
          "--quokka-ink":
            look.line === "auto" && fill ? "var(--quokka-line-black)" : `var(--quokka-line-${look.line})`,
        }),
    ...(fill ? { "--quokka-fill": fill } : {}),
    // Line art draws from `currentColor`, and placements (`.quokka`,
    // `.chat-buddy`) set a theme color so the Line treatment
    // on Auto tints with the theme. Inline wins over every placement rule, so
    // (a) a filled quokka keeps its designed ink on dark themes instead of
    // drawing light body lines under dark accessory ink (rest state,
    // 2026-09-01), and (b) an explicit Black/White line choice is honored in
    // every placement, canonical or layered — not only in the Settings preview.
    // A theme lock always names its ink, so it wins the same way.
    ...((fill || look.line !== "auto") && !quiet ? { color: "var(--quokka-ink)" } : {}),
  } as CSSProperties;
  const accessoryColorLayer = accessoryArt && fill && (
    <span
      className="quokka-layer quokka-accessory-layer"
      style={accessoryMaskStyle(
        accessoryArt.color,
        accessoryPlacement,
        accessoryArtSet?.colorOverInk ? 1 : ACCESSORY_COLOR_INSET,
      )}
    />
  );
  const accessoryLayers = accessoryArt ? (
    <>
      {!accessoryArtSet?.colorOverInk && accessoryColorLayer}
      <span
        className="quokka-layer quokka-ink-layer"
        style={accessoryMaskStyle(accessoryArt.ink, accessoryPlacement)}
      />
      {accessoryArtSet?.colorOverInk && accessoryColorLayer}
    </>
  ) : null;

  return (
    <span
      className={["quokka", quiet ? "quokka-quiet-line" : "", className ?? ""].filter(Boolean).join(" ")}
      style={style}
      data-pose={resolvedName}
      aria-hidden="true"
    >
      {layered && fill && (
        <span
          className="quokka-layer quokka-body-layer"
          style={{ ...maskStyle(layered.body), ...bodyHatClip }}
        />
      )}
      {canonicalLine && fill && (
        <span
          className="quokka-layer quokka-body-layer"
          style={{ ...maskStyle(art.masks[canonicalName]), ...bodyHatClip }}
        />
      )}
      {accessoryPlacement.depth === "under-ink" && accessoryLayers}
      {layered ? (
        <>
          <span
            className="quokka-layer quokka-ink-layer"
            style={{ ...maskStyle(layered.line), ...bodyHatClip }}
          />
          <img
            className="quokka-detail-layer"
            src={layered.detail}
            style={bodyHatClip}
            alt=""
            draggable={false}
          />
        </>
      ) : (
        canonicalLine && (
          <span
            className="quokka-line"
            style={bodyHatClip}
            dangerouslySetInnerHTML={{ __html: canonicalLine }}
          />
        )
      )}
      {accessoryPlacement.depth === "over-ink" && accessoryLayers}
    </span>
  );
}

/** The compact rotli mark — the upper-body quokka used as the in-app logo
 * (titlebar identity, about). Same currentColor line so it tints with the theme. */
export function QuokkaMark({ size = 18, className }: { size?: number; className?: string }) {
  const quokka = useActiveBuddy() === BUILT_IN_BUDDY;
  if (!quokka) {
    // with another buddy or none, a host's own mark stands here, or nothing
    const Mark = productMark();
    return Mark ? (
      <span
        className={className ? `host-product-mark ${className}` : "host-product-mark"}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        {createElement(Mark, { size })}
      </span>
    ) : null;
  }
  return (
    <span
      className={className ? `quokka-mark ${className}` : "quokka-mark"}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: logoMark }}
    />
  );
}
