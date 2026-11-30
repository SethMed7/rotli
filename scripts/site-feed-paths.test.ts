import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Three rotli.co paths installed apps depend on must keep answering as they do
// today, whatever else the site redirects: the update check, Rotli Web, and the
// changelog that What's New opens. A redirect may only ever be page by page;
// one that catches any of these paths fails here instead of shipping.
const root = join(import.meta.dir, "..");
const caddyfile = readFileSync(join(root, "site", "Caddyfile"), "utf8");

const FEED = "/update/1.9.7/darwin/aarch64/latest.json";
const KEPT = ["/app/", "/app/index.html", "/app/assets/x.js", "/changelog/", "/changelog/1-9-7/"];

const globToRegExp = (glob: string) =>
  new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);

function matchers(): Map<string, RegExp[]> {
  const found = new Map<string, RegExp[]>();
  // a block matcher (`@name {` … `}`): its path lines are what it can catch
  let block: string | null = null;
  for (const line of caddyfile.split("\n")) {
    const opens = line.match(/^\s*(@\w+)\s*\{\s*$/);
    if (opens) {
      block = opens[1]!;
      continue;
    }
    if (block && /^\s*\}\s*$/.test(line)) {
      block = null;
      continue;
    }
    if (block) {
      const inner = line.match(/^\s*path\s+(.+)$/);
      if (inner) found.set(block, inner[1]!.trim().split(/\s+/).map(globToRegExp));
      continue;
    }
    const regexp = line.match(/^\s*(@\w+)\s+path_regexp\s+(?:\w+\s+)?(\S+)\s*$/);
    if (regexp) found.set(regexp[1]!, [new RegExp(regexp[2]!)]);
    const path = line.match(/^\s*(@\w+)\s+path\s+(.+)$/);
    if (path) found.set(path[1]!, path[2]!.trim().split(/\s+/).map(globToRegExp));
  }
  return found;
}

function redirects(): { source: string; catches: (path: string) => boolean }[] {
  const named = matchers();
  return caddyfile
    .split("\n")
    .map((line) => line.match(/^\s*redir\s+(\S+)/)?.[1])
    .filter((source): source is string => source !== undefined)
    .map((source) => {
      if (source.startsWith("@")) {
        const patterns = named.get(source);
        if (!patterns) throw new Error(`redir uses an undefined matcher ${source}`);
        return { source, catches: (path) => patterns.some((pattern) => pattern.test(path)) };
      }
      if (!source.startsWith("/")) return { source, catches: () => true }; // no matcher: every path
      const pattern = new RegExp(`^${source.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
      return { source, catches: (path) => pattern.test(path) };
    });
}

test("only the update check's own rule redirects the update path", () => {
  const catching = redirects().filter((rule) => rule.catches(FEED));
  expect(catching.map((rule) => rule.source)).toEqual(["@updateCheck"]);
});

test("no redirect catches Rotli Web or the changelog", () => {
  for (const path of KEPT)
    expect(
      redirects()
        .filter((rule) => rule.catches(path))
        .map((rule) => rule.source),
    ).toEqual([]);
});

test("Rotli Web keeps its own handler and the changelog keeps its pages", () => {
  expect(caddyfile).toMatch(/^\thandle \/app\/\* \{$/m);
  expect(existsSync(join(root, "site", "src", "pages", "changelog"))).toBe(true);
});
