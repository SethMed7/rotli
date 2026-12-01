// check:product-name — every "Rotli" a person reads either goes through the
// host words (src/host/registry.ts, src-tauri/src/app_identity.rs) or is
// listed in scripts/product-name-allowlist.json with the reason it stays.
// docs/architecture/host-seams.md, "Keeping the name honest".
//
// What it reads, and what it doesn't:
// - TypeScript and TSX under src/ (tests, fixtures and lanes aside), parsed
//   with the TypeScript compiler: string literals, every part of a template,
//   and JSX text. Comments never count. A bare lower-case token with no space
//   ("rotli", "rotli-settings") is an identifier, not words, and console
//   messages are for developers.
// - Rust under src-tauri/src/ (tests aside): string literals, read by line.
// - index.html's <title>.
// It doesn't read JSON assets (the Welcome catalog), CSS `content`, Markdown
// shipped as notes, or text a model writes. Those are listed in the contract.
//
// Screens a host shows: a host keeps Rotli's Settings whole, so a sentence in
// Settings, Appearance's theme family names, or an action's title (Keybindings
// lists every action) is on a host's screen whatever category the allowlist
// gives it. There only the categories in `hostScreens.categories` may stay;
// everything else goes through the host words. A category says why a word is
// Rotli's, not that a host never draws it, so it can't be the test.
//
// Two more things a host must never show, which the name rules above can't see
// (a URL and a key chord name no app):
// - Links to Rotli. A literal with Rotli's site or repository, and an import
//   of a name that holds such a link, must be listed under `links` with how it
//   stays off a host's screen. e2e/host-shortcuts-links.spec.ts clicks the
//   buttons; this stops a new one arriving unseen.
// - System-wide shortcut text. The chords are the `global: true` actions' own
//   defaults (src/keys/actions.ts). Text that names one must sit on the true
//   side of a `SYSTEM_SHORTCUTS` condition, because only that build registers
//   them (src/lib/appIdentity.ts).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript6";

import { formatChord } from "../src/keys/chords.ts";

export const ALLOWLIST = "scripts/product-name-allowlist.json";

const NAME = /\brotli\b/i;
// code tokens: a link scheme, an event or command prefix, a dot-folder, a
// file or package name, the website, an env var
const TOKEN = /rotli(?::\/\/|:[a-z]|[-_/@]|\.(?=\w))|[-_./@]rotli\b|\bROTLI_/gi;

/** The words in `text` that name the app, once code tokens are taken out. */
export function namesTheApp(text) {
  const words = text.replace(TOKEN, " ");
  if (!NAME.test(words)) return false;
  // a lone identifier-like token ("rotli", "rotliSection") is code
  return !/^[a-z0-9_$-]*$/.test(text.trim()) || /[A-Z]/.test(text.trim().charAt(0));
}

const isTestSide = (path) => /\.(test|fixtures|lane)\.tsx?$/.test(path) || /\/__tests__\//.test(path);

function walk(dir, keep, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, keep, out);
    else if (keep(path)) out.push(path);
  }
  return out;
}

const inConsole = (node) => {
  for (let at = node.parent; at; at = at.parent) {
    if (ts.isCallExpression(at)) {
      const callee = at.expression;
      return (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "console"
      );
    }
    if (ts.isBlock(at) || ts.isSourceFile(at)) return false;
  }
  return false;
};

const TEMPLATE_PARTS = new Set([
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.TemplateSpan,
  ts.SyntaxKind.TemplateExpression,
  ts.SyntaxKind.ParenthesizedExpression,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.BinaryExpression,
]);

/** A literal that is an action's `title`: `registerAction({ title: … })`.
 * Keybindings and the palette list every action, under a host too. */
export function isActionTitle(node) {
  let at = node.parent;
  while (at && TEMPLATE_PARTS.has(at.kind)) at = at.parent;
  if (!at || !ts.isPropertyAssignment(at) || at.name.getText() !== "title") return false;
  const object = at.parent;
  const call = object?.parent;
  return (
    !!call &&
    ts.isObjectLiteralExpression(object) &&
    ts.isCallExpression(call) &&
    ts.isIdentifier(call.expression) &&
    call.expression.text === "registerAction"
  );
}

const isClassName = (node) => ts.isJsxAttribute(node.parent) && node.parent.name.getText() === "className";

const isModuleName = (node) =>
  ts.isImportDeclaration(node.parent) ||
  ts.isExportDeclaration(node.parent) ||
  ts.isExternalModuleReference(node.parent) ||
  (ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword);

const parse = (path, source) =>
  ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

const lineOf = (file, node) => file.getLineAndCharacterOfPosition(node.getStart()).line + 1;

/** The text a person could read in `node`: a string literal, a template part or
 * JSX text; null for anything else, and for imports, class names, console
 * lines and literal types. */
function readableText(node) {
  let text = null;
  if (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node)
  )
    text = node.text;
  else if (ts.isJsxText(node)) text = node.text.replace(/\s+/g, " ").trim();
  if (!text || isModuleName(node) || isClassName(node) || inConsole(node)) return null;
  return ts.isLiteralTypeNode(node.parent) ? null : text;
}

/** Every readable text in one TypeScript source that `keep` takes. */
function readableWhere(file, keep, visitNode = () => {}) {
  const found = [];
  const visit = (node) => {
    const text = readableText(node);
    if (text && keep(text, node))
      found.push({ text: text.replace(/\s+/g, " ").trim(), line: lineOf(file, node), node });
    visitNode(node, found);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Every literal in one TypeScript source that names the app. */
export function tsLiterals(path, source) {
  return readableWhere(parse(path, source), namesTheApp).map(({ text, line, node }) => ({
    text,
    line,
    ...(isActionTitle(node) ? { actionTitle: true } : {}),
  }));
}

/** Rotli's own site and repository. */
const ROTLI_URL = /rotli\.co\b|github\.com\/SethMed7/i;
/** Names that hold a link to Rotli, or the words shared beside one. */
const LINK_NAMES = new Set([
  "ROTLI_REPO_URL",
  "ROTLI_WEBSITE_URL",
  "SITE_URL",
  "CHANGELOG_URL",
  "SHARE_CAPTION",
  "SHARE_MESSAGE",
  "feedbackUrl",
  "feedbackTarget",
]);

/** Every way one source points at Rotli: a URL in its text, or an import of a
 * name that holds one. */
export function linksToRotli(path, source) {
  const file = parse(path, source);
  const imports = (node, found) => {
    if (!ts.isImportSpecifier(node)) return;
    const name = (node.propertyName ?? node.name).text;
    if (LINK_NAMES.has(name)) found.push({ text: name, line: lineOf(file, node) });
  };
  return readableWhere(file, (text) => ROTLI_URL.test(text), imports).map(({ text, line }) => ({
    text,
    line,
  }));
}

/** The system-wide chords as copy writes them: the default of every
 * `global: true` action `source` registers. */
export function systemChords(source) {
  const chords = [];
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const value = (name) =>
        node.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === name)?.initializer;
      const chord = value("defaultChord");
      if (value("global")?.kind === ts.SyntaxKind.TrueKeyword && chord && ts.isStringLiteral(chord))
        chords.push(formatChord(chord.text));
    }
    ts.forEachChild(node, visit);
  };
  visit(parse("actions.ts", source));
  return chords;
}

const GATE = "SYSTEM_SHORTCUTS";
/** Words that promise a chord working outside the app, with no chord in them. */
const SHORTCUT_PROMISE =
  /system-wide shortcut|from any app|from anywhere|anywhere on your Mac|you summon with/i;
const isGate = (node) => ts.isIdentifier(node) && node.text === GATE;
const isAnd = (node) =>
  ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
/** Whether `condition` being true means the build registers the shortcuts. */
const asserts = (condition) =>
  isGate(condition) ||
  (ts.isParenthesizedExpression(condition) && asserts(condition.expression)) ||
  (isAnd(condition) && (asserts(condition.left) || asserts(condition.right)));
const denies = (condition) =>
  ts.isPrefixUnaryExpression(condition) &&
  condition.operator === ts.SyntaxKind.ExclamationToken &&
  isGate(condition.operand);

/** Whether `node` is only reached where the shortcuts are registered. */
function behindTheGate(node) {
  for (let at = node; at.parent; at = at.parent) {
    const parent = at.parent;
    if (ts.isConditionalExpression(parent)) {
      if (at === parent.whenTrue && asserts(parent.condition)) return true;
      if (at === parent.whenFalse && denies(parent.condition)) return true;
    }
    if (isAnd(parent) && at === parent.right && asserts(parent.left)) return true;
  }
  return false;
}

/** Text in one source that names a system-wide shortcut where a build without
 * them would still show it. */
export function ungatedShortcutText(path, source, chords) {
  const chord = new RegExp(`(?:${chords.join("|")})(?![A-Za-z])|⌥ Quick`);
  const names = (text) => chord.test(text) || SHORTCUT_PROMISE.test(text);
  return readableWhere(parse(path, source), (text, node) => names(text) && !behindTheGate(node)).map(
    ({ text, line }) => ({ text, line }),
  );
}

/** Whether `file`'s text is drawn on a screen a host shows (`hostScreens.files`:
 * a path, or a folder ending in "/"). */
export function onHostScreen(file, hostScreens) {
  return (hostScreens?.files ?? []).some((path) =>
    path.endsWith("/") ? file.startsWith(path) : file === path,
  );
}

/** Calls that read the host's name as a module loads: outside any function,
 * getter or method. The first read locks the registry, and a host's own
 * registration module may import Rotli modules before it registers, so only
 * the app's root module (MODULE_LOAD_READERS) may read it there. */
export const MODULE_LOAD_READERS = new Set(["src/app.tsx"]);
// every reader of the registry, so a module-load read of any of them is found
const NAME_READS = new Set([
  "productName",
  "inlineName",
  "appHost",
  "themeFamilyName",
  "welcomeCatalog",
  "welcomeLessonCount",
  "whatsNewSource",
  "rotliLinks",
  "thanksCardContent",
  "visibilityItems",
  "shownSetupOrder",
]);

export function moduleLoadReads(path, source) {
  const file = parse(path, source);
  const found = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node) || ts.isClassStaticBlockDeclaration(node)) return;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && NAME_READS.has(node.expression.text))
      found.push({
        call: node.expression.text,
        line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Every string literal in one Rust source that names the app, tests aside:
 * a `#[cfg(test)]` module is skipped to its closing brace. */
export function rustLiterals(source) {
  const lines = source.split("\n");
  const found = [];
  let skipDepth = 0;
  const braces = (line) => {
    const code = line.replace(/"(?:[^"\\]|\\.)*"/g, "").replace(/'.'/g, "");
    return (code.match(/\{/g)?.length ?? 0) - (code.match(/\}/g)?.length ?? 0);
  };
  for (const [index, line] of lines.entries()) {
    if (skipDepth > 0) {
      skipDepth += braces(line);
      continue;
    }
    if (
      /^\s*#\[cfg\(test\)\]/.test(line) &&
      /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/.test(lines[index + 1] ?? "")
    ) {
      skipDepth = 0;
      // the module's own line opens it
      continue;
    }
    if (
      index > 0 &&
      /^\s*#\[cfg\(test\)\]/.test(lines[index - 1] ?? "") &&
      /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/.test(line)
    ) {
      skipDepth = braces(line);
      continue;
    }
    const code = line.replace(/^\s*\/\/.*$/, "").replace(/\s\/\/[^"]*$/, "");
    if (/\b(?:e?println|log::\w+|tracing::\w+|debug_assert\w*|assert\w*)!\(/.test(code)) continue;
    for (const match of code.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
      const text = match[1];
      // "rotli: …" and "[rotli] …" open a developer log line on stderr
      if (/^(?:\{\} )?(?:rotli: |\[rotli\] )/.test(text)) continue;
      if (namesTheApp(text)) found.push({ text, line: index + 1 });
    }
  }
  return found;
}

/** Module-load reads of the host's name across src/, as failures. */
export function moduleLoadFailures(root) {
  const failures = [];
  for (const path of sources(root)) {
    const rel = relative(root, path);
    if (MODULE_LOAD_READERS.has(rel) || rel === "src/host/registry.ts") continue;
    for (const { call, line } of moduleLoadReads(path, readFileSync(path, "utf8")))
      failures.push(
        `${rel}:${line}: ${call}() runs as the module loads, which locks the host registry before a host that imports this module can register; read it inside a function or a getter`,
      );
  }
  return failures;
}

const sources = (root) =>
  walk(join(root, "src"), (p) => /\.tsx?$/.test(p) && !isTestSide(p) && !p.endsWith(".d.ts"));

/** The links to Rotli across src/, by file. */
export function scanLinks(root) {
  const byFile = {};
  for (const path of sources(root)) {
    const list = linksToRotli(path, readFileSync(path, "utf8"));
    if (list.length) byFile[relative(root, path)] = list;
  }
  return byFile;
}

/** Failures: a link to Rotli that `listed` (file → text → how it stays off a
 * host's screen) doesn't name, one listed that is gone, and one unexplained. */
export function rotliLinkFailures(found, listed = {}) {
  const failures = [];
  for (const [file, list] of Object.entries(found))
    for (const { text, line } of list)
      if (!(text in (listed[file] ?? {})))
        failures.push(
          `${file}:${line}: "${text}" points at Rotli; a host must never show it. Gate it (rotliLinks() or the host's own link) and list it under links in ${ALLOWLIST} with how`,
        );
  for (const [file, entries] of Object.entries(listed))
    for (const [text, how] of Object.entries(entries)) {
      if (!(found[file] ?? []).some((item) => item.text === text))
        failures.push(`${ALLOWLIST}: the link "${text}" is no longer in ${file}; remove it`);
      if (!how)
        failures.push(`${ALLOWLIST}: the link "${text}" in ${file} doesn't say how it stays off a host`);
    }
  return failures;
}

/** The browser twin's synthetic notes are vault content, not the shell. */
const DEMO_CONTENT = "src/services/demoCorpus.ts";

/** Ungated system-wide shortcut text across src/, as failures. */
export function shortcutFailures(root) {
  const chords = systemChords(readFileSync(join(root, "src/keys/actions.ts"), "utf8"));
  if (chords.length < 5) return [`src/keys/actions.ts: found only ${chords.length} system-wide chords`];
  const failures = [];
  for (const path of sources(root)) {
    const rel = relative(root, path);
    if (rel === DEMO_CONTENT) continue;
    for (const { text, line } of ungatedShortcutText(path, readFileSync(path, "utf8"), chords))
      failures.push(
        `${rel}:${line}: "${text}" names a system-wide shortcut a build may not register; show it only where ${GATE} is true`,
      );
  }
  return failures;
}

/** What names the app across the tree, by file. */
export function scan(root) {
  const byFile = {};
  const add = (path, list) => {
    if (list.length) byFile[relative(root, path)] = list;
  };
  for (const path of sources(root)) add(path, tsLiterals(path, readFileSync(path, "utf8")));
  for (const path of walk(join(root, "src-tauri/src"), (p) => p.endsWith(".rs") && !/_tests?\.rs$/.test(p)))
    add(path, rustLiterals(readFileSync(path, "utf8")));
  const html = join(root, "index.html");
  if (existsSync(html)) {
    const title = /<title>([^<]*)<\/title>/.exec(readFileSync(html, "utf8"));
    if (title && namesTheApp(title[1])) add(html, [{ text: title[1], line: 0 }]);
  }
  return byFile;
}

/** An entry's category and how many times its text may appear in the file:
 * "category" for once, or { category, count } for more. */
const entryOf = (value) => (typeof value === "string" ? { category: value, count: 1 } : value);

/** Failures: a literal the allowlist doesn't name, one that appears more often
 * than listed (so one listed "Rotli" can't cover a second), a listed one that
 * is gone or appears less often, and a reason that isn't one of the categories. */
export function productNameFailures(found, allowlist) {
  const failures = [];
  const categories = allowlist.categories ?? {};
  const allowed = allowlist.allowed ?? {};
  const hostScreens = allowlist.hostScreens ?? {};
  const keptOnHostScreens = new Set(hostScreens.categories ?? []);
  for (const [file, list] of Object.entries(found)) {
    const listed = allowed[file] ?? {};
    const seen = new Map();
    for (const { text, line, actionTitle } of list) {
      seen.set(text, (seen.get(text) ?? 0) + 1);
      if (!(text in listed) || seen.get(text) > entryOf(listed[text]).count) {
        failures.push(
          `${file}:${line}: "${text}" names the app outside the host words; route it through productName() or inlineName() (in Rust, app_identity::app_name() or product_name()), or list it in ${ALLOWLIST} with a category`,
        );
        continue;
      }
      const { category } = entryOf(listed[text]);
      if ((actionTitle || onHostScreen(file, hostScreens)) && !keptOnHostScreens.has(category))
        failures.push(
          `${file}:${line}: "${text}" is ${actionTitle ? "an action's title, which Keybindings lists" : "on a screen a host shows"}, so "${category}" can't keep it; route it through the host words (only ${[...keptOnHostScreens].join(", ")} stay there)`,
        );
    }
  }
  for (const category of keptOnHostScreens)
    if (!(category in categories)) failures.push(`${ALLOWLIST}: hostScreens names no category "${category}"`);
  for (const [file, texts] of Object.entries(allowed)) {
    const present = (text) => (found[file] ?? []).filter((item) => item.text === text).length;
    for (const [text, value] of Object.entries(texts)) {
      const { category, count } = entryOf(value);
      if (present(text) < count)
        failures.push(
          present(text) === 0
            ? `${ALLOWLIST}: "${text}" is no longer in ${file}; remove it`
            : `${ALLOWLIST}: "${text}" appears ${present(text)} time(s) in ${file}, not ${count}; lower its count`,
        );
      if (!(category in categories))
        failures.push(`${ALLOWLIST}: "${text}" in ${file} has no category "${category}"`);
    }
  }
  return failures;
}

if (import.meta.main) {
  const root = process.env.ROTLI_CHECK_ROOT ?? process.cwd();
  const found = scan(root);
  if (process.argv.includes("--list")) {
    console.log(JSON.stringify(found, null, 2));
    process.exit(0);
  }
  const allowlist = JSON.parse(readFileSync(join(root, ALLOWLIST), "utf8"));
  const failures = [
    ...productNameFailures(found, allowlist),
    ...moduleLoadFailures(root),
    ...rotliLinkFailures(scanLinks(root), allowlist.links),
    ...shortcutFailures(root),
  ];
  if (failures.length) {
    console.error(`check:product-name failed:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
    process.exit(1);
  }
  const count = Object.values(allowlist.allowed).reduce((n, texts) => n + Object.keys(texts).length, 0);
  console.log(
    `check:product-name ok — every other "Rotli" a person reads goes through the host words (${count} listed as Rotli's own), links to Rotli are listed and system-wide shortcut text is gated`,
  );
}
