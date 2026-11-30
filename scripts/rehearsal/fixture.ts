// The synthetic data a rehearsal puts at risk, and the byte-level snapshots
// that say whether any of it changed. Every note here is made up. The files
// carry the shapes an update or an older app could quietly rewrite: frontmatter
// with a field Rotli doesn't know, a note without frontmatter, CRLF lines, no
// final newline, and settings with a key from a later build.

import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const FUTURE_KEY = "rehearsalFutureKey";
export const FUTURE_VALUE = { writtenBy: "a later build", keep: ["every", "byte"] };

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const frontmatter = (id: string, extra = "") =>
  `---\nid: ${id}\nowner: rotli\ncreated: 2026-01-02\nupdated: 2026-01-02\nreach: private\n${extra}---\n`;

export const PLAN_NOTE = "wiki/projects/rehearsal-plan.md";

export const VAULT_FILES: Readonly<Record<string, string>> = {
  "memex.json": json({
    id: "mx_rehearsal00000000000000001",
    contract: "3.9",
    createdAt: "2026-01-02T03:04:05Z",
    apps: { rotli: { role: "notes", connectedAt: "2026-01-02T03:04:05Z" } },
  }),
  "wiki/_inbox/rehearsal-welcome.md": `${frontmatter("rehearsal-welcome")}# Rehearsal welcome\n\nSynthetic note. See [[Rehearsal plan]].\n`,
  [PLAN_NOTE]: `${frontmatter("rehearsal-plan", "rehearsal_unknown_field: keep me\n")}# Rehearsal plan\n\n- [ ] update — then check\n- [x] café, naïve, 日本語\n`,
  "wiki/projects/rehearsal-plain.md": "# Rehearsal plain\n\nNo frontmatter, and no final newline.",
  "wiki/projects/rehearsal-crlf.md": "# Rehearsal CRLF\r\n\r\nWindows line endings.  \r\n",
  ".rotli/main.json": json({
    version: 1,
    tree: [{ note: "rehearsal-welcome" }, { folder: "Projects", children: [{ note: "rehearsal-plan" }] }],
  }),
  ".rotli/settings.json": json({ [FUTURE_KEY]: FUTURE_VALUE }),
};

/** Write the fixture vault into a folder that does not exist yet, so nothing
 * already there is ever overwritten. */
export function writeFixtureVault(folder: string): void {
  mkdirSync(folder);
  for (const [rel, content] of Object.entries(VAULT_FILES)) {
    mkdirSync(dirname(join(folder, rel)), { recursive: true });
    writeFileSync(join(folder, rel), content, { flag: "wx" });
  }
}

/** The app settings file as a rehearsal Mac would hold it: a yes to the
 * channel, and a key this build doesn't know. */
export function writeFixtureSupport(folder: string, channelId: string): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "app-settings.json"),
    json({
      [FUTURE_KEY]: FUTURE_VALUE,
      updateChannel: { id: channelId, consentedAt: "2026-01-02T03:04:05.000Z" },
    }),
    { flag: "wx" },
  );
}

/** One line per entry under a folder: what it is and, for a file, its bytes'
 * SHA-256 and whether it runs. Links are recorded, never followed. */
export type Snapshot = Map<string, string>;

export function snapshot(
  folder: string,
  label: string = "",
  into: Snapshot = new Map<string, string>(),
): Snapshot {
  const stat = lstatSync(folder, { throwIfNoEntry: false });
  if (!stat) return into;
  if (stat.isSymbolicLink()) into.set(label, `link ${readlinkSync(folder)}`);
  else if (stat.isDirectory()) {
    if (label) into.set(label, "folder");
    for (const name of readdirSync(folder).sort())
      snapshot(join(folder, name), label ? `${label}/${name}` : name, into);
  } else if (stat.isFile()) {
    const hash = createHash("sha256").update(readFileSync(folder)).digest("hex");
    into.set(label, `${stat.mode & 0o111 ? "program" : "file"} ${hash}`);
  } else into.set(label, "special");
  return into;
}

/** Every difference between two snapshots, additions and losses included. */
export function compareSnapshots(before: Snapshot, after: Snapshot): string[] {
  const differences: string[] = [];
  for (const [path, entry] of before) {
    const now = after.get(path);
    if (now === undefined) differences.push(`missing: ${path}`);
    else if (now !== entry) differences.push(`changed: ${path}`);
  }
  for (const path of after.keys()) if (!before.has(path)) differences.push(`added: ${path}`);
  return differences.sort();
}
