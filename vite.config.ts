// `vite` is Vite 8 (see package.json), which bundles Rolldown — the Rust bundler
// — natively; the `npm:rolldown-vite` alias it retired is gone. Measured on this
// repo 2026-08-02 at ~0.95s for a production build with both custom plugins below
// still executing.
//
// MINIFIER: Vite 8 defaults to oxc's minifier and `build.minify` is left on that
// default deliberately, not by omission. Verified against the esbuild baseline:
// gzipped JS 4,941,746 → 4,866,813 bytes (−1.5%), gzipped CSS 87,672 → 86,981
// (−0.9%), one katex chunk, e2e green. esbuild is no longer installed at all (it
// is an optional peer of Vite), so pinning back to it would mean re-adding a
// dependency — and its advisory — for a strictly larger bundle.
import { readFileSync } from "node:fs";

// @vitejs/plugin-react 6 is the Babel-free React plugin for the Vite 8 line: it
// runs the same oxc/Rolldown-native transform the retired plugin-react-oxc did
// (its Babel peers are optional and not installed), so no deprecation notice.
// Dropping Babel also keeps the React Compiler out of the production transform
// (accepted; the memoization findings were hand-fixed in #36/#37). Oxlint's
// lint-only compiler analysis is separately ratcheted by check:react-compiler.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import {
  bundleBudgetViolations,
  buildWarningViolation,
  katexWoff2Only,
  LAZY_LOCALE_STUB_ID,
  LAZY_LOCALE_STUB_SOURCE,
  MAX_LAZY_CHUNK_KIB,
  shouldStubLazyLocale,
  shouldWithholdVoice,
  WITHHELD_VOICE_STUB_ID,
  WITHHELD_VOICE_STUB_SOURCE,
} from "./scripts/build-policy.ts";
import { devHelperServer } from "./scripts/dev-helper-server.ts";
import { STANDALONE_IDENTIFIER, bundleIdentifier } from "./src/lib/appIdentity.ts";
import { launchFeatures } from "./src/lib/featurePolicy.ts";
import { buildUpdateChannel } from "./src/lib/updateChannel.ts";

const host = process.env.TAURI_DEV_HOST;
// The web build (served from the site under a sub-path) sets ROTLI_WEB_BASE,
// e.g. "/app/". The desktop shell loads from the bundle root and never sets it.
const base = process.env.ROTLI_WEB_BASE ?? "/";
if (!base.startsWith("/") || !base.endsWith("/"))
  throw new Error('ROTLI_WEB_BASE must start and end with "/"');
// Which shell the bundle targets: "desktop" (Tauri) or "web" (browser, no
// native corpus). Like the channel, only the build chooses it.
const platform = process.env.ROTLI_PLATFORM ?? (base === "/" ? "desktop" : "web");
if (platform !== "desktop" && platform !== "web") throw new Error("Invalid ROTLI_PLATFORM");
// injected sync so the onboardingVersion gate has the build version at first paint
const appVersion = JSON.parse(readFileSync("package.json", "utf8")).version as string;
// The bundle ID, read the way src-tauri/build.rs reads it: a host build's
// ROTLI_APP_IDENTIFIER, else the `--config` overlay the Tauri CLI passes as
// TAURI_CONFIG, else tauri.conf.json (src/lib/appIdentity.ts). Rotli Web has
// no bundle, and its Docker build copies no src-tauri/, so it is the
// standalone identity without reading one.
const appIdentifier =
  platform === "web"
    ? STANDALONE_IDENTIFIER
    : bundleIdentifier(
        process.env.ROTLI_APP_IDENTIFIER,
        process.env.TAURI_CONFIG,
        readFileSync("src-tauri/tauri.conf.json", "utf8"),
      );
// The opt-in update channel a build carries (docs/operations/update-channels.md):
// `plugins.updateChannel` in the same Tauri config, overlay first. Rust reads it
// from its Tauri context. Rotli Web reads no update feed.
const updateChannel =
  platform === "web"
    ? null
    : buildUpdateChannel(process.env.TAURI_CONFIG, readFileSync("src-tauri/tauri.conf.json", "utf8"));

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  const channel = process.env.ROTLI_BUILD_CHANNEL ?? (command === "serve" ? "dev" : "stable");
  if (channel !== "dev" && channel !== "stable") throw new Error("Invalid ROTLI_BUILD_CHANNEL");
  const voiceInBuild = launchFeatures(channel === "dev", platform).voice;
  return {
    // a second dev server beside the first, built as another app, keeps its own
    // pre-bundle cache (playwright.config.ts)
    ...(process.env.ROTLI_VITE_CACHE_DIR ? { cacheDir: process.env.ROTLI_VITE_CACHE_DIR } : {}),
    base,
    plugins: [
      react(),
      // Rotli Web dev: the helper installers and a local helper "release" at
      // /helper/*, so the dialog's one-liner works against localhost too.
      ...(platform === "web" ? [devHelperServer(process.cwd())] : []),
      // ~6 MB of vendor per-locale lazy chunks (Univer hyphenation dictionaries,
      // Excalidraw UI translations) collapse into one empty stub — see
      // shouldStubLazyLocale in scripts/build-policy.ts (perf audit finding 17).
      {
        name: "rotli-prune-lazy-locales",
        // Vendor lazy-loader tables reach Rollup through resolveDynamicImport
        // (a core plugin resolves them there, so a plain resolveId never fires
        // for these specifiers); the static-import hook stays as a backstop.
        resolveDynamicImport(source: unknown, importer: string) {
          return typeof source === "string" && shouldStubLazyLocale(source, importer)
            ? LAZY_LOCALE_STUB_ID
            : null;
        },
        resolveId(source: string, importer: string | undefined) {
          return shouldStubLazyLocale(source, importer) ? LAZY_LOCALE_STUB_ID : null;
        },
        load(id: string) {
          return id === LAZY_LOCALE_STUB_ID ? LAZY_LOCALE_STUB_SOURCE : null;
        },
      },
      // A build without read-aloud leaves out Kokoro and its ONNX runtime —
      // see shouldWithholdVoice in scripts/build-policy.ts.
      {
        name: "rotli-withhold-voice",
        resolveDynamicImport(source: unknown) {
          return shouldWithholdVoice(source, voiceInBuild) ? WITHHELD_VOICE_STUB_ID : null;
        },
        resolveId(source: string) {
          return shouldWithholdVoice(source, voiceInBuild) ? WITHHELD_VOICE_STUB_ID : null;
        },
        load(id: string) {
          return id === WITHHELD_VOICE_STUB_ID ? WITHHELD_VOICE_STUB_SOURCE : null;
        },
      },
      // KaTeX math fonts ship as woff2 only — see katexWoff2Only.
      {
        name: "rotli-katex-woff2-only",
        enforce: "pre" as const,
        transform(code: string, id: string) {
          return katexWoff2Only(id, code);
        },
      },
    ],

    // Excalidraw reads `process.env.IS_PREACT` at runtime; Vite strips `process`,
    // so define the symbol (we use React, not Preact) to avoid a runtime
    // "ReferenceError: process is not defined" the moment <Excalidraw/> mounts.
    define: {
      "process.env.IS_PREACT": JSON.stringify("false"),
      __APP_VERSION__: JSON.stringify(appVersion),
      __ROTLI_BUILD_CHANNEL__: JSON.stringify(channel),
      __ROTLI_PLATFORM__: JSON.stringify(platform),
      __ROTLI_APP_IDENTIFIER__: JSON.stringify(appIdentifier),
      __ROTLI_UPDATE_CHANNEL__: JSON.stringify(updateChannel),
    },

    // katex reaches the graph twice — our blockRender import and
    // mermaid-to-excalidraw's own dependency — and without dedupe Rollup shipped
    // two identical 260 KB chunks that BOTH loaded at runtime (perf audit
    // 2026-07-30, #7). One resolved copy = one chunk.
    resolve: {
      dedupe: ["katex"],
    },

    build: {
      // Optional editors (Univer, Excalidraw, Mermaid, exceljs) are intentionally
      // lazy and much larger than the startup graph. Replace Vite's one-size-fits-
      // all warning with hard, tested startup/lazy budgets.
      chunkSizeWarningLimit: MAX_LAZY_CHUNK_KIB,
      rolldownOptions: {
        // onLog replaces the deprecated onwarn (Vite 8 / Rolldown); warnings are
        // still the budget's failure signal, other levels pass to the default
        onLog(level, warning, handler) {
          if (level === "warn") {
            const violation = buildWarningViolation(warning);
            if (violation) throw new Error(`bundle warning regression: ${violation}`);
          }
          handler(level, warning);
        },
        plugins: [
          {
            name: "rotli-bundle-budget",
            generateBundle(_options, bundle) {
              const violations = bundleBudgetViolations(bundle);
              if (violations.length) {
                this.error(
                  `bundle budget regression:\n${violations.map((line) => `  - ${line}`).join("\n")}`,
                );
              }
            },
          },
        ],
      },
    },

    // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
    //
    // 1. prevent Vite from obscuring rust errors
    clearScreen: false,
    // 2. tauri expects a fixed port, fail if that port is not available
    server: {
      port: 1420,
      strictPort: true,
      host: host || false,
      ...(host
        ? {
            hmr: {
              protocol: "ws",
              host,
              port: 1421,
            },
          }
        : {}),
      watch: {
        // 3. tell Vite to ignore watching `src-tauri`
        ignored: ["**/src-tauri/**"],
      },
    },
  };
});
