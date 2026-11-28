import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const checker = join(import.meta.dir, "check-code-shape.mjs");

async function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "rotli-code-shape-"));
  for (const [path, source] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    await Bun.write(target, source);
  }
  const proc = Bun.spawn([process.execPath, checker], {
    env: { ...process.env, ROTLI_CHECK_ROOT: root },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, code };
}

describe("code-shape checker", () => {
  test("accepts an acyclic production graph and ordinary tests", async () => {
    const result = await fixture({
      "src/model.ts": "export const value = 1;\n",
      "src/workflow.ts": "import { value } from './model'; export const result = value;\n",
      "src/workflow.test.ts": "test('works', () => {});\n",
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("cycle-free");
  });

  // Playwright loads src modules under Node, which refuses a JSON import
  // without the attribute (CI on #345: the Rotli Web lane failed to load).
  test("rejects a JSON import in src without its type attribute", async () => {
    const bare = await fixture({
      "src/data.json": "{}\n",
      "src/reader.ts": 'import data from "./data.json"; export const value = data;\n',
    });
    expect(bare.code).not.toBe(0);
    expect(bare.stderr + bare.stdout).toContain('src/reader.ts: a JSON import needs with { type: "json" }');
    const marked = await fixture({
      "src/data.json": "{}\n",
      "src/reader.ts": 'import data from "./data.json" with { type: "json" }; export const value = data;\n',
    });
    expect(marked.code).toBe(0);
  });

  test("rejects production import cycles", async () => {
    const result = await fixture({
      "src/one.ts": "import './two';\n",
      "src/two.ts": "import './one';\n",
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("module cycle");
  });

  test("rejects focused tests and hidden type errors", async () => {
    const result = await fixture({
      "src/unsafe.ts": "// @ts-" + "ignore\nexport const value: number = 'wrong';\n",
      "src/unsafe.test.ts": "test" + ".only('focused', () => {});\n",
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("focused or skipped tests");
    expect(result.stderr).toContain("@ts-ignore");
  });

  test("rejects focused Playwright specs", async () => {
    const result = await fixture({
      "e2e/onboarding.spec.ts": "test" + ".only('onboards', async () => {});\n",
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("e2e/onboarding.spec.ts: focused or skipped tests are not allowed");
  });
});
