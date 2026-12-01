// The signed rehearsal: a person runs it on a scratch macOS account, with real
// signed builds. The harness writes a synthetic vault into that account's
// home, walks the person through the in-app update and the downgrade, and
// snapshots the data after each step. It never installs, launches or replaces
// an app, and it never touches the app's own support folder: the person does
// the app steps, and the harness only reads what they left behind.

import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { isDeepStrictEqual } from "node:util";

import { STANDALONE_IDENTIFIER } from "../release-guard";
import {
  compareSnapshots,
  FUTURE_KEY,
  FUTURE_VALUE,
  PLAN_NOTE,
  snapshot,
  type Snapshot,
  VAULT_FILES,
  writeFixtureVault,
} from "./fixture";
import { RehearsalRefused } from "./safety";

/** macOS gives the first account made on a Mac uid 501: the owner's, which
 * holds the real vault and the installed app's data. A scratch account made
 * later for the rehearsal gets a higher uid. */
const FIRST_ACCOUNT_UID = 501;
export const SIGNED_VAULT = "rotli-rehearsal-vault";
export const SIGNED_REPORT = "rehearsal-report.md";
const PLAN_LINK = `rotli://open?id=${encodeURIComponent(PLAN_NOTE)}&kind=note`;
const NOTES = Object.keys(VAULT_FILES).filter((rel) => rel.startsWith("wiki/"));

export interface Account {
  name: string;
  /** From the system's user records. */
  uid: number;
  /** From the system's user records, never `HOME`. */
  home: string;
}

/** Everything the signed run asks of the Mac and the person. */
export interface SignedPorts {
  account(): Account;
  /** `HOME` as this shell has it, which the app would not share if it differs. */
  shellHome: string | undefined;
  /** False when nobody is at a terminal to answer. */
  interactive: boolean;
  /** The folder every account shares (`/Applications`): an app there is the
   * owner's too, so a rehearsal never installs into it or runs beside one. */
  sharedApps: string;
  ask(prompt: string): Promise<string>;
  say(line: string): void;
  /** `launchctl list`, read only. */
  loginItems(): string;
  openLink(url: string): void;
}

function refuse(why: string): never {
  throw new RehearsalRefused(why);
}

const exists = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

/** Every reason not to start, checked before anything is asked or written. */
export function assertScratchAccount(
  ports: Pick<SignedPorts, "account" | "shellHome" | "interactive" | "sharedApps">,
): Account {
  const account = ports.account();
  const name = account.name.trim().toLowerCase();
  if (!name || name === "root" || !Number.isInteger(account.uid) || account.uid <= FIRST_ACCOUNT_UID)
    refuse(`signed mode runs only on a scratch account, not ${JSON.stringify(account.name)}.`);
  if (!isAbsolute(account.home) || !exists(account.home) || realpathSync(account.home) === "/")
    refuse("this account has no home folder of its own.");
  if (
    !ports.shellHome ||
    !exists(ports.shellHome) ||
    realpathSync(ports.shellHome) !== realpathSync(account.home)
  )
    refuse(`HOME is not this account's home (${account.home}). Log in as the scratch account itself.`);
  if (exists(join(account.home, "memex-vault")))
    refuse(`${account.home} has a memex-vault; use an account without one.`);
  // A scratch account has never run Rotli. This holds whatever the uid
  // numbering or wherever the owner keeps the vault.
  const support = join(account.home, "Library", "Application Support", STANDALONE_IDENTIFIER);
  if (exists(support))
    refuse(`${support} exists: this account has run Rotli before; use a fresh scratch account.`);
  // Dragging over an app in the shared folder would downgrade the owner's own
  // copy, which then opens the real vault at their next login.
  const shared = join(ports.sharedApps, "Rotli.app");
  if (exists(shared))
    refuse(
      `${shared} exists and is shared with the owner's account; move it aside, or use a Mac without it.`,
    );
  for (const mine of [SIGNED_VAULT, SIGNED_REPORT])
    if (exists(join(account.home, mine)))
      refuse(`${join(account.home, mine)} is left from an earlier run; move it aside first.`);
  if (!ports.interactive) refuse("signed mode needs a person at a terminal.");
  return account;
}

interface State {
  vault: Snapshot;
  /** The settings file's top-level keys; null when there is no readable file. */
  settings: Record<string, unknown> | null;
  settingsLine: string;
  loginItems: string[];
}

function readSettings(file: string): Pick<State, "settings" | "settingsLine"> {
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile())
    return { settings: null, settingsLine: "no file" };
  const text = readFileSync(file, "utf8");
  const hash = new Bun.CryptoHasher("sha256").update(text).digest("hex");
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
    return { settings: parsed as Record<string, unknown>, settingsLine: `sha256 ${hash}` };
  } catch {
    return { settings: null, settingsLine: `not a JSON object, sha256 ${hash}` };
  }
}

/** The labels of Rotli's login items; their process IDs change on every launch. */
function rotliLabels(listing: string): string[] {
  return listing
    .split("\n")
    .filter((line) => /rotli/i.test(line))
    .map((line) => line.trim().split(/\s+/).at(-1)!)
    .sort();
}

/** What a step may never do to the data, judged against the step before it. */
function dataFailures(home: string, first: State, previous: State, now: State): string[] {
  const failures: string[] = [];
  for (const rel of Object.keys(VAULT_FILES)) if (!now.vault.has(rel)) failures.push(`the vault lost ${rel}`);
  for (const rel of NOTES)
    if (now.vault.has(rel) && now.vault.get(rel) !== first.vault.get(rel))
      failures.push(`${rel} was rewritten`);
  try {
    const file = join(home, SIGNED_VAULT, ".rotli", "settings.json");
    const settings = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    if (!isDeepStrictEqual(settings[FUTURE_KEY], FUTURE_VALUE))
      failures.push(`the vault's settings lost or changed ${FUTURE_KEY}`);
  } catch {
    failures.push("the vault's settings are missing or unreadable");
  }
  if (previous.settings && !now.settings) failures.push("the app settings file is gone or unreadable");
  for (const key of Object.keys(previous.settings ?? {}))
    if (now.settings && !Object.hasOwn(now.settings, key))
      failures.push(`the app settings lost the key ${key}`);
  return failures;
}

interface Step {
  title: string;
  instructions: string;
  skippable?: boolean;
  /** Why the version the person reads is wrong, or null. */
  judge(version: string, installed: string): string | null;
  /** Further checks of this step's snapshot. */
  also?(now: State): string[];
}

const newer = (version: string, installed: string) =>
  Bun.semver.order(version, installed) > 0 ? null : `${version} is not newer than ${installed}`;

function consentFailures(now: State): string[] {
  const record = now.settings?.updateChannel as { id?: unknown; consentedAt?: unknown } | undefined;
  return typeof record?.id === "string" && typeof record.consentedAt === "string"
    ? []
    : ["the app settings hold no updateChannel record after Switch"];
}

/** The version the person reads in Settings, "skip" where allowed, or null
 * when they report a problem. */
async function askVersion(
  ports: SignedPorts,
  skippable: boolean,
): Promise<{ answer: string; problem?: string }> {
  const skip = skippable ? ', or "skip" if there is no channel card' : "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const answer = (
      await ports.ask(
        `Type the version Settings shows now and press Enter${skip}, or "fail <what happened>": `,
      )
    ).trim();
    if (skippable && answer.toLowerCase() === "skip") return { answer: "skip" };
    if (/^fail\b/i.test(answer))
      return { answer: "", problem: answer.slice(4).trim() || "reported a problem" };
    const version = answer.replace(/^v/i, "");
    if (/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) return { answer: version };
    ports.say("That is not a version like 1.2.3.");
  }
  return { answer: "", problem: "no version was given" };
}

export async function runSigned(
  ports: SignedPorts,
): Promise<{ passed: boolean; reportPath: string; report: string }> {
  const { home, name } = assertScratchAccount(ports);
  const vault = join(home, SIGNED_VAULT);
  const settingsFile = join(
    home,
    "Library",
    "Application Support",
    STANDALONE_IDENTIFIER,
    "app-settings.json",
  );
  writeFixtureVault(vault);
  const pristine = snapshot(vault);
  const capture = (): State => ({
    vault: snapshot(vault),
    ...readSettings(settingsFile),
    loginItems: rotliLabels(ports.loginItems()),
  });

  const failures: string[] = [];
  const sections: string[] = [];
  const notRehearsed: string[] = [];
  const section = (title: string, state: State, since: Snapshot, found: string[], extra: string[]) => {
    failures.push(...found.map((why) => `${title}: ${why}`));
    const changes = compareSnapshots(since, state.vault);
    sections.push(
      [
        `## ${title}`,
        "",
        ...extra,
        `- App settings: ${state.settingsLine}; keys: ${
          Object.keys(state.settings ?? {})
            .sort()
            .join(", ") || "none"
        }`,
        `- Rotli login items: ${state.loginItems.join(", ") || "none"}`,
        `- Vault changes since the step before: ${changes.join("; ") || "none"}`,
        ...(found.length ? found.map((why) => `- **FAIL:** ${why}`) : ["- Data checks: pass"]),
      ].join("\n"),
    );
  };

  const linkCheck = async (title: string): Promise<string[]> => {
    ports.openLink(PLAN_LINK);
    const answer = await ports.ask(
      `Opened ${PLAN_LINK}. Did Rotli come forward showing "Rehearsal plan"? Type y or n: `,
    );
    if (answer.trim().toLowerCase() === "y") return [];
    ports.say(`${title}: recorded that the link did not open the note.`);
    return ["the rotli:// link did not open the note"];
  };

  try {
    ports.say(
      `\nStep 1. Copy the OLDER signed build into ~/Applications (make the folder if needed), never /Applications, which the owner's account shares. Open it from there, and open the folder ${vault} in place (not a copy). Wait until the three project notes and the welcome note are listed. Don't edit anything.`,
    );
    const start = "The older build, first open";
    const original = await askVersion(ports, false);
    if (original.problem) {
      failures.push(`${start}: ${original.problem}`);
    } else {
      const startLink = await linkCheck(start);
      const first = capture();
      section(
        start,
        first,
        pristine,
        [...dataFailures(home, first, first, first), ...startLink],
        [`- Version typed: ${original.answer}`],
      );

      const steps: Step[] = [
        {
          title: "The in-app update",
          instructions:
            "In Settings › Updates choose Check for updates, then install it and let Rotli relaunch.",
          judge: newer,
        },
        {
          title: "The update channel",
          instructions:
            "In Settings › Updates, on the channel card choose Switch, install the update it offers, and let Rotli relaunch.",
          skippable: true,
          judge: newer,
          also: consentFailures,
        },
        {
          title: "The downgrade",
          instructions:
            "Quit Rotli. Drag the OLDER app over the one in ~/Applications (Replace), never into /Applications, then open it again.",
          judge: (version) =>
            version === original.answer ? null : `${version} is not the older build, ${original.answer}`,
        },
      ];
      let installed = original.answer;
      let previous = first;
      for (const [index, step] of steps.entries()) {
        ports.say(`\nStep ${index + 2}. ${step.instructions}`);
        const typed = await askVersion(ports, step.skippable === true);
        if (typed.answer === "skip") {
          notRehearsed.push(step.title);
          continue;
        }
        const found: string[] = [];
        if (typed.problem) found.push(typed.problem);
        else {
          const wrong = step.judge(typed.answer, installed);
          if (wrong) found.push(wrong);
          installed = typed.answer;
          found.push(...(await linkCheck(step.title)));
        }
        const now = capture();
        found.push(...dataFailures(home, first, previous, now), ...(step.also?.(now) ?? []));
        section(step.title, now, previous.vault, found, [`- Version typed: ${typed.answer || "none"}`]);
        previous = now;
        // a later step builds on this one, so a reported problem ends the walk
        if (typed.problem) break;
      }
    }
  } catch (error) {
    failures.push(`the rehearsal stopped early: ${error instanceof Error ? error.message : String(error)}`);
  }

  const passed = failures.length === 0;
  const report = `# Update and downgrade rehearsal (signed)

**${passed ? "REHEARSAL PASS" : "REHEARSAL FAIL"}**${notRehearsed.length ? ` — not rehearsed: ${notRehearsed.join(", ")}` : ""}

- Account: ${name}
- Vault: ${vault}
- App settings: ${settingsFile}
${failures.length ? `\n## Failures\n\n${failures.map((why) => `- ${why}`).join("\n")}\n` : ""}
${sections.join("\n\n")}

## What this run does not show

- Versions and whether a link opened are what the person typed; the harness
  reads no installed app.
- Only app settings keys that existed at an earlier step are watched for loss.
  The harness writes nothing into the app's support folder, so it plants no
  unknown key there.
- It can't see whether the vault was opened in place or as a copy. Had Rotli
  worked on a copy, the vault checks would pass without proving anything.
- Gatekeeper, notarization and the Keychain are not inspected.
`;
  const reportPath = join(home, SIGNED_REPORT);
  writeFileSync(reportPath, report, { flag: "wx" });
  return { passed, reportPath, report };
}

function systemOutput(cmd: string[]): string {
  const result = Bun.spawnSync({ cmd, stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`${cmd[0]} exited ${result.exitCode}`);
  return result.stdout.toString();
}

/** The real Mac and the real person. `close` ends the prompt session. */
export function macPorts(): SignedPorts & { close(): void } {
  if (process.platform !== "darwin") refuse("signed mode runs on macOS.");
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  return {
    // `USER` and `HOME` can say anything, so both come from the system
    account: () => ({
      name: systemOutput(["/usr/bin/whoami"]).trim(),
      uid: Number(systemOutput(["/usr/bin/id", "-u"]).trim()),
      home: systemOutput(["/usr/bin/id", "-P"]).trim().split(":")[8] ?? "",
    }),
    shellHome: process.env.HOME,
    interactive: process.stdin.isTTY === true && process.stdout.isTTY === true,
    sharedApps: "/Applications",
    ask: (prompt) => terminal.question(prompt),
    say: (line) => console.log(line),
    loginItems: () => systemOutput(["/bin/launchctl", "list"]),
    openLink: (url) => {
      if (!url.startsWith("rotli://open?")) refuse("signed mode opens only its own rotli:// link.");
      systemOutput(["/usr/bin/open", url]);
    },
    close: () => terminal.close(),
  };
}
