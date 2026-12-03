import type { ReactNode } from "react";

import { DOCX_EDITABLE } from "../documents/kinds";
import { PLATFORM } from "../lib/featurePolicy";
import { isBetaFileExt } from "../newItems/model";
import { sheetReadOnlyReason } from "../sheets/kinds";
import { BetaBadge } from "./betaBadge";
import { WEB_DOCX_COPY_HINT } from "./fileOffice/officeMount";

/** The status marks beside an open file's name: Beta while a Univer editor is
 * mounted, otherwise the reason editing is off. Never both — a read-only view
 * keeps its own label and no Beta mark (DESIGN.md, Required states). */
export function FileHeaderMarks({
  kind,
  ext,
  stat,
  probed,
  tooLarge,
  sheetEditable,
  documentEditable,
}: {
  kind: string;
  ext: string;
  stat: { writable: boolean } | null;
  probed: boolean;
  tooLarge: boolean;
  sheetEditable: boolean;
  documentEditable: boolean;
}) {
  if ((sheetEditable || documentEditable) && isBetaFileExt(ext)) return <BetaBadge />;
  // the Mac converts a PDF to an editable DOCX copy; the web says how to get one
  if (kind === "pdf" && PLATFORM !== "desktop")
    return (
      <span className="file-readonly" title={WEB_DOCX_COPY_HINT}>
        To edit, export a .docx copy in another app
      </span>
    );
  // EVERY read-only sheet says WHY editing is off, not just the read-only
  // root — .ods/.xls/oversize/failed-probe were silent (#53, audit 2026-07)
  if (kind === "sheet" && probed && !sheetEditable && !tooLarge) {
    const reason = sheetReadOnlyReason(stat, ext);
    return (
      <span className="file-readonly" title={reason.title}>
        {reason.label}
      </span>
    );
  }
  if (kind === "document" && probed && DOCX_EDITABLE.has(ext) && !documentEditable && !tooLarge) {
    return (
      <span className="file-readonly" title="Move this document into Assets to edit it locally.">
        read-only location
      </span>
    );
  }
  return null;
}

/** A file's view modes (html Preview ⇄ Code, Markdown Rendered ⇄ Raw): they
 * change rendering mode; they do not own tabpanels. */
export function ViewModes<T extends string>({
  options,
  mode,
  onChange,
}: {
  options: readonly (readonly [T, string])[];
  mode: T;
  onChange: (mode: T) => void;
}) {
  return (
    <div className="file-mode-tabs" role="group" aria-label="View mode">
      {options.map(([value, label]) => (
        <FileViewButton key={value} active={mode === value} onClick={() => onChange(value)}>
          {label}
        </FileViewButton>
      ))}
    </div>
  );
}

const HTML_MODES = [
  ["preview", "Preview"],
  ["code", "Code"],
] as const;

export function HtmlViewModes(props: {
  mode: "preview" | "code";
  onChange: (mode: "preview" | "code") => void;
}) {
  return <ViewModes options={HTML_MODES} {...props} />;
}

/** A text file's raw text, as the file surface shows it. */
export function RawFileText({ text }: { text: string }) {
  return <pre className="file-text">{text || "(empty file)"}</pre>;
}

/** HTML modes and sheet pages share the same pressed-state button grammar. */
export function FileViewButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={active ? "fsh-tab on" : "fsh-tab"}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
