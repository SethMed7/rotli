import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Installed apps' update feed and the stable Rotli.dmg link both resolve
// releases/latest/download/… in the releases repository, so which release is
// "latest" is a release decision, never GitHub's automatic choice.
const release = readFileSync(new URL("release.sh", import.meta.url), "utf8");
const helper = readFileSync(new URL("../.github/workflows/helper-release.yml", import.meta.url), "utf8");

function createCalls(source: string): string[] {
  return source
    .split(/\n(?=\s*gh release create)/)
    .slice(1)
    .map((chunk) => chunk.split(/\n\s*\n/)[0] ?? "");
}

test("a helper release can never become the releases repository's latest", () => {
  const calls = createCalls(helper);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain("--latest=false");
});

test("an app release always states whether it becomes latest", () => {
  const calls = createCalls(release);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain('"$LATEST_FLAG"');
  expect(release).toMatch(/--not-latest\)\s+NOT_LATEST=1 ;;/);
  expect(release).toMatch(/if \[ "\$NOT_LATEST" -eq 1 \]; then\n\s+LATEST_FLAG="--latest=false"/);
  expect(release).toMatch(/else\n\s+LATEST_FLAG="--latest"/);
});
