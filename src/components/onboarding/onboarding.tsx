// First-run setup (the owner, 2026-10-01, after testers' "too many steps
// before I can use the app"): four screens. You and your theme first, your
// vault second (vaultActivation.tsx), then who files your notes and the three
// shortcuts worth knowing. The window, music, quokka, and chat models wait in
// the app, where they're used: Settings, the sidebar player, and Chat.

import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useState } from "react";

import { DEFAULT_QUOKKA_ACCESSORY_HUE, DEFAULT_QUOKKA_CUSTOM_HUE } from "../../brand/quokka";
import { offeredThemeFamilies, singleThemeFamily } from "../../host/look";
import {
  hostSetupStep,
  plainFirstRun,
  productName,
  setupStepWords,
  setupThemeChoice,
} from "../../host/registry";
import { themeFamilyName } from "../../host/themeNames";
import { resolveChord, useBindingsStore } from "../../keys/bindings";
import { chordFromEvent, formatChord, toAccelerator } from "../../keys/chords";
import { allActions, conflictFor, getAction, rebind, setDispatchSuspended } from "../../keys/registry";
import { DEFAULT_AMBIENT } from "../../lib/ambient";
import { SYSTEM_SHORTCUTS } from "../../lib/appIdentity";
import { setDockVisible, setGlobalShortcut } from "../../lib/tauri";
import { useAmbient } from "../../state/ambient";
import { defaultAppearance } from "../../state/appearanceDefaults";
import { useQuokkaShown } from "../../state/buddy";
import { firstRunWindow, isFirstRun } from "../../state/onboarding";
import { flushSettingsNow } from "../../state/persist";
import { startSetupDetection } from "../../state/setupDetection";
import { shownSetupOrder, stepAfter } from "../../state/setupSequence";
import { THEME_FAMILY_PRESENTATIONS, type ThemeFamily, type ThemeSetting, useUiStore } from "../../state/ui";
import { Character } from "../character";
import { AccentRow } from "../settingsSurface";
import { StepBlocks, stepBlocks, useStepReady } from "./hostSetup";
import { LibrarianScreen } from "./librarianStep";
import { OnboardingIntro, OnboardingScenery, introWanted } from "./onboardingScenery";
import { setupChoiceIndex, SetupBack, SetupChoiceGroup, SetupPrimary, useSetupHandle } from "./setupControls";
import { SetupScrollCue, useStageScrollCue } from "./setupScrollCue";

/** The screens this component draws; the vault screen is vaultActivation.tsx. */
export type SetupScreen = "you" | "librarian" | "shortcuts";

const HOTKEYS = [
  {
    id: "app.toggleWindow",
    get label() {
      return `Open ${productName()}`;
    },
    hint: "Summon or tuck away the main window.",
  },
  { id: "capture.summon", label: "Quick capture", hint: "Catch a thought without changing apps." },
  { id: "quick.summon", label: "Quick note", hint: "Open a small floating note." },
] as const;

const TITLES: Record<SetupScreen, string> = {
  you: "You",
  librarian: "Librarian",
  shortcuts: "Shortcuts",
};

const COMPANION: Record<SetupScreen, { pose: "waving" | "knowledge" | "listening"; line: string }> = {
  you: { pose: "waving", line: "Everything here can change later in Settings." },
  librarian: { pose: "knowledge", line: "I’ll keep the shelves tidy." },
  shortcuts: { pose: "listening", line: "Click any shortcut to make it yours." },
};

function ThemeModeChoice({
  value,
  onChange,
}: {
  value: ThemeSetting;
  onChange: (mode: ThemeSetting) => void;
}) {
  const options: readonly { value: ThemeSetting; label: string }[] = [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
    { value: "system", label: "System" },
  ];
  return (
    <div
      className="setup-mode-choice"
      role="radiogroup"
      aria-label="Appearance mode"
      onKeyDown={(event) => {
        if (!event.key.startsWith("Arrow") && event.key !== "Home" && event.key !== "End") return;
        const active = options.findIndex((option) => option.value === value);
        const next = setupChoiceIndex(event.key, active, options.length, true);
        if (next === null) return;
        event.preventDefault();
        const option = options[next];
        if (option) onChange(option.value);
      }}
    >
      {options.map((option) => (
        <button
          type="button"
          role="radio"
          aria-checked={value === option.value}
          tabIndex={value === option.value ? 0 : -1}
          className={value === option.value ? "selected" : ""}
          key={option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One shortcut, plainly changeable: its keys and a Change label on the same
 * button; recording says how to finish or cancel; a changed one can go back. */
function ChordRow({ id, label, hint }: (typeof HOTKEYS)[number]) {
  const overrides = useBindingsStore((state) => state.overrides);
  const action = getAction(id);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDispatchSuspended(recording);
    return () => setDispatchSuspended(false);
  }, [recording]);

  if (!action) return null;
  const chord = resolveChord(overrides, id, action.defaultChord);
  const changed = chord !== (action.defaultChord ?? null);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      setRecording(false);
      return;
    }
    const next = chordFromEvent(event.nativeEvent);
    if (!next) return;
    const key = next.split("+").pop() ?? "";
    if (!(event.ctrlKey || event.altKey || event.metaKey) && !/^F\d{1,2}$/.test(key)) return;
    const conflict = conflictFor(id, next);
    if (conflict) {
      setMessage(`Already used by “${conflict.title}”.`);
      setRecording(false);
      return;
    }
    setMessage(null);
    setRecording(false);
    void rebind(id, next).catch(() => setMessage("macOS kept the previous shortcut."));
  };

  return (
    <div className="setup-shortcut-row">
      <span className="setup-shortcut-copy">
        <strong>{label}</strong>
        <span>{hint}</span>
        {message && <em>{message}</em>}
      </span>
      <span className="setup-shortcut-actions">
        {changed && !recording && (
          <button
            type="button"
            className="setup-shortcut-reset"
            onClick={() => {
              setMessage(null);
              void rebind(id, action.defaultChord ?? null).catch(() =>
                setMessage("macOS kept the previous shortcut."),
              );
            }}
          >
            Use default
          </button>
        )}
        <button
          type="button"
          className={recording ? "hkchord setup-chord recording" : "hkchord setup-chord"}
          aria-label={recording ? `Press the new ${label} shortcut` : `Change ${label} shortcut`}
          onClick={(event) => {
            event.currentTarget.focus();
            setMessage(null);
            setRecording(true);
          }}
          onKeyDown={recording ? onKeyDown : undefined}
          onBlur={() => setRecording(false)}
        >
          {recording ? (
            "Press new keys… Esc cancels"
          ) : (
            <>
              {chord ? <kbd>{formatChord(chord)}</kbd> : "Not set"}
              <span className="setup-chord-change" aria-hidden="true">
                Change
              </span>
            </>
          )}
        </button>
      </span>
    </div>
  );
}

function YouScreen({
  advance,
  title,
  lede,
  before,
  after,
}: {
  advance: () => void;
  title?: string | undefined;
  lede?: string | undefined;
  before: ReactNode;
  after: ReactNode;
}) {
  const theme = useUiStore((state) => state.theme);
  const family = useUiStore((state) => state.themeFamily);
  const quokka = useQuokkaShown();
  const userName = useUiStore((state) => state.userName);
  const setUserName = useUiStore((state) => state.setUserName);
  return (
    <>
      <h1 id="setup-title">{title ?? `Make ${productName()} yours.`}</h1>
      <p className="setup-lede">
        {lede ??
          (plainFirstRun()
            ? "Your name and a theme now; your notes folder next. Music and the rest wait in Settings, where you can change any of this later."
            : quokka
              ? "Your name and a theme now; your notes folder next. Your quokka, music, and the rest wait in Settings."
              : "Your name and a theme now; your notes folder next. Music and the rest wait in Settings.")}
      </p>
      {before}
      <label className="setup-name-field">
        <span>
          {`What should ${productName()} call you? `}
          <em>Optional</em>
        </span>
        <input
          type="text"
          value={userName}
          maxLength={80}
          autoComplete="name"
          placeholder="Your first name"
          onChange={(event) => setUserName(event.currentTarget.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              advance();
            }
          }}
        />
        <small>Used for greetings only.</small>
      </label>
      {setupThemeChoice() && (
        <>
          {/* a host offering one family has no family or accent to pick */}
          {!singleThemeFamily() && (
            <SetupChoiceGroup
              label="Theme"
              value={family}
              onChange={(next: ThemeFamily) => useUiStore.getState().setThemeFamily(next)}
              options={THEME_FAMILY_PRESENTATIONS.filter(({ family: optionFamily }) =>
                offeredThemeFamilies().includes(optionFamily),
              ).map(({ family: optionFamily, lightLabel, darkLabel }) => ({
                value: optionFamily,
                title: themeFamilyName(optionFamily),
                // the site's lit orbs, Light and Dark (the owner, 2026-09-30)
                detail: (
                  <span className="setup-theme-pair" aria-hidden="true">
                    <span className="setup-orb" data-orb={`${optionFamily}-light`} title={lightLabel} />
                    <span className="setup-orb" data-orb={`${optionFamily}-dark`} title={darkLabel} />
                  </span>
                ),
              }))}
            />
          )}
          <div className="setup-mode-row">
            <span>Mode</span>
            <ThemeModeChoice value={theme} onChange={(next) => useUiStore.getState().setTheme(next)} />
            <small>{theme === "system" ? "Follows macOS" : `System is off · ${theme}`}</small>
          </div>
          {!singleThemeFamily() && (
            <div className="setup-accent">
              <span>Accent</span>
              <AccentRow />
            </div>
          )}
        </>
      )}
      {after}
    </>
  );
}

function ShortcutsScreen({ before, after }: { before: ReactNode; after: ReactNode }) {
  return (
    <>
      <h1 id="setup-title">Three shortcuts, yours to change.</h1>
      <p className="setup-lede">
        {SYSTEM_SHORTCUTS &&
          "They work from any app. Keep these, or click one and press the keys you’d rather use. You can change them anytime in Settings → Keybindings."}
      </p>
      {before}
      <div className="setup-shortcuts">
        {HOTKEYS.map((hotkey) => (
          <ChordRow key={hotkey.id} {...hotkey} />
        ))}
      </div>
      {after}
    </>
  );
}

/** Skip setup on a first run: Rotli's defaults and the new-install window. */
function skipToDefaults(): void {
  const ui = useUiStore.getState();
  useBindingsStore.setState({ overrides: {} });
  for (const action of allActions()) {
    if (!action.global) continue;
    void setGlobalShortcut(action.id, action.defaultChord ? toAccelerator(action.defaultChord) : null);
  }
  useUiStore.setState({
    ...defaultAppearance(),
    quokkaStyle: "cocoa",
    quokkaCustomHue: DEFAULT_QUOKKA_CUSTOM_HUE,
    quokkaAccessory: "none",
    quokkaAccessoryHue: DEFAULT_QUOKKA_ACCESSORY_HUE,
    quokkaLineColor: "auto",
    ...firstRunWindow(ui.onboarded, ui.onboardingVersion),
  });
  useAmbient.setState({ prefs: { ...DEFAULT_AMBIENT } });
}

export function Onboarding({
  step,
  order = shownSetupOrder(),
  onDone,
  onBack,
  onSkip,
  resumed = false,
}: {
  /** One of Rotli's screens here, or a host's own step (host/registry.ts). */
  step: SetupScreen | (string & {});
  /** Setup's steps in order (state/setupSequence.ts); Rotli's or the host's. */
  order?: readonly string[];
  onDone: () => void;
  onBack?: () => void;
  /** Skip setup from here; only the vault is required (setupFlow.tsx). */
  onSkip?: () => void;
  /** Back from a later screen: keep what was chosen, no intro, no reset. */
  resumed?: boolean;
}) {
  const plain = plainFirstRun();
  // the first step opens setup: Rotli's You, or a host's own step before it
  const first = step === order[0];
  const hostStep = hostSetupStep(step);
  const screen = hostStep ? null : (step as SetupScreen);
  const words = screen ? setupStepWords(screen) : {};
  const blocks = useMemo(() => (screen ? stepBlocks(screen) : { before: [], after: [] }), [screen]);
  const ready = useStepReady(
    useMemo(() => [...blocks.before, ...blocks.after, ...(hostStep ? [hostStep] : [])], [blocks, hostStep]),
  );
  // a fresh first run opens on the island (onboardingScenery.tsx); a plain one doesn't
  const [intro, setIntro] = useState(() => !plain && introWanted(first && !resumed));
  // a short window: the step scrolls, and says so
  const [stageRef, showScrollCue, stageScrolls] = useStageScrollCue();
  const advance = () => {
    if (ready) onDone();
  };
  const next = stepAfter(step, order);

  useSetupHandle(advance, onBack);
  // A new install is in the Dock from the first frame (persist.ts) and stays
  // there through setup (testers lost a menu-bar-only app mid-setup); saved at
  // once, so a quit here relaunches in the Dock too. The appearance isn't
  // reset here: a fresh install and Reset & re-onboard already start in Rotli
  // Light with the plain quokka, and a relaunch mid-setup keeps what was picked.
  useEffect(() => {
    if (!first || resumed) return;
    const ui = useUiStore.getState();
    const firstWindow = firstRunWindow(ui.onboarded, ui.onboardingVersion);
    useUiStore.setState(firstWindow);
    if (firstWindow.showInDock) {
      void setDockVisible(true).catch(() => {});
      void flushSettingsNow().catch(() => {});
    }
    // the Librarian screen is two screens away: probe local models and
    // signed-in clients now so it opens already knowing what this Mac has
    startSetupDetection();
  }, [first, resumed]);

  const companion = screen ? COMPANION[screen] : null;
  const before = <StepBlocks blocks={blocks.before} />;
  const after = <StepBlocks blocks={blocks.after} />;
  return (
    <div className="onb" data-intro={intro ? "" : undefined} data-look={plain ? "plain" : undefined}>
      <div className="onb-drag" data-tauri-drag-region />
      {/* Rotli's own theme is the island; another pick previews its scenery live */}
      {!plain && <OnboardingScenery />}
      <section className="setup-shell" aria-labelledby="setup-title">
        <div className="setup-progress">
          <span>
            {order.indexOf(step) + 1} of {order.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>{words.label ?? hostStep?.label ?? (screen ? TITLES[screen] : step)}</span>
        </div>

        <div
          className={["setup-stage", stageScrolls && "is-scrolling", showScrollCue && "has-more"]
            .filter(Boolean)
            .join(" ")}
          data-step={step}
          key={step}
          ref={stageRef}
        >
          {!plain && companion && (
            <aside className={`setup-companion setup-companion--${step}`} aria-hidden="true">
              <Character name={companion.pose} size={152} />
              <p>{companion.line}</p>
            </aside>
          )}

          <div className="setup-content">
            {step === "you" && (
              <YouScreen
                advance={advance}
                title={words.title}
                lede={words.lede}
                before={before}
                after={after}
              />
            )}
            {step === "librarian" && <LibrarianScreen before={before} after={after} />}
            {step === "shortcuts" && <ShortcutsScreen before={before} after={after} />}
            {hostStep && (
              <>
                <h1 id="setup-title">{hostStep.title}</h1>
                {hostStep.lede && <p className="setup-lede">{hostStep.lede}</p>}
                <hostStep.Body />
              </>
            )}
          </div>
        </div>

        {showScrollCue && <SetupScrollCue />}

        <footer className="setup-footer">
          {onSkip ? (
            <button
              type="button"
              className="setup-skip"
              onClick={() => {
                // a first run's first screen falls back to the defaults; later
                // screens keep what was picked and their own defaults. Someone
                // returning keeps everything they had (1.8.0 re-onboarding). A
                // host's step first keeps what it chose: a fresh install is at
                // the defaults already, but for what that step set
                const ui = useUiStore.getState();
                if (first && step === "you" && isFirstRun(ui.onboarded, ui.onboardingVersion))
                  skipToDefaults();
                onSkip();
              }}
            >
              {first ? "Skip setup" : "Skip the rest"}
            </button>
          ) : (
            <span />
          )}
          <div className="setup-actions">
            {onBack && <SetupBack onClick={onBack} />}
            <SetupPrimary disabled={!ready} onClick={advance}>
              {words.primary ??
                hostStep?.primary ??
                (next === null
                  ? "Finish setup"
                  : step === "you" && next === "vault"
                    ? "Choose where notes live"
                    : "Continue")}
            </SetupPrimary>
          </div>
        </footer>
      </section>
      {intro && <OnboardingIntro onDone={() => setIntro(false)} />}
    </div>
  );
}
