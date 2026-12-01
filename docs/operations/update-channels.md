# Update channels: the default feed and an opt-in alternate

Rotli updates from one signed feed, `plugins.updater` in
`src-tauri/tauri.conf.json`. A build may also carry **one alternate update
channel**. The app reads that channel's feed only after the person says yes
to it in Settings › Updates. Until then, and after they switch back, every
check and every install reads the default feed. The public repository
carries no channel, so the public build offers none and shows no card.

## The one place a build sets a channel

A channel is build configuration, never a runtime switch. It lives in the
Tauri config, as `plugins.updateChannel`:

```json
{
  "plugins": {
    "updateChannel": {
      "id": "example",
      "title": "Example channel",
      "body": "Updates for this build can come from another channel.",
      "endpoints": ["https://example.invalid/{{target}}/{{arch}}/latest.json"],
      "link": { "label": "About this channel", "url": "https://example.invalid/about" }
    }
  }
}
```

Set it in `src-tauri/tauri.conf.json`, or in a `--config` overlay passed to
`tauri build`. Both readers take the overlay merged over the file, the way the
Tauri CLI merges it:

| Reader | Where | What it keeps |
|---|---|---|
| Rust | `src-tauri/src/update_channel.rs`, from the app's compiled Tauri context | `id` and `endpoints` |
| Webview | `vite.config.ts` → `__ROTLI_UPDATE_CHANNEL__`, parsed by `src/lib/updateChannel.ts` | `id`, `title`, `body`, `link` (never the endpoints) |

Both refuse the same configs, and a refused channel offers nothing: `id` is
1–40 characters of `a-z`, `0-9` and `-`, starting with a letter or digit;
`title` (≤ 120 characters) and `body` (≤ 600) are non-empty; `endpoints` holds
one to four `https://` URLs, which may use the updater's `{{current_version}}`,
`{{target}}` and `{{arch}}`; `link`, if present, has a `label` and an
`https://` `url`. The channel's artifacts are verified with the same updater
public key as the default feed; a channel can't name a key of its own.

Setting a channel is a trust decision, so it is pinned: `check:security`
compares `plugins.updateChannel` with `tauriConf.updateChannel` in
`scripts/fixtures/egress-allowlist.json` (`null` here), and fails until both
change together.

## Consent

The person's yes is one additive key in the app settings file on this Mac
(`app-settings.json`), never in a vault's settings, so a copied vault carries
no yes to another Mac:

```json
"updateChannel": { "id": "example", "consentedAt": "2026-01-02T03:04:05.000Z" }
```

- Absent until the person chooses **Switch**. **Switch back** removes it.
- A record whose `id` names a channel this build doesn't carry is read as no
  yes, and kept as it was written on every save.
- A build with no channel ignores any saved record.
- Switching either way forgets what a check found on the other feed, so the
  install button never offers one feed's version and fetches from the other.

## Which feed a check reads

`chosenFeed` (TypeScript) and `channel_endpoints` (Rust) state the one rule:
the channel's endpoints only when the build carries a channel **and** the
request names that same channel's id. Every other case is the default feed.

- The webview names the channel only when the saved yes matches the build's
  channel (`src/services/updateCheck.ts` `updateFeed`). The routine check and
  the Settings button both go through it.
- A default-feed check runs as before, through the updater plugin from the
  webview. A channel check goes through two narrow commands,
  `update_channel_check` and `update_channel_install`, which build an updater
  with the channel's endpoints. Rust builds an updater nowhere else, and only
  `src/lib/tauri.ts` calls those commands (`check:security`).
- Rust applies the rule again: a request for an id the build doesn't carry
  reads the default endpoints.
- A build that doesn't register the updater (any identity other than the
  standalone one, see [`host-seams.md`](../architecture/host-seams.md)) offers
  no channel, and both commands refuse.

## The card in Settings › Updates

Shown only when the build carries a channel and reads an update feed. Its
title, body and link come from the channel's config. **Switch** saves the yes
and checks the channel once; **Not now** puts the card away for this visit to
Settings; once switched, **Switch back** returns to the default feed. While a
check runs the button stays focused and inert; a failed check says so and
leaves the choice as it is.

## Rehearsing a channel

`scripts/rehearsal/tauri.rehearsal.conf.json` is a template overlay for a
rehearsal build: a throwaway bundle ID, a placeholder updater public key, and
`example.invalid` feeds for both the default feed and a channel. To use it,
copy it outside the repository, replace the key with the public half of a
throwaway pair (`bun run tauri signer generate -w <scratch path>`), point the
feeds at a test server, and pass it with `--config`.

- **There is no runtime override.** No environment variable or setting changes
  a feed in a built app.
- **`scripts/release.sh` refuses** before it builds or signs anything when
  rehearsal settings could be in effect (`scripts/release-guard.ts`): `TAURI_CONFIG` set, a
  `tauri.<platform>.conf.json` Tauri would merge, an identity other than
  `com.rotli.app`, a rehearsal or missing updater key, updater endpoints or a
  channel that differ from the pinned snapshot, or any `example.invalid`
  address.
- **Where a rehearsal reaches the updater.** The throwaway identity keeps a
  rehearsal from sharing the installed app's support folder. A line that
  registers the updater only for `com.rotli.app` therefore registers none in
  a rehearsal build; there, a rehearsal proves the card and consent, not the
  download.

## Rehearsal

`scripts/rehearsal/rehearse.ts` rehearses an update from an older app (A) to a
newer one (B) and the downgrade back, and reports whether the person's data
came through. It ends with `REHEARSAL PASS` or `REHEARSAL FAIL` and exits
non-zero on a fail or a refusal. It has two modes, and neither builds an app.

### Unsigned: the update mechanics, with no app launched

```sh
bun scripts/rehearsal/rehearse.ts --unsigned --from <A.app> --to <B.app>
```

Both bundles must carry the overlay's throwaway bundle ID, so build them with
the overlay (`tauri build --bundles app --config <copy of the overlay>`) at two
versions. Everything the harness writes goes into one new folder,
`rotli-rehearsal-*` under the system's temp directory, which it leaves behind
with `rehearsal-report.md` inside (delete it when you're done).

In that folder it makes a synthetic vault and a synthetic support folder (both
with a settings key this build doesn't know, the support one with a saved yes
to the overlay's channel), installs a copy of A, makes a throwaway signing key
with the pinned Tauri CLI, tars and signs both bundles as the release does,
writes each `latest.json` with `scripts/make-latest-json.mjs`, and serves a
default feed (A) and a channel feed (B) on 127.0.0.1. Then it stands in for the
updater:

1. Without a yes, `chosenFeed` picks the default feed, which offers nothing
   newer.
2. With the saved yes, it picks the channel feed, which offers B.
3. It downloads B, verifies the signature against the throwaway public key
   (`scripts/rehearsal/minisign.ts`), and checks that the same bytes with one
   bit flipped are rejected.
4. It unpacks the verified download, swaps it for the installed copy, and
   checks the installed copy equals B entry for entry.
5. It replaces the installed copy with A, as dragging the older app over the
   newer one does.

The run fails if any file in the vault or the support folder changed, appeared
or disappeared between the start and either swap (SHA-256 of every file).

It **proves** that the archive, signature and manifest the release scripts
produce verify and unpack to the same bundle, that the webview's feed rule
offers B only after the yes, and that replacing the app's folder either way
writes nothing into the data.

It **does not prove** anything about the app's own behavior: no app runs, so
nothing shows that either version keeps unknown keys or leaves notes alone. The
updater plugin and Rust's feed choice don't run either, and the local feeds are
plain HTTP, which the app's channel reader refuses.

It refuses, before creating anything: a bundle whose `CFBundleIdentifier` is
`com.rotli.app` or anything but the overlay's; an Info.plist that isn't plain
XML or states its ID twice; a bundle link that leaves the bundle; and any path
that is, or links into, `/Applications`, `~/memex-vault`, or
`~/Library/Application Support/com.rotli.app`. It starts only the Tauri signer,
`make-latest-json.mjs` and `tar`, each with an environment built from nothing
(`HOME` inside the throwaway folder), so no signing key from the shell reaches
them. It never launches an app, because a release build could read the real
Keychain.

### Signed: a person, on a scratch macOS account

```sh
bun scripts/rehearsal/rehearse.ts --signed
```

Log in as a scratch macOS user with a copy of the repository it can read. The
run refuses unless the account is not `root` and not the Mac's first account
(uid 501 or lower, the one that holds the real vault), `HOME`
is that user's own home, the home has no `memex-vault` and no
`~/Library/Application Support/com.rotli.app` (a scratch account has never run
Rotli), there is no `/Applications/Rotli.app` (that folder is shared with the
owner's account), nothing is left from an earlier run, and a person is at the
terminal. It writes the synthetic vault to
`~/rotli-rehearsal-vault`, then walks the person through four steps, asking
for the version Settings shows after each:

1. Copy the older signed build into `~/Applications` (never `/Applications`),
   open it, and open the vault folder **in place**.
2. Settings › Updates: check, install, relaunch.
3. The channel card: **Switch**, install, relaunch (`skip` if the build shows
   no card; the report then says the channel was not rehearsed).
4. Quit, drag the older app over the one in `~/Applications`, open it.

After each step it snapshots the vault and
`~/Library/Application Support/com.rotli.app/app-settings.json`, lists Rotli's
login items (`launchctl list`, read only), opens a `rotli://` link to a
fixture note and asks whether it arrived. It writes `~/rehearsal-report.md`.
It installs, launches and replaces nothing, and writes nothing into the app's
support folder; the person does the app steps. Answering `fail <what
happened>` records the problem and ends the walk.

It fails when a version doesn't move as expected, the link doesn't arrive, a
fixture file disappears, a note's bytes change after the first open, the
vault's unknown settings key is lost or changed, an app settings key present at
an earlier step is gone, or **Switch** saves no `updateChannel` record. Other
vault changes are listed for the person to read.

**Only the signed run** can show: the real updater plugin downloading and
installing from a reachable feed with the build's own key; what the older and
newer apps themselves do to notes and settings when they open them, including
whether the older one keeps keys the newer one wrote; relaunch, Gatekeeper's
reaction to the swapped app as the person sees it, login items and `rotli://`
after each swap. Its limits: versions and link results are what the person
types; only app settings keys that already exist are watched, so it plants no
unknown key there; and it can't tell whether the vault was opened in place or
as a copy.

## What the tests prove, and what they can't

- `src/lib/updateChannel.test.ts` and `update_channel.rs`'s tests: no request
  reads the channel before a yes that names it, a foreign or revoked yes reads
  the default, malformed channels offer nothing.
- `src/state/appExtras.test.ts`: the yes round-trips, an absent yes writes no
  key, another channel's record survives a save.
- `e2e/update-channel.spec.ts`: the card is hidden without a channel, and with
  one (a third dev server built with an overlay) it switches and switches back
  with focus kept.
- `scripts/rehearsal/rehearse.test.ts` (fake bundles, no app built): the
  harness's refusals, signature verification against the Tauri signer's own
  output, a swap and downgrade that leave the data bytes alone, runs that fail
  on a changed byte or a tampered download, and the signed walk with a scripted
  person.
- Not provable here: an actual download and install from a channel. That
  needs a signed build, a reachable feed and a real key pair, which only the
  signed rehearsal has.
