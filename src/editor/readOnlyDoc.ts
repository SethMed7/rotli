// A document no transaction may change. The rendered Markdown file view
// (components/fileMarkdown/renderedMarkdown.tsx) carries it, so nothing a widget does — a
// checkbox click, an image link's heal — can alter the text it shows.

import { EditorState } from "@codemirror/state";

export const refuseEdits = EditorState.transactionFilter.of((tr) => (tr.docChanged ? [] : tr));
