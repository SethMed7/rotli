import { expect, test } from "bun:test";

import { EditorState } from "@codemirror/state";

import { refuseEdits } from "../editor/readOnlyDoc";
import { kindOf } from "./fileSurfaceKinds";
import { isMarkdownName, splitProperties } from "./markdownFile";

test("Markdown files are known by name; they stay the text kind underneath", () => {
  for (const name of ["MAP.md", "README.MD", "notes/plan.markdown"]) {
    expect(isMarkdownName(name)).toBe(true);
    expect(kindOf(name)).toBe("text");
  }
  for (const name of ["notes.txt", "md", "map.md.bak", "data.json"]) expect(isMarkdownName(name)).toBe(false);
});

test("another tool's properties are set apart; a file without them renders whole", () => {
  expect(splitProperties("# Map\n\n- one\n")).toEqual({ properties: null, body: "# Map\n\n- one\n" });
  expect(splitProperties("---\ntitle: Map\ntags: [a]\n---\n# Map\n")).toEqual({
    properties: "title: Map\ntags: [a]",
    body: "# Map\n",
  });
  expect(splitProperties("---\r\ntitle: Map\r\n---\r\n# Map\r\n").properties).toBe("title: Map");
});

test("the rendered view refuses every change to the text: a checkbox or a heal can't alter it", () => {
  const text = "# Map\n\n- [ ] one\n![x](lost.png)\n";
  const state = EditorState.create({ doc: text, extensions: [refuseEdits] });
  const toggled = state.update({ changes: { from: 10, to: 11, insert: "x" } }).state;
  expect(toggled.doc.toString()).toBe(text);
  const healed = state.update({ changes: { from: 0, to: state.doc.length, insert: "rewritten" } }).state;
  expect(healed.doc.toString()).toBe(text);
  // a selection still moves (links and reading need it)
  expect(state.update({ selection: { anchor: 3 } }).state.selection.main.head).toBe(3);
});
