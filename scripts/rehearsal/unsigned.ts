// The unsigned rehearsal: two throwaway bundles, a throwaway signing key and
// two feeds on 127.0.0.1, all inside one folder under the system's temp
// directory. The harness stands in for the updater (read a feed, compare
// versions, download, verify, unpack over the installed copy), then puts the
// older app back the way a person would. No app is ever launched.

import { mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import { buildUpdateChannel, chosenFeed, parseUpdateChannelConsent } from "../../src/lib/updateChannel";
import { compareSnapshots, snapshot, type Snapshot, writeFixtureSupport, writeFixtureVault } from "./fixture";
import { SignatureRejected, verifyUpdaterSignature } from "./minisign";
import {
  accountHomes,
  assertRehearsalIdentity,
  assertSelfContained,
  type Bundle,
  copyTree,
  createThrowawayRoot,
  readBundle,
  RehearsalRefused,
  runTool,
  type ThrowawayRoot,
} from "./safety";

const REPOSITORY = resolve(import.meta.dir, "..", "..");
const PLATFORM = "darwin-aarch64";

export interface UnsignedPaths {
  root: string;
  vault: string;
  support: string;
  installed: string;
}

export interface UnsignedOptions {
  from: string;
  to: string;
  /** Where the throwaway root is made; the system's temp directory otherwise. */
  tempBase?: string;
  /** More homes to protect. The account's own are always protected. */
  extraHomes?: string[];
  /** Seams the tests use to damage a run and watch it fail. */
  hooks?: {
    download?: (bytes: Uint8Array) => Uint8Array;
    afterUpdate?: (paths: UnsignedPaths) => void;
    afterDowngrade?: (paths: UnsignedPaths) => void;
  };
}

export interface RehearsalResult {
  passed: boolean;
  root: string;
  reportPath: string;
  report: string;
}

interface Check {
  ok: boolean;
  name: string;
  detail: string;
}

class StepFailed extends Error {}

/** The local server's files, by URL path. Nothing else is served. */
function serveFeeds(files: Map<string, string>) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const file = files.get(new URL(request.url).pathname);
      return file ? new Response(readFileSync(file)) : new Response("not found", { status: 404 });
    },
  });
}

/** Read from the rehearsal's own server and nowhere else. */
export async function fetchLocal(url: string, origin: string): Promise<Response> {
  if (new URL(url).origin !== origin)
    throw new RehearsalRefused(`${url} is not on the rehearsal's own server.`);
  const response = await fetch(url, { redirect: "error" });
  if (!response.ok) throw new StepFailed(`${url} answered ${response.status}`);
  return response;
}

interface Offer {
  version: string;
  url: string;
  signature: string;
  newer: boolean;
}

async function readFeed(url: string, origin: string, installed: string): Promise<Offer> {
  const manifest = (await (await fetchLocal(url, origin)).json()) as {
    version: string;
    platforms: Record<string, { url: string; signature: string } | undefined>;
  };
  const platform = manifest.platforms[PLATFORM];
  if (!platform) throw new StepFailed(`${url} has no ${PLATFORM} build`);
  return { ...platform, version: manifest.version, newer: Bun.semver.order(manifest.version, installed) > 0 };
}

/** Tar a bundle as the release does, sign it, and write its latest.json. */
function publish(root: ThrowawayRoot, feed: string, bundle: Bundle, origin: string): Map<string, string> {
  const folder = root.at("feeds", feed);
  mkdirSync(folder, { recursive: true });
  const archive = join(folder, "app.tar.gz");
  runTool(root, "tar", ["-czf", archive, "-C", dirname(bundle.path), basename(bundle.path)]);
  runTool(root, "tauri-signer", ["sign", "-f", root.at("keys", "updater.key"), "-p", "", archive]);
  const manifest = join(folder, "latest.json");
  writeFileSync(
    manifest,
    runTool(root, "latest-json", [
      "--version",
      bundle.version,
      "--sig",
      `${archive}.sig`,
      "--url",
      `${origin}/${feed}/app.tar.gz`,
      "--notes",
      "Synthetic rehearsal build",
    ]),
  );
  return new Map([
    [`/${feed}/latest.json`, manifest],
    [`/${feed}/app.tar.gz`, archive],
  ]);
}

function must(checks: Check[], ok: boolean, name: string, detail: string): void {
  checks.push({ ok, name, detail });
  if (!ok) throw new StepFailed(name);
}

function signatureVerdict(data: Uint8Array, signature: string, publicKey: string) {
  try {
    return {
      ok: true,
      detail: `${data.length} bytes; ${verifyUpdaterSignature(data, signature, publicKey)}`,
    };
  } catch (error) {
    if (!(error instanceof SignatureRejected)) throw error;
    return { ok: false, detail: error.message };
  }
}

function sameBundle(checks: Check[], installed: string, source: Bundle, name: string): void {
  const differences = compareSnapshots(snapshot(source.path), snapshot(installed));
  checks.push({
    ok: differences.length === 0,
    name,
    detail: differences.length === 0 ? `every entry matches ${source.version}` : differences.join("; "),
  });
}

function report(
  checks: Check[],
  from: Bundle,
  to: Bundle,
  root: string,
  files: number,
  passed: boolean,
): string {
  const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");
  return `# Update and downgrade rehearsal (unsigned)

**${passed ? "REHEARSAL PASS" : "REHEARSAL FAIL"}**

- From: ${basename(from.path)} ${from.version}
- To: ${basename(to.path)} ${to.version}
- Bundle ID: ${from.identifier}
- Throwaway folder: ${root}
- Data watched: ${files} synthetic files in the vault and the support folder

| Result | Check | Detail |
|---|---|---|
${checks.map((c) => `| ${c.ok ? "pass" : "FAIL"} | ${cell(c.name)} | ${cell(c.detail)} |`).join("\n")}

## What this run does not show

- **No app was launched.** The data checks show that replacing the app's folder
  leaves the vault and support files alone. They do not show that either
  version keeps unknown keys or leaves notes alone when it opens them.
- **The harness stood in for the updater.** The updater plugin did not run. The
  feeds were plain HTTP on 127.0.0.1, which the app's channel reader refuses.
  The feed choice used the webview's rule (\`chosenFeed\`), not Rust's.
- No code signing, notarization, Gatekeeper, relaunch, Keychain, login item or
  \`rotli://\` link was exercised. The signed run covers what it can of these.
`;
}

export async function runUnsigned(options: UnsignedOptions): Promise<RehearsalResult> {
  const homes = [...accountHomes(), ...(options.extraHomes ?? [])];
  const overlayText = readFileSync(join(REPOSITORY, "scripts/rehearsal/tauri.rehearsal.conf.json"), "utf8");
  const overlay = JSON.parse(overlayText) as { identifier: string };
  const channel = buildUpdateChannel(
    overlayText,
    readFileSync(join(REPOSITORY, "src-tauri/tauri.conf.json"), "utf8"),
  );
  if (!channel) throw new RehearsalRefused("the rehearsal overlay carries no readable channel.");

  // both bundles are judged before anything is created
  const [from, to] = [options.from, options.to].map((path) => {
    const bundle = readBundle(path, homes);
    assertRehearsalIdentity(bundle, overlay.identifier);
    assertSelfContained(bundle.path);
    return bundle;
  }) as [Bundle, Bundle];

  const root = createThrowawayRoot(homes, options.tempBase);
  for (const folder of ["home", "tmp", "keys", "feeds", "Applications", "unpacked", "replaced"])
    mkdirSync(root.at(folder));
  const paths: UnsignedPaths = {
    root: root.root,
    vault: root.at("vault"),
    support: root.at("home", "Library", "Application Support", overlay.identifier),
    installed: root.at("Applications", basename(from.path)),
  };
  writeFixtureVault(paths.vault);
  writeFixtureSupport(paths.support, channel.id);
  const data = (): Snapshot =>
    new Map([...snapshot(paths.vault, "vault"), ...snapshot(paths.support, "support")]);
  const before = data();
  const checks: Check[] = [];
  const dataUnchanged = (when: string) => {
    const differences = compareSnapshots(before, data());
    checks.push({
      ok: differences.length === 0,
      name: `Vault and support files are byte-identical ${when}`,
      detail: differences.length === 0 ? "no file changed, appeared or disappeared" : differences.join("; "),
    });
  };

  const files = new Map<string, string>();
  const server = serveFeeds(files);
  try {
    const origin = `http://127.0.0.1:${server.port}`;
    copyTree(from.path, paths.installed);
    runTool(root, "tauri-signer", ["generate", "--ci", "-w", root.at("keys", "updater.key"), "-p", ""]);
    const publicKey = readFileSync(root.at("keys", "updater.key.pub"), "utf8");
    for (const [route, file] of [
      ...publish(root, "default", from, origin),
      ...publish(root, "channel", to, origin),
    ])
      files.set(route, file);
    unlinkSync(root.at("keys", "updater.key"));

    // the overlay's two feed addresses, each stood in for by a local one
    const addresses = { default: `${origin}/default/latest.json`, channel: `${origin}/channel/latest.json` };
    const unasked = chosenFeed(channel, null);
    const plain = await readFeed(addresses[unasked.kind], origin, from.version);
    must(
      checks,
      unasked.kind === "default" && !plain.newer && plain.version === from.version,
      "Without a yes, the default feed is read and offers no update",
      `read the ${unasked.kind} feed; it holds ${plain.version}`,
    );

    const saved = JSON.parse(readFileSync(join(paths.support, "app-settings.json"), "utf8")) as {
      updateChannel?: unknown;
    };
    const asked = chosenFeed(channel, parseUpdateChannelConsent(saved.updateChannel));
    const offer = await readFeed(addresses[asked.kind], origin, from.version);
    must(
      checks,
      asked.kind === "channel" && offer.newer && offer.version === to.version,
      "With the saved yes, the channel feed is read and offers a newer version",
      `read the ${asked.kind} feed; it holds ${offer.version}, installed ${from.version}`,
    );

    const received = new Uint8Array(await (await fetchLocal(offer.url, origin)).arrayBuffer());
    const download = options.hooks?.download?.(received) ?? received;
    const verified = signatureVerdict(download, offer.signature, publicKey);
    must(checks, verified.ok, "The download's signature verifies", verified.detail);
    const flipped = download.slice();
    flipped[Math.floor(flipped.length / 2)]! ^= 1;
    must(
      checks,
      !signatureVerdict(flipped, offer.signature, publicKey).ok,
      "The same download with one bit flipped is rejected",
      "control for the check above",
    );

    // unpack the verified bytes beside the installed app, then swap folders
    const archive = root.at("unpacked", "download.tar.gz");
    writeFileSync(archive, download);
    const unpacked = root.at("unpacked", basename(from.path));
    mkdirSync(unpacked);
    runTool(root, "tar", ["-xzf", archive, "-C", unpacked, "--strip-components=1"]);
    assertSelfContained(unpacked);
    renameSync(paths.installed, root.at("replaced", basename(from.path)));
    renameSync(unpacked, paths.installed);
    options.hooks?.afterUpdate?.(paths);
    const updated = readBundle(paths.installed, homes);
    must(
      checks,
      updated.version === to.version && updated.identifier === overlay.identifier,
      "The installed copy is the new version",
      `Info.plist says ${updated.version}`,
    );
    sameBundle(checks, paths.installed, to, "The installed copy is the new bundle, entry for entry");
    dataUnchanged("after the update");

    // downgrade: the older app is dragged over the newer one, replacing it
    rmSync(root.at("Applications", basename(from.path)), { recursive: true });
    copyTree(from.path, paths.installed);
    options.hooks?.afterDowngrade?.(paths);
    const restored = readBundle(paths.installed, homes);
    must(
      checks,
      restored.version === from.version,
      "After the downgrade the installed copy is the older version",
      `Info.plist says ${restored.version}`,
    );
    sameBundle(checks, paths.installed, from, "The installed copy is the older bundle, entry for entry");
    dataUnchanged("after the downgrade");
  } catch (error) {
    // a run that stopped early never passes, whatever it had checked so far
    if (checks.every((check) => check.ok)) {
      const detail = error instanceof Error ? error.message : String(error);
      checks.push({ ok: false, name: "The rehearsal ran to the end", detail });
    }
    dataUnchanged("after the run stopped");
  } finally {
    await server.stop(true);
    rmSync(root.at("keys"), { recursive: true, force: true });
  }

  const passed = checks.every((check) => check.ok);
  const watched = [...before.values()].filter((entry) => !entry.startsWith("folder")).length;
  const text = report(checks, from, to, root.root, watched, passed);
  const reportPath = root.at("rehearsal-report.md");
  writeFileSync(reportPath, text, { flag: "wx" });
  return { passed, root: root.root, reportPath, report: text };
}
