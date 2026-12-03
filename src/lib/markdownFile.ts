// A plain Markdown file in the file surface: how one is known, and how a
// leading block of another tool's properties is set apart from the text that
// renders (components/fileMarkdown/markdownModes.tsx). Pure.

import { frontmatterBlock } from "./frontmatterBlock";

export type MarkdownMode = "rendered" | "raw";

const MARKDOWN_EXTS = new Set(["md", "markdown"]);

/** True for a Markdown file by its name. */
export function isMarkdownName(name: string): boolean {
  const dot = name.lastIndexOf(".");
  return dot > 0 && MARKDOWN_EXTS.has(name.slice(dot + 1).toLowerCase());
}

/** The text with a leading frontmatter block set apart: a plain Markdown file
 * may carry another tool's properties, which read better raw than rendered. */
export function splitProperties(text: string): { properties: string | null; body: string } {
  const block = frontmatterBlock(text);
  if (!block) return { properties: null, body: text };
  return { properties: block.inner, body: text.slice(block.end).replace(/^\r?\n/, "") };
}
