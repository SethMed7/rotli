// What the rehearsal harness refuses, as code (docs/operations/update-channels.md,
// "Rehearsal"). A rehearsal runs next to real apps and real notes, so every
// limit here fails closed: which bundle ID it accepts, which
// places it never reaches, where it may write, and which programs it may start.

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  symlinkSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { STANDALONE_IDENTIFIER } from "../release-guard";

export const REHEARSAL_ROOT_PREFIX = "rotli-rehearsal-";
const REPOSITORY = resolve(import.meta.dir, "..", "..");

export class RehearsalRefused extends Error {
  override name = "RehearsalRefused";
}

function refuse(why: string): never {
  throw new RehearsalRefused(why);
}

/** Every folder this account's home could be. `HOME` alone can be pointed
 * elsewhere, so on a Mac the system's own user record is read as well. */
export function accountHomes(): string[] {
  const homes = [process.env.HOME, homedir()];
  if (process.platform === "darwin")
    homes.push(execFileSync("/usr/bin/id", ["-P"], { encoding: "utf8" }).trim().split(":")[8]);
  return [...new Set(homes.filter((home): home is string => !!home && isAbsolute(home)))];
}

/** Places no rehearsal reads a bundle from or writes into. */
function forbiddenPlaces(homes: string[]): string[] {
  return [
    "/Applications",
    ...homes.flatMap((home) => [
      join(home, "memex-vault"),
      join(home, "Library", "Application Support", STANDALONE_IDENTIFIER),
    ]),
  ];
}

/** Case-folded, and without the data volume's second spelling of one folder. */
function folded(path: string): string {
  return path.toLowerCase().replace(/^\/system\/volumes\/data(?=\/)/, "");
}

export function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Where a path really leads: symlinks followed through the part that exists. */
function resolveReal(path: string): string {
  let current = resolve(path);
  const rest: string[] = [];
  while (!lstatSync(current, { throwIfNoEntry: false })) {
    const parent = dirname(current);
    if (parent === current) return resolve(path);
    rest.unshift(basename(current));
    current = parent;
  }
  try {
    return join(realpathSync(current), ...rest);
  } catch {
    return refuse(`${current} is a link that leads nowhere.`);
  }
}

/** The real form of a path, refused if it is, or leads into, a forbidden
 * place. The spelling is judged first, before anything on disk is looked at. */
export function assertAllowedPlace(path: string, homes: string[]): string {
  const places = forbiddenPlaces(homes);
  const check = (candidate: string, against: string[]) => {
    const hit = against.find((place) => isInside(folded(place), folded(candidate)));
    if (hit) refuse(`${path} is under ${hit}, which a rehearsal never reaches.`);
  };
  const spelled = resolve(path);
  check(spelled, places);
  const real = resolveReal(spelled);
  check(real, [...places, ...places.map(resolveReal)]);
  return real;
}

/** The one folder an unsigned rehearsal writes into. */
export interface ThrowawayRoot {
  root: string;
  /** A path under the root, refused if it resolves anywhere else. */
  at(...parts: string[]): string;
}

export function createThrowawayRoot(homes: string[], base: string = tmpdir()): ThrowawayRoot {
  const parent = assertAllowedPlace(base, homes);
  const root = realpathSync(mkdtempSync(join(parent, REHEARSAL_ROOT_PREFIX)));
  return {
    root,
    at(...parts) {
      const real = assertAllowedPlace(resolve(root, ...parts), homes);
      if (!isInside(root, real)) refuse(`${resolve(root, ...parts)} resolves outside ${root}.`);
      return real;
    },
  };
}

export interface Bundle {
  path: string;
  identifier: string;
  version: string;
}

function plistString(plist: string, key: string, path: string): string {
  const keys = plist.match(new RegExp(`<key>\\s*${key}\\s*</key>`, "g")) ?? [];
  const value = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1];
  if (keys.length !== 1 || !value) refuse(`${path}: Info.plist must state ${key} exactly once, as a string.`);
  return value;
}

/** An app bundle's identity, read from its XML Info.plist without running
 * anything in it. Anything unreadable or ambiguous is refused. */
export function readBundle(appPath: string, homes: string[]): Bundle {
  const path = assertAllowedPlace(appPath, homes);
  if (!path.endsWith(".app") || !lstatSync(resolve(appPath), { throwIfNoEntry: false })?.isDirectory())
    refuse(`${appPath} is not an .app folder.`);
  const contents = join(path, "Contents");
  const file = join(contents, "Info.plist");
  if (!lstatSync(contents, { throwIfNoEntry: false })?.isDirectory()) refuse(`${appPath} has no Contents.`);
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) refuse(`${appPath} has no Info.plist file.`);
  // a binary plist is not something this reader can judge
  const text = readFileSync(file, "utf8");
  if (!text.trimStart().startsWith("<") || text.includes("<![CDATA["))
    refuse(`${appPath}: Info.plist is not plain XML.`);
  const plist = text.replace(/<!--[\s\S]*?-->/g, "");
  const identifier = plistString(plist, "CFBundleIdentifier", appPath);
  const version = plistString(plist, "CFBundleShortVersionString", appPath);
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version))
    refuse(`${appPath}: ${JSON.stringify(version)} is not an X.Y.Z version.`);
  return { path, identifier, version };
}

/** Only the throwaway identity of the rehearsal overlay is rehearsed unsigned.
 * The installed app's own ID is refused by name, whatever the overlay says. */
export function assertRehearsalIdentity(bundle: Bundle, rehearsalIdentifier: string): void {
  const standalone = (id: string) => id.toLowerCase() === STANDALONE_IDENTIFIER;
  if (standalone(rehearsalIdentifier))
    refuse(`the rehearsal overlay names ${STANDALONE_IDENTIFIER}; it must name a throwaway ID.`);
  if (standalone(bundle.identifier))
    refuse(`${bundle.path} is ${STANDALONE_IDENTIFIER}, the installed app's identity.`);
  if (bundle.identifier !== rehearsalIdentifier)
    refuse(
      `${bundle.path} is ${JSON.stringify(bundle.identifier)}; unsigned mode takes only ${rehearsalIdentifier}.`,
    );
}

/** A bundle holds files, folders, and relative links that stay inside it, so
 * copying or unpacking it can never lead a write somewhere else. */
export function assertSelfContained(bundle: string, directory: string = bundle): void {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      const target = readlinkSync(path);
      if (
        isAbsolute(target) ||
        !isInside(bundle, resolve(directory, target)) ||
        !isInside(bundle, resolveReal(path))
      )
        refuse(`${path} is a link that leaves the bundle.`);
    } else if (stat.isDirectory()) assertSelfContained(bundle, path);
    else if (!stat.isFile()) refuse(`${path} is neither a file, a folder, nor a link.`);
  }
}

/** Copy a bundle, links kept as links. The destination must not exist. */
export function copyTree(from: string, to: string): void {
  const stat = lstatSync(from);
  if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), to);
  else if (stat.isDirectory()) {
    mkdirSync(to);
    for (const name of readdirSync(from)) copyTree(join(from, name), join(to, name));
  } else {
    copyFileSync(from, to, constants.COPYFILE_EXCL);
    chmodSync(to, stat.mode & 0o777);
  }
}

/** The only programs an unsigned rehearsal starts. None of them can open an
 * app: a release build could read the real Keychain, so nothing in a bundle
 * is ever run. */
const TOOLS = {
  "tauri-signer": [process.execPath, join(REPOSITORY, "node_modules/@tauri-apps/cli/tauri.js"), "signer"],
  "latest-json": [process.execPath, join(REPOSITORY, "scripts/make-latest-json.mjs")],
  tar: ["/usr/bin/tar"],
} as const;

export type Tool = keyof typeof TOOLS;

/** A child's whole environment, built from nothing: its home is inside the
 * throwaway root, and no signing variable from this shell reaches it. */
export function childEnvironment(root: ThrowawayRoot): Record<string, string> {
  return {
    HOME: root.at("home"),
    TMPDIR: root.at("tmp"),
    PATH: "/usr/bin:/bin",
    COPYFILE_DISABLE: "1",
  };
}

export function runTool(root: ThrowawayRoot, tool: Tool, args: string[]): string {
  if (!Object.hasOwn(TOOLS, tool)) refuse(`${tool} is not a program a rehearsal may start.`);
  const result = Bun.spawnSync({
    cmd: [...TOOLS[tool], ...args],
    cwd: root.root,
    env: childEnvironment(root),
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0)
    throw new Error(`${tool} exited ${result.exitCode}: ${result.stderr.toString().trim().slice(-600)}`);
  return result.stdout.toString();
}
