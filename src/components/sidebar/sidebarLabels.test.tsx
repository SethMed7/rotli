import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// The sidebar's eyebrow labels under a host (host/registry.ts sidebarLabels):
// sentence case marks the sidebar (`data-labels`, proved in the browser by
// e2e/host-look.spec.ts), and the stylesheet drops the small caps on every
// eyebrow the sidebar draws.
test("the stylesheet drops the small caps on every sidebar eyebrow under sentence case", () => {
  const css = readFileSync(new URL("../../styles/notes.css", import.meta.url), "utf8");
  const rule = css.match(/\.sidebar\[data-labels="sentence"\] :is\(([^)]+)\) \{([^}]+)\}/);
  expect(rule?.[1]?.split(",").map((s: string) => s.trim())).toEqual([
    ".fsec",
    ".fsec-view",
    ".sb-home-dashboard-head",
  ]);
  expect(rule?.[2]).toContain("text-transform: none");
  // and those are the sidebar's only small caps
  const caps = [...css.matchAll(/([^{}]+)\{[^}]*text-transform: uppercase/g)].map((m) => m[1]!.trim());
  expect(caps.sort()).toEqual([".fsec", ".fsec-view", ".sb-home-dashboard-head"]);
});
