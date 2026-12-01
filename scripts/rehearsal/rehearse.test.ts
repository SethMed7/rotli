// The rehearsal harness against fake bundles: a folder with an Info.plist and a
// dummy executable that leaves a marker if anything ever runs it. No app is
// built, no real home is read and no person is asked anything.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compareSnapshots, FUTURE_KEY, FUTURE_VALUE, PLAN_NOTE, snapshot, VAULT_FILES } from "./fixture";
import { verifyUpdaterSignature } from "./minisign";
import { parseCommand } from "./rehearse";
import {
  accountHomes,
  assertAllowedPlace,
  assertRehearsalIdentity,
  assertSelfContained,
  childEnvironment,
  copyTree,
  createThrowawayRoot,
  readBundle,
  REHEARSAL_ROOT_PREFIX,
  runTool,
  type Tool,
} from "./safety";
import { runSigned, SIGNED_REPORT, SIGNED_VAULT, type SignedPorts } from "./signed";
import { fetchLocal, runUnsigned, type UnsignedOptions } from "./unsigned";

const REHEARSAL_ID = "com.example.rehearsal";
const SLOW = 30_000;

let scratch: string;
let home: string;
let marker: string;

beforeEach(() => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), "rehearse-test-")));
  home = join(scratch, "person");
  marker = join(scratch, "a-bundle-was-run");
  mkdirSync(home);
});
afterEach(() => rmSync(scratch, { recursive: true, force: true }));

const plist = (identifier: string, version: string) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>${identifier}</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
</dict></plist>
`;

function fakeApp(folder: string, version: string, identifier = REHEARSAL_ID): string {
  const app = join(scratch, folder, "rehearsal.app");
  mkdirSync(join(app, "Contents", "MacOS"), { recursive: true });
  mkdirSync(join(app, "Contents", "Resources"));
  writeFileSync(join(app, "Contents", "Info.plist"), plist(identifier, version));
  writeFileSync(join(app, "Contents", "MacOS", "rotli"), `#!/bin/sh\ntouch '${marker}'\n`);
  chmodSync(join(app, "Contents", "MacOS", "rotli"), 0o755);
  writeFileSync(join(app, "Contents", "Resources", `only-in-${version}.txt`), version);
  symlinkSync(`only-in-${version}.txt`, join(app, "Contents", "Resources", "current"));
  return app;
}

function tempBase(): string {
  const base = join(scratch, "tmp");
  mkdirSync(base, { recursive: true });
  return base;
}

const rehearse = (from: string, to: string, hooks?: UnsignedOptions["hooks"]) =>
  runUnsigned({ from, to, tempBase: tempBase(), extraHomes: [home], ...(hooks ? { hooks } : {}) });

/** Change one byte, keeping the file's length. */
function flipByte(file: string): void {
  const bytes = readFileSync(file);
  bytes[bytes.length - 2]! ^= 1;
  writeFileSync(file, bytes);
}

describe("what an unsigned rehearsal refuses", () => {
  test("the installed app's identity, as either bundle, before anything is created", async () => {
    const rehearsal = fakeApp("a", "0.0.1");
    const installed = fakeApp("real", "0.0.2", "com.rotli.app");
    await expect(rehearse(installed, rehearsal)).rejects.toThrow("the installed app's identity");
    await expect(rehearse(rehearsal, installed)).rejects.toThrow("the installed app's identity");
    expect(readdirSync(tempBase())).toEqual([]);
  });

  test("any ID but the overlay's, and an overlay that names the installed app", async () => {
    const other = fakeApp("other", "0.0.2", "com.example.other");
    await expect(rehearse(fakeApp("a", "0.0.1"), other)).rejects.toThrow("takes only com.example.rehearsal");
    const bundle = { path: other, identifier: "com.rotli.app", version: "1.0.0" };
    expect(() => assertRehearsalIdentity(bundle, "com.rotli.app")).toThrow("throwaway ID");
    expect(() => assertRehearsalIdentity({ ...bundle, identifier: "COM.Rotli.App" }, REHEARSAL_ID)).toThrow(
      "the installed app's identity",
    );
  });

  test("an Info.plist that states its ID twice, or isn't XML", () => {
    const app = fakeApp("a", "0.0.1");
    const file = join(app, "Contents", "Info.plist");
    writeFileSync(
      file,
      plist(REHEARSAL_ID, "0.0.1").replace(
        "</dict>",
        "<key>CFBundleIdentifier</key><string>com.rotli.app</string></dict>",
      ),
    );
    expect(() => readBundle(app, [home])).toThrow("exactly once");
    writeFileSync(file, "bplist00 com.example.rehearsal");
    expect(() => readBundle(app, [home])).toThrow("not plain XML");
  });

  test("the real vault, the installed app's support folder and /Applications, by spelling alone", () => {
    const homes = accountHomes();
    expect(homes.length).toBeGreaterThan(0);
    for (const real of homes)
      for (const place of [
        join(real, "memex-vault"),
        join(real, "memex-vault", "wiki", "a.md"),
        join(real, "Memex-Vault", "Test.app"),
        join(real, "Library", "Application Support", "com.rotli.app", "app-settings.json"),
      ])
        expect(() => assertAllowedPlace(place, homes)).toThrow("never reaches");
    expect(() => assertAllowedPlace("/Applications/rotli.app", [home])).toThrow("never reaches");
    expect(() => assertAllowedPlace(`/System/Volumes/Data${home}/memex-vault/x`, [home])).toThrow(
      "never reaches",
    );
    expect(() => assertAllowedPlace(join(home, "memex-vault-copy"), [home])).not.toThrow();
  });

  test("a bundle or a temp folder that leads into the vault through a link", async () => {
    mkdirSync(join(home, "memex-vault"));
    const link = join(scratch, "harmless");
    symlinkSync(join(home, "memex-vault"), link);
    expect(() => assertAllowedPlace(join(link, "x.app"), [home])).toThrow("never reaches");
    expect(() => createThrowawayRoot([home], link)).toThrow("never reaches");
    await expect(rehearse(join(link, "x.app"), fakeApp("b", "0.0.2"))).rejects.toThrow("never reaches");
    expect(readdirSync(join(home, "memex-vault"))).toEqual([]);
  });

  test("a write that resolves outside the throwaway folder", () => {
    const root = createThrowawayRoot([home], tempBase());
    expect(root.root.startsWith(join(tempBase(), REHEARSAL_ROOT_PREFIX))).toBe(true);
    expect(root.at("vault", "note.md")).toBe(join(root.root, "vault", "note.md"));
    expect(() => root.at("..", "beside")).toThrow("outside");
    expect(() => root.at(home, "vault")).toThrow("outside");
    symlinkSync(home, join(root.root, "support"));
    expect(() => root.at("support", "app-settings.json")).toThrow("outside");
    symlinkSync(join(scratch, "nowhere"), join(root.root, "dangling"));
    expect(() => root.at("dangling", "file")).toThrow("leads nowhere");
  });

  test("a bundle whose link leaves it", () => {
    for (const [index, target] of ["/etc/hosts", "../../../outside"].entries()) {
      const app = fakeApp(`link-${index}`, "0.0.1");
      symlinkSync(target, join(app, "Contents", "escape"));
      expect(() => assertSelfContained(app)).toThrow();
    }
    expect(() => assertSelfContained(fakeApp("fine", "0.0.1"))).not.toThrow();
  });

  test("any other program, and a child never sees this shell's signing key or home", () => {
    const root = createThrowawayRoot([home], tempBase());
    expect(() => runTool(root, "open" as Tool, ["rotli://open?id=a"])).toThrow("may start");
    expect(() => runTool(root, "toString" as Tool, [])).toThrow("may start");
    const saved = process.env.TAURI_SIGNING_PRIVATE_KEY;
    process.env.TAURI_SIGNING_PRIVATE_KEY = "must-not-travel";
    try {
      const environment = childEnvironment(root);
      expect(Object.keys(environment).sort()).toEqual(["COPYFILE_DISABLE", "HOME", "PATH", "TMPDIR"]);
      expect(environment.HOME).toBe(join(root.root, "home"));
    } finally {
      if (saved === undefined) delete process.env.TAURI_SIGNING_PRIVATE_KEY;
      else process.env.TAURI_SIGNING_PRIVATE_KEY = saved;
    }
  });

  test("a download from anywhere but its own server", async () => {
    await expect(fetchLocal("https://example.invalid/app.tar.gz", "http://127.0.0.1:1")).rejects.toThrow(
      "own server",
    );
  });
});

describe("the updater signature", () => {
  test(
    "a Tauri signature verifies, and any changed byte, comment or key is rejected",
    () => {
      const root = createThrowawayRoot([home], tempBase());
      for (const folder of ["home", "tmp"]) mkdirSync(root.at(folder));
      const keyFile = (name: string) => {
        runTool(root, "tauri-signer", ["generate", "--ci", "-w", root.at(name), "-p", ""]);
        return readFileSync(root.at(`${name}.pub`), "utf8");
      };
      const publicKey = keyFile("key");
      const otherKey = keyFile("other");
      const payload = root.at("payload.tar.gz");
      writeFileSync(payload, "synthetic archive bytes");
      runTool(root, "tauri-signer", ["sign", "-f", root.at("key"), "-p", "", payload]);
      const signature = readFileSync(`${payload}.sig`, "utf8");
      const bytes = readFileSync(payload);

      expect(verifyUpdaterSignature(bytes, signature, publicKey)).toContain("file:payload.tar.gz");
      const flipped = Uint8Array.from(bytes);
      flipped[3]! ^= 1;
      expect(() => verifyUpdaterSignature(flipped, signature, publicKey)).toThrow("does not match the file");
      expect(() => verifyUpdaterSignature(bytes, signature, otherKey)).toThrow("different key");

      const text = Buffer.from(signature, "base64").toString("utf8");
      const encode = (value: string) => Buffer.from(value).toString("base64");
      expect(() =>
        verifyUpdaterSignature(bytes, encode(text.replace("file:payload", "file:another")), publicKey),
      ).toThrow("trusted comment");
      const lines = text.split("\n");
      const raw = Buffer.from(lines[1]!, "base64");
      raw.write("Ed", 0, "latin1");
      lines[1] = raw.toString("base64");
      expect(() => verifyUpdaterSignature(bytes, encode(lines.join("\n")), publicKey)).toThrow("prehashed");
      expect(() => verifyUpdaterSignature(bytes, "bm90IGEgc2lnbmF0dXJl", publicKey)).toThrow("minisign");
    },
    SLOW,
  );
});

describe("an unsigned rehearsal", () => {
  test(
    "updates and downgrades, leaving every vault and support byte as it was",
    async () => {
      const from = fakeApp("a", "0.0.1");
      const to = fakeApp("b", "0.0.2");
      const originals = [snapshot(from), snapshot(to)];
      const result = await rehearse(from, to);

      expect(result.report).not.toContain("| FAIL |");
      expect(result.passed).toBe(true);
      expect(result.report).toContain("REHEARSAL PASS");
      expect(readFileSync(result.reportPath, "utf8")).toBe(result.report);
      for (const [rel, content] of Object.entries(VAULT_FILES))
        expect(readFileSync(join(result.root, "vault", rel), "utf8")).toBe(content);
      const installed = join(result.root, "Applications", "rehearsal.app");
      expect(readBundle(installed, [home]).version).toBe("0.0.1");
      expect(compareSnapshots(snapshot(from), snapshot(installed))).toEqual([]);
      // the inputs are only read, the key does not outlive the run, nothing ran
      expect([snapshot(from), snapshot(to)]).toEqual(originals);
      expect(existsSync(join(result.root, "keys"))).toBe(false);
      expect(existsSync(marker)).toBe(false);
      expect(readdirSync(tempBase())).toHaveLength(1);
      expect(result.reportPath).toBe(join(result.root, "rehearsal-report.md"));
    },
    SLOW,
  );

  test(
    "fails on one changed vault byte",
    async () => {
      const result = await rehearse(fakeApp("a", "0.0.1"), fakeApp("b", "0.0.2"), {
        afterUpdate: (paths) => flipByte(join(paths.vault, PLAN_NOTE)),
      });
      expect(result.passed).toBe(false);
      expect(result.report).toContain("REHEARSAL FAIL");
      expect(result.report).toContain(`changed: vault/${PLAN_NOTE}`);
    },
    SLOW,
  );

  test(
    "fails when the support folder gains or loses a file during the downgrade",
    async () => {
      const result = await rehearse(fakeApp("a", "0.0.1"), fakeApp("b", "0.0.2"), {
        afterDowngrade: (paths) => {
          writeFileSync(join(paths.support, "extra.json"), "{}");
          rmSync(join(paths.support, "app-settings.json"));
        },
      });
      expect(result.passed).toBe(false);
      expect(result.report).toContain("added: support/extra.json");
      expect(result.report).toContain("missing: support/app-settings.json");
    },
    SLOW,
  );

  test(
    "installs nothing from a tampered download",
    async () => {
      const result = await rehearse(fakeApp("a", "0.0.1"), fakeApp("b", "0.0.2"), {
        download: (bytes) => bytes.map((byte, index) => (index === 20 ? byte ^ 1 : byte)),
      });
      expect(result.passed).toBe(false);
      expect(result.report).toContain("| FAIL | The download's signature verifies |");
      const installed = join(result.root, "Applications", "rehearsal.app");
      expect(readBundle(installed, [home]).version).toBe("0.0.1");
    },
    SLOW,
  );

  test(
    "fails when the channel offers nothing newer",
    async () => {
      const result = await rehearse(fakeApp("a", "0.0.2"), fakeApp("b", "0.0.1"));
      expect(result.passed).toBe(false);
      expect(result.report).toContain("offers a newer version");
      expect(result.report).not.toContain("The installed copy is the new version");
    },
    SLOW,
  );
});

/** A scratch account whose answers, and what the app "does", are scripted. */
function scripted(answers: (string | (() => string))[], overrides: Partial<SignedPorts> = {}) {
  const asked: string[] = [];
  const opened: string[] = [];
  const ports: SignedPorts = {
    account: () => ({ name: "rehearsal-scratch", uid: 502, home }),
    shellHome: home,
    interactive: true,
    sharedApps: join(scratch, "SharedApplications"),
    ask: (prompt) => {
      asked.push(prompt);
      const next = answers.shift();
      if (next === undefined) return Promise.reject(new Error("nobody answered"));
      return Promise.resolve(typeof next === "function" ? next() : next);
    },
    say: () => {},
    loginItems: () => "PID\tStatus\tLabel\n412\t0\tcom.rotli.breve\n77\t0\tcom.example.unrelated\n",
    openLink: (url) => void opened.push(url),
    ...overrides,
  };
  return { ports, asked, opened };
}

const settingsFile = () => join(home, "Library", "Application Support", "com.rotli.app", "app-settings.json");

/** What the app leaves in its support folder, as a step's side effect. */
function appSaves(settings: Record<string, unknown>, version: string): () => string {
  return () => {
    mkdirSync(join(settingsFile(), ".."), { recursive: true });
    writeFileSync(settingsFile(), JSON.stringify(settings));
    return version;
  };
}

const kept = { theme: "rotli", [FUTURE_KEY]: FUTURE_VALUE };
const consented = { ...kept, updateChannel: { id: "example", consentedAt: "2026-01-02T00:00:00.000Z" } };

describe("a signed rehearsal", () => {
  test("refuses the Mac's first account, a vault, a borrowed HOME and an unattended shell", async () => {
    const cases: [Partial<SignedPorts>, string][] = [
      [{ account: () => ({ name: "owner", uid: 501, home }) }, "scratch account"],
      [{ account: () => ({ name: "admin", uid: 80, home }) }, "scratch account"],
      [{ account: () => ({ name: "root", uid: 0, home }) }, "scratch account"],
      [{ account: () => ({ name: "rehearsal-scratch", uid: Number.NaN, home }) }, "scratch account"],
      [{ shellHome: scratch }, "HOME is not this account's home"],
      [{ shellHome: undefined }, "HOME is not this account's home"],
      [{ interactive: false }, "person at a terminal"],
    ];
    for (const [overrides, why] of cases) {
      const { ports, asked } = scripted([], overrides);
      await expect(runSigned(ports)).rejects.toThrow(why);
      expect(asked).toEqual([]);
      expect(readdirSync(home)).toEqual([]);
    }
    mkdirSync(join(home, "memex-vault"));
    await expect(runSigned(scripted([]).ports)).rejects.toThrow("has a memex-vault");
    expect(readdirSync(home)).toEqual(["memex-vault"]);
  });

  test("refuses an account that has run Rotli, and a Mac with Rotli in the shared Applications", async () => {
    const support = join(home, "Library", "Application Support", "com.rotli.app");
    mkdirSync(support, { recursive: true });
    const first = scripted([]);
    await expect(runSigned(first.ports)).rejects.toThrow("has run Rotli before");
    expect(first.asked).toEqual([]);
    rmSync(join(home, "Library"), { recursive: true });

    const shared = join(scratch, "SharedApplications", "Rotli.app");
    mkdirSync(shared, { recursive: true });
    const second = scripted([]);
    await expect(runSigned(second.ports)).rejects.toThrow("shared with the owner's account");
    expect(second.asked).toEqual([]);
    expect(readdirSync(home)).toEqual([]);
  });

  test("tells the person to install into ~/Applications, never /Applications", async () => {
    const said: string[] = [];
    const { ports } = scripted([], { say: (line) => void said.push(line) });
    await runSigned(ports).catch(() => {});
    expect(said.join("\n")).toContain("into ~/Applications");
    expect(said.join("\n")).toContain("never /Applications");
  });

  test("a bundle copy never overwrites a file already there", () => {
    const from = join(scratch, "from.txt");
    const to = join(scratch, "to.txt");
    writeFileSync(from, "new");
    writeFileSync(to, "kept");
    expect(() => copyTree(from, to)).toThrow();
    expect(readFileSync(to, "utf8")).toBe("kept");
  });

  test("overwrites nothing an earlier run left", async () => {
    writeFileSync(join(home, SIGNED_REPORT), "earlier");
    await expect(runSigned(scripted([]).ports)).rejects.toThrow("earlier run");
    expect(readFileSync(join(home, SIGNED_REPORT), "utf8")).toBe("earlier");
    expect(existsSync(join(home, SIGNED_VAULT))).toBe(false);
  });

  test("passes a walk that keeps the data, and records each step", async () => {
    const { ports, opened } = scripted([
      appSaves(kept, "1.0.0"),
      "y",
      appSaves(kept, "v1.1.0"),
      "y",
      appSaves(consented, "1.2.0"),
      "y",
      appSaves(consented, "1.0.0"),
      "y",
    ]);
    const result = await runSigned(ports);
    expect(result.report).not.toContain("**FAIL:**");
    expect(result.passed).toBe(true);
    expect(result.reportPath).toBe(join(home, SIGNED_REPORT));
    expect(result.report).toContain("Rotli login items: com.rotli.breve\n");
    expect(result.report).not.toContain("com.example.unrelated");
    for (const title of ["first open", "in-app update", "update channel", "The downgrade"])
      expect(result.report).toContain(title);
    expect(opened).toEqual(Array(4).fill("rotli://open?id=wiki%2Fprojects%2Frehearsal-plan.md&kind=note"));
  });

  test("says what was skipped when the build has no channel", async () => {
    const result = await runSigned(
      scripted([appSaves(kept, "1.0.0"), "y", "1.1.0", "y", "skip", "1.0.0", "y"]).ports,
    );
    expect(result.passed).toBe(true);
    expect(result.report).toContain("REHEARSAL PASS** — not rehearsed: The update channel");
  });

  test("fails when a step rewrites a note, loses a future key or breaks the link", async () => {
    const result = await runSigned(
      scripted([
        appSaves(consented, "1.0.0"),
        "y",
        () => {
          flipByte(join(home, SIGNED_VAULT, PLAN_NOTE));
          writeFileSync(join(home, SIGNED_VAULT, ".rotli", "settings.json"), "{}");
          return appSaves({ theme: "rotli" }, "1.1.0")();
        },
        "n",
        "skip",
        "1.0.0",
        "y",
      ]).ports,
    );
    expect(result.passed).toBe(false);
    for (const why of [
      `${PLAN_NOTE} was rewritten`,
      `the vault's settings lost or changed ${FUTURE_KEY}`,
      `the app settings lost the key ${FUTURE_KEY}`,
      "the app settings lost the key updateChannel",
      "the rotli:// link did not open the note",
    ])
      expect(result.report).toContain(why);
  });

  test("fails a wrong version, a Switch that saved no yes, and a reported problem", async () => {
    const wrong = await runSigned(
      scripted([appSaves(kept, "1.0.0"), "y", "1.0.0", "y", "1.1.0", "y", "1.1.0", "y"]).ports,
    );
    expect(wrong.report).toContain("1.0.0 is not newer than 1.0.0");
    expect(wrong.report).toContain("no updateChannel record after Switch");
    expect(wrong.report).toContain("1.1.0 is not the older build, 1.0.0");

    rmSync(home, { recursive: true });
    mkdirSync(home);
    const stopped = scripted([appSaves(kept, "1.0.0"), "y", "fail the install button did nothing"]);
    const result = await runSigned(stopped.ports);
    expect(result.passed).toBe(false);
    expect(result.report).toContain("the install button did nothing");
    expect(stopped.asked).toHaveLength(3);
  });

  test("still writes a failing report when the answers stop", async () => {
    const result = await runSigned(scripted(["1.0.0"]).ports);
    expect(result.passed).toBe(false);
    expect(readFileSync(result.reportPath, "utf8")).toContain("stopped early: nobody answered");
  });
});

describe("the command line", () => {
  test("takes exactly one of its two shapes", () => {
    expect(parseCommand(["--signed"])).toEqual({ mode: "signed" });
    expect(parseCommand(["--unsigned", "--to", "B.app", "--from", "A.app"])).toEqual({
      mode: "unsigned",
      from: "A.app",
      to: "B.app",
    });
    for (const args of [
      [],
      ["--unsigned"],
      ["--signed", "--force"],
      ["--unsigned", "--from", "A.app"],
      ["--unsigned", "--from", "A.app", "--from", "B.app"],
    ])
      expect(parseCommand(args)).toBeNull();
  });
});
