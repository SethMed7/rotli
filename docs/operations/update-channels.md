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

## What the tests prove, and what they can't

- `src/lib/updateChannel.test.ts` and `update_channel.rs`'s tests: no request
  reads the channel before a yes that names it, a foreign or revoked yes reads
  the default, malformed channels offer nothing.
- `src/state/appExtras.test.ts`: the yes round-trips, an absent yes writes no
  key, another channel's record survives a save.
- `e2e/update-channel.spec.ts`: the card is hidden without a channel, and with
  one (a third dev server built with an overlay) it switches and switches back
  with focus kept.
- Not provable here: an actual download and install from a channel. That
  needs a signed build, a reachable feed and a real key pair.
