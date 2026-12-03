// The file surface's Markdown seam: the Rendered ⇄ Raw pick in the header and
// the text body that follows it. The rendered view itself
// (renderedMarkdown.tsx) loads only when a Markdown file is shown rendered.

import { Suspense, lazy } from "react";
import { create } from "zustand";

import { type MarkdownMode, isMarkdownName } from "../../lib/markdownFile";
import { RawFileText, ViewModes } from "../fileHeaderMarks";

const RenderedMarkdown = lazy(() => import("./renderedMarkdown"));

// per-file SESSION memory, like the html Preview ⇄ Code pick: the surface
// unmounts on a tab switch, so plain state would snap back each time; nothing
// is saved, so a relaunch opens every file rendered again
const useMarkdownModes = create<{ modes: Record<string, MarkdownMode> }>(() => ({ modes: {} }));

/** A Markdown file's view mode (rendered first), or null for any other file. */
export function useMarkdownMode(fileId: string, name: string): MarkdownMode | null {
  const mode = useMarkdownModes((s) => s.modes[fileId] ?? "rendered");
  return isMarkdownName(name) ? mode : null;
}

const MARKDOWN_MODES = [
  ["rendered", "Rendered"],
  ["raw", "Raw"],
] as const;

function pick(fileId: string, mode: MarkdownMode): void {
  useMarkdownModes.setState((s) => ({ modes: { ...s.modes, [fileId]: mode } }));
}

/** The header's Rendered ⇄ Raw pair, in the html modes' button grammar; nothing
 * for a file that isn't Markdown. */
export function MarkdownViewModes({ fileId, name }: { fileId: string; name: string }) {
  const mode = useMarkdownMode(fileId, name);
  if (!mode) return null;
  return <ViewModes options={MARKDOWN_MODES} mode={mode} onChange={(next) => pick(fileId, next)} />;
}

/** A text file's body: the raw text, or a Markdown file rendered. */
export function TextFileBody({ fileId, name, text }: { fileId: string; name: string; text: string }) {
  const mode = useMarkdownMode(fileId, name);
  if (mode !== "rendered") return <RawFileText text={text} />;
  return (
    <Suspense fallback={null}>
      <RenderedMarkdown fileId={fileId} text={text} />
    </Suspense>
  );
}
