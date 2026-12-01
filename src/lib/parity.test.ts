// TS↔Rust parity assertions — hand-written, never generated. The contract is
// scripts/fixtures/parity.json; src-tauri/src/parity_tests.rs asserts the same
// entries against the Rust constants, and scripts/check-parity.mjs keeps every
// fixture entry referenced by BOTH suites (each test below is named after its
// entry key). endpointLocality is behavioral: both sides run the same URLs
// through their own independent implementation.

import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

import {
  CLAUDE_BIN_CANDIDATES,
  CODEX_BIN_CANDIDATES,
  CURSOR_BIN_CANDIDATES,
  ANTIGRAVITY_BIN_CANDIDATES,
} from "../../breve-runtime/scripts/cli-paths";
import { ROTLI_KEYCHAIN_SERVICE, ROTLI_RESEND_ACCOUNT } from "../../breve-runtime/scripts/keychain-names";
import fixture from "../../scripts/fixtures/parity.json";
import { editableDocumentForAi } from "../ai/artifacts";
import { containsPrivateDataOverlap, endpointIsLocal, looksSecret } from "../ai/guard";
import { BOARD_LIMITS } from "../boards/validation";
import { MAX_EDIT_ACTIONS, MAX_EDIT_TEXT } from "../documents/aiEdit";
import { decodeDocx } from "../documents/codec/docx";
import { namedStyle } from "../documents/codec/paragraphStyles";
import { DOCUMENT_CONVERTIBLE_EXTS, DOCUMENT_EDIT_MAX_BYTES, DOCX_EDITABLE_EXTS } from "../documents/kinds";
import { NATIVE_IMAGE_EXTS } from "../editor/externalImageDrop";
import { noteImageLink } from "../editor/imageSource";
import { linkKey } from "../editor/wikilink";
import { bodyLinkTargets, metadataLinkTargets } from "../graph/linkTargets";
import { EMPTY_CANVAS_FILE } from "../jsonCanvas/model";
import { AI_KEYS, noteSlugify, noteStem } from "../memex/contract";
import { stampToMs, today } from "../memex/dates";
import { SECURE_NOTES_FOLDER, inSecureHome } from "../security/secureNotes";
import { BLOCK_MARKERS } from "../services/derive";
import { DEST, IMPORTED_FOLDER_ROLES, markerInPlace } from "../services/destinations";
import { BOARD_LANE, EMPTY_BOARD_FILE } from "../services/folderBoards";
import { canvasHome } from "../services/folderCanvases";
import { STORAGE_OFFICE_EXTS } from "../services/folderFileIo";
import {
  MANAGED_FILE_EXTS,
  MANAGED_MEMEX_LANE,
  MANAGED_PLAIN_LANE,
  managedCollisionName,
} from "../services/folderManagedFiles";
import { TEMPLATES_BRAIN_FOLDER } from "../services/templates";
import { VIEW_FOLDER_FORBIDDEN_CHARS } from "../services/viewTree";
import { SHEET_BIN, SHEET_EDIT_MAX_BYTES } from "../sheets/kinds";
import { workbookForAi } from "../sheets/view";
import { RAW_ROOT_PREFIX } from "../state/paneVaults";
import { AI_CREATORS, type AiBodyEdit, bodyEdit, consentedInsertRefusal } from "./aiEditPolicy";
import { STANDALONE_IDENTIFIER } from "./appIdentity";
import { CHAT_IMAGE_ASSET_EXTS, CHAT_IMAGE_ASSET_MAX_BYTES } from "./chatWork";
import { bytesRevision } from "./contentRevision";
import { SKIPPED_DIRS, VIDEO_EXTS } from "./fileKind";
import { localAiAllowedOverride } from "./frontmatterKeys";
import { RAW_IMMUTABLE_KEYS } from "./frontmatterRaw";
import { PAUSED_LABEL, PAUSED_MESSAGE, PAUSED_PROVIDERS } from "./lanePause";
import { PEOPLE_AREA } from "./librarianActions";
import { DEFAULT_PEOPLE_GROUPS, secureByName } from "./librarianRules";
import { permissionVerdict } from "./permissionVerdict";
import { type FrontmatterView, type MemexPerms, SECRET_BRAVE_SEARCH_API_KEY } from "./tauri";
import { chosenFeed, parseUpdateChannel } from "./updateChannel";

const entries = fixture.entries;

describe("parity.json ↔ TS constants", () => {
  test("byteRevisionVector", () => {
    const { bytes, revision } = entries.byteRevisionVector.value;
    expect(bytesRevision(new Uint8Array(bytes))).toBe(revision);
  });
  test("rawImmutableKeys", () => {
    expect<string[]>([...RAW_IMMUTABLE_KEYS]).toEqual(entries.rawImmutableKeys.value);
  });
  test("storageOfficeExts", () => {
    expect<string[]>([...STORAGE_OFFICE_EXTS]).toEqual(entries.storageOfficeExts.value);
  });
  test("managedFileRules", () => {
    expect({
      memexLane: MANAGED_MEMEX_LANE,
      plainLane: MANAGED_PLAIN_LANE,
      collisionSuffix: managedCollisionName("sample", ".docx", 2).slice("sample".length, -".docx".length),
      extensions: [...MANAGED_FILE_EXTS] as string[],
    }).toEqual(entries.managedFileRules.value);
  });
  test("pausedChatLanes", () => {
    expect(PAUSED_PROVIDERS).toEqual(entries.pausedChatLanes.value.providers);
    expect(PAUSED_LABEL).toBe(entries.pausedChatLanes.value.label);
    expect(PAUSED_MESSAGE).toBe(entries.pausedChatLanes.value.message);
  });

  test("documentEditMaxActions", () => {
    expect(MAX_EDIT_ACTIONS).toBe(entries.documentEditMaxActions.value);
  });

  test("documentEditMaxText", () => {
    expect(MAX_EDIT_TEXT).toBe(entries.documentEditMaxText.value);
  });

  test("appIdentity", () => {
    expect(STANDALONE_IDENTIFIER).toBe(entries.appIdentity.value.standaloneIdentifier);
  });

  test("updateChannel", () => {
    const { channel, accepted, refused, requests } = entries.updateChannel.value;
    const patched = (patch: Record<string, unknown>) => {
      const out: Record<string, unknown> = { ...channel };
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete out[key];
        else out[key] = value;
      }
      return out;
    };
    for (const patch of accepted) expect(parseUpdateChannel(patched(patch))).not.toBeNull();
    for (const patch of refused) expect(parseUpdateChannel(patched(patch))).toBeNull();
    const offer = parseUpdateChannel(channel);
    for (const { requested, readsChannel } of requests) {
      const consent = requested === null ? null : { id: requested, consentedAt: "2026-01-01T00:00:00.000Z" };
      expect(chosenFeed(offer, consent).kind === "channel").toBe(readsChannel);
      expect(chosenFeed(null, consent).kind).toBe("default");
    }
  });

  test("documentEditMaxBytes", () => {
    expect(DOCUMENT_EDIT_MAX_BYTES).toBe(entries.documentEditMaxBytes.value);
  });

  test("sheetEditMaxBytes", () => {
    expect(SHEET_EDIT_MAX_BYTES).toBe(entries.sheetEditMaxBytes.value);
  });

  test("sheetPackageExts", () => {
    expect([...SHEET_BIN]).toEqual(entries.sheetPackageExts.value);
  });

  test("docxPackageExts", () => {
    expect<string[]>([...DOCX_EDITABLE_EXTS]).toEqual(entries.docxPackageExts.value);
  });

  test("skippedDirs", () => {
    expect<string[]>([...SKIPPED_DIRS]).toEqual(entries.skippedDirs.value);
  });

  test("chatImageAssetExts", () => {
    expect(CHAT_IMAGE_ASSET_EXTS).toEqual(entries.chatImageAssetExts.value);
  });

  test("chatImageAssetMaxBytes", () => {
    expect(CHAT_IMAGE_ASSET_MAX_BYTES).toBe(entries.chatImageAssetMaxBytes.value);
  });

  test("peopleArea", () => {
    expect<string>(PEOPLE_AREA).toBe(entries.peopleArea.value);
  });

  test("defaultPeopleGroups", () => {
    expect<string[]>([...DEFAULT_PEOPLE_GROUPS]).toEqual(entries.defaultPeopleGroups.value);
  });

  test("aiCreators", () => {
    expect<string[]>([...AI_CREATORS]).toEqual(entries.aiCreators.value);
  });

  test("aiBodyEditCases", () => {
    for (const c of entries.aiBodyEditCases.value) {
      expect(bodyEdit(c.fields)).toBe(c.verdict as AiBodyEdit);
    }
  });

  test("permissionLineCases", () => {
    for (const c of entries.permissionLineCases.value) {
      expect({ fields: c.fields, verdict: permissionVerdict(c.fields) }).toEqual({
        fields: c.fields,
        verdict: c.verdict,
      });
    }
  });

  test("consentedInsertCases", () => {
    for (const c of entries.consentedInsertCases.value) {
      expect(consentedInsertRefusal(bodyEdit(c.fields)) !== null).toBe(c.refused);
    }
  });

  test("secureByNameCases", () => {
    for (const c of entries.secureByNameCases.value) {
      expect(secureByName(c.title, c.rel, c.keywords)).toBe(c.secure);
    }
  });

  test("secureNotesFolder", () => {
    expect<string>(SECURE_NOTES_FOLDER).toBe(entries.secureNotesFolder.value);
    expect<string>(DEST.secure).toBe(entries.secureNotesFolder.value);
  });

  test("secureHomeCases", () => {
    for (const c of entries.secureHomeCases.value) expect(inSecureHome(c.path)).toBe(c.secure);
  });

  test("stripMarkers", () => {
    expect<string[]>([...BLOCK_MARKERS]).toEqual(entries.stripMarkers.value);
  });

  test("nativeImagePickerExts", () => {
    expect([...NATIVE_IMAGE_EXTS]).toEqual(entries.nativeImagePickerExts.value);
  });

  test("templatesBrainFolder", () => {
    expect<string>(TEMPLATES_BRAIN_FOLDER).toBe(entries.templatesBrainFolder.value);
  });

  test("aiKeys", () => {
    expect<string[]>([...AI_KEYS]).toEqual(entries.aiKeys.value);
  });

  test("videoExts", () => {
    expect([...VIDEO_EXTS]).toEqual(entries.videoExts.value);
  });

  test("viewFolderForbiddenChars", () => {
    expect<string[]>([...VIEW_FOLDER_FORBIDDEN_CHARS]).toEqual(entries.viewFolderForbiddenChars.value);
  });

  test("emptyBoardScene", () => {
    expect(EMPTY_BOARD_FILE).toBe(entries.emptyBoardScene.value);
  });

  test("importedFolderRoles", () => {
    expect(IMPORTED_FOLDER_ROLES).toEqual(entries.importedFolderRoles.value);
  });

  test("importedMarkerInPlace", () => {
    for (const { marker, inPlace } of entries.importedMarkerInPlace.value)
      expect(markerInPlace(marker)).toBe(inPlace);
  });

  test("boardLane", () => {
    expect(BOARD_LANE).toBe(entries.boardLane.value);
  });

  test("boardLimits", () => {
    const limits: Record<string, number> = { ...BOARD_LIMITS };
    expect(limits).toEqual(entries.boardLimits.value);
  });

  test("documentConvertibleExts", () => {
    const exts: string[] = [...DOCUMENT_CONVERTIBLE_EXTS];
    expect(exts).toEqual(entries.documentConvertibleExts.value);
  });

  test("memexPerms", () => {
    // compile-time half: adding/removing a MemexPerms member breaks this literal
    const perms: Record<MemexPerms, true> = { "chats+inbox": true, "read-only": true };
    expect(Object.keys(perms).sort()).toEqual([...entries.memexPerms.value].sort());
  });

  test("frontmatterView", () => {
    // compile-time half: a FrontmatterView field change breaks this literal;
    // the Rust twin asserts the struct's serde wire keys against the same fixture
    const keys: Record<keyof FrontmatterView, true> = {
      id: true,
      created: true,
      updated: true,
      locked: true,
      secure: true,
      localAiAllowed: true,
      pinned: true,
      aiBodyEdit: true,
      fields: true,
    };
    expect(Object.keys(keys).sort()).toEqual([...entries.frontmatterView.value].sort());
  });

  test("keychainService", () => {
    expect(ROTLI_KEYCHAIN_SERVICE).toBe(entries.keychainService.value);
  });

  test("keychainAllowedAccounts", () => {
    expect(entries.keychainAllowedAccounts.value).toEqual([
      SECRET_BRAVE_SEARCH_API_KEY,
      ROTLI_RESEND_ACCOUNT,
    ]);
  });

  test("cliBinCandidates", () => {
    const claude: string[] = [...CLAUDE_BIN_CANDIDATES];
    const codex: string[] = [...CODEX_BIN_CANDIDATES];
    const cursor: string[] = [...CURSOR_BIN_CANDIDATES];
    expect(claude).toEqual(entries.cliBinCandidates.value.claude);
    expect(codex).toEqual(entries.cliBinCandidates.value.codex);
    expect(cursor).toEqual(entries.cliBinCandidates.value.cursor);
    const antigravity: string[] = [...ANTIGRAVITY_BIN_CANDIDATES];
    expect(antigravity).toEqual(entries.cliBinCandidates.value.antigravity);
  });

  test("secureOverlap", () => {
    const { source, matches, clean } = entries.secureOverlap.value;
    for (const outbound of matches) {
      expect({ outbound, overlaps: containsPrivateDataOverlap(outbound, [source]) }).toEqual({
        outbound,
        overlaps: true,
      });
    }
    for (const outbound of clean) {
      expect({ outbound, overlaps: containsPrivateDataOverlap(outbound, [source]) }).toEqual({
        outbound,
        overlaps: false,
      });
    }
  });

  test("looksSecure", () => {
    for (const { text, secret } of entries.looksSecure.value) {
      expect({ text, secret: looksSecret(text) }).toEqual({ text, secret });
    }
  });

  test("rawRootPrefix", () => {
    expect(RAW_ROOT_PREFIX).toBe(entries.rawRootPrefix.value);
  });

  test("noteImageLink", () => {
    for (const { wire, folder, link } of entries.noteImageLink.value) {
      expect({ wire, folder, link: noteImageLink(wire, folder) }).toEqual({ wire, folder, link });
    }
  });

  test("localAiAllowedCases", () => {
    const says = (value: boolean | null) => (value === null ? "unset" : value ? "grant" : "deny");
    for (const c of entries.localAiAllowedCases.value) {
      expect({ fields: c.fields, says: says(localAiAllowedOverride(c.fields)) }).toEqual({
        fields: c.fields,
        says: c.says,
      });
    }
  });

  test("wikilinkNavigation", () => {
    for (const { label, key } of entries.wikilinkNavigation.value.keys) {
      expect({ label, key: linkKey(label) }).toEqual({ label, key });
    }
  });

  test("wikilinkTargets", () => {
    for (const { body, targets } of entries.wikilinkTargets.value) {
      expect({ body, targets: bodyLinkTargets(body) }).toEqual({ body, targets });
    }
  });

  test("emptyCanvasFile", () => {
    expect(EMPTY_CANVAS_FILE).toBe(entries.emptyCanvasFile.value);
  });

  test("canvasHome", () => {
    for (const { folder, memex, home } of entries.canvasHome.value) {
      expect({ folder, memex, home: canvasHome(folder, memex) }).toEqual({ folder, memex, home });
    }
  });

  test("metadataLinkTargets", () => {
    for (const { fields, targets } of entries.metadataLinkTargets.value) {
      expect({ fields, targets: metadataLinkTargets(fields) }).toEqual({ fields, targets });
    }
  });

  test("endpointLocality", () => {
    for (const { url, local } of entries.endpointLocality.value) {
      // compare {url, verdict} pairs so a failure names the offending URL
      expect({ url, local: endpointIsLocal(url) }).toEqual({ url, local });
    }
  });

  // localMidnight is this side's own zone: the stamped day at local 00:00.
  test("noteDateStamps", () => {
    type Read = { stamp: string; fileMs?: number; expect: string; ms?: number };
    const { reads, days } = entries.noteDateStamps.value;
    for (const { stamp, fileMs, expect: kind, ms } of reads as Read[]) {
      const [y = 0, m = 1, d = 1] = stamp.trim().split("-").map(Number);
      const expected = {
        file: fileMs,
        asWritten: ms,
        localMidnight: new Date(y, m - 1, d).getTime(),
      }[kind];
      expect({ stamp, read: stampToMs(stamp, fileMs) }).toEqual({ stamp, read: expected ?? null });
    }
    for (const { nowMs, timeZone, day } of days) {
      expect({ timeZone, day: today(new Date(nowMs), timeZone) }).toEqual({ timeZone, day });
    }
  });

  test("noteFilenameSlugs", () => {
    for (const { title, slug } of entries.noteFilenameSlugs.value) {
      expect({ title, slug: noteSlugify(title) }).toEqual({ title, slug });
      expect(noteStem(title, "ignored-id")).toBe(slug);
    }
  });
});

test("secureOfficeAiView", async () => {
  for (const sample of entries.secureOfficeAiView.value) {
    const base64 = await readFile(new URL(`../../scripts/fixtures/${sample.file}`, import.meta.url), "utf8");
    const view =
      sample.kind === "docx"
        ? editableDocumentForAi((await decodeDocx(base64, sample.file)).document)
        : await workbookForAi(base64, sample.file);
    const tokens = Array.from(
      view
        .normalize("NFKC")
        .toLocaleLowerCase("en-US")
        .match(/[\p{L}\p{N}][\p{L}\p{N}'’-]{2,}/gu) ?? [],
    );
    expect(tokens).toEqual(sample.tokens);
    for (const passage of sample.viewContains ?? []) expect(view).toContain(passage);
  }
});

test("wordStyleLabels", () => {
  for (const { id, label } of entries.wordStyleLabels.value) {
    const style = namedStyle(id);
    const view = editableDocumentForAi({
      id: "style-fixture",
      title: "Style fixture",
      content: [
        {
          kind: "paragraph",
          paragraph: { runs: [{ text: "sample" }], ...(style ? { namedStyle: style } : {}) },
        },
      ],
    });
    expect(view).toBe(`[1] ${label}: sample`);
  }
});
