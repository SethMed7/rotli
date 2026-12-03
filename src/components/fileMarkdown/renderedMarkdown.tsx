// A plain Markdown file rendered in the file surface (a .md without Rotli's id
// — a vault's MAP.md or README.md opened by its path), the way a note reads.
// Read-only through and through: a CodeMirror view carrying the note's own
// rendering extensions in reading mode, which never touches the editor's
// document buffer (editor/model.ts, what feeds the debounced save) and
// refuses every document change (editor/readOnlyDoc.ts). Wikilinks resolve
// against the same index notes use; links open as they do in a note.

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useRef } from "react";

import { blockRender } from "../../editor/blockRender";
import { CM_HOST, CM_SCROLL, CM_WRAP } from "../../editor/cmFrame";
import { codeHighlight } from "../../editor/codeHighlight";
import { noteFolderFacet } from "../../editor/imageSource";
import { linkOpener } from "../../editor/linkOpener";
import { listNumbering } from "../../editor/listNumbers";
import { livePreview, noteIdFacet } from "../../editor/livePreview";
import { READING } from "../../editor/readingMode";
import { refuseEdits } from "../../editor/readOnlyDoc";
import { tableRender } from "../../editor/tableRender";
import { useWikilinkIndex } from "../../editor/useWikilinkIndex";
import { splitProperties } from "../../lib/markdownFile";
import { RawFileText } from "../fileHeaderMarks";

export default function RenderedMarkdown({ fileId, text }: { fileId: string; text: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  useWikilinkIndex(viewRef);
  const { properties, body } = splitProperties(text);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const folder = fileId.includes("/") ? fileId.slice(0, fileId.lastIndexOf("/")) : "";
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: body,
        extensions: [
          refuseEdits,
          READING,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Markdown file, rendered" }),
          linkOpener,
          listNumbering,
          noteIdFacet.of(fileId),
          noteFolderFacet.of(folder),
          livePreview,
          blockRender,
          tableRender,
          codeHighlight,
        ],
      }),
    });
    view.scrollDOM.classList.add(CM_SCROLL);
    viewRef.current = view;
    return () => {
      viewRef.current = null;
      view.destroy();
    };
  }, [fileId, body]);

  return (
    <div className="md-file-view">
      {properties !== null && (
        <details className="md-file-props">
          <summary>Properties</summary>
          <RawFileText text={properties} />
        </details>
      )}
      <div className={CM_WRAP}>
        <div className={CM_HOST} ref={hostRef} />
      </div>
    </div>
  );
}
