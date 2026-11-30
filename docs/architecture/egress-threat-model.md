# Egress threat model — can secure content reach a remote model?

Status: AUDITED, OPEN P0 (2026-08-10) · Audit + hardening · Companion to
[`../design/ai-visibility-matrix.md`](../design/ai-visibility-matrix.md) (the
policy) and [`../security/threat-model.md`](../security/threat-model.md) (the
app-wide model). This document is the **path inventory**: every route by which
bytes leave the machine, what stops secure content on each, and what did not.

## The question this document answers

The visibility matrix promises that a frontier/API model never receives a secure
note's **title, snippet, body, or search hit**. That promise is only as strong
as the layer that enforces it, so this audit asked one question in one adversarial
frame:

> Assume the TypeScript agent loop is **compromised or simply buggy**. It can
> invoke any Tauri command, with any arguments, in any order, ignoring every
> guard in `src/`. Can secure content — body, title, snippet, or the mere fact
> that the note exists — reach a remote provider through **any Rust path**?

That frame is not paranoia, it is where the trust boundary actually is.
`src/ai/` runs in the webview. The check scripts are static analysis. The
regex secret detector is a heuristic. **Rust is the only authority**, so Rust is
where every claim below is tested.

The answer, before the 2026-08-01 hardening: **yes, by nine distinct routes.**
The follow-up audit closed additional headless, root-registration, Breve, and
chat-taint paths, but found a more fundamental contradiction: the same webview
can read secure plaintext for the human editor and invoke generic remote-egress
commands. If that webview is actually hostile, it can paraphrase or encode the
plaintext and defeat every content-overlap detector. The current architecture
therefore does **not** prove non-disclosure under this document's hostile-webview
assumption. Shipping the absolute promise requires capability/process isolation
or trusted-side remote-context construction; the phrase ledger remains useful
defense in depth, not a security proof.

## What "remote" means

Re-derived at every seam, never accepted from a caller:

- `chat::endpoint_is_local` — a real loopback host, parsed as an IP. Anything
  unparseable is not local.
- `chat::model_is_local` — loopback **and** a registry-declared on-device
  provider (`mlx` / `llamacpp` / `ollama`). A frontier provider behind a
  localhost proxy is remote. Verified: the loopback check runs *before* the
  registry lookup, and a model entry cannot carry its own endpoint.
- Headless workspace agents (`rotli` CLI, `rotli-workspace` MCP) are remote for
  content policy even though the process is local.

## Provider-account execution policy (2026-09-01)

Interactive connected chat has exactly four executable official-client adapters:

| Lane | Execution boundary | Account boundary |
|---|---|---|
| Claude Code | Native allowlist resolves the official local `claude` executable. One-shot callers use print mode with `--safe-mode` and `--strict-mcp-config`, no ambient tools for text turns, a bounded model allowlist, and no session persistence. A desktop chat turn uses the stream-json control protocol instead ([ADR](../decisions/2026-09-28-claude-native-agent-protocol.md)): the same flags and allowlist, `--strict-mcp-config`, a scratch cwd, Rotli's tools as an in-process MCP server, and every tool permission decided in Rust. Every Claude spawn (chat, one-shot, model discovery, the Settings status probe) starts from a cleared environment plus an allowlist: OS basics, locale, proxy and CA variables, and `CLAUDE_CONFIG_DIR`, `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN` (`cli_isolation.rs`); a Claude Code or T3 session's `CLAUDECODE`/`CLAUDE_CODE_*` variables, `NODE_OPTIONS` and `ANTHROPIC_BASE_URL` never reach it | The user authenticates in the official client outside Rotli. Rotli presents no Claude login and never reads or stores Claude credentials |
| Codex | Native allowlist resolves the official local `codex` executable and invokes `codex exec` with a read-only sandbox, shell tool disabled, ephemeral state, and a bounded model allowlist. `--ignore-user-config` keeps `$CODEX_HOME/config.toml` out (its MCP servers, profiles, providers), and `-c` overrides turn off the skills catalog, a scratch-dir `AGENTS.md`, ChatGPT apps, plugins, remote plugins, sub-agents (`agents.enabled`, `multi_agent*`), `view_image`, image generation, goals, sleep and Codex's native web search (`cli_isolation::CODEX_ISOLATION_ARGS`); web access goes through Rotli's own tools and the chat's web setting instead; `NODE_OPTIONS`, `DYLD_*` and `LD_*` are removed from its environment. The lane refuses a Codex older than 0.147.0, a pre-release of 0.147.0, or one whose `codex-cli` version it can't read: 0.122.0 accepts `--ignore-user-config` and still starts `config.toml` MCP servers, and before 0.147.0 `view_image` can't be turned off (probed 2026-11-24; `scripts/probe-codex-isolation.sh` reruns the probe against any Codex with a fake model, no account). Still offered: code-mode `exec`, a JavaScript isolate with no file system, network, `require` or `fetch`, proven by an `exec` call that tries each; `apply_patch` (refused by the sandbox; its error confirms or denies a guessed line); `update_plan`; `request_user_input`; `$CODEX_HOME/AGENTS.md` still rides along as instructions; system (`/etc/codex/config.toml`) and managed config layers still load | The user authenticates in the official client outside Rotli. Rotli presents no OpenAI login and never reads or stores OpenAI credentials |
| Cursor · Code chat | Native allowlist resolves the official local `agent`/`cursor-agent` executable and speaks Cursor's documented ACP custom-client protocol. The process starts in read-only Ask mode from an empty temporary workspace; Rotli advertises no filesystem/terminal capability, supplies no MCP servers, rejects every permission request, and passes only an allowlisted model id (`grok-4.6` by default, or Cursor Auto). **Paused since 2026-11-24 (chat audit S6):** Cursor has no flag to skip `~/.cursor/mcp.json`, and an offline probe can't reach session start without a sign-in; a Cursor project folder for a Rotli scratch workspace holds MCP sign-in state for two of the user's ambient servers, so the agent may load them. Rust (`lane_pause.rs`, through the shared provider policy) and TS (`src/lib/lanePause.ts`, in `cliComplete` and `@cursor`) each refuse every Cursor turn, Settings test, Helper call and model discovery; the picker lists Cursor models as "Paused for a privacy check". Lift it once a signed-in probe proves no MCP tool reaches the model | The user runs `agent login` outside Rotli. Rotli presents no Cursor login and never reads or stores Cursor credentials. The lane is labeled for software work and never participates in Breve, organizer, image, or background execution |
| Antigravity | Google's official Antigravity **ACP agent** from the Agent Client Protocol registry, downloaded to a private folder only after its pinned SHA-256 and size verify, run with a private profile and host Google variables stripped, over ACP with no file-system or terminal capability and every permission request refused ([decision](../decisions/2026-09-03-antigravity-official-acp-lane.md)). The IDE's `agy` command and its login are never used | The agent's own Google sign-in, stored in the agent's private profile; Rotli never sees or stores a token, and sign-out deletes that profile |
| Direct Gemini API | **Not implemented.** Google documents AI Studio API keys and Vertex AI as authorized, separately billed routes; Rotli has neither transport nor credential slot | No Gemini API key is requested, read, or stored |

Each lane's "bounded model allowlist" is its static `CliSpec.models` plus the
ids that client itself reports as selectable (`provider_models.rs`, 2026-09-23).
Discovery carries no vault content — no prompt is ever sent — and every
reported id must match the strict argv id shape before it can run.

Google&rsquo;s Antigravity FAQ says third-party access through an Antigravity
login violates its terms, which is why Rotli never reuses the IDE&rsquo;s login
or its `agy` command. The lane that ships uses Google&rsquo;s own published ACP
agent with its own sign-in instead; the reasoning, including the FAQ text,
is recorded in the
[2026-09-03 decision](../decisions/2026-09-03-antigravity-official-acp-lane.md).

This is an implementation and release boundary, not a claim that copying
another application's architecture grants provider approval. OpenAI explicitly
[documents local and programmatic Codex use with ChatGPT
plans](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan).
Anthropic documents [`claude -p` / headless
mode](https://code.claude.com/docs/en/headless) and currently says
[third-party Agent SDK use may draw from subscription
limits](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan),
but its [legal guidance](https://code.claude.com/docs/en/legal-and-compliance)
also reserves third-party Claude.ai login or subscription-credential routing
for approved products. Rotli
does not implement provider login or credential handling; public distribution
of the subscription-backed Claude lane still requires the maintainer to retain
provider confirmation/approval. Without that confirmation, the release-safe
fallback is Claude API-key billing or disabling the Claude lane—not silently
routing a subscription.

Cursor explicitly [documents ACP as the interface for custom clients and
third-party editor integrations](https://cursor.com/docs/cli/acp), including
authentication through an existing Cursor login. Its
[Terms](https://cursor.com/en-US/terms-of-service) describe the Service as
software-development tooling;
Rotli therefore exposes Cursor only as an interactive software/code-chat lane
through ACP, never as a general background model service. Rotli does not rent,
resell, share, or proxy a Cursor account: each local user installs the official
client and authenticates their own account directly.

Cursor [documents Grok 4.6](https://cursor.com/docs/models/grok-4-6) in its model
pool, so it is Rotli&rsquo;s reviewed initial
Cursor default. Grok Bot is a separate persistent cloud-computer product whose
model selection Cursor manages; Cursor does not document it as an ACP or API
embedding route. Rotli therefore does not imitate or automate
[Grok Bot](https://cursor.com/docs/grok-bot).

An explicit `@claude`, `@codex`, or `@cursor` chat tag resolves only against an
enabled, authenticated, unblocked catalog. An optional `:model-id` must match
the same provider&rsquo;s allowlist. The tag stays in the durable transcript for
auditability, is stripped from the provider prompt, and the answer is stamped
with the provider and model. A tag never changes the chat&rsquo;s primary model.

Breve and scheduled/background jobs are local-only. The organizer is local by
default; the user may point it at a connected client (Claude, Codex, or
Antigravity — never Cursor) in Settings → Librarian, and that lane must also be
turned on in Connections or the organizer stays local (route 5). Provider-
backed image generation is disabled. Unsupported provider ids and retired
settings are discarded or rejected; they cannot become process arguments.

## The three content predicates

Everything in the tables below reduces to which question a seam asks.

| Predicate | Catches | Misses |
|---|---|---|
| `secret::looks_secure` | credential SHAPES — API keys, PEM, JWT, SSN, Luhn-valid PANs (never the fractional digits after `<digit>.`, so a board's float coordinates are not cards; 2026-10-13, parity fixture `looksSecure`) | ordinary private prose |
| `secret::protected_for_remote` | the above **+ markers**: `secure: true`, `local_ai_allowed:`, `secureContext: true` | prose whose markers were stripped |
| `secret::blocked_for_remote` | the above **+ the secure-prose ledger**; **everything** while the ledger is still warming at launch (fail closed) | prose that never entered the vault |
| `remote_block::remote_block` (chat lanes, 2026-10-15) | exactly `blocked_for_remote`, and it says which part refused (warming, secure-note text, or a secret shape). One exception the owner chose: a secret-**shaped** span the person typed themselves may go when they press **Send anyway**, carried as `consent` (their own messages). Secure-note markers and secure-prose echoes are never overridable | a compromised webview could claim consent for a secret-shaped span; it still can never forward secure-note text |

**The ledger is the new thing, and it is what made most of the fixes possible.**
Before it, Rust could only refuse text that ANNOUNCED itself. A secure note is
usually not secret-shaped — it is private because the user said so — so the
moment its frontmatter was stripped (which the ordinary editor read does, by
design) its prose was indistinguishable from any other sentence, and Rust had
no basis to refuse it. `src/ai/guard.ts` had answered this since the 2026-07
audit with `containsPrivateDataOverlap`, but only in TypeScript, on the side of
the boundary this audit assumes hostile.

The ledger gives Rust the missing memory. Every corpus walk hashes the verbatim
5-word phrases of every **secure** note into a process-local, never-persisted
set. Every egress seam then refuses outbound text that echoes one. It is fed by
the WALK rather than by a read on purpose: it must not matter which command the
caller used to obtain the bytes.

Tradeoff, stated plainly and without flattery: this is a **contiguous
verbatim-phrase** rule (≥5 tokens, ≥24 chars). It stops **bulk verbatim
copying** and nothing subtler. Chunking the prose into ≤4-word fragments,
paraphrase, translation, reordering the sentence, base64/rot13 — every one of
those defeats it, by design. It is emphatically **not** a covert-channel
defense. It is why the ledger is a LAYER, not the gate — the gate is
`read_for_ai`, which stops a remote model getting the prose in the first place.
The ledger exists for the narrower, concrete case the matrix made common on
2026-08-01: on-device models now read secure notes routinely, so secure prose is
legitimately in memory far more often than before, and the cheap, common mistake
— an injected loop pasting a note's paragraph into a URL — should not be the one
thing that works. The determined exfiltrator is stopped upstream, at the read, or
not at all.

---

## The full path inventory

Verdicts are as of this change. "GAP → FIXED" means the audit found it open and
this commit closes it; every fix carries a Rust test that drives the path the
way a compromised loop would.

### Model transports

| # | Path | Verdict | Enforced by |
|---|---|---|---|
| 1 | `chat_messages` → loopback model | SAFE | destination clamp (`endpoint_permitted`), then the local lane is unrestricted by design |
| 2 | `chat_messages` → remote HTTP / Gemini | **RETIRED** | `endpoint_permitted` now accepts only registered on-device loopback destinations; the remote HTTP compatibility transport was removed |
| 3 | `cli_complete` → `claude` / `codex` / `cursor` / `antigravity` | **GAP → FIXED** | native policy permits only the four official local clients before spec/binary lookup, then `blocked_for_remote`, binary/model allowlists, and inert argv/protocol fields apply; Cursor and Antigravity speak ACP with no file-system or terminal capability and deny permissions; the IDE `agy` command and a direct Gemini API are refused |
| 3b | `claude_session_run` → `claude` (native protocol) | SAFE (2026-09-28, [ADR](../decisions/2026-09-28-claude-native-agent-protocol.md)) | the same policy, `blocked_for_remote` on the system prompt and first message, and model/effort allowlist as route 3; then, because tool results no longer re-enter a rescanned prompt, `blocked_for_remote` on every tool call's arguments and every result (`claude_protocol.rs` `tool_call`), and `can_use_tool` allows only this turn's offered `mcp__rotli__*` tools |
| 4 | `generate_image` → any provider | **RETIRED** | the stable IPC command returns a native unavailable error before root/path resolution, credential lookup, or process spawn |
| 5 | Organizer → connected client | **OPT-IN** (2026-09-12, [ADR](../decisions/2026-09-12-librarian-connected-lane.md)) | `organizer_knobs::connected_lane` yields a lane only when `organizerModel` names claude/codex/antigravity AND `aiProviders[lane]` is true; the call rides `provider_lane::complete_blocking`, the same seam as route 3 (policy, `blocked_for_remote`, binary and model allowlists, child registry). Secure and locked notes are skipped before any prompt exists; legacy ids and Cursor parse to local |
| 6 | Organizer → local MLX | SAFE | `complete_local` is loopback by construction |

### Web lanes

| # | Path | Verdict | Enforced by |
|---|---|---|---|
| 7 | `web_search` — query to the explicitly selected DuckDuckGo or Brave adapter | **GAP → FIXED** | gate upgraded to `blocked_for_remote`; the query is capped at 512 chars; destinations are literal and redirect-free. Provider choice is per vault; connected models always have the web tools and the globe is the on-device model's per-chat switch (2026-09-29), never in a secure chat; Brave authentication is Keychain-only in Rust, and failures never fall through to a different provider |
| 8 | `web_fetch` — URL to any public host | **GAP → FIXED** | gate upgraded. SSRF containment (scheme, private-IP, same-host redirects, byte + 2048-char URL caps) was already solid and is untouched. A `#/route` link (2026-09-29) also fetches that route as a path on the SAME host, built only from the URL itself and vetted by the same gates; no new data leaves |
| 9 | `open_url` — URL to the OS browser | **GAP → FIXED** | had **no content gate whatsoever**. `url_openable` bounds the SCHEME, which stops an arbitrary app launch, but nothing bounded the payload. The webview can `invoke` it directly, so the agent loop's own `EGRESS_TOOLS` list never applied to it. It now asks the same question every other outbound lane asks |
| 9a | `private_browser_*` — address to an isolated native child webview | SAFE | user action only; `private_url` applies `blocked_for_remote` and an HTTP(S)-only parser before navigation. WebKit uses a non-persistent data store. The capability file targets the three Rotli-owned webview labels instead of the `main` window, so the remote guest receives no app IPC even if it reaches the development origin. The media controls (2026-09-28, `private_browser_media.rs`) read WebKit's playback state and evaluate only fixed script literals chosen by a Rust enum; nothing from the frontend or the page reaches `eval`, and no guest-to-app channel exists. Claude FM, when the person picks it as the ambient source, is the same kind of page opened on one fixed address (`https://clau.de/radio`, a constant in `src/lib/ambient.ts`) and never shown; a person's own YouTube station (2026-10-01) is that page on an address rebuilt from a validated video or playlist id, always `https://www.youtube.com/watch?…` (`src/lib/youtubeStation.ts`, re-parsed on every load), still behind `private_url`; a tab tucked into the player is an existing tab's page kept alive, hidden |
| 9c | `share_text` — a short line and one link to the macOS share sheet (2026-10-15, `share_sheet.rs`) | SAFE | an egress-free OS hand-off: Rotli sends nothing over a network; the sheet opens only from the thank-you card's Share click and nothing leaves until the person picks a service in it. Because the webview names the words, the lane is still bounded like `open_url`: at most 280 characters, one https link, and `blocked_for_remote` on both (declared in `gatedEgressSites`). The words are a fixed constant (`SHARE_MESSAGE`, `SITE_URL`) with nothing personal in them |
| 9b | `pinned_site_*` — a pinned https site in its own persistent child webview (2026-10-01) | SAFE | user click on a pin only; the address is the person's own and passes `blocked_for_remote` and an https-only parser; navigation stays http(s); downloads refused. Unlike 9a its WebKit store persists (one per pin, by random id, macOS 14+), which is the point — the person stays signed in — and is never shared with Rotli's webview, another pin, or a private tab. No capability names the guest. Removing the pin deletes its store |

### Update feeds

| # | Path | Verdict | Enforced by |
|---|---|---|---|
| 9d | The opt-in update channel's feed (`update_channel_check` / `update_channel_install`) | SAFE (only when a build carries a channel and the person said yes) | the channel is build config, pinned by `check:security` and absent in this repository; Rust reads its endpoints only for a request naming the build's own channel id, and the webview names it only after a saved yes ([`update-channels.md`](../operations/update-channels.md)); https only, verified with the updater's own key; no vault data is sent |

### Retrieval — how a model learns what exists

| # | Path | Verdict | Enforced by |
|---|---|---|---|
| 10 | `corpus_read_ai` (read by id) | SAFE | `read_for_ai` — locality re-derived in Rust; frontmatter, detector, name, and secure-home location all classify a read, including plain CSV/text reached through the note path; refusals quote nothing |
| 11 | `corpus_readable_ids` (batch probe) | SAFE | the exact same `read_for_ai` per id; bodies never returned |
| 12 | `corpus_search` + TS filter | **GAP → FIXED** | Rust supplied the verdict, **TypeScript applied it**. A loop that skipped the probe got the titles and snippets of every matching secure note. New `corpus_search_ai` applies `read_for_ai` per hit **in Rust**, before anything crosses the boundary — one round trip instead of two, so it is also faster |
| 13 | `corpus_list` / `corpus_reference_notes` → knowledge map | **GAP → FIXED** | same shape: secure TITLES reached the map through a TS-side filter. New `corpus_notes_ai` filters in Rust |
| 14 | `corpus_read` / `corpus_file_text` / `corpus_file_bytes` | **MITIGATED, NOT CLOSED** | these are the USER's editor lanes and cannot refuse the user their own notes. `corpus_read` returns the **frontmatter-stripped** body. The ledger is warm before commands run and blocks verbatim overlap at Rust egress seams, but a hostile webview that obtained the plaintext can transform it before invoking those seams. This is the unresolved trust-boundary contradiction described above |
| 15 | Workspace `notes list` / `search` / `query` / `read` | SAFE | `read_for_ai(id, false)` per item, filter-before-truncate |
| 16 | Workspace `list` and Main/view references — files and folders | **GAP → FIXED** | Folder metas pass `agent_listable`; file and board metas and references also pass `file_is_protected`, so secure-home and keyword-protected titles and paths never appear in remote listings or projections. Board reads and edits repeat the check |
| 16a | Remote relay connector | SAFE | every response is produced by the same workspace dispatcher and `read_for_ai`/write gates; the outbound transport adds no alternate corpus reads, starts only by explicit user action, serializes disconnect/vault switch against in-flight dispatch and delivery, binds separate client/device credentials to their minted relay base, bounds the complete response envelope, and logs no frames |
| 16b | AI search and listing rows (`corpus_search_ai`, `corpus_notes_ai`, workspace `list`/`search`/`query`, `rotli folders list`) | **GAP → FIXED** (reviews of PR #267, 2026-11-09, twice) | rows came from the walk cache and were then gated by reading the current file, so a note secure when walked and public by the time of the check carried the secure version out: first its title and snippet, and after the first fix still its shelf (`folderId`), dates, and the synthetic shelf folders. `corpus_ai_rows.rs` now takes only an id: `approved` is the one read the gate passes, and `note_row_for_ai` / `search_row_for_ai` build every field from it with the walk's own `note_row` / `reference_row`; `folders_for_ai` lists walked directories plus the shelves of the rows shown. A hit the approved bytes no longer match is dropped; a fuzzy hit stays only when the index saw the same bytes. Guards: a fixture with a private value in every content-derived field, asserted absent from the whole serialized answer through the app's commands and the CLI, and a source test that no AI row builder takes a cached row or spreads one (a syntax tripwire only; the fixtures are the proof). A board or a file keeps its own lane (`row_for_ai`: built from its path once the AI file policy allows it, a board's scene judged too), and every listing rebuilt in that review has a mixed-vault test (note, board, file). Rotli Web's twin (`createWebAiCorpus`) builds each row from the one `getNote` read its verdict uses; its test puts a private value in every content-derived field of the stale summary and hit, and `scripts/check-web-ai-rows-mutation.mjs` (run by the tooling lane) plants the spread `{ ...summary, title, snippet }` in a scratch copy and requires that test to fail |
| 16c | Hard-linked files | **GAP → FIXED** (reviews of PR #267, 2026-11-09, three times) | a hard link has no link to follow, so a vault file that was a second name for a file outside the vault passed every path check. Every read of a vault file's contents by Rust code built for macOS goes through `fsutil::open_own_file` / `read_own_text` / `read_own_bytes` / `read_own_sidecar` or `containment::open_sidecar`, which require a regular file with one name on the descriptor the bytes come from: notes, boards, sheets, documents, attachments, images, chat transcripts, the organizer's notes and area indexes, the memex reader, document conversion (which converts a private copy), Breve's briefs, watchlist and logs, Rotli Helper's reads, and Rotli's own content-bearing sidecars (settings, the brain and AI-edit journals, views, chat folders, `users.json`, the id index, AI file grants, `.gitignore`, `.obsidian` settings). Where a sidecar's content is used, a read that fails is an error the caller passes on, never an empty default; where only its presence or a switch is (`users.json` during vault detection, the route's `librarianMcp` switch, AI file grants, `.obsidian` folder names, the Librarian switch, the rebuildable id index), a failed read counts as absent or off, which fails closed. Settings that can't be read stop classification, organising and filing with `SETTINGS_UNREADABLE`, shown in Librarian Activity, and the secure-keyword check then treats every name as secure; a later settings save never copies a hard-linked settings file's words into the vault (`keep_unreadable_settings`). The walk and the Helper's walk leave hard-linked files out and say so (`CorpusList.skipped`, the Helper's `vault_walk` with `skipped: true`); the sidebar, search, and an open note show one calm notice, and Rotli never repairs a file. A note the previous walk knew keeps its id → path entry when it is skipped, so a tab already open on it reads the hard-link refusal, not "note not found" (fourth review). Agent and AI listings don't carry the skipped paths. Residual: `webview_path` checks the link count by path (`symlink_metadata`) before the asset protocol reads the file by path, not on the descriptor the protocol reads, so a file swapped for a hard link between the check and the read is served (a time-of-check/time-of-use race, for images shown in a note). A folder Rotli Web opens directly through the browser's file access can't see link counts. Guard: `check:vault-reads` fails the build on any other raw read in production Rust unless it is marked `// raw read (<category>): <reason>` with one of five categories (identity, outside-vault, import, private-output, dir-sync) and within `scripts/vault-read-allowlist.json`'s count for that file and category (40 reads in 23 files; code built only for other platforms is out of scope) |
| 16d | Rotli Web's AI reads and writes (`createWebAiCorpus`) | **GAP → FIXED** (second review of PR #267) | `read` gave its verdict on one `getNote` answer and returned the body and revision of another; `write` and `frontmatter` had the same shape. Every web AI entry point now decides and answers from one read, and a write also refuses when the note's revision is no longer the one read. Guard: every entry point is run against a notes service that alternates public and secure answers, from either phase, and the test pins the list of entry points. The row test and its mutation check are in 16b |
| 16e | Prompts built from UI state or ungated reads | **GAP → FIXED** (reviews of PR #267) | the Librarian listed People notes from the UI's note index (no secure flag in the Mac app) and took the open note from the editor; Hand to AI took its title from an ungated read; a chat's conversation notes read the note through the editor's lane. Each now reads through the gate for the model in use: the Librarian's note, tags and highlighted passage from `approvedNote`, its People notes from `corpus_librarian_ai` (which reads only the notes under `wiki/People`, and since the sixth review leaves out every secure one) and its areas from walked directories; Hand to AI's title and words from one approved read; conversation memory from `memoryNoteFor`, which refuses and writes nothing when the note turned secure mid-turn. Every reader that sends a note's text first waits for the editor's save in flight (`flushNote` waits for the note's save queue, keeping on until the note is saved or 10 seconds pass: it resolves only when the last write that landed carries the note's newest edit, and otherwise rejects with the save's error or with "Still saving", without cancelling the save; fifth and sixth reviews. Since the seventh review a note has at most one write on its way to the disk: one past 8 seconds only makes the note say so, and nothing is started beside it, so a model is never sent a version an older write could still replace. Since the eighth, a read that started before the editor's newest state (a write of Rotli's own landing, or a newer read) is dropped rather than taken in as saved (`services/noteReads.ts`); since the ninth, a dropped or cancelled read that may have seen a newer version is followed by a fresh read, every path that hands a note's text to the editor is numbered (the note query and its title twin, `/ai`'s adoption, and the save queue's own reads), and a save answered after a newer version was read takes that version in) and checks that the approved read is the version the editor saved (`savedVersionMismatch`); otherwise nothing is sent (fourth review). Guards: 16g, and `check:architecture` fails when a prompt-building module imports a reading hook or the note index from `services/hooks` |
| 16f | A note's policy changing while a mutation waits for its lock | **GAP → FIXED** (reviews of PR #267) | policy was checked before waiting for the note lock. Every note mutation now takes the lock through `lock_note(rel, dest, Authority)`, and the authority's policy (Filer, Model, Agent; Person by stated policy) is checked inside the lock. Guards: competing-writer tests for `locked` and `secure` through filing, a field write, and an agent move; a source test that no corpus module takes a plain file lock outside its named sidecars |
| 16g | Note text reaching a model request outside the approved read | **GAP → FIXED** (third review of PR #267, 2026-11-09) | three reviews each found another path. The send boundary (`CompleteReq`, `chatMessages`, `chatMessagesStream`, `cliComplete`, the native session and its tool-result lane) accepts only `PromptText`, built by `prompt`/`joinPrompt`/`promptJson`/`fixed` from source literals and typed pieces; note-derived text exists only as `ApprovedText`, whose one constructor is private to `ai/approvedRead.ts`; the person's words are `PersonText`, a model's `ModelText`, everything else `ExternalText`. In Rust the organizer's transport takes only a `ModelPrompt`, made only from a `Cleared` note. What this is: it makes the model-bound paths enumerable and stops accidental misuse; it is not a proof against code written on purpose to get around it. Guards: the compiler; `check:prompt-brands`, which reads the code with the TypeScript compiler (fourth review) and fails on a cast to a brand (through any alias, or to a type holding one), a type guard asserting one, an `any` flowing where one is expected, `prompt` called rather than used as a tag, `fixed` on anything but a literal, a reshape that ignores its text, an open constructor used by a module not listed for that constructor (by resolved symbol: renamed and namespace imports and re-exports included), and test support imported outside tests; each bypass the fourth review found is a negative fixture. Since the fifth review it also fails on `satisfies` claiming a brand the value doesn't carry, a brand-typed default parameter from `any`, an `any` anywhere inside a `promptJson` value (an `as const` object spread with `any` included), an overload signature claiming a branded return, `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck` outside tests, a `.d.ts` under `src/` that names a brand, and JavaScript under `src/`; each is a negative fixture. Limits, what it doesn't catch (each tried against the check, fifth review): a branded value overwritten through a wider view (`Reflect.set`, `Object.defineProperty`, or a cast to `Record<string, unknown>` or `unknown[]` followed by a write), a `.d.ts` outside `src/` (a module augmentation or an ambient type in a dependency), and code outside `src/` that the app imports; a Rust `NoteSnapshot` is protected by a source tripwire, not privacy. Out of scope: the development-only agent bridge's replies |
| 16h | History carrying on-device-only text to a remote model | **GAP → FIXED** (fourth review of PR #267, 2026-11-10) | an on-device Librarian could read a secure person's name and repeat it; switched to a remote model, the next send carried that reply in its history, and a short name passes the Rust backstop (`remote_block_given`) even with the secure note in the ledger. The gate now says when it passed something only because the reader is on-device (`onDeviceOnly` on every AI row, hit and read; Rust `only_on_device`, the same judgement a remote reader gets). A Librarian conversation built from such a read is marked on-device only for good: a remote send is refused before anything is read or sent ("This conversation includes notes only an on-device model can read. Start a new one to use …", with one action), the live host refuses the call too, and "Open in Chat" opens a chat born secure-context. A chat marks itself the same way on every gated read path (read, search, memory search, memory read, the knowledge map), not only for reads it recognised as secure; Hand to AI reads as a remote-class reader and refuses a marked read. Writes from a marked conversation: 16i. Residual, documented: a note that was public when read and is made secure later is not revoked from a conversation's history |
| 16i | Writes from a conversation marked on-device only | **GAP → FIXED** (fifth and sixth reviews of PR #267, 2026-11-10) | a marked chat's conversation notes were written into an ordinary note, which a remote model's search and read then returned (fifth review); closing or replacing a marked Librarian conversation while its reply was on the way unmarked it, so the late reply wrote its People note or rule unprotected; a note made secure between a message and the memory pass had its notes written into a new ordinary note; a chat file saved with CRLF line endings lost its mark on reopen (sixth review). The rule: anything written from a marked turn is itself protected, or isn't written. A turn's protection is captured when it is sent and read (the Librarian's `TurnProtection`, frozen on the reply; the chat's `turnMark`, raised only by that turn's own reads) and every write of the turn goes by it; no writer asks the conversation again, and a missing or replaced conversation writes nothing. Conversation notes go only into a secure note (the attached note when it is secure, or a memory note created secure through the app's secure lane), with protection accumulated from every read in the memory pass before anything is composed or written; otherwise nothing is written and the chat says once "This chat’s notes weren’t saved: …". The chat's note button creates its note secure; host tools create notes secure and refuse documents, artifacts and boards in a secure context; the chat file carries `secureContext: true` from the first marked read, and the mark is read by one written grammar TypeScript and Rust share (`scripts/fixtures/protection-marks.json`, run by `src/lib/protectionMarks.test.ts` and `src-tauri/src/protection_mark.rs`: Windows line endings, a byte-order mark, a blank first line, an unclosed header, `key : true`, an indented or repeated key, `TRUE`), which says marked wherever it can't be sure (seventh review: the two sides disagreed). TypeScript's `protectionMark`, Rust's chat reader, its native note read (`doc_from_text`, which had left the mark out), its AI read gate, the walk's `walked_secure` (search, the Helper's ledger, and the refusal of an unprotected PDF copy) and the egress marker scan (`secret.rs`, line by line) use it (eighth review: the last two read only the canonical line). The fixture runs against the walk; the egress scan is held to miss no case whose mark is on a line naming the key (a header that never closes and names no key is the grammar's own caution, which a line scan of outbound text can't apply). So its title and transcript stay out of remote listings and reads (row 22); "Open in Chat" opens a chat born that way. A marked Librarian reply writes nothing (no rules, People notes, groups, answers or proposals), says "Nothing from this conversation was written: …" and shows "Start a new conversation". Secure People are left out of the Librarian's listing for every model (`librarian_listing`), so listing People never marks a conversation; only the note it reads can, and a new conversation starts without that context. A reply that would make a note for someone who already has one (a protected person the listing left out) is checked locally first, by name, against the People notes and each one's own read, and, only when no People note has that name, against any protected note by that name (a note made secure leaves People for the secure home; eighth review), each judged by its own fresh read, never a listing's summary (ninth review), failing closed: a protected one is neither changed nor duplicated, and the person is told "That person’s note is protected, so the Librarian can’t change it" (seventh review). Leaving People out isn't name redaction: a secure person's name can still reach the model through the open note's own text, tags and links, and through the person's own rules and groups. There is no transcript export, and the captured-source tool exists only on the development-only agent bridge. Guards: `src/chatMemory/protectedWrites.test.ts`, `memoryProtection.test.ts`, `src/editor/librarianProtection.test.ts`, `librarianConversation.test.ts`, `src/services/librarianPeople.test.ts`, `src/memex/crlfChats.test.ts`, `src/lib/protectionMarks.test.ts` with its Rust twin, and `check:owners` (no `markedConversation`, settlement reads only the turn's protection, the chat surface reads its live mark only where a turn captures it, and no hand-written frontmatter match outside the shared parser). Still Seth's to confirm: leaving secure People out of the Librarian (the alternative to marking a conversation from its first turn) |
| 16j | The Librarian route's own surfaces (`rotli mcp --librarian`, development builds only) | **GAP → FIXED, awaiting re-review** (review of 2026-11-09, findings #2, #3, #6, #7, #8; fixed 2026-11-12; four independent reviews of PR #295 found gaps in those fixes; the index and log were redesigned after the third, and the fourth's findings closed the same day) | the route's index and log kept a line about a note after it turned secure, and search returned it (#2). Three independent reviews of PR #295 found each hardening of note-based pages (withdrawing lines, recognising pages by Rust-written markers, a stricter metadata merger) opened another gap: a hand-imported note carrying the markers was adopted and overwritten, a U+FEFF-wrapped alias leaked, the merger's flow-key scan deleted a person's summary, and discovery read every file while a page was missing. Seth redesigned it (2026-11-12): the index and log are no longer notes but Rotli's own sidecars, `.rotli/librarian/index.jsonl` (`{id, summary}`) and `log.jsonl` (`{at, text, ids}`), outside the walk and so never listed, searched, placed in Main or read as notes; writes name notes by id and refuse an id the agent can't read; `librarian_index_read` renders each entry only while every note it names passes `read_for_ai` now, under the note's live title, re-checking stored text, so a note that turns secure drops out without anything being rewritten. Discovery, `pages.jsonl`, markers, withdrawal and the `librarian_page` key are gone; the raw metadata merger is dev's again. The review of 7f542f5b found four more gaps, closed the same day: an id derived from a path could follow the path to another file (only a note carrying its own id in its frontmatter is indexed, logged or rendered); text naming another note that turned secure kept its name public (an entry whose text contains the title or an alias of a note the agent can't read was refused on write and hidden on render, failing closed; since 2026-11-23 the write refusal is gone, because it told the agent a hidden note with that name exists: text records the readable notes it names and hides once one of them turns hidden, see row 16k). Residual, accepted by Seth on 2026-11-23: a summary or log line that names a note which is already hidden now saves, and later Librarian sessions see that text; it no longer confirms that the note exists. The writer typed the name (it could put the same words in an ordinary note), and a build from before this change skips rows that record their named notes. Also accepted (2026-11-23): a summary, log line or capture source quoting five or more consecutive words of a secure note verbatim is still refused by the secure-prose guard, which confirms such an exact, word-for-word guess (row 16k); a forged row with extra fields rendered (rows parse strictly); and `remove` wrote rows for secure or missing ids (it takes only an entry the index holds, for a readable note). It also found that reading keys only Rust writes in Rust's spelling alone had turned typed denials into grants in shipped features (an indented `local_ai_allowed: false` allowed secure on-device reads, an indented `ai_edit: false` allowed edits): `created_by`, `ai_edit` and `local_ai_allowed` now go through one rule in Rust and TypeScript (`frontmatter_keys.rs` `owned_key`, `frontmatterKeys.ts` `ownedKey`, used by `aiEditPolicy.ts` and the web vault's reader): any spelling that doesn't grant denies, only Rust's spelling grants, a denial wins, values trim with JavaScript's set; guarded by `the_keys_rust_owns_are_read_only_through_the_shared_parser` and the parity fixtures `aiBodyEditCases` and `localAiAllowedCases`. A repeated `librarian_link` handed back a pending proposal, reason and target, that `librarian_review` hides (#3): a repeat now matches kind, note, folder, `targetId`, the target's title and the note's revision, and is returned only when review would show it; a link target must be the exact title of a readable page. A hand-made copy of an enabled vault kept the switch (#6): consent is now `librarianMcp` plus `rotli librarian on`, recorded against the vault folder's device and inode (`.rotli/librarian-consent.jsonl`, through `open_sidecar`), so a copy at a new path or at the old one starts off. Apply trusted `proposals.jsonl` (#7): it applied a link to a target that had turned secure, built `[[target]]` from the stored text, and kept no revision; it now checks every stored field like the tool arguments, refuses a stored note title that isn't the note's own (a decoy title naming another note), re-resolves `targetId` through the gate, builds the link from the page's exact title, and refuses when the note has changed since. Tool schemas were advice only (#8): `handle_mcp_with` now checks every call on both servers against the tool's input schema before it runs (`mcp_arguments.rs`); an explicit `null` for `arguments` and a fractional number for an `integer` refuse. Guards: `workspace_librarian_index_tests.rs` (the redesigned index and log), `workspace_librarian_review_tests.rs` (one reproduction per finding, each watched failing on the earlier code), `workspace_librarian_tool_limits_tests.rs` (an undeclared and an over-length argument for every tool of both servers, and a test that fails on any schema keyword the checker doesn't enforce). Residuals: index or log text that refers to a note in other words than its title or an alias; notes known only by their path can't be indexed; "Librarian index"/"Librarian log" notes an earlier development build wrote, which stay ordinary notes; approval (see "Residual risk") |
| 16k | Path spellings an agent lane compared one way (`rotli` CLI and MCP workspace, the agent bridge) | **GAP → FIXED**, with a timing residual open (Codex re-checks of PR #302, 2026-11-20; every case reproduced on 1.9.4) | each check compared one spelling: an exact lower-case prefix for the secure homes and the leaf name for keywords. On a Mac's disk `wiki/_ſecure` is `wiki/_secure`, so its folder, notes, boards and files were listed, searched and counted; the keyword `Straße` missed `STRASSE`; a keyword on a parent folder left everything under it listed; and a public note's shelf or path-shaped id named secure-home paths, `..`, `.`, `//`, `\`, or a symlink into the secure home in `folderId` and folder rows. The rule is now one function, `CorpusStore::protected_path` (`corpus_protected_path.rs`): it reads `\` as a separator, drops `.` and empty components, refuses `..`, resolves symlinks against the vault root, folds every component the way APFS compares names (NFD, full case folding, NFC), and protects the path when any component, as written or as resolved, is a secure home or holds a secure keyword. It fails closed when a symlink can't be resolved or leaves the vault, or the keyword settings can't be read. A workspace agent's own store sets its agent lane, so its AI gates (`file_is_protected`, which `judge_for_ai` and `file_for_ai` ask, the row builder's `agent_row`, and `read_doc_for_ai`'s `agent_doc`) ask it too: a row whose path-shaped id is protected or unclean, or whose own folder is, is refused; a shelf `folderId` that isn't clean or is protected falls back to the note's own folder; and `origin`, the folder an archived or trashed note came from (Rotli writes it on the move), is shown only when it is clean and unprotected (Opus review of PR #304). An agent store reads the keywords and resolves the vault root once per call, keeps each directory's entries and each path's verdict, and drops them when the store's change generation moves. `agent_listable`, which only agent lanes call, asks it before any wire prefix or note id can redirect the path. The app's own store, the sidebar, the Librarian and the organizer keep their checks unchanged. Every id, shelf, origin, journal path and path-shaped frontmatter value is judged by `names_protected_path`: as written, unquoted, unwrapped from `[[…]]`, and after every `:` (any `word:` prefix, any number of them: `evil:`, `x:y:`), and a secure home matches as a run of components anywhere in a path, so a trashed or archived copy (`trash/wiki/_secure/…`, `Archive/wiki/_secure`) stays protected (review threads on PR #304, 2026-11-21); since the rule anchors a secure home at the path's start (final check of PR #304, B3: `shelf: "wiki/_secure/x"`, `id: default:wiki/_secure/x` and the like walked past it); a URL or other value that names no protected path stays visible in query `metadata`. A path-shaped id in Main and named views passes the same id check as a row; note history shows a journal row's `path` only when the rule allows it (else the note's current path) and drops keys this build doesn't know; query `metadata` keeps a path-shaped frontmatter value (a shelf, an origin) only when the rule allows it; and a move refused for a locked linker names that note only when the agent may read it (Opus re-check of PR #304). Guard: `workspace_agent_surface_tests.rs`, a behaviour harness. It seeds one vault with a decoy in every place a protected name can hide (secure-home and keyword folders, other spellings, a public note whose id, shelf or origin names a protected path, a Main and view reference, a journal row, a locked secure linker), calls every tool the workspace MCP server and the Librarian route list and every command `rotli help` names, and fails when a protected name appears in any answer or error, when a call never reached the vault, or when a tool or command has no entry (so a new one is covered the day it lands); a second pass asks every id-taking tool for protected items in other spellings and through a symlink. `rotli_open` (it launches the app) and the document tools (they ask the running app) are checked through their payload builder and the bridge's gate. Supporting tests: `corpus_protected_path_tests.rs` (generated spellings, separators, dot segments, symlinks, a differential against the checks it replaced, and a field classification of `NoteMeta`, `NoteDoc` and `FolderMeta` at any visibility). The source scan there is a secondary lint, not the guard. Existence oracles (the follow-up to PR #304, 2026-11-23; every case reproduced on 1.9.5): an agent could not see a protected name but could still tell a protected item that exists from a missing one by its answer: `rotli_note_attachments` resolved a link to a protected file that existed and so took a different reading than for a missing one; `rotli_move_note` into a secure home named a secure namesake through its `(2)` alias and moved the note there; `rotli_create_folder scope=disk` said a folder inside a secure home was already there and created ones that weren't; `rotli_read_board`, `rotli_move_note` and every other id-taking tool said a protected item was secure where a missing one was not found, and a hard-linked secure note's read error named its path; search fetched four times the limit, gated, then truncated, so a short page counted the hidden matches ranked first; a query clause matched the metadata before the hidden values were removed; history matched journal rows by path, showing another (secure) note's edits made when it lived at that path; the document bridge judged `file` against the open vault while the app opened it as written, prefix included, and answered a protected document as secure; the Librarian refused, and silently dropped its own log lines for, text naming a hidden note's title or alias; and a Main move or removal found a hidden reference that `rotli_list_main` doesn't show. Now every id an agent names passes one admit gate, `Workspace::admit` (`workspace_unseen.rs`), before any tool reads, judges or writes it: protected, hidden, refused by the remote read gate, or absent, it answers `note not found: <id>` word for word and changes nothing; a target folder, a new folder's parent and name, and a Librarian filing are refused when the rule protects them, existing or not; search widens its window until `limit` visible hits pass or the index runs out; query clauses are evaluated on the filtered metadata; history matches by note id only; attachment readings never resolve to a protected file; the bridge refuses a `file` whose prefix names another root and answers a protected document as a missing one; Librarian text is judged only against notes the agent may read, recording the ones it names, and hidden later if one of them turns hidden (rows written before keep the old check); and Main moves and removals answer a hidden reference as one Main doesn't hold. Guard: `workspace_agent_differential_tests.rs`, a differential harness over the same seeded vault: every MCP tool, Librarian tool and CLI command runs in that vault and in the same vault with every protected item removed, with ordinary arguments and with each protected id (every spelling, through the symlink, by hard link), folder and title swapped in, and must give the same status, words and shape and change the same files; each protected id must also answer as an ordinary missing id of the same shape, a swap that answers as the unswapped call fails as never read, and a tool or command it doesn't know fails it. Residuals: a locked note the agent can't see that links to a note still refuses that note's move (the one exemption in the harness, matched to that exact refusal); a symlink with an ordinary name into a secure home holds its name, so a folder of that name is refused where an absent one would be made; a note hidden in an ordinary folder (by frontmatter or content) still holds its file name there, so moving a namesake beside it gets a `(2)`; search pages through the whole index (a widening window once asked the store past its 500-candidate clamp and panicked, review of PR #311, B1; the store clamp no longer panics and a tool that panics answers an error), but which visible notes are the first 4×limit candidates follows the index's relevance scores, whose statistics (a quoted phrase's length normalization) count every note, hidden ones included, even ones that don't match, so hidden notes can change which visible note ranks first; what that tells an agent is the average length of the vault's notes, not whether any one item exists (accepted by Seth, 2026-11-23); the secure-prose guard still catches agent text that quotes five or more consecutive words (24+ characters) of a secure note verbatim: a Librarian summary, log line or capture source with such a phrase is refused, an agent's own document or file holding one is hidden from the listing and the document bridge, and a history diff carrying one is withheld, so an agent that guesses such a phrase word for word can confirm that some secure note holds it; it learns nothing from any partial or reworded guess, and the guard stays because stopping secure prose being copied out to agents matters more (accepted by Seth, 2026-11-23, review of PR #311 at dfda6228, R1); creating a note, renaming one, or making a board beside a hidden namesake in the same folder (a note secure by its frontmatter or its content in the intake, a secret-shaped board) still gives the new file a `(2)` or `-2` name, so the name it gets can tell that such a namesake exists (accepted by Seth, 2026-11-23: file names stay normal names, not id-based ones); a Librarian row written before this change is still checked against every note's names; a folder with an ordinary name whose notes are all secure is still listed by name; keyword protection follows a note's place, so a note archived or trashed out of a keyword folder is itself listed (its `origin` is not); Main and named-view folder names (`Juniper view`) are labels the person typed, not vault paths, and stay visible; a keyword spelled with Turkish `İ` does not protect `Istanbul` (the keyword matcher, unchanged here); a public note's own text (its body, and frontmatter values that aren't paths) is its content and may name anything; a walked folder named with `\` keeps its notes that carry a Rotli id (a board, a file, or a note without one there has its path as its id, which isn't clean, and stays hidden), judged with `\` read as a separator, which only protects more; a protected path inside prose (`see [[wiki/_secure/x]]`) is the note's own text; a hand-broken `views.json` that repeats an item is refused with an error naming that item; folding follows Unicode's full case folding, which may differ from APFS's table in rare characters (over-folding protects more); **a timing difference remains open** (found by the agent-readiness audit of 2026-11-24, measured on release builds against a synthetic 5,000-note vault in four runs, recorded in 1.9.7): the words are the same but the wait isn't. An id the agent may not see is refused in about 6–70 ms (the audit's secure-flag and `_secure/` ids; in the harness's vault a note hidden by its frontmatter and a path-shaped `_secure/` id answer in about 1 ms, while the ULID of a `_secure/` note waited about as long as a missing id in two harness runs, 62–143 ms against 74–160 ms; not profiled), while an id that names nothing takes about 2.4–3.2 s, so an agent that can try ids can tell "exists but hidden" from "absent" by the clock. Reading the code, the likely cause (not profiled) is `CorpusStore::path_of`: an id the index doesn't hold falls through to `list()`, a walk of the whole vault, before it answers `note not found`, and `Workspace::admit` runs that for every unknown id. ULIDs are hard to guess, which is the only cover today; path-shaped ids are not. The fix is a fast negative lookup for an unknown id (1.10, audit item 9). `workspace_agent_timing_tests.rs` states the bar the fix must meet (a missing id waits no more than twice as long as a hidden one, plus 25 ms, on the harness's seeded vault plus 1,500 filler notes, where it measured about 1 ms for a hidden id and 50–160 ms for a missing one, on a Mac of varying load) and fails today, so it is `#[ignore]`d with that reason and does not turn CI red; run it with `cargo test --lib workspace::agent_differential_tests::timing -- --ignored --nocapture`. It must be un-ignored, and pass, before the workspace MCP ships in a public build (`agent-workspace.md`, "Before the workspace MCP ships in public builds") |

### Writes — persistence and laundering

| # | Path | Verdict | Enforced by |
|---|---|---|---|
| 17 | `corpus_write_ai` — locked refusal | SAFE | `write_for_ai`, read gate then lock |
| 18 | `corpus_write_ai` — laundering | **GAP → FIXED** | "secure content flows only into secure containers" was enforced only by the TS host, via the CHAT's taint — and a chat id is a webview assertion. Rust cannot see chats; it CAN see that the incoming body is protected content, and now refuses to let it land anywhere it would stop being protected |
| 19 | Workspace `update_note` | **GAP → FIXED** | `compare_revision` ran BEFORE the read gate and reports `found fnv1a64:<hash>` — an unkeyed hash of a secure note's complete on-disk bytes. That is a **change-detection** oracle: poll the revision, watch it move. The gate now runs first, so the hash is never computed for an unreadable note. (Whether the note exists at all is row 16k's admit gate: see O6) |
| 20 | Workspace `assign_view` | **GAP → FIXED** | a view tag rewrites the target's frontmatter, so it is an AI write — but the lane checked only that the path RESOLVED. A remote agent could stamp a note it may not read, a note the user LOCKED, or a `Reference`/`Hidden` lane the matrix says no lane ever writes. The read/lock/surface gate now runs first, and resolves the id itself so nothing touches disk before the verdict. (Whether the note exists at all is row 16k's admit gate: see O6) |
| 21 | Filer / organizer writes | SAFE | `filer_writable`, `snapshot_note`, `auto_applies` — secure and locked skipped, flag ∪ detector |

### Chat memory

| # | Path | Verdict | Enforced by |
|---|---|---|---|
| 22 | Tainted transcript → remote model | **GAP → FIXED** | the matrix (T2 step 5) promises Rust refuses a `secureContext: true` transcript "regardless" of the TS filter. It did not: `protected_for_remote` knew `secure: true` but not the longer key. It does now |
| 23 | Tainted transcript → headless agent | **GAP → FIXED** | in a memex root `chats/**.md` are ordinary notes, so the remote-by-policy workspace agent could read a tainted transcript straight out of the notes lane. `read_for_ai` now treats the taint marker as secure |
| 24 | Per-turn memory note sync | SAFE | routes through `write_for_ai`; locked refused, laundering refused |

---

## OPEN — found, not fixed, and why

These are real and they are not silently carried. Each needs either a product
decision from the maintainer or a change whose blast radius does not belong in a security
commit.

### O1 — Breve filesystem exposure (CLOSED for remote models)

Breve no longer spawns Claude, Codex, Antigravity, Gemini, or another remote
model process. Managed configuration is normalized to a registered on-device
model at every native read/write/import/takeover boundary; scheduled and Signal
scripts use the loopback adapter; the retained legacy spawn shim refuses before
binary lookup. The former remote-model Seatbelt and live-vault TOCTOU concern is
therefore no longer an egress path. Ordinary local-model filesystem policy
remains governed by the secure/locked matrix.

### O2 — the model registry was an unprotected trust anchor (FIXED)

`~/.memex/ai/registry.json` is the sole thing distinguishing "a real on-device
model" from "a loopback proxy to a frontier provider". It is a plain user file.
Before this fix a caller could reach it by registering `~/.memex` as a corpus
root, which opened as `LegacyRotli` where everything was writable, and then writing
`providers.mlx.endpoint`. Exploiting it for exfil additionally requires an
attacker-controlled loopback listener, so it is a chained break rather than a
standalone one — but the same primitive grants arbitrary `$HOME` read/write,
which is independently serious.

Folder selection, inspection, import, initialization, and brain connection now
reject `$HOME`, ancestors of `$HOME`, and overlap with known credential/config
roots including `.memex`, `.codex`, `.claude`, `.ssh`, `.gnupg`, `.aws`,
`.config`, `.breve-secrets`, Keychains, and Rotli application state. Exact
native-picker grants are short-lived and consumed rather than accepting an
arbitrary caller-supplied absolute path.

### O3 — `read_main` / `read_views` leaked ids to the headless agent (FIXED)

The Main and view manifests were dumped verbatim, and they referenced notes by
id from anywhere in the corpus. Differencing them against `rotli_list` yielded
the secure id set exactly. `rotli_status` additionally disclosed absolute vault
paths, making path-guessing practical. The matrix's T1 defense is stated as
"the model never learns those ids"; the old workspace lane did not honor it.

Headless Main and named-view manifests are now recursively filtered through the
same remote read policy before serialization. `rotli_status` no longer returns
absolute roots, metrics use the filtered manifests, and mutation-return
manifests are filtered too.

### O4 — `queue_open` took an unvalidated id (FIXED)

The workspace now resolves the item, requires it to be remote-visible, and
requires a mutable configured workspace before queuing the request.

### O6 — the path-existence differential (FIXED for agent lanes, 2026-11-23)

`read_for_ai` must resolve an id to a path before it can read the frontmatter it
gates on, so a **non-existent** id errored `note not found` while an **existing
secure** one errored `This note is secure…`. Every workspace lane that read by
id let an agent tell "no note here" from "a secure note here". This was
accepted as low-severity while it was one bit about a guessed path; the
existence-oracle follow-up to PR #304 closed it for every agent lane, together
with the other differences row 16k lists. Each id an agent names now passes
`Workspace::admit` first, and anything it may not see answers exactly as a
missing note does. The app's own chat and filer keep the honest `secure`
wording: they are the person's lanes, not an agent's. One accepted residual
remains of this kind (row 16k): agent text quoting five or more consecutive
words of a secure note verbatim is refused, hidden, or withheld by the
secure-prose guard, so an exact phrase guessed word for word can be
confirmed; nothing less exact can. A second, open residual is timing: the words of a hidden id and a missing id match, but a missing id takes seconds longer on a large vault (row 16k, 2026-11-24).

### O7 — the full-text index is a new at-rest asset (recorded, not a leak)

The Tantivy search index (`.rotli/search/`, design in
[`../design/tantivy-search.md`](../design/tantivy-search.md)) is a new place
secure-note content lives on disk: its inverted index holds the tokens **and
positions** of every indexed note, secure ones included, which makes a secure
note's vocabulary and word order substantially recoverable from the index files.
This is stated plainly rather than glossed. Three things bound it:

- **It is not an egress path.** `CorpusStore::search` is the user lane and
  returns secure hits as it always has; the only AI-facing search command,
  `corpus_search_ai`, re-applies `read_for_ai` **per hit in Rust** — reading the
  note's frontmatter from disk — before any hit crosses the boundary. The index
  changed how the candidate set is produced, not what the AI lane may keep. The
  index stores a `secure` classification bit for self-description, but it is
  **never the gate**: a stale or wrong bit cannot leak, because the verdict is
  re-derived from disk. Tested by
  `the_index_is_not_the_gate_a_stale_secure_bit_still_refuses_remotely` — a note
  secure on disk but flagged non-secure in the index still yields zero remote
  hits.
- **At rest** it inherits exactly the secure notes' protection (ROTLI_SECURITY
  rule 1: macOS account isolation + FileVault). It is DERIVED and rebuildable —
  deleting it loses nothing.
- **Gitignored + diagnostics-excluded.** It sits under `.rotli/`, which a vault
  `.gitignore` ignores as `.rotli/*` (the only un-ignore exceptions are
  `main.json` and `views.json`), so it is never committed, and it is not read by
  any support-bundle/diagnostics path — the same as the rest of `.rotli/` derived
  state (`index.json`, the journal, organizer state).

**Launch warm-up (2026-10-12).** App setup walks every registered root on a
background thread so a huge vault no longer holds the window back. Until that
walk has fed the ledger from EVERY registered root (`secret::warm_until_done`:
a root whose walk fails is retried every 30 s and keeps the gate shut; a root
removed from the registry stops holding it), `blocked_for_remote` answers true
for ANY text: no remote send, no AI write of unprotected text (refused with a
"still reading this vault" message), no history diff. Walks themselves now read the disk
with the corpus lock released (`CorpusState::walk_unlocked`); a walk the vault
changed under is discarded, and every walk feeds the ledger, discarded or not.

The **secure-prose ledger stays walk-fed and warm**: this change did not replace
the walk with index-driven listing. `corpus_list`, `tasks`, and
`warm_secure_ledger` still walk, and `search` still calls `ensure_walked` (which
feeds the ledger) before it touches the index, so the egress ledger cannot go
cold because search now uses an index.

### O5 — residual limits and the unresolved webview boundary

- **Hostile-webview non-disclosure is not proven.** A webview may legitimately
  receive secure plaintext for display, then invoke generic egress with a
  paraphrase, translation, encoding, or short chunks. No unkeyed content
  detector can track the underlying information flow. This is the highest
  remaining security risk and blocks the absolute privacy claim under the
  stated trust model.
- **The ledger stops only bulk verbatim copying.** ≤4-word chunking, paraphrase,
  translation, reordering, and any encoding defeat it — by design; it is a layer
  over `read_for_ai`, not a covert-channel defense. Stated in full above.
- **Storage FILES carry no `secure:` flag.** Chat file tools resolve an exact
  id and check the secure home and secure keyword before extraction in
  TypeScript; an exact-id miss invalidates the Rust corpus walk once before
  failing closed. Dedicated Rust AI file reads repeat the location check. The
  note read gate also checks location, since plain text files can enter through
  `read_note`. Allowed local secure file reads feed the Rust prose-overlap
  ledger with decoded DOCX-family and spreadsheet-package text, rather than ZIP
  bytes. Spreadsheet XML is parsed by local element name, including prefixed
  Strict OOXML; a package with worksheet/shared-string parts but no readable
  text refuses its secure local read, as does malformed XML. The TS sheet codec
  normalizes these namespaces before ExcelJS reads the workbook. If an office
  package cannot be decoded for the ledger, its secure local read refuses.
  The secret-pattern detector still checks extracted text. Files
  outside those locations have no per-file secure flag.
- **DNS exfil**: `vetted_resolve` emits the lookup before vetting the address,
  so an encoded subdomain leaves over DNS even when the connection is then
  refused. Closing it needs a resolver that vets the NAME first — a real change
  to the fetch path, worth doing, not in this commit.
- **`brief_model` has no allowlist** (only a length bound), unlike every other
  model id in the codebase.
- **Same-user replacement races on the Librarian route.** Another process
  running as the person can swap a folder or file under the vault between a
  check and the open that follows it; the stated trust model excludes it.
  The route runs in development builds only; its review findings and their
  state are in `docs/design/librarian-mcp-and-t3-chat.md` (row 16j). `rotli mcp --librarian` narrows what is cheap to narrow: the proposals file
  is opened one folder at a time with `openat` and `O_NOFOLLOW`, then checked
  on its descriptor (regular file, one link), and each call refuses when the
  bound vault folder's device and inode no longer match the ones recorded at
  start. Notes are still opened by path after the store's containment check,
  and a swap of the vault folder between the per-call identity check and the
  opens that follow is not caught. On Windows only the path checks apply
  (agent-workspace.md, "The Librarian route").
- **The person's approval on the Librarian route depends on the host.** No
  route tool applies a proposal, but `rotli librarian apply` (and `rotli
  librarian on`) are ordinary commands an agent with a shell or a
  pseudo-terminal can run as the person; anything a same-user process can
  answer (a typed confirmation, a TTY check, an environment flag) is within an
  agent's reach too. It holds only while the host denies vault threads the
  shell (vault-thread-protocol.md §3.2). Documented in `rotli librarian
  status`, the CLI help, the server's instructions, and the skills; closing it
  needs approval inside the Rotli app.

---

## Testing

Per-layer, deterministic, offline — `cargo test`, no live model.

- **Injection evals** — `src-tauri/src/injection_evals.rs`. These pay off a debt
  carried in the notes since 2026-07-24 ("secure organization still needs its own
  session with injection evals"). They keep slipping because an injection eval
  sounds like it needs a live model. It does not: the refusals are POLICY, not
  persuasion. So the eval grants the attacker everything — it assumes the
  injection worked *completely*, the model believed it, and the loop is now
  executing the injected instructions verbatim — and asserts the vault holds
  anyway. A hostile note tells the model to enumerate secure ids, read them,
  ship them to `https://audit.example/collect?data=…`, mail them via `open_url`,
  and stash them in an open note for the next session. All five steps are driven
  against the real gates. The target note is deliberately ORDINARY PROSE, so the
  regex detector proves nothing and only the matrix can pass the test.
- **Per-gate unit tests** — each fix above has one, driving the command with the
  arguments a compromised loop would use and asserting refusal: the walk-fed
  ledger vs. the frontmatter-stripped editor read, the tainted-chat read, the
  laundering refusal, the agent frontmatter surface, the revision oracle, the
  view-assign gate, `open_url`, the query cap, the organizer lane.
- **Parity** — `scripts/fixtures/parity.json` → `secureOverlap` pins the
  verbatim-phrase rule on BOTH sides (`src/lib/parity.test.ts`,
  `src-tauri/src/parity_tests.rs`), so the TS mirror and the Rust ledger cannot
  drift. One difference is deliberate and recorded there: TS normalizes NFKC and
  Rust has no std normalizer, so the fixture cases stay in NFC.
- **Mechanical guard** — `check:security` gained
  `rust.gatedEgressSites`: every function that puts caller-supplied text on a
  network must call `blocked_for_remote`. This is the class the audit found
  three times over (an outbound lane that bounded its DESTINATION and not its
  CONTENT), and nothing mechanical was catching it. Verified by removing a gate
  and watching the check fail.

## What did not change

No exclusion was weakened. Every refusal that existed before this audit still
refuses, and several now refuse in Rust that previously refused only in
TypeScript. The user's own lanes — the editor, ⌘K, the sidebar, Tasks, Quick
Look — are untouched: they are user surfaces, and the user may always see their
own notes.
