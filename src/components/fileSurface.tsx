// The file surface — renders a surfaced binary (kind "file") IN-APP, in a pane,
// instead of shelling it to the OS. Covers audio/video (a real player), images
// (fit / 100% / ⌘±-and-pinch zoom with scroll-pan), pdf, Word documents (local
// DOCX editing with package-preserving saves), spreadsheets (xlsx/csv → EDITABLE grid
// when the root is writable, a read-only table otherwise),
// html (Preview in a sandboxed srcdoc iframe — scripts AND network egress
// blocked ⇄ Code, the raw source), and text; ANY other type falls back to an
// asset <iframe> (WKWebView previews most), then the "Open externally" escape
// hatch — now a dropdown (default app / Reveal in Finder / installed "Open
// with" apps) on the shared context-menu host. The file is the source of truth.

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import { DOCX_EDITABLE, DOCUMENT_CONVERTIBLE } from "../documents/kinds";
import { clamp } from "../lib/clamp";
import { PLATFORM } from "../lib/featurePolicy";
import { extOf, fileName, managedFileNote, tooLargeToView } from "../lib/fileKind";
import { kindOf, OPEN_WITH_BY_KIND } from "../lib/fileSurfaceKinds";
import { formatBytes } from "../lib/formatBytes";
import { hotkeyHint } from "../lib/hotkeyHint";
import { HTML_PREVIEW_CSP } from "../lib/htmlPreviewPolicy";
import {
  type FileStat,
  corpusFileBytes,
  corpusFileStat,
  corpusFileText,
  corpusNoteAbsolutePath,
  corpusOpenFile,
  corpusOpenFileWith,
  corpusOpenWithApps,
  corpusRevealFile,
  fileAssetUrl,
  isTauri,
} from "../lib/tauri";
import { deriveSheetFacts, describeShape, formatStamp, sizeLine, truncatedRowsNote } from "../sheets/facts";
import * as sheetKinds from "../sheets/kinds";
import { type SheetTable, parseWorkbook } from "../sheets/view";
import { type MenuSpec, useContextMenu } from "../state/contextMenu";
import { FileHeaderMarks, FileViewButton, HtmlViewModes, RawFileText } from "./fileHeaderMarks";
import { MarkdownViewModes, TextFileBody } from "./fileMarkdown/markdownModes";
import { OfficeMount } from "./fileOffice/officeMount";
import { officeEditability, probeOffice } from "./fileOffice/officeProbe";

/** The build, not the runtime, decides which native file actions exist: the
 * desktop twin lane runs this outside Tauri and must still see them. */
const DESKTOP = PLATFORM === "desktop";

export { kindOf } from "../lib/fileSurfaceKinds";

// Scale 1 = "actual size" in POINTS (natural px ÷ devicePixelRatio), matching
// Preview — a retina screenshot at 100% shows at its on-screen point size.

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;

/** Clamp a zoom scale into the sane band (garbage in → 1). */
export function clampZoom(s: number): number {
  if (!Number.isFinite(s) || s <= 0) return 1;
  return clamp(s, ZOOM_MIN, ZOOM_MAX);
}

/** The "fit" scale: contain the image in the body, but NEVER upscale past
 * actual size — a 32px icon stays 32px crisp instead of blurring to the pane. */
export function fitScale(natW: number, natH: number, bodyW: number, bodyH: number, dpr: number): number {
  const pw = natW / (dpr || 1);
  const ph = natH / (dpr || 1);
  if (pw <= 0 || ph <= 0 || bodyW <= 0 || bodyH <= 0) return 1;
  return Math.min(1, bodyW / pw, bodyH / ph);
}

/** One ⌘± / pinch zoom step — multiplicative, clamped. */
export function zoomStep(scale: number, dir: 1 | -1): number {
  return clampZoom(dir > 0 ? scale * 1.25 : scale / 1.25);
}

// the read-only sheet AND html paths read through corpus_file_bytes/_text —
// this mirrors the Rust-side cap so we can refuse HONESTLY instead of handing
// SheetJS a truncated zip (cryptic parse error), showing a silently cut CSV,
// or a Code view whose source ends mid-tag while Preview looks complete.
const READ_MAX_BYTES = 8_000_000;
/** One <pre> this long stays responsive; past it the view says it's the start. */
const TEXT_VIEW_BYTES = 2_000_000;

/** Build the html Preview srcdoc: the raw file text with a <base> injected so
 * relative URLs keep resolving against the file's asset URL (what the old
 * src= iframe did). Rendering via srcdoc instead of src is the point: an
 * asset-protocol response carries no CSP of its own, so a src= frame let
 * untrusted markup fetch REMOTE subresources (img/css/font beacons) the
 * moment it was previewed — a srcdoc document inherits the app CSP (local
 * schemes only, connect-src ipc), so it can't phone home. The <base> goes
 * after <head>/<html>/the doctype when present — never before a doctype,
 * which would flip the document into quirks mode. Exported for tests. */
export function htmlPreviewDoc(text: string, baseUrl: string): string {
  // the policy (and base) go BEFORE every author-controlled token — only a
  // leading doctype may precede them, so quirks mode never flips. Never
  // "after <head>": a regex finds <head> inside a comment too, and a policy
  // inside a comment protects nothing (adversarial review, 2026-09-22)
  const lead = `${HTML_PREVIEW_CSP}<base href="${baseUrl.replace(/"/g, "%22")}">`;
  // only the plain HTML5 doctype may precede it: a quoted ">" inside a
  // legacy doctype would otherwise end the match early and swallow the policy
  const doctype = /^\s*<!doctype\s+html\s*>/i.exec(text);
  if (!doctype) return lead + text;
  const at = doctype[0].length;
  return text.slice(0, at) + lead + text.slice(at);
}

// per-file SESSION memory for the two small view prefs — PaneTree unmounts the
// surface whenever its tab goes inactive (keyed by tab), so plain state would
// snap back to Preview / fit on every tab switch. Session-scoped and tiny.
const htmlModeMemo = new Map<string, "preview" | "code">();
const imgZoomMemo = new Map<string, "fit" | number>();

export function FileSurface({ paneId, fileId }: { paneId: string; fileId: string }) {
  const name = fileName(fileId);
  const kind = kindOf(name);
  const ext = extOf(name);
  const [url, setUrl] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [textCutOf, setTextCutOf] = useState<number | null>(null);
  const [tables, setTables] = useState<SheetTable[] | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  // null = probing; the probe decides editable vs read-only viewer for sheets
  const [stat, setStat] = useState<FileStat | null>(null);
  const [probed, setProbed] = useState(false);
  const [apps, setApps] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  // html files: Preview (sandboxed srcdoc iframe) ⇄ Code (the raw source) —
  // Preview first, and the pick survives tab switches (the session memo)
  const [htmlMode, setHtmlMode] = useState<"preview" | "code">(() => htmlModeMemo.get(fileId) ?? "preview");
  // a read-only sheet/html file past the byte cap: refuse honestly, never half-parse
  const [tooLarge, setTooLarge] = useState(false);
  const [converting, setConverting] = useState(false);
  const [conversionError, setConversionError] = useState("");
  // image zoom: natural px from onLoad, the body's size from a ResizeObserver,
  // and the mode — "fit" (contain, never upscale) or an explicit scale
  const [imgNat, setImgNat] = useState<{ w: number; h: number } | null>(null);
  const [imgZoom, setImgZoom] = useState<"fit" | number>(() => imgZoomMemo.get(fileId) ?? "fit");
  const [bodySize, setBodySize] = useState<{ w: number; h: number } | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sheetChromeRef = useRef<HTMLDivElement | null>(null);
  const documentChromeRef = useRef<HTMLDivElement | null>(null);
  const scaleRef = useRef(1);
  const openMenu = useContextMenu((s) => s.open);
  // the sheet Details panel (decision 2026-07-22, feature D): read-only derived
  // facts, computed lazily when the panel opens — nothing is ever stored
  const [details, setDetails] = useState(false);
  const [detailTables, setDetailTables] = useState<SheetTable[] | null>(null);
  const [detailsErr, setDetailsErr] = useState<string | null>(null);
  const [absPath, setAbsPath] = useState<string | null>(null);
  const [pathCopied, setPathCopied] = useState(false);
  const detailsRef = useRef<HTMLDivElement | null>(null);

  const sheetEditable = kind === "sheet" && officeEditability("sheet", ext, stat);
  const withheld = kind === "sheet" && sheetKinds.workbookWithheld(ext);
  const documentEditable = kind === "document" && officeEditability("document", ext, stat);

  useEffect(() => {
    let cancelled = false;
    let ownedUrl = "";
    const receiveUrl = (u: string) => {
      if (u.startsWith("blob:")) {
        if (cancelled) {
          URL.revokeObjectURL(u);
          return;
        }
        ownedUrl = u;
      }
      if (!cancelled) {
        if (u) setUrl(u);
        else setErr("couldn’t resolve the file");
      }
    };
    setUrl("");
    setText(null);
    setTextCutOf(null);
    setTables(null);
    setActiveSheet(0);
    setStat(null);
    setProbed(false);
    setErr(null);
    setHtmlMode(htmlModeMemo.get(fileId) ?? "preview");
    setTooLarge(false);
    setConverting(false);
    setConversionError("");
    setImgNat(null);
    setImgZoom(imgZoomMemo.get(fileId) ?? "fit");
    setDetails(false);
    setDetailTables(null);
    setDetailsErr(null);
    setAbsPath(null);
    setPathCopied(false);
    const fail = (e: unknown) => !cancelled && setErr((e as Error)?.message ?? "couldn't load the file");

    // the dropdown's "Open with …" entries — only what's actually installed
    corpusOpenWithApps()
      .then((a) => !cancelled && setApps(a))
      .catch(() => {});

    if (kind === "text") {
      // with no cap the read stopped at 200 KB and showed a long log as if
      // that were all of it: read a named amount, and say when it isn't all
      corpusFileStat(fileId)
        .catch(() => null)
        .then((s) => {
          if (cancelled) return;
          if (s && s.len > TEXT_VIEW_BYTES) setTextCutOf(s.len);
          return corpusFileText(fileId, TEXT_VIEW_BYTES).then((t) => !cancelled && setText(t));
        })
        .catch(fail);
    } else if (kind === "html") {
      // both modes render the SAME full text (Preview = srcdoc, Code = <pre>),
      // so stat first and refuse past the cap honestly — a capped read would
      // show a source cut mid-tag with no notice. The asset URL only feeds the
      // srcdoc <base> (relative-URL resolution), never the frame itself.
      fileAssetUrl(fileId, true).then(receiveUrl).catch(fail);
      corpusFileStat(fileId)
        .catch(() => null)
        .then((s) => {
          if (cancelled) return;
          if (s && s.len > READ_MAX_BYTES) {
            setTooLarge(true);
            return;
          }
          corpusFileText(fileId, READ_MAX_BYTES)
            .then((t) => !cancelled && setText(t))
            .catch(fail);
        })
        .catch(fail);
    } else if (kind === "sheet" || kind === "document") {
      void probeOffice(kind, ext, {
        stat: () => corpusFileStat(fileId),
        bytes: () => corpusFileBytes(fileId),
        text: () => corpusFileText(fileId, READ_MAX_BYTES),
        parse: parseWorkbook,
      })
        .then((result) => {
          if (cancelled) return;
          setStat(result.stat);
          setProbed(result.probed);
          setTooLarge(result.tooLarge);
          setTables(result.tables);
        })
        .catch(fail);
    } else {
      // audio / video / image / pdf / other → an asset:// URL for the tag
      fileAssetUrl(fileId, true).then(receiveUrl).catch(fail);
    }
    return () => {
      cancelled = true;
      if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    };
  }, [fileId, kind, ext]);

  // record the two view prefs into the session memo — the surface unmounts on
  // every tab switch, so this is what keeps Code mode / a zoom level sticky
  useEffect(() => {
    htmlModeMemo.set(fileId, htmlMode);
  }, [fileId, htmlMode]);
  useEffect(() => {
    imgZoomMemo.set(fileId, imgZoom);
  }, [fileId, imgZoom]);

  // image zoom: track the body's size so "fit" follows pane resizes
  useEffect(() => {
    if (kind !== "image") return;
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setBodySize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [kind]);

  // trackpad pinch — WKWebView delivers it as ctrlKey wheel events. A NATIVE
  // non-passive listener: React registers wheel passive, so preventDefault
  // (stopping the webview's own page zoom) only works this way.
  useEffect(() => {
    if (kind !== "image") return;
    const el = bodyRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // plain wheel keeps scroll-pan
      e.preventDefault();
      setImgZoom(clampZoom(scaleRef.current * Math.exp(-e.deltaY * 0.01)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [kind]);

  // svg naturalWidth is already CSS px — no retina halving for vectors
  const imgDpr = ext === "svg" ? 1 : window.devicePixelRatio || 1;
  const imgFit = imgNat && bodySize ? fitScale(imgNat.w, imgNat.h, bodySize.w, bodySize.h, imgDpr) : 1;
  const imgScale = imgZoom === "fit" ? imgFit : imgZoom;
  useEffect(() => {
    scaleRef.current = imgScale;
  }, [imgScale]);

  const onImageKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.key === "=" || e.key === "+") setImgZoom(zoomStep(imgScale, 1));
    else if (e.key === "-") setImgZoom(zoomStep(imgScale, -1));
    else if (e.key === "0") setImgZoom("fit");
    else if (e.key === "1") setImgZoom(1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // close the Details panel on outside click or Escape — quiet, keyboard-safe
  useEffect(() => {
    if (!details) return;
    const onDown = (e: MouseEvent) => {
      if (detailsRef.current && !detailsRef.current.contains(e.target as Node)) setDetails(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetails(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [details]);

  const toggleDetails = () => {
    const opening = !details;
    setDetails(opening);
    if (!opening) return;
    setPathCopied(false);
    // the canonical location comes from the corpus router EVERY open — it's the
    // one source that survives filings and renames (never copied anywhere)
    if (isTauri() && absPath === null) {
      corpusNoteAbsolutePath(fileId)
        .then(setAbsPath)
        .catch(() => setAbsPath(null));
    }
    // dims: the read-only viewer already parsed tables; the EDITABLE path never
    // did — inspect lazily now, fresh per surface, bounded by the same caps
    if (tables === null && detailTables === null && !detailsErr) {
      if (stat && stat.len > READ_MAX_BYTES) {
        setDetailsErr("too large to inspect here");
        return;
      }
      const load = sheetKinds.SHEET_BIN.has(ext)
        ? corpusFileBytes(fileId).then((b64) => parseWorkbook({ base64: b64 }))
        : corpusFileText(fileId, READ_MAX_BYTES).then((csv) =>
            parseWorkbook({ csv, delimiter: ext === "tsv" ? "\t" : "," }),
          );
      load
        .then(setDetailTables)
        .catch((e) => setDetailsErr((e as Error)?.message ?? "couldn't inspect the file"));
    }
  };

  const copyPath = () => {
    if (!absPath || !navigator.clipboard) return;
    navigator.clipboard.writeText(absPath).then(
      () => setPathCopied(true),
      () => {},
    );
  };

  const factTables = tables ?? detailTables;
  const facts = factTables ? deriveSheetFacts(ext, factTables) : null;

  const openExternally = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const editingDocument = kind === "document";
    const items: MenuSpec[] = [
      {
        kind: "action",
        label: editingDocument ? "Edit in default app" : "Open with default app",
        onClick: () => void corpusOpenFile(fileId),
      },
      { kind: "action", label: "Reveal in Finder", onClick: () => void corpusRevealFile(fileId) },
    ];
    const withApps = OPEN_WITH_BY_KIND[kind].filter((a) => apps.includes(a));
    if (withApps.length > 0) items.push({ kind: "sep" });
    for (const app of withApps) {
      items.push({
        kind: "action",
        label: editingDocument ? `Edit in ${app}` : `Open with ${app}`,
        onClick: () => void corpusOpenFileWith(fileId, app),
      });
    }
    const r = event.currentTarget.getBoundingClientRect();
    openMenu(r.left, r.bottom + 4, items);
  };

  const convertDocument = async () => {
    if (converting || !DOCUMENT_CONVERTIBLE.has(ext)) return;
    setConverting(true);
    setConversionError("");
    try {
      const { convertDocumentToManagedDocx } = await import("../documents/composition");
      await convertDocumentToManagedDocx(fileId);
    } catch (error) {
      setConversionError(error instanceof Error ? error.message : "Could not create an editable DOCX copy");
    } finally {
      setConverting(false);
    }
  };

  const loadingMedia =
    (kind === "audio" || kind === "video" || kind === "image" || kind === "pdf" || kind === "other") &&
    !url &&
    !err;
  const loadingText = kind === "text" && text === null && !err;
  // Preview needs the text (srcdoc) AND the asset URL (its <base>); Code just the text
  const loadingHtml =
    kind === "html" && !err && !tooLarge && (text === null || (htmlMode === "preview" && !url));
  const loadingSheet =
    kind === "sheet" && !withheld && !err && !tooLarge && (!probed || (!sheetEditable && tables === null));
  const loadingDocument = kind === "document" && DOCX_EDITABLE.has(ext) && !err && !tooLarge && !probed;
  const sheet = tables?.[activeSheet];

  return (
    <div className="file-surface">
      <header className="file-head">
        <span className="file-name" title={name}>
          {name}
        </span>
        <FileHeaderMarks {...{ kind, ext, stat, probed, tooLarge, sheetEditable, documentEditable }} />
        <span className="file-head-gap" aria-hidden="true" />
        {kind === "html" && !tooLarge && <HtmlViewModes mode={htmlMode} onChange={setHtmlMode} />}
        {kind === "text" && <MarkdownViewModes fileId={fileId} name={name} />}
        {kind === "image" && imgNat && (
          <button
            type="button"
            className="file-dims"
            title={`Toggle fit ⇄ actual size${hotkeyHint(" (⌘0 fit · ⌘1 100% · ⌘± zoom · pinch)")}`}
            onClick={() => setImgZoom(imgZoom === "fit" ? 1 : "fit")}
          >
            {imgNat.w}×{imgNat.h} · {Math.round(imgScale * 100)}%
          </button>
        )}
        {kind === "document" && documentEditable && (
          <div ref={documentChromeRef} className="file-document-chrome" />
        )}
        {kind === "pdf" && DESKTOP && (
          <button
            type="button"
            className="file-open-ext file-convert-pdf"
            title="Create a new editable DOCX copy locally; the PDF stays unchanged"
            disabled={converting}
            onClick={() => void convertDocument()}
          >
            {converting ? "Converting…" : "Convert to DOCX"}
          </button>
        )}
        {kind === "sheet" && (
          <div className="file-details" ref={detailsRef}>
            <button
              type="button"
              className="file-open-ext"
              aria-expanded={details}
              aria-haspopup="dialog"
              title="File facts — location, size, dates, format, and sheet dimensions"
              onClick={toggleDetails}
            >
              Details <span aria-hidden="true">▾</span>
            </button>
            {details && (
              <div className="file-details-pop" role="dialog" aria-label="File details">
                <dl className="fdp-list">
                  <dt>Name</dt>
                  <dd className="fdp-clip" title={name}>
                    {name}
                  </dd>
                  <dt>Where</dt>
                  <dd className="fdp-clip" title={absPath ?? undefined}>
                    {absPath ?? "—"}
                  </dd>
                  <dt>Size</dt>
                  <dd>{sizeLine(stat)}</dd>
                  <dt>Created</dt>
                  <dd>{formatStamp(stat?.createdMs)}</dd>
                  <dt>Modified</dt>
                  <dd>{formatStamp(stat?.modifiedMs)}</dd>
                  <dt>Format</dt>
                  <dd>
                    {facts
                      ? facts.delimiter
                        ? `${facts.format} · ${facts.delimiter}-separated · ${facts.encoding}`
                        : facts.format
                      : detailsErr
                        ? "—"
                        : "Inspecting…"}
                  </dd>
                </dl>
                {facts && (
                  <ul className="fdp-sheets">
                    {facts.sheets.map((s) => (
                      <li key={s.name}>
                        {facts.sheets.length > 1 && <span className="fdp-sheet-name">{s.name}</span>}
                        {describeShape(s)}
                      </li>
                    ))}
                  </ul>
                )}
                {managedFileNote(fileId) && <p className="fdp-note">{managedFileNote(fileId)}</p>}
                {detailsErr && <p className="fdp-note">⚠ {detailsErr}</p>}
                {absPath && (
                  <button type="button" className="file-open-ext fdp-copy" onClick={copyPath}>
                    {pathCopied ? "Copied" : "Copy path"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {DESKTOP && (
          <button
            type="button"
            className="file-open-ext"
            title={
              kind === "document"
                ? "Open in another document app, choose an app, or reveal in Finder"
                : "Open in the default app / reveal in Finder / open with…"
            }
            onClick={openExternally}
          >
            Open externally <span aria-hidden="true">▾</span>
          </button>
        )}
        {kind === "sheet" && sheetEditable && <div ref={sheetChromeRef} className="file-sheet-chrome" />}
      </header>
      {kind === "pdf" && conversionError && (
        <div className="file-conversion-banner" role="alert">
          {conversionError}
        </div>
      )}

      <div
        ref={bodyRef}
        className={
          kind === "sheet" && !tooLarge
            ? "file-body file-body-sheet"
            : kind === "image" ||
                kind === "pdf" ||
                kind === "other" ||
                kind === "document" ||
                (kind === "html" && htmlMode === "preview" && !tooLarge)
              ? "file-body file-body-fill"
              : "file-body"
        }
        // the image body takes focus (it's a scroll container anyway) so the
        // ⌘±/⌘0/⌘1 zoom keys land here, scoped to THIS pane — no global listener
        tabIndex={kind === "image" ? 0 : undefined}
        onKeyDown={kind === "image" ? onImageKeyDown : undefined}
        onMouseDown={kind === "image" ? (e) => e.currentTarget.focus() : undefined}
      >
        {err && (
          <p className="file-err" role="alert">
            ⚠ {err}
          </p>
        )}
        {(loadingMedia || loadingText || loadingHtml || loadingSheet || loadingDocument) && (
          <p className="file-loading">Loading…</p>
        )}

        {!err && kind === "audio" && url && (
          <div className="file-audio-wrap">
            <audio className="file-audio" controls preload="metadata" src={url} />
          </div>
        )}
        {!err && kind === "video" && url && (
          <video className="file-video" controls preload="metadata" src={url} />
        )}
        {/* image: a grid wrap centers it; overflow:auto on the body pans once it
            outgrows the pane. "fit" never upscales (small images stay crisp);
            an svg without intrinsic dims keeps the old fill-the-pane behavior. */}
        {!err && kind === "image" && url && (
          <div className="file-image-wrap">
            <img
              className={imgNat ? "file-image" : "file-image fill"}
              src={url}
              alt={name}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth > 0 && el.naturalHeight > 0)
                  setImgNat({ w: el.naturalWidth, h: el.naturalHeight });
              }}
              style={
                imgNat
                  ? {
                      width: (imgNat.w / imgDpr) * imgScale,
                      maxWidth: "none",
                      maxHeight: "none",
                      // past ~2× a photo blurs either way — keep pixel art crisp
                      imageRendering: imgScale > 2 ? "pixelated" : undefined,
                    }
                  : undefined
              }
            />
          </div>
        )}
        {/* pdf: WKWebView's built-in viewer in the frame. Focus treatment (#54,
            audit 2026-07): the frame takes focus when it loads (and via Tab),
            so space/arrows page the document without a blind click first. The
            real pdf.js viewer (pages/zoom/search) is a deferred feature project. */}
        {!err && kind === "pdf" && url && (
          <iframe
            className="file-pdf"
            title={name}
            src={url}
            tabIndex={0}
            onLoad={(e) => {
              // …but never steal focus from live typing in another pane
              const ae = document.activeElement as HTMLElement | null;
              const typing =
                ae && (ae.isContentEditable || ae.tagName === "INPUT" || ae.tagName === "TEXTAREA");
              if (!typing) e.currentTarget.focus();
            }}
          />
        )}
        {!err && kind === "text" && text !== null && (
          <>
            {textCutOf !== null && (
              <p className="file-loading">
                Showing the first {formatBytes(TEXT_VIEW_BYTES)} of {formatBytes(textCutOf)}.
              </p>
            )}
            <TextFileBody fileId={fileId} name={name} text={text} />
          </>
        )}

        {(kind === "document" || kind === "sheet") && (
          <OfficeMount
            kind={kind}
            ext={ext}
            fileId={fileId}
            paneId={paneId}
            probed={probed}
            editable={kind === "document" ? documentEditable : sheetEditable}
            tooLarge={tooLarge}
            withheld={withheld}
            error={err}
            chromeSlotRef={kind === "document" ? documentChromeRef : sheetChromeRef}
            converting={converting}
            conversionError={conversionError}
            convertDocument={() => void convertDocument()}
          />
        )}

        {/* html Preview: a SANDBOXED srcdoc iframe, same model as the ```html
            fence (blockRender.ts). srcdoc — never src over the asset protocol:
            an asset response carries no CSP, so a src= frame let untrusted
            markup load REMOTE subresources (img/css/font beacons) on open; a
            srcdoc document inherits the app CSP (local schemes only) and the
            empty sandbox (opaque origin, no scripts) refuses the rest. The
            injected <base> keeps relative URLs resolving like the old src=
            frame did (htmlPreviewDoc). Never loosen the sandbox — a .html in
            the notes folder is untrusted the moment anything is shared. */}
        {!err && kind === "html" && !tooLarge && htmlMode === "preview" && text !== null && url && (
          <iframe className="file-html" title={name} sandbox="" srcDoc={htmlPreviewDoc(text, url)} />
        )}
        {!err && kind === "html" && !tooLarge && htmlMode === "code" && text !== null && (
          <RawFileText text={text} />
        )}

        {!err && kind === "html" && tooLarge && <p className="file-loading">{tooLargeToView()}</p>}

        {!err && kind === "sheet" && !sheetEditable && tables && (
          <div className="file-sheet">
            {tables.length > 1 && (
              <div className="file-sheet-tabs">
                {tables.map((t, i) => (
                  <FileViewButton key={t.name} active={i === activeSheet} onClick={() => setActiveSheet(i)}>
                    {t.name}
                  </FileViewButton>
                ))}
              </div>
            )}
            {sheet?.truncated && (
              <div className="file-sheet-note">{truncatedRowsNote(sheet.rows.length, DESKTOP)}</div>
            )}
            <div className="file-sheet-scroll">
              {sheet && sheet.rows.length > 0 ? (
                <table className="file-table">
                  <tbody>
                    {sheet.rows.map((row, ri) => (
                      <tr key={ri}>
                        {/* the header row's rownum is the CORNER — pinned on both axes */}
                        <td className={ri === 0 ? "fsh-rownum fsh-corner" : "fsh-rownum"}>{ri + 1}</td>
                        {row.map((cell, ci) =>
                          // title: clipped cells (nowrap + ellipsis) reveal on hover —
                          // the read-only grid has no edit mode to peek into
                          ri === 0 ? (
                            <th key={ci} title={cell || undefined}>
                              {cell}
                            </th>
                          ) : (
                            <td key={ci} title={cell || undefined}>
                              {cell}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="file-loading">(empty sheet)</p>
              )}
            </div>
          </div>
        )}

        {/* universal fallback: let WKWebView preview anything else in an iframe */}
        {!err && kind === "other" && url && <iframe className="file-frame" title={name} src={url} />}
      </div>
    </div>
  );
}
