# Host seams: one shell, with or without a host

Rotli's shell can run in two ways. **Standalone Rotli** is the app people
install: `com.rotli.app`, its update feed, `rotli://`, its Keychain service and
its LaunchAgents. A **host build** is another app that uses Rotli's shell as its
own and adds parts of its own from another repository. This repository holds
only the neutral seams. It contains no host's code, names or art, and a host
supplies its own bundle ID and wording.

With no host, nothing in this document changes what a Rotli user sees. That
was checked in the browser lane on synthetic data, on 2026-11-24, by comparing
screenshots of every Settings pane taken before and after the seams were added.
The commit that adds the seams records the result.

## The identity

One value decides which app a build is: its bundle ID, fixed at build time.

| Reader | File | Rule |
|---|---|---|
| Rust | `src-tauri/build.rs`, read once in `src-tauri/src/app_identity.rs` | `ROTLI_APP_IDENTIFIER` if set, then the Tauri CLI's `--config` overlay in `TAURI_CONFIG`, then `src-tauri/tauri.conf.json` |
| Webview | `vite.config.ts`, read in `src/lib/appIdentity.ts` | The same rule (`bundleIdentifier`) |

- `ROTLI_APP_IDENTIFIER` exists because a host's top crate has a Tauri config
  of its own. Rotli's `build.rs` can't see that config, so the host names the ID
  outright.
- At launch the app compares the ID it was compiled for with the ID in its
  Tauri context. If they differ, it exits with status 78 before it makes the
  scratch vault or binds any folder. A stale build cache, or a host context
  that names another ID, can't give one identity the other's behaviour.
- **The webview checks too.** Before it reads or renders anything, the front
  end asks the running app for its ID (Tauri's `getIdentifier`, allowed by
  `core:default`) and compares it with the ID Vite built it with
  (`identityHolds` in `src/lib/appIdentity.ts`). A host bundle whose Vite
  config left out the `__ROTLI_APP_IDENTIFIER__` define reads as standalone, so
  it fails this check, and so does a failed lookup. On a mismatch the window
  shows one sentence and nothing else starts. Rust's own check makes the
  third side agree.
- Every path that names the bundle ID derives from this value: the headless
  CLI's `corpus.json`, Antigravity's runtime folder, and Breve's login-item
  label.
- `STANDALONE_IDENTIFIER` is a shared TS↔Rust value, pinned by the
  `appIdentity` entry in `scripts/fixtures/parity.json`.

## Shared state fails closed

Some state is not keyed by the bundle ID, so two installed apps would share it.
That state belongs to the standalone build. **Any other ID never touches it:**

- **Updates and links.** The updater and deep-link plugins are not registered.
  Settings shows the host's line where "Check for updates" would be. No
  opt-in update channel is offered either, and its two commands refuse
  ([`update-channels.md`](../operations/update-channels.md)).
- **The Keychain.** Every lane through `keychain.rs` refuses, including the
  debug store. Breve's `secret.ts` is never spawned. A source fence
  (`every_keychain_path_checks_the_identity_first`) keeps both rules.
- **LaunchAgents.** No Breve login item or scheduler, no local-model agent, and
  no `launchctl` kickstarts. `~/breve` and `~/.memex/ai` are never written.
- **The Finder quick action.** Its status reads `unavailable`.
- **OS-wide shortcuts.** None are registered, and nothing on screen promises
  one (see "Shortcut lines").
- **Existing vaults.** Detection offers none. `~/Documents/rotli` is never
  probed. A fresh install starts on a scratch vault, `<support folder>/Scratch
  vault` (see "The scratch vault" below).
- **Debug Breve.** It borrows delivery settings from Rotli's vault locations
  (`~/memex-vault`, `~/Documents/rotli`, `MEMEX_KNOWLEDGE`, the registry). A host
  build reads none of them (`breve_dev_roots.rs`).
- **The headless CLI.** It ignores `ROTLI_CORPUS_CONFIG`, so it reads only its
  own registry.

## One process per support folder

A host build's launch rewrites state in its support folder: it sets registry
files aside and settles the scratch vault. Two processes on one folder would
rewrite each other's state mid-session, so a host build runs as one process
per support folder (`src-tauri/src/single_instance.rs`).

- **The lock.** The first thing `launch()` does, before the Tauri builder,
  any plugin or any window, is take an exclusive `flock` on
  `<support folder>/instance/lock` and keep it for the process's life. Only a
  binary whose Tauri context names the ID it was compiled for takes it
  (`single_instance::takes_lock`): a stale build whose context names another
  ID writes nothing there, never nudges the real app, and setup stops it
  with 78 as before. The folder is made 0700 and the file 0600, an older
  file included, each through a descriptor opened without following a link.
- **The support folder** comes from `HOME` there, since Tauri doesn't exist
  yet. Setup checks that Tauri's `app_config_dir` is the same folder before
  Rotli's own setup touches it, and exits 73 if not; plugin setup hooks, a
  host's included, have already run during `build()`. A missing `HOME` exits
  73 too. On macOS both read `HOME`: Tauri 2.11's `app_config_dir` is
  `dirs::config_dir()` joined with the identifier, and `dirs` 6 makes that
  `$HOME/Library/Application Support`.
- **A second process** that can't take the lock runs no launch setup. It
  writes `<support folder>/instance/nudge` and exits with status **75**
  (`EX_TEMPFAIL`), whether or not the nudge could be written; its stderr line
  says which. A launch first waits out a brief holder for up to two seconds
  (40 tries, 50 ms apart): a `rotli open` probe holds the lock for an
  instant, and so might a relaunch whose parent is still exiting.
- **A holder that is gone leaves no lock.** The kernel drops a `flock` when
  its descriptor closes, a crash or `kill -9` included, and Rust opens files
  close-on-exec, so no child process keeps it. A new child's copy can outlast
  the spawn by a few milliseconds, which a launch's retries wait out. The
  file stays, unlocked.
- **Links.** A support folder that is a link is refused (exit 73) before the
  lock writes anything, as the scratch vault refuses it. A link or a file at
  `instance`, or anything but a regular file at `instance/lock`, is set aside
  as `<name> (set aside <time>)`, the entry itself and never its target. The
  lock file is opened with `O_NOFOLLOW` and a regular one is never renamed
  or removed, since another process may hold it.
- **The nudge.** The holder watches the `instance` folder (FSEvents through
  `notify`, not recursive). On a nudge it does what a Reopen does for `open`
  in the standalone build: it shows the main window and emits
  `rotli:open-request`, so the webview consumes the `rotli open` mailbox. A
  nudge carries no request. A host build has no deep-link plugin, and macOS
  hands a running app the files and URLs it opens as an `Opened` event (see
  "Opened URLs"), so a second launch has no argv or link to pass on. For
  what a forged nudge and mailbox can reach, see the threat model's
  host-identity boundary.
- **Why `flock` and not Tauri's single-instance plugin.** On macOS the plugin
  (read from its `v2` branch source on 2026-11-26, not a pinned release)
  binds a socket in `/tmp` named from the bundle ID (`.` and `-` turned into
  `_`): one socket per bundle ID for every HOME on the machine, not one per
  support folder. It detects a holder by connecting, then removes the file
  and binds, so two launches at the same moment can both win. A `flock` is
  atomic, per folder, and released by the kernel. A Unix socket in the
  support folder would give the sender an answer, but `sun_path` is 104 bytes
  on macOS and a sandbox HOME plus `Library/Application Support/<bundle
  ID>/instance/…` can pass that, so the channel is a watched file instead.

### `rotli open` under a host

The host's CLI writes the open request into its mailbox only after it has
decided how to reach the app (`single_instance::open_plan`), so a refusal
leaves nothing queued for a later launch.

1. **An instance holds the lock:** the CLI writes the request, nudges the
   holder, and launches nothing.
2. **None does:** it runs `open -a <the .app containing this binary>`, found
   from the canonical `current_exe` in the exact shape
   `X.app/Contents/MacOS/<binary>`. It never runs `open -b <bundle ID>`:
   Launch Services can resolve that to another build with the same ID (an
   unsigned development build, say), which then ran launch setup against the
   running instance's support folder.
3. **The binary isn't inside an `.app`:** it refuses and says so, and writes
   no request.

**Standalone Rotli** takes no lock, watches nothing, and still runs
`open -a rotli`. Giving it the lock too is an open choice for the
maintainer.

## The vault refusal

A host build refuses any folder that Rotli already uses as a vault. It does so
in two places, each on its own.

- **Rust** (`app_identity::refuse_existing_vault`) refuses a folder in three
  cases: the folder is a vault (`.rotli/`, a root `memex.json`, or a marker
  Rotli can recover), it sits inside one, or it holds one deeper down. The
  downward walk stops at 50,000 folders, and refuses when it does.
- **Links.** The downward walk follows a link to a folder once. The link
  counts as a hit when its target is a vault, sits inside one, or holds one.
  A link back up the tree is walked once and doesn't loop. A folder the walk
  can't read is skipped, since this app can't read a vault through it either.
- **Exceptions: the mark.** A vault is this build's own only when it carries
  the build's mark, an empty file at `.rotli/bound-by/<bundle ID>` inside the
  folder itself (`app_identity::claim`). Nothing in the support folder
  vouches for a folder: anything that can write there can write a registry,
  a backup or a helper config too. The mark is judged on the folder behind a
  path, so it doesn't matter how a registry spells it (through a link, `..`,
  or another letter case). A path that later leads to a Rotli vault finds no
  mark there. The standalone build writes no mark and never reads one.
- **Who marks.** A folder gets the mark when it is bound, after the refusal
  passed: the scratch vault when it is made, and the three registry writers
  (`persist_corpus_path`, `upsert_brain`, `add_folder` in `corpus.rs`) for the
  root each adds. The helper marks the folder it chooses, and the headless CLI
  marks an empty folder it is about to turn into notes (see "The command line
  makes no unmarked vault"). A source fence
  (`launch_secures_the_registry_and_writers_mark_their_roots`) keeps each
  writer marking before it writes.
- **Where Rust checks.** The check runs inside `reject_privileged_root`. The
  app's folder bindings all go through it: the folder panel, choosing or
  creating a vault, connecting a library, switching vaults, adding a folder,
  folder windows, and both sides of a vault copy. It runs before anything
  writes to the folder; the heal in `corpus_choose_folder` comes after it.
  The scratch vault skips only the private-folder check there, not the vault
  refusal. The CLI's `ROTLI_CORPUS_ROOT` pin meets the same rule
  (`app_identity::refuse_pinned_root`), and so does every root launch reads
  from the registry (see "The launch bind").
- **Files and folders opened from Finder.** Standalone Rotli gets them from
  its deep-link plugin; a host build gets them from its run loop (see
  "Opened URLs"). Both reach `open_from_finder` (`open_requests.rs`), which
  refuses before it binds anything: a folder meets `reject_privileged_root`
  (and again in its window's mount, `folder_window.rs`), and a file meets
  only `refuse_existing_vault` (`mount_opened_file`), as in standalone Rotli,
  where the person chose it in Finder. So a host opens no file or folder
  inside a vault it doesn't own, and says so in the main window: the host's
  `existing_vault_file` sentence alone for a file, and its `existing_vault`
  sentence after "Couldn't open that folder —" for a folder, whose refusal can also be another check's. In standalone Rotli both refusals behave as before. Under a host a
  folder is walked twice, once for each check (up to 50,000 folders each, on
  background threads): the vault-binds guard wants the refusal in the
  function that makes the call, and `mount_and_show` keeps its own.
- **Paths that never reach a host build.** The relay's MCP root is the vault
  the app already has open, and pairing needs the Keychain, which a host build
  refuses.
- **`rotli-helper`.** Under a host ID the helper keeps its token and vault
  choice in `<support folder>/Helper`, not `~/.rotli-helper`, so it never serves
  the vault Rotli's helper chose. Choosing a folder (`--vault` or the page's
  picker) meets the same refusal and marks the folder. Every time it loads
  its config, the helper serves the root only while that root carries the
  mark and sits in no vault it doesn't own. The first time a process sees a
  root (at the helper's start, or a new choice), it also walks below it, as
  the app's launch does, and serves nothing if a vault it doesn't own is
  there. A config naming any other folder serves nothing. Because the app
  and its helper share one bundle ID, the helper can serve the host app's
  own vaults too.
- **The UI** has no check of its own. The picker's refusal comes from Rust
  (`memex_pick_folder` runs `reject_privileged_root`), in the host's own
  `HostWords`, and the screen shows that sentence as it shows any picker
  error.
- **Standalone Rotli** refuses nothing and reads nothing more than before.

## The scratch vault

A host build's first run binds `<support folder>/Scratch vault` without asking
anyone, so that path is trusted only when this build made it.

- **Trusted** means a real folder, not a link, directly inside a support
  folder that is itself not a link, that is empty or carries this build's
  mark, and that passes the vault refusal, including the walk below it. A
  registry doesn't vouch for it: a folder moved to that path (a Rotli vault,
  say) is not this build's, whether or not a registry exists or parses. Nor
  does the mark alone, since whoever writes the support folder can forge it
  there: a scratch folder holding a link to a Rotli vault is set aside.
- **At launch**, after the identity check and before any folder is repaired,
  registered or watched, `ensure_scratch_vault` settles the path. Something
  untrusted there (a link, a file, a full folder) is renamed aside as
  `Scratch vault (set aside <time>)`. The rename moves the link itself and
  never touches its target. A fresh folder, marked at once, then takes its
  place. If the path can't be made safe, the app exits with status 73 and
  binds nothing.
- Once a registry exists, a person who removed the scratch vault keeps it
  removed, unless the registry still names it.
- `reject_privileged_root` and the headless CLI trust the scratch vault only
  through the same test (`owned_scratch_vault`, `trusted_scratch_at_home`),
  and the scratch vault still meets the vault refusal: a link inside it to a
  Rotli vault is refused like any other.
- A support folder that is itself a link is refused before anything is
  renamed, and the app exits 73.

## The launch bind

At launch the app binds whatever its registry names, so the registry gets the
same refusal as a folder a person picks. `host_registry.rs` owns this.

- **Order.** After the instance lock (75 or 73, before the Tauri builder),
  the identity check (78), the support-folder check (73) and the scratch
  vault (73),
  `host_registry::secure_registry` vets every registry file: `corpus.json`,
  `corpus.dev.json` and each one's `.bak`. It runs before the bookmark repair
  reads any root, and again after the repair, which can rewrite registry
  paths from the support folder. It checks first that the support folder is
  not a link. If it can't vet the registry, the app exits with status 73 and
  binds nothing.
- **The rule.** A root stays only when the folder behind it carries this
  build's mark and the vault refusal passes for it, including the walk below
  it. A refused library or folder is dropped. A refused primary falls back to
  the scratch vault, which is made again if it is gone. A scratch vault
  holding only the mark still opens as a first run.
- **What happens to the file.** A registry that would change is set aside
  whole as `<name> (set aside <time>)` and the vetted version is written in
  its place, so nothing is lost. A registry that won't parse is set aside too,
  and the launch starts as a first run on the scratch vault.
- **No legacy pointers.** A host build never wrote `corpus-root.txt`,
  `corpus-memex-root.txt`, `corpus-roots.json` or `memex-instances.json`, so
  its first config reads none of them (`host_registry::first_config_for`).
  The standalone build still migrates them.
- **The headless CLI** vets the registry it reads on every call
  (`host_registry::vet_config`): each root must carry the mark and sit in no
  vault it doesn't own. The first time a process sees a root it also walks
  below it, so a long-lived MCP server walks each root once, as the app's
  launch does. The vetting writes nothing, and it refuses when its primary is
  refused and there is no trusted scratch vault.
- **After launch.** Commands read the registry again while the app runs, and
  anything that writes the support folder can rewrite it then. So a host
  build takes a root, and the flags beside it, from its open stores, never
  from that read (`host_registry::live_root`, `live_roots`, `live_config`,
  `live_reopen`). Each store keeps the root, the adopted (in place) flag and
  the read-only flag it was opened or last set with. This covers:
  - the current vault that choosing a folder, switching, a new vault and a
    vault copy move or carry settings from;
  - the vault a refresh reopens, and whether the current vault reopens in
    place (`live_reopen`: its store's flag, or the in-place marker in the
    folder itself);
  - the roots the chat and note commands (`memex::registered_root`) read and
    write, which are exactly the open stores' roots (`live_roots`), so a
    rewrite can neither add a root nor shut them out of an open one;
  - whether the memex write lane may write a connected vault
    (`memex::registered_write_root`): its open store's read-only flag, never
    the registry's `perms`;
  - the roots Settings lists and reads markers and settings from
    (`live_config`): the current vault is the open default store, a connected
    vault or folder shows only while its route is open at that folder, each
    with its store's adopted flag (and a connected vault with its store's
    read-only flag), and the active vault only when it is one of those. With
    no open default store, Settings shows no vault. The current vault has no
    registry write right: its write right comes from the vault's own
    `memex.json` on disk (`memex::memex_write_allowed`), as in the standalone
    build;
  - the folder a picker starts in, and Reveal in Finder.

  Inspecting a picked folder meets the refusal first, because the picker
  grants a folder before it refuses it.
- **No demo mode.** Demo mode binds `memex-demo` beside the corpus, which may
  be Rotli's own demo vault, so a host build ignores a `demo.on` flag and
  refuses to turn demo mode on.
- **Standalone Rotli** skips all of this.

## The command line makes no unmarked vault

Opening a folder for writing makes it a vault: `CorpusStore::open` creates
`.rotli/`, the reserved folders and, in an empty folder, the welcome note. In
the app a registry writer marks the folder first. The headless CLI has no
registry write on the way to its open, so it marks in `Workspace::open`
(`app_identity::claim_new_vault`), before anything is written.

- **Which calls.** Every `rotli` command and workspace MCP tool that opens a
  root for writing goes through `Workspace::open`, reads such as `notes list`
  and `notes search` included, so one call covers them all. `roots`,
  `agent config` and `mcp config` open no store, `agent doctor` opens read-only,
  and `agent self-test` works in a temporary folder of its own, so none of
  these marks or makes anything.
- **A folder already marked** stays as it is. This is every folder the app
  bound, and every one the CLI made.
- **A new folder** must pass what the app asks of a new choice: the vault
  refusal, the private folders `reject_privileged_root` names
  (`private_roots.rs`, with this build's support folder and, for Linux,
  `~/.local/share/<bundle ID>`; its own scratch vault excepted), and a support
  folder that is not a link. The command line also follows links in that list,
  so what a linked `~/.ssh` points at stays private.
- **It must also be empty,** a Finder's `.DS_Store` aside. The app's picker
  adopts a folder with files because a person chose it there. Nobody confirms
  an environment variable, so a command line that marked such a folder would
  scaffold into a code folder or a notes tree and keep it as the app's own. The
  person opens it in the app first, which marks it. Before this, the first
  command on such a folder scaffolded it unmarked and every later one refused
  it, so nothing that worked stops working.
- **The Librarian** server checks that its vault is still switched on before it
  opens it, so a bound folder whose `.rotli/` was removed isn't made a vault
  again.
- **A connector's root** (the relay) is the app's own open vault and is not
  marked here; a host build can't pair a relay.
- **Standalone Rotli** marks nothing and refuses nothing here.

A folder an earlier host build's CLI turned into notes has `.rotli/` and no
mark. Nothing tells it apart from a Rotli vault, so it stays refused: start
again in a new empty folder.

## Keeping it closed

Each review round of this slice found one more path that bound a root
without the refusal. `check:vault-binds` (`scripts/check-vault-binds.mjs`)
now lists the functions that make a path a root (the store opens, the
registry writers, the mark, the asset-protocol grants, the watchers, the
helper's config, and the wrappers around them) and the registry readers
(`resolve_corpus`, `read_corpus_config`, `ensure_corpus_config` and the
rest), since a folder taken from a registry read is a root source. Every
call in production Rust says why its path is safe with
`// vault bind (<category>): <reason>`, on the call's line or in the comments
right above it. Three categories are checked:

- **`refused`** needs a refusal (`reject_privileged_root`,
  `refuse_existing_vault`, `refuse_pinned_root`) that names the same variable
  as the marked call, directly or through a `let` made after the refusal. For
  a bind, the refusal comes first, in a block that encloses the call. For a
  registry read, it comes after the read, in the read's own block, and takes
  what the read bound.
- **`live`** is the same with a `host_registry::live_*` call; a read passed
  straight into one counts.
- **`delegated`** is allowed only inside a function on one of the two lists,
  whose own callers say why.

One shared variable is enough, so a call that takes two paths
(`carry_settings(current, target)`) needs one of them covered; its marker
says where the other comes from. The guard also finds calls through an alias
(`use … as`, a plain or glob `use` of a sink, `use …::{self as m}`, a type
alias), a sink passed as a value (`.map(CorpusStore::open)`), and a
`CorpusConfig` parsed straight from JSON. Each file's count per category is
pinned in `scripts/vault-bind-allowlist.json`, so a new caller fails until
it is reviewed.

**The guard is a tripwire, not a proof.** It reads lines and braces. It
doesn't follow control flow (an early return, a refusal whose error is
dropped), a variable reassigned without `let` or copied before the refusal,
or a method called in UFCS form (`CorpusState::insert_root(&state, …)`), and
a variable that happens to be shared satisfies it. A reviewer still reads
each marker. The `launch_secures_the_registry_and_writers_mark_their_roots`
fence lists the commands that take roots after launch.

## The host entry (Rust)

`src-tauri/src/app_host.rs`. Standalone Rotli's binary calls
`rotli_lib::run(tauri::generate_context!())`. A host build calls
`rotli_lib::run_with_host(AppHost::new(context).plugin(…).words(…))` and
passes:

- **its Tauri context:** its bundle ID, bundle name, capability files and front
  end;
- **extra plugins**, registered after Rotli's own in the order given. A host's
  commands are plugin commands, because Tauri allows one invoke handler and
  that one is Rotli's;
- **`HostWords`**: its own words. `shared_state`, `no_keychain` and
  `existing_vault` are the sentences shown where it declines shared state, where
  it has no Keychain, and where it refuses an existing vault;
  `existing_vault_file` is the sentence for a file opened from Finder inside
  a vault it doesn't own. Rotli's defaults are neutral. `welcome_note` and
  `welcome_lessons` are the notes a new vault starts with, a host's scratch
  vault included (see "The seed set" below).
  `product_name` is the name in the menu-bar item and the app menu's Quit
  (see "The menu-bar item" below);
- **`without_tray()`**: no menu-bar item from Rotli (see "The menu-bar item");
- **`on_opened_urls(…)`**: its handler for the URLs macOS opens the app with
  (see "Opened URLs");
- **`start_hidden(…)`**: whether this launch keeps its window hidden, asked
  as the app finishes launching (see "A quiet start"). The predicate can read
  `host::launched_as_login_item` and `host::pending_opened_urls`.
- **`owns_dock_icon()`**: the host sets the Dock icon, so Rotli never does
  (see "The Dock icon").

Three calls reach the running shell from a host's own code: `host::show_main`
and `host::quit` (see "The menu-bar item"), and `host::open_settings` (see
"Opening Settings").

Only Rotli's own binary (`src-tauri/src/main.rs`) expands Rotli's Tauri
context. The library never does, so a host crate builds without Rotli's
`dist/`. A fence (`app_host::tests`) keeps it that way.

### The seed set

The notes a new vault starts with come from one place,
`src-tauri/src/welcome_seed.rs` (`seed()`), and every writer reads it:

- **A new vault from the folder panel** (first run's folder step, Location's
  "Create a new vault"): `scaffold_memex` writes `MAP.md` and the welcome
  note, then `seed_welcome` adds the lessons (`corpus_seed_welcome`).
- **Settings › Open welcome folder**: `seed_welcome` again. It brings back a
  lesson that was removed and never recreates the welcome note.
- **A plain notes folder's first note** (`CorpusStore::first_run`): an empty
  notes folder, the scratch vault and **a folder the headless CLI makes** (see
  "The command line makes no unmarked vault").

A host gives its set through `HostWords`. Each part falls back on its own:

- **`welcome_note: Option<String>`** is the whole Markdown body, `# Title`
  first and no frontmatter. The heading names the note, and the title names
  its file. In a new vault it is `wiki/Welcome/<Title>.md`, beside the lessons;
  a character a file name can't hold becomes `-`. In a plain folder it is
  `Inbox/<slug>.md`: `# Welcome to Synthetic` is written as
  `Inbox/welcome-to-synthetic.md`.
- **`welcome_lessons: Option<Vec<SeedNote>>`**: the lessons in a new vault's
  Welcome folder, each a `SeedNote { filename, body }`. Use a `.md` name the
  vault's store writes (`corpus::validate_component`): no folder, no leading
  dot, no `:`, backslash or control character. The body starts with `# Title`.
  `Some(vec![])` means no lessons.
- **No two notes of the set share a title or, case aside, a file name**
  (`SeedSet::is_distinct`). That includes the welcome note against Rotli's
  lessons when the host brings no lessons of its own. `seed_welcome` finds
  each note by its title, so a welcome note titled "Writing" would stand in
  for Rotli's "Writing" lesson, and the lesson would never be written.
- **Anything a host leaves out is Rotli's own, under the host's name.** The
  catalog's file names and bodies (`src/assets/welcome.json`) are written with
  `product_name` in place of "Rotli": "Welcome to Example Host", "Example
  Host saves as you type". `MAP.md` reads "The index of this Example Host
  vault." Every "Rotli" in the catalog refers to the running app, and
  `welcome_seed_tests` pins the lines where it appears. A new mention that
  means something else has to be written another way.
- **A build with no system-wide shortcuts teaches none.** Rotli's welcome
  note loses its ⌥A line, in Rotli's name or a host's (see "Shortcut lines").
- **With Rotli's own words, nothing changes.** That means no `welcome_note`,
  no `welcome_lessons` and no `product_name`, whatever the other words say.
  In the standalone build the set is then the catalog byte for byte: `Welcome to Rotli.md` at the
  vault root, `Inbox/welcome-to-rotli.md` in a plain folder, and Rotli's
  `MAP.md`. `welcome_seed_pin_tests` asks for the standalone build's set by
  name and pins every file name and SHA-256, so it passes under any app ID.
- **A host's welcome note is never at the root.** The root holds one
  sanctioned note, `Welcome to Rotli.md` (`memex::WELCOME_PRESET_FILE`). Its
  fixed name is what the corpus gate and the rename rule key on, so no host
  input reaches them. A host's note in `wiki/Welcome/` is an ordinary note
  that every build shows, standalone Rotli included.
- **No history for a host's text.** An untouched older lesson is refreshed to
  the current one only when it is Rotli's own note under Rotli's own words
  (`welcome-history.json`). A host's note, or Rotli's note under a host's
  name, is never rewritten.
- **A set that can't be seeded** stops a host's debug build at launch
  (`set_host_words`). A release build drops the broken part and writes
  Rotli's in its place, under the host's name. It drops the lessons when they
  clash with the welcome note, and the welcome note when it clashes with
  Rotli's lessons. The page checks the same rules at `registerHost` and throws
  (`validateHostContent`).

```rust
fn words() -> rotli_lib::HostWords {
    rotli_lib::HostWords {
        product_name: Some("Synthetic".into()),
        welcome_note: Some(include_str!("welcome.md").into()),
        welcome_lessons: Some(vec![rotli_lib::SeedNote {
            filename: "1 · Capture.md".into(),
            body: include_str!("capture.md").into(),
        }]),
        ..Default::default()
    }
}
```

**The CLI gets the same set.** The headless CLI runs before `run_with_host`,
so a host's binary hands it the same words through
`rotli_lib::run_headless_with_host(&args, words)`, in place of
`run_headless_if_requested`. A folder the CLI turns into notes then starts with
the host's welcome note, or Rotli's under the host's name, and never with
`welcome-to-rotli.md`. A host that calls `run_headless_if_requested` still
gets Rotli's. Standalone Rotli's binary is unchanged.

```rust
let args: Vec<String> = std::env::args().collect();
if let Some(status) = rotli_lib::run_headless_with_host(&args, words()) {
    std::process::exit(status);
}
rotli_lib::run_with_host(rotli_lib::AppHost::new(context).words(words()));
```

**The page gets the same set** through `registerHost({ welcome: { note,
lessons } })`, with the same rules (see "The host registry"). On the Mac, Rust
writes the vault and the page files the notes it returns into Main's Welcome
folder. The page's copy seeds the browser twin and gives Settings › General
its lesson count. A host should give both sides the same set.

**For a host repinning:** `HostWords` is a public struct, so a new field can
break a host's literal. A host that builds `HostWords { … }` must set every
field (`welcome_note: None` keeps today's note, `product_name: None` keeps
"Quit rotli"), or use `..Default::default()` only when it leaves at least one
field unset. With every field set, the struct update has no effect: clippy's
`needless_update` rejects it in a crate that denies warnings (plain `rustc`
accepts it). `product_name` arrived after `welcome_note` (2026-11-27), and
`existing_vault_file` after that (2026-11-27), and `welcome_lessons` after
that (2026-11-28), so a host that lists every field adds each when it
repins. A host that set its own `existing_vault` and
wants its own words for a file too sets `existing_vault_file`; otherwise a
file gets Rotli's neutral file sentence.

### The menu-bar item

Standalone Rotli has one menu-bar item (tray id `rotli`): its mark, a menu
with "Open rotli" and "Quit rotli", and a left click that shows or hides the
main window. A host keeps it by default, and `HostWords::product_name`
renames both items and the app menu's Quit ("Open Synthetic", "Quit
Synthetic"). `None`, an empty name or one of only spaces keeps Rotli's
strings exactly, lower-case included. The labels come from `host::open_label`
and `host::quit_label`.

A host that ships one menu-bar item of its own calls `without_tray()`. Rotli
then builds no tray icon and no tray menu: every tray API Rotli touches is in
`host::build_tray`, which the shell calls only with the tray on, and nothing
else in Rotli (Rust or the front end) looks a tray up, sets its title or swaps
its icon. A fence (`host::tests`) keeps it that way. Rotli's closed windows
hide rather than close, as before; the host's item is then the way back, or the
Dock icon when "Show in Dock" is on. Rotli starts as a menu-bar app
(`Accessory`) until the person's Dock setting applies, as it always has.

The host's tray calls two functions, each a thin wrapper over what Rotli's own
items do:

- **`rotli_lib::host::show_main(&AppHandle)`** shows and focuses the main
  window (`SummonIntent::ShowMain`, Rotli's "Open rotli").
- **`rotli_lib::host::quit(&AppHandle)`** quits as ⌘Q does (`graceful_quit`):
  every window saves and flushes first, then the app exits. It returns at
  once. A window that can't save keeps the app open and says why in the main
  window.

```rust
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;

let host = rotli_lib::AppHost::new(context)
    .without_tray()
    .words(rotli_lib::HostWords { product_name: Some("Synthetic".into()), ..Default::default() })
    .plugin(
        tauri::plugin::Builder::<tauri::Wry>::new("synthetic-tray")
            .setup(|app, _| {
                let notes = MenuItemBuilder::with_id("synthetic-notes", "Open Notes").build(app)?;
                let quit = MenuItemBuilder::with_id("synthetic-quit", "Quit Synthetic").build(app)?;
                let menu = MenuBuilder::new(app).items(&[&notes, &quit]).build()?;
                TrayIconBuilder::with_id("synthetic")
                    .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?)
                    .menu(&menu)
                    .on_menu_event(|app, event| match event.id().as_ref() {
                        "synthetic-notes" => rotli_lib::host::show_main(app),
                        "synthetic-quit" => rotli_lib::host::quit(app),
                        _ => {}
                    })
                    .build(app)?;
                Ok(())
            })
            .build(),
    );
rotli_lib::run_with_host(host);
```

Give the host's items ids other than `open`, `quit` and Rotli's app-menu ids
(`quit-app`, `close-tab`, `close-window`, `edit-undo`, `edit-redo`): Rotli's
app-wide menu handler matches those. A host's own Quit should call
`host::quit`, never `AppHandle::exit`, which skips the flush.

### Opened URLs

macOS hands an app the files and URLs it opens (Open With, a Dock drop, a
link in the host's own scheme from `CFBundleURLTypes`) as
`RunEvent::Opened`. Under `run_with_host` Rotli owns the run loop, so a host
passes a handler:

```rust
rotli_lib::AppHost::new(context).on_opened_urls(|app, urls| {
    for url in urls {
        // synthetic-host://… : the host's own routing
    }
});
```

- **What the host gets:** every URL in the event that isn't a `file:` URL,
  in order, in one call (URLs held until setup come together in one call). A `rotli://` URL is the host's too: it never reaches
  Rotli's link handling in a host build. An event with no such URL makes no
  call.
- **What Rotli keeps:** the `file:` URLs, files and folders. Rotli opens them
  after the hook returns, as Finder's Open With opens them in standalone Rotli
  (`open_from_finder`), behind the vault refusal (see "Where Rust checks").
  The host's bundle must declare the document types itself
  (`CFBundleDocumentTypes`) for Finder to offer it.
- **When:** never before Rotli's setup is done. AppKit can send the files a
  launch was asked to open before the app finishes launching, so before
  setup has checked the identity (exit 78), opened the vaults or made the
  main window. `host::on_run_event`, the first statement of the run loop's
  closure, holds every `Opened` URL that arrives before then
  (`host::OpenedQueue`). Setup releases them, in the order they came, right
  after the vaults open, where standalone sweeps its deep-link plugin's
  `get_current()`. So the hook can run during setup, with the main window
  made and `show_main` safe, but before Rotli's own tray (when on) and its
  app-menu Quit exist; a host's plugins have already run their setup. After
  setup, each event goes straight through. A file refused on a cold launch
  raises its notice during setup, before the page listens; the notice is
  held until it does (see "Held for the page").
- **Read early, delivered later:** `host::pending_opened_urls()` shows a
  `start_hidden` predicate the held URLs and takes none of them (see "A quiet
  start").
- **Order within an event:** the hook runs first, in one call, then Rotli
  opens the files (`host::dispatch`, unit-tested with recording closures).
  Fences keep the queue in front of both and the release after the identity
  check and the vaults.
- **The hook must never block or run a modal.** It runs on the main thread,
  inside tao's handler for the event, so hand slow work off and show any
  window or dialog after it returns (`app.run_on_main_thread` from a spawned
  thread, for example). A nested run loop (a blocking dialog, say) during the
  hook lets a second `Opened` arrive while tao still holds its handler lock,
  and tao locks it again: the app deadlocks or panics. Standalone's deep-link
  path has the same rule.
- **Standalone** passes no hook and its deep-link plugin takes every URL, as
  before: the run-loop path runs only when `owns_shared_state()` is false. A
  crate that calls `run_with_host` but is built with Rotli's own bundle ID is
  standalone, so its `on_opened_urls` hook is never called.

### Opening Settings

`rotli_lib::host::open_settings(&AppHandle, pane_id: &str)` shows the main
window on Settings › that pane, Rotli's or the host's:

```rust
rotli_lib::host::open_settings(app, "synthetic-account"); // a host pane
rotli_lib::host::open_settings(app, "appearance");        // a built-in pane
```

- **It follows a pane link's rules** (`openPane`, `opensPane` in
  `settingsNav.ts`). An id no pane has does nothing, and warns in the
  console under the dev server (a link throws there; a request from outside
  only warns). A pane whose `visible` says no, a notes pane in a host
  without notes, and a pane this platform doesn't show do nothing too. Only
  the page knows the host's panes, so Rust sends the id and the page judges
  it (`src/services/hostRequests.ts`, `settingsPaneOpens`).
- **What "nothing" means.** For an id that opens nothing, Settings doesn't
  open and the window doesn't come forward, with one exception: a request
  held from before the page listened (see "A cold launch"). For one that does, the page
  sets the same store request the app's own links use
  (`setSettingsPaneRequest`, then `setSettingsOpen(true)`) and then asks
  Rust to show the window (`show_main_window`). In a host without notes,
  Settings is already the whole window, so only the pane request is set:
  the open flag would switch the titlebar to its Settings identity.
- **The route.** No Rust-to-page Settings event existed, so there is one
  now, `rotli:open-settings`, and it ends in that existing store route.
- **A cold launch.** A request made before the page listens (from a host
  plugin's setup, or during `start_hidden`'s quiet launch) is held and
  delivered once it does (see "Held for the page"). Several held requests
  run in order; the last pane that opens is the one shown.
- **When the pane is judged.** A held request is judged when the page first
  listens, not later. A host pane whose `visible` depends on state the host
  loads afterwards doesn't show yet, so the request opens no pane. It still
  brings the window forward, on whatever it shows, so a quiet start never
  swallows an explicit request. To land on such a pane, request it again
  once its `visible` says yes. A request made after the page listens is
  judged when it arrives, and one that opens nothing does nothing.
- **Behind a setup screen.** In a host with notes, a request during first
  run or another setup screen sets the pane request behind that screen: the
  window comes forward on setup, and Settings shows on the pane once setup
  ends.
- It returns at once and reports nothing back: the host can't tell whether
  the pane opened.

### A quiet start

A host that registers as a login item (`SMAppService`) wants that launch to
start with no window. A host with a URL scheme may want the same for a launch
through one of its URLs, so that only its own window shows. It passes
`AppHost::start_hidden(|| …)` and reads both inside it, with
`rotli_lib::host::launched_as_login_item()` and
`rotli_lib::host::pending_opened_urls()`:

```rust
rotli_lib::AppHost::new(context)
    .start_hidden(|| {
        rotli_lib::host::launched_as_login_item()
            || rotli_lib::host::pending_opened_urls().iter().any(|url| url.scheme() == "synthetic-host")
    })
    .on_opened_urls(|app, urls| {
        // synthetic-host://run/… : show the host's own window for it, after
        // this returns (see "Opened URLs")
    });
```

A host whose other URLs should still open `main` narrows the test, to
`url.host_str() == Some("run")` as well, say.
`pending_opened_urls()` holds every waiting URL except `file:` ones, and
that includes `rotli://` deep links, so `!is_empty()` alone would hide `main`
for a Rotli link too. Test the scheme, as above.

- **When it is asked.** Once, at the start of Rotli's setup, right after the
  identity check (`host::decide_at_launch`). Setup runs inside
  `applicationDidFinishLaunching`. tao's delegate calls
  `AppState::launched`, which dispatches `NewEvents(StartCause::Init)`
  synchronously (tao 0.35.3 `app_delegate.rs:125`, `app_state.rs:284-307`).
  tauri-runtime-wry maps that to `RunEvent::Ready` (2.11.4 `lib.rs:4173`).
  tauri runs `setup` inline there (2.11.5 `app.rs:1423`), building the config
  windows (`app.rs:2524`) and then calling Rotli's setup closure. That is the
  one moment the launch's Apple event is current. A plain AppKit probe saw
  no current event in `applicationWillFinishLaunching`, the `oapp` event in
  `applicationDidFinishLaunching`, and none a run-loop turn later. So a
  predicate asked in `launch()`, before `run`, could never see the login
  flag.
- **`pending_opened_urls()`** returns the URLs already held for setup, `file:`
  ones left out (`host::OpenedQueue`), and takes nothing: the hook is handed
  the same URLs when setup releases them. It is meant for the predicate. It is
  empty in standalone Rotli, which never fills the queue, after the release,
  and off macOS. It answers with or without an `on_opened_urls` hook, but a
  host that stays hidden for a URL needs the hook to show anything for it.
- **A launch URL has been there in time in every run seen, but nothing
  guarantees it.** tao and tauri add no delay and no order
  of their own: tao installs the run loop's callback before `[NSApp run]`
  (0.35.3 `event_loop.rs:233-234`) and passes `application:openURLs:` straight
  to it (`app_state.rs:309-311`); tauri-runtime-wry forwards `Opened`
  (2.11.4 `lib.rs:4387`) and tauri hands it to the app's closure without
  waiting for setup (2.11.5 `app.rs:1438`, `app.rs:2630`), where Rotli holds
  it. The order itself is AppKit's. A bare tao 0.35.3 app on macOS 27.0.1,
  launched with a URL by `open -a`, got `Opened` before
  `applicationDidFinishLaunching` in 8 launches of 8. That is one probe, not
  a promise: if a launch URL ever arrives after the decision, the predicate
  sees none and answers as for a plain launch, `main` shows, and the hook
  still gets the URL.
- **A URL can still arrive after the decision.** One opened while the app is
  already launching or running is not part of the launch: in the same probe, a
  second URL opened right behind the first arrived just after
  `applicationDidFinishLaunching`. The predicate doesn't see it. It goes to the
  `on_opened_urls` hook, which setup has released by then. So show the host's
  window from the hook, for every URL that wants it, whatever the predicate
  answered. After a no, `main` is already up, and a late URL doesn't hide it.
- **`launched_as_login_item()`** is true when the current Apple event is
  `kAEOpenApplication` and its `keyAEPropData` is
  `keyAELaunchedAsLogInItem`. It is false anywhere else: outside the
  predicate, on other platforms, and in a launch from Finder, the Dock or
  `open`. A host can read the flag its own way, at the same point.
- **Why nothing can flash.** With a predicate, `host::apply_at_launch` sets
  `visible: false` on the context's `main` entry before `.build(context)`,
  whatever the predicate will say. tao never orders a hidden window front
  (`makeKeyAndOrderFront` runs only when `visible`), and the page loads in
  it. The page's load-time call (`persist.ts`, which passes `atLaunch`) is
  skipped until the decision, and after a yes, so the page can't show the
  window first. A no shows the window in setup, then the page's call shows
  it as standalone's does. tao still zooms the window (`maximized`) after
  making it. A plain AppKit probe showed `zoom:` leaves a window that was
  never ordered front off screen, and that it shows zoomed later.
- **Nothing here hides a window**, so a show before the decision stands: a
  request held for the page, or a `show_main` from a host's
  `on_opened_urls` hook. A `show_main` from a host plugin's own `setup` does
  nothing: plugin setup runs inside `build()`, before the `main` window
  exists, so after a yes the window stays hidden. A host that wants the
  window up from its plugin setup returns no from its predicate instead, or
  calls `open_settings`, which is held for the page.
  After a yes, the load-time call is skipped on every load of `main` in the
  process, a reload included. That changes nothing, since a reload leaves
  the window as it was.
- **A relaunch shows its window.** Rotli's relaunch (a demo-mode switch, an
  update, a vault change) goes through `open -n` or a direct start. Neither
  is a login launch: the probe's `open -n … --args --synthetic-login` got an
  `oapp` with no login flag. So the predicate above answers no, whatever
  arguments the relaunch carries, and it carries no URL. So the example above
  answers no. A predicate keyed on an argument would answer yes again, which
  is why it reads the flag.
- **Showing it later:** `host::show_main(app)`, `host::open_settings(app,
  …)`, or the Dock icon when "Show in Dock" is on (macOS sends `Reopen`;
  it shows the window only when none of Rotli's windows is up). So do a
  second launch of the app and `rotli open` (both nudge the running
  instance, which shows the window), a file opened from Finder and a refused
  one, because each says where it went, and a failed quit flush.
- **Onboarding waits too.** A quiet start skips the load-time show on a
  first run as well, so a new install launched quietly shows its onboarding
  only once the host shows the window.
- **Standalone** passes no predicate. The window list is untouched, nothing
  is asked in setup, and the page's call shows the window exactly as before,
  at the same moment. Unit tests compare the whole window list with the
  config's.
- **Fences** tie the wires together: launch arms the one state the command
  reads, setup decides after the identity check and before the opened-URL
  release, and `persist.ts` and `tauri.ts` send `atLaunch`. Reverting any
  of them fails a test.

### Held for the page

Rotli's setup runs before the main page loads, and a page hears only the
events sent after it listens. So Rust holds what it sends the main page
until the page says it listens:

- **What is held:** main's refusal notices (`host::notice`: a file refused
  under a host, a folder refused in either build) and `open_settings`
  requests. A fence keeps every main-bound `rotli:open-notice` and every
  `rotli:open-settings` in `host.rs`, behind the hold.
- **How it is released.** The page registers both listeners, waits until
  they are registered, then calls `host_page_ready`, which returns what was
  held (notices first, then Settings requests, each in the order it came).
  From then on each one is sent as it comes. Listening before taking means
  nothing falls between the two (`attachPageRequests`). Several held
  notices show as one, since the notice line shows one at a time. If the
  call fails after Rust let go, the dev server warns in the console.
- **The first load only.** The hold ends at the first `host_page_ready`. A
  notice or request sent while `main` reloads (after a content-process
  crash, say) goes to no listener, as before.
- **Only main releases.** Every window loads the same bundle; a call from
  any other window gets nothing and releases nothing.
- **React's development double mount** tears down the first mount before it
  listens, so that mount never takes; the second does. A mount torn down
  after it took still delivers, since Rust has already let go.
- **Standalone** takes the same path: a folder Finder opens Rotli with on a
  cold launch that `reject_privileged_root` refuses is held like a host's
  notice, where before it went to no listener. That it then shows is not
  proven live (see "Proof"). A warm notice arrives as before.
- **Where a notice shows:** the sidebar's error line, as before. A host
  without notes has no sidebar, so a notice shows nothing there (as before).

### Building a host crate

`tauri build` in a host crate can fail with `can't find crate for
tauri_macros` (or another proc macro). It looks like the host's own release
profile is the cause, not Rotli. A crate that depends only on `tauri`, with
`codegen-units = 16`, `lto = "thin"` and `strip = "symbols"`, fails the same
way, with or without `MACOSX_DEPLOYMENT_TARGET`. Built with cargo directly, the
same crate shows the real error: macOS won't load a stripped proc-macro dylib
(`mis-aligned LINKEDIT string pool`). Leaving proc macros unstripped makes
`tauri build` pass. Rotli's own profile, which strips too but uses
`codegen-units = 1` and `lto = "fat"`, built in the same scratch crate, but it
reused that crate's target folder. Which of those two settings interacts with
`strip` is not isolated. The fix was checked on that minimal crate and then on
a real host crate's full graph (`codegen-units = 16`, `lto = "thin"`,
`strip = "symbols"`): one `tauri build --bundles app --no-sign` passed, the
binary's minimum macOS was 13.0, and `Cargo.lock` didn't change (2026-11-25,
Rust 1.97.1). In the host crate's `Cargo.toml`:

```toml
[profile.release.build-override]
strip = false
```

Then `tauri build` works, and the binary gets the deployment target from
`bundle.macOS.minimumSystemVersion`. A plain `cargo build` followed by
`tauri bundle` doesn't get that target.

## Scoping Rotli's commands

**A host that adds local webviews of its own must do this, and close what
"What command permissions don't cover" lists.** Standalone
Rotli's `build.rs` declares no app manifest, and a host's doesn't by default.
Without one, Tauri 2.11 checks permissions only for plugin commands and for
remote origins. Rotli's own commands (`corpus_read`,
`corpus_write_file_bytes`, `app_settings_write` and the rest) then run for any
local page, and a page on a URI scheme the host registered is local. Remote
pages, Rotli's private browser and pinned sites among them, are refused either
way.

### The list

`src-tauri/app-commands.json` is checked in so a build script can read it
without depending on `rotli_lib`:

```json
{ "version": 1, "commands": ["agent_bridge_ready", "…"], "webviews": ["capture", "chat", "finder_*", "main", "quick"] }
```

- `commands`: every command in Rotli's `generate_handler!`, by the name the
  front end invokes, sorted.
- `webviews`: the webview labels and label patterns Rotli's capability files
  name. `finder_*` is a folder window.

`check:ipc` fails when:

- `commands` differs from the handler in either direction, or `webviews` from
  `src-tauri/capabilities/**`;
- either list is unsorted or repeats a name;
- a label is a glob pattern other than `finder_*`. Tauri reads labels as
  patterns, so a `*` would give every local webview every command;
- a capability targets `windows` or grants `remote` pages, since each label it
  names is published as one that gets every command;
- a capability is in a shape the check doesn't read (a list of capabilities,
  TOML, JSON5, or one written inline in a `tauri*.conf.json`);
- there is more than one `invoke_handler` (Tauri keeps the last), a handler
  entry isn't a plain path, or a `#[command(rename = …)]` would register a
  name the list can't show.

### The host's `build.rs`

`serde_json` goes in `[build-dependencies]`. Point `ROTLI_COMMANDS` at the
list in the same Rotli checkout the host compiles, so the list and the code
can't come from different commits.

```rust
use std::fs;

/// Rotli's list, in the checkout this host pins, relative to the host crate.
const ROTLI_COMMANDS: &str = "../rotli/src-tauri/app-commands.json";
const COMMAND_SET: &str = "permissions/rotli-commands.toml";

fn main() {
    println!("cargo:rerun-if-changed={ROTLI_COMMANDS}");
    let text = fs::read_to_string(ROTLI_COMMANDS).expect("read Rotli's command list");
    let list: serde_json::Value = serde_json::from_str(&text).expect("the list is JSON");
    assert_eq!(list["version"], 1, "unknown command list version");
    let names: Vec<String> =
        serde_json::from_value(list["commands"].clone()).expect("command names");
    // with no names Tauri builds no app manifest, and so checks no app command
    assert!(!names.is_empty(), "Rotli's command list is empty");

    // one set holding every allow-<command>, so the capability names one thing
    let allow: Vec<String> = names
        .iter()
        .map(|name| format!("allow-{}", name.replace('_', "-")))
        .collect();
    let set = format!(
        "[[set]]\nidentifier = \"rotli-commands\"\ndescription = \"Rotli's app commands\"\npermissions = {}\n",
        serde_json::to_string(&allow).expect("a TOML array")
    );
    fs::create_dir_all("permissions").expect("create permissions/");
    if fs::read_to_string(COMMAND_SET).ok().as_deref() != Some(set.as_str()) {
        fs::write(COMMAND_SET, set).expect("write the command set");
    }

    // AppManifest wants 'static names; a build script may leak them
    let commands: Vec<&'static str> = names.into_iter().map(|name| &*name.leak()).collect();
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(commands.leak())),
    )
    .expect("tauri build");
}
```

### The host's capability

`capabilities/rotli-commands.json`:

```json
{
  "identifier": "rotli-commands",
  "description": "Rotli's app commands, for Rotli's own webviews only",
  "webviews": ["capture", "chat", "finder_*", "main", "quick"],
  "permissions": ["rotli-commands"]
}
```

- **`webviews`, never `windows`.** A `windows` grant covers every webview
  inside that window, so a host page added as a child of `main` would get every
  command.
- **The labels** are the list's `webviews`. A host that would rather not keep
  them in step by hand can write this file from `build.rs` the same way. A
  Rotli window missing from it is refused every command.
- **Host labels.** No host webview may take one of those labels or start with
  `finder_`, whether Rust creates it or a page does at run time. Give host
  webviews none of `core:webview:allow-create-webview`,
  `core:webview:allow-create-webview-window` and `core:window:allow-create`:
  with them a page could open a `finder_…` webview on its own scheme and get
  every command.
- **Rotli's other capabilities** (core and plugin permissions,
  `src-tauri/capabilities/`) are unchanged by this. The host's context carries
  its own copies, for Rotli's labels only, by `webviews`.

### Permission identifiers

For each name given to `AppManifest::commands`, `tauri-build` 2.6.3 (through
`tauri-utils` 2.9.3) generates two permissions:

| For `corpus_read` | Rule |
|---|---|
| `allow-corpus-read` | `allow-` and the command with `_` turned into `-` |
| `deny-corpus-read` | the same with `deny-` |

- They take **no prefix** in a capability. `allow-corpus_read` fails the build
  as an invalid identifier.
- Tauri generates **no `default` or set** for an app manifest. `rotli-commands`
  above is a set `build.rs` writes. Listing every `allow-…` in the capability
  works too.
- A capability that names a permission the manifest lacks fails the build.
- Tauri writes `permissions/autogenerated/<command>.toml` into the host crate.
  Those files and `permissions/rotli-commands.toml` are generated, so the host
  can leave them out of git. Tauri doesn't delete the file of a command that
  left the list; the set no longer names it.

### What changes, and what doesn't

- Once the manifest exists, **every app command is checked for every webview**,
  Rotli's included. A command missing from the grant is refused in Rotli's own
  windows, which is why the check above runs in both directions.
- Folder windows get every command, as they do in standalone Rotli.
- A host's own commands are plugin commands and keep their own permissions.

### What command permissions don't cover

Command permissions are one layer, not a sandbox. Load into a host's webviews
only pages the host ships, never third-party content. This list isn't claimed
to be complete.

- **Code in Rotli's webviews.** Scoping separates webviews, not code. The panes
  and blocks a host registers (see "The host registry") are bundled into
  Rotli's front end and run in Rotli's webviews, so they can call every
  command. A host page that shouldn't have that belongs in a webview of its
  own.
- **Events: give host webviews no `core:event` permission at all.** They are a
  way to read and a way to write, and neither needs an app command.
  - *Read.* `listen` defaults to the target `Any`, and Tauri hands an `Any`
    listener every event, those emitted to `main` by label included. A host
    page that may listen gets what Rotli's windows tell each other, the text
    of a quick capture (`rotli:capture`) among it, which Rotli files as a
    secure note.
  - *Write.* A page that may emit can send `rotli:capture` itself, and `main`
    then writes a secure note into the open vault.
  - `core:default` contains `core:event:default`. Don't copy Rotli's
    `default.json` or `folder-windows.json` grants to a host webview.
- **`asset:` reads files.** Tauri registers `asset:` on every webview, checks
  one app-wide scope, and answers with the asking webview's own origin in
  `Access-Control-Allow-Origin`. Rotli adds every open vault, folder window
  and Finder-opened file to that scope. So a host page can `fetch()` any file
  there whose path it knows or guesses, secure notes included.
  - Dot-files and dot-folders, `.rotli/` among them, stay out by default. The
    host's own `tauri.conf.json` decides:
    `app.security.assetProtocol.scope.requireLiteralLeadingDot`, true on macOS
    when unset. Don't set it to `false`.
  - Tauri adds `app.security.csp` only to its own pages. A page on a host
    scheme has no CSP unless the host's scheme handler sends one, so send one
    that leaves `asset:` out on every page:

    ```http
    Content-Security-Policy: default-src 'self'; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'; form-action 'none'
    ```

    `ipc:` is for the page's own commands; `default-src 'self'` keeps
    `asset:` out of fetches, images, media and frames.

The scope results come from a mock-runtime probe (see "Proof"). The event
routing, the CORS header, the missing CSP and the header's effect are read from
the Tauri 2.11.5 sources and the CSP rules, not run in a WKWebView.

## The host registry (front end)

`src/host/registry.ts`. A host build's entry imports a module that calls
`registerHost(…)` before it imports Rotli's `src/main.tsx`. The registry locks
on its first read, so a late registration throws. A host can give:

- **`settingsPanes`**: Settings panes with an id, a label, a glyph, a heading,
  an anchor (`after`: the Rotli pane each one follows, or else just before
  About), and a body component. An id that is already Rotli's throws. The
  nav comes from `src/components/settings/settingsNav.ts`, and with no host
  it is exactly Rotli's list.
- **A pane's links (`openPane`).** The body component gets one prop,
  `openPane(id)` (`HostPaneProps`), which shows another pane, Rotli's or the
  host's: `<button onClick={() => openPane("connections")}>`. A pane this
  build doesn't show right now (a notes pane with notes off, a hidden host
  pane) does nothing. An id no pane has throws under the dev server
  (`import.meta.env.DEV`) and does nothing in a built app. A component that
  takes no props is still accepted. Blocks don't get it.
- **A pane that shows only sometimes (`visible`, `subscribeVisible`).**
  `visible: () => boolean` says whether the pane shows; absent, always. False
  takes away its nav row, and nothing opens it: not `navOrder` (which skips
  it), not `openPane`, not a request from elsewhere in the app. Settings calls
  it while rendering, so it must be cheap, change nothing and not throw (a
  throw takes Settings down with it). If the answer can change while Settings
  is open, also give `subscribeVisible(onChange)`, which calls `onChange` when
  it may differ and returns the unsubscribe; a zustand store's `subscribe` is
  one. Without it, Settings reads `visible` again only when it next renders. A
  pane that hides while open gives way to General and stays there if the pane
  comes back.

  ```ts
  { id: "synthetic", label: "Synthetic", glyph, Pane: SyntheticPane,
    visible: () => useSyntheticStore.getState().ready,
    subscribeVisible: useSyntheticStore.subscribe }
  ```
- **Focus after either switch.** When a link or a hidden pane takes the
  focused control with it, focus moves to the new pane's nav row instead of
  dropping to the page. Focus that survives the switch stays where it is, and
  clicking a nav row is as before.
- **`navOrder`**: pane ids, Rotli's or the host's, in the order the nav shows
  them. The named panes trade places among the slots they hold, and every
  other pane keeps its slot, so `["general", "appearance", "connections",
  "<host pane>"]` puts Connections third and leaves About last. A pane this
  build doesn't show is skipped. An unknown id, or one named twice, throws.
- **`paneBlocks`**: components a host adds to General, Connections or About,
  `before` or `after` that pane's own body. They always sit below the pane's
  heading, and blocks in one place render in the order given. Any other pane
  or place throws at registration. With no host, nothing extra renders, not
  even a wrapper.
- **Pane heads.** A host pane's heading is the banner's scenery with no
  character and no object (`SettingsBanner` without `pose` or `motif`), so this
  repository holds no host art.
- **`paneHeads`**: `"rotli"`, the default, keeps each built-in pane's quokka
  pose and motif. `"plain"` gives every built-in pane the same heading as a host
  pane. Every built-in head renders through `PaneHead`
  (`settingsSurface.tsx`). It changes headings only: Appearance's Chat buddy
  studio is part of that pane's body and still draws the quokka. `"bare"` is
  a plain headline on the sheet (`h3.set-bare-title`) on every pane, Rotli's
  and the host's, with no scenery anywhere on the pane: no banner art, no
  sky ornament or clouds in the margins, no horizon band along the bottom,
  and no sky wash behind the rows (`.settings[data-heads="bare"]`). Any other
  value throws at registration.
- **`settingsGroups`**: `{ label, panes }[]`, Settings' nav in groups, each
  under its label (sentence case, as written), in the order given, its panes
  in their order. Every pane no group names follows in a last group,
  "Advanced" unless `words.otherPanesGroup` names it; a group left with no
  pane this build shows is dropped, so with every pane named there is no last
  group. The nav stays one navigation landmark; each group is a
  `role="group"` labelled by its name, and its visible label is hidden from
  assistive tech so it isn't read twice. The rows are the same buttons, in
  the groups' order, so keyboard order is reading order. A group needs a
  label, labels are unique, and a pane sits in one group, or registration
  throws; an id no pane has throws when Settings draws the nav, as
  `navOrder`'s does. Absent: one ungrouped list, as standalone.
- **`notes: false`**: Settings without notes. The window is just Settings. It
  has no "Back to notes", none of Rotli's first-run or vault screens, and no
  notes panes (Keybindings, Browser, Librarian, Security, AI Models, Chat,
  Location). General, Appearance, Connections and About stay.
- **`words`**: the updates line; `productName`, which replaces "Rotli"
  wherever the app's copy means the running app (see "The words, everywhere"),
  in Settings including the nav's foot,
  Connections' lead, the Dock row's explanation, the connected-tool setup
  steps, "Why a copy?" and the two action titles "Hide …" and "Open or hide
  …" (Keybindings lists the second only where its system-wide chord exists;
  what stays is listed under "What a host still sees"); `version`, which
  replaces the bundle's version at the foot of the nav; and `aboutLabel`,
  which replaces "About Rotli" as the nav row and the pane's heading. The
  About pane's body stays Rotli's; a host adds to it with `paneBlocks`.
  Rotli's defaults are exactly today's text. The first read of `productName()`
  locks the registry, so nothing may read it before the host registers. After
  that it is safe, module loads included: the host's registration module runs
  before `main.tsx` is imported, and `app.tsx` reads the name as it loads
  (`registerDefaultActions()`), which fixes the two action titles for the
  app's life. So the module that calls `registerHost`, and anything it
  imports, must not read it before that call.
- **`words.connectionsLead`**: the paragraph that opens Connections, between a
  host's `before` blocks and Web research. A string replaces Rotli's; an empty
  string hides it.
- **`words.notesSectionTag`**: a plain text label after each of Rotli's own
  Connections headings (`.set-section-tag`), to say those sections belong to
  Rotli's notes. Absent or empty, there is no label. The headings are Web
  research, then either Coming soon or, only when the build has `agents`
  (development builds, `lib/featurePolicy.ts`), Remote agents and Extensions. A
  release build of a host therefore shows Web research and Coming soon. A
  host's own blocks are never tagged.
- **`words.dockRow`**: General's "Show in the Dock" switch.
  `{ label?, detail? }` rewords it, each falling back to Rotli's, and an empty
  `detail` shows none. Appearance's App icon line names the switch by the same
  label. `null` retires the switch and shortens that line to "Pick the Dock
  icon." It changes words and the row only: the switch, when shown, still sets
  Rotli's saved Dock setting, and Rotli still applies that setting at first run
  and at launch with the row retired. The lead around the switches names
  `productName`. The note under them is about Rotli's system-wide chords, so a
  build without them doesn't draw it (see "Shortcut lines").
- **`words.otherPanesGroup`**: the label of `settingsGroups`' last group;
  "Advanced" when absent. An empty label throws at registration.
- **`words.aboutBody`**: what the About pane says. A string is one paragraph in
  place of Rotli's own: the lead, the website link, and the feedback link and
  its note. `null` or an empty string drops them. Either way the heading, the
  host's `about` blocks, the version row and the "Built in" credits stay. The
  credits are attribution for third-party editors the host app ships too
  (Excalidraw, Univer), so no word removes them. The version row and the
  credits' sentence use `productName`, and the version row `version`, where a
  host gave them. A host's own `feedback` link is not part of that body: it
  shows below the credits whatever `aboutBody` is (see "Feedback").
- **`aboutGlyph`**: the About row's glyph, where Rotli shows its quokka.
- **`thanksCard`**: the host's thank-you card after first run, or `false` for
  none (see "The thank-you card").
- **`feedback`**: where the host's feedback lanes go, an https link or a
  mailto, or absent for none (see "Feedback").
- **`welcome`**: `{ note?, lessons? }`, the seed set Rust is given too (see
  "The seed set"). A note that doesn't start with `# Title`, or lessons that
  break the rules, throw at registration.
- **`whatsNew`**: the host's own What's new (see "What's new").
- **`themeFamilyNames`**: the name each theme family shows, by Rotli's id
  (see "The look").
- **`appIcons`**: Settings › Appearance › App icon's choices, and the host
  owning the Dock icon (see "The Dock icon").
- **`themeFamilies`**, **`appearance`**, **`Backdrop`** and
  **`sidebarLabels`**: the families offered, Appearance's hidden sections,
  a picture behind the chrome and the sidebar's eyebrows (see "The look").

## What's new

Rotli's What's new lists Rotli's releases, so a host never shows it.
`whatsNewSource` (`src/lib/whatsNew.ts`) is the one place that answers. It
feeds the card at launch (`whatsNewDialog.tsx`), the end of a returning
person's setup (`services/firstRun.ts`), and the palette's "What's new in …"
and "Open the full changelog" actions (`keys/appLinkActions.ts`).

- **Standalone**: Rotli's `src/assets/whats-new.json` at Rotli's version, as
  before.
- **A host with no `whatsNew`**: none. No card appears over Home after first
  run or after an update, and the palette offers neither action.
- **A host with `whatsNew: { notes, changelogUrl? }`**: its own highlights,
  keyed by its own `words.version`, which it must also give (registration
  throws otherwise). The card is titled "What's new in <productName>
  <version>". "See everything new" and the changelog action appear only when
  it gives `changelogUrl`. A host's highlights carry no `platform`, so its
  card never says "Rotli Web only".
- **When the card shows under a host.** Only the version it last showed
  decides. `onboardingVersion` counts Rotli's versions (re-onboarding
  compares it with Rotli's), so it never decides a host's card. A first launch
  records the host's version without a card, and a later version with
  highlights shows once.

## The words, everywhere

`productName` is not only Settings' word. Wherever Rotli's copy says "Rotli"
and means the running app, the copy reads it: first run and the vault screens,
Home's activity card and the dashboard, the search field, chat's notices,
Breve's panes, dialogs, and the errors and notices from the services and from
Rust. With no host every sentence reads exactly as before.

- **`productName()`** (`src/host/registry.ts`) where Rotli writes "Rotli".
- **`inlineName()`** where Rotli writes its lower-case wordmark: "Message
  rotli…", "read-only for rotli". It is the host's `words.inlineName`, else its
  `productName`, else "rotli".
- **Rust.** `app_identity::app_name()` ("Rotli") and
  `app_identity::product_name()` ("rotli"), both from
  `HostWords::product_name`, so a host repinning sets no new field. The
  folder pickers' titles ("Add a folder to rotli"), the quit refusals, the
  Finder-open refusals, and the vault and file errors a person reads use
  them.
- **The window title.** Under a host the page sets `document.title` to
  `productName` as `app.tsx` loads; standalone leaves `index.html`'s title
  alone. The native window's title and the app menu's name come from the
  host's own Tauri config.
- **Never as a module loads.** A host's registration module imports its own
  panes, and they import Rotli's components and stores before it calls
  `registerHost`, so a constant that read the name at import would lock the
  registry first and registering would throw. Every routed constant reads it
  inside a function or a getter (`mainReloadedNotice()`,
  `HEALTH_LABELS.managed`), and `check:product-name` fails a `productName()`,
  `inlineName()` or `appHost()` call at a module's top level anywhere but
  `src/app.tsx`, which loads after the host has registered.
- **The theme family a parsed settings file lacks** is the host's too
  (`parseSettings`), because a host's first launch already has its scratch
  vault bound and reads that vault's empty settings.
- **The note card's "Saved in … at …"** comes from the host's own note flow,
  not from Rotli, so the host words it.

### Keeping the name honest

`check:product-name` (`scripts/check-product-name.mjs`, in both lint chains)
reads every string a person can read that names the app: TS and TSX under
`src/` with the TypeScript compiler (string literals, template parts and JSX
text; not comments, imports, class names or console lines), Rust string
literals under `src-tauri/src/` (not test modules, printed lines or `rotli: `
log lines), and `index.html`'s title. Each one either goes through the words
above or is listed in `scripts/product-name-allowlist.json` with a category.
A new string fails, and so does a listed string that is gone or has no
category. An entry covers one copy of its text in its file; a text that
appears more often says `{ "category": …, "count": n }`, so one listed "Rotli"
can't cover a second. Rust is read by line, so a string literal split across
lines isn't seen. It doesn't read JSON assets (the Welcome catalog), CSS `content`
or Markdown notes; those are listed under "What a host still sees".

**Screens a host shows.** A host keeps all of Rotli's Settings, so no category
can keep "Rotli" there. The allowlist's `hostScreens` names the files the
check treats as Settings: `settingsSurface.tsx`, everything under
`src/components/settings/`, and `state/themeChoices.ts`, which holds the theme
family names. An action's `title` (`registerAction({ title })`) counts as well,
wherever the action is registered, because Keybindings and the palette list
every action. Only `defaults`, `keyed` and `parity-pinned` can keep a "Rotli"
in those places. Everything else goes through the words.

**Links and chords.** The name rules can't see a URL or a key chord, since
neither names the app. `check:product-name` holds two more (2026-11-28):

- **A link to Rotli is listed.** A string with `rotli.co` or Rotli's GitHub
  address, and an import of a name that holds such a link (`ROTLI_REPO_URL`,
  `SITE_URL`, `CHANGELOG_URL`, `ROTLI_WEBSITE_URL`, `feedbackUrl`,
  `SHARE_MESSAGE`, `SHARE_CAPTION`), must be under `links` in the allowlist,
  with how it stays off a host's screen. A new one fails, and so does a stale
  or unexplained entry. The list is a record, not a proof:
  `e2e/host-shortcuts-links.spec.ts` scans a host's screens and clicks the
  card's buttons.
- **System-wide shortcut text is gated.** The chords are read from the
  `global: true` actions in `src/keys/actions.ts`. A string or JSX text that
  names one (or "⌥ Quick"), or promises one without naming it ("system-wide
  shortcut", "from any app", "from anywhere", "anywhere on your Mac", "you
  summon with"), must sit on the true side of a `SYSTEM_SHORTCUTS` condition. The browser twin's demo notes are
  vault content and are left out. A chord formatted at run time isn't text the
  check can read; the e2e scan covers the screens it visits.

The thank-you card's files are in `hostScreens` too.

This rule was added on 2026-11-28 because the guard had passed eight
sentences a host showed in Settings. Each was listed: the Finder row was
filed as `standalone-only` though a host draws it, and the rest sat under
`rotli-name` and `maintainers`. Those categories said why the word was
Rotli's, not that a host never shows it, so no category can be the test. The
check's unit test keeps each of those rows as a fixture.

## The look

The look's seams are typed and checked in `src/host/hostLook.ts` (part of
`AppHost`) and read through `src/host/look.ts`; each is optional, and absent
is standalone Rotli exactly.

- **`themeFamily`**: the theme family a fresh install, first run, Skip setup
  and Settings › Reset start on, any of Rotli's family ids (`ocean`,
  `grove`…); an unknown id throws at registration. A saved choice still wins.
  It is read at each use (`defaultAppearance()` in
  `src/state/appearanceDefaults.ts`, and the start of
  `hydratePersistedState`), never kept in a module constant. Standalone
  starts on `warm` as before. Every family keeps its tuned light and dark
  environments; the host picks one, it doesn't add one.
- **`tabs: { notes?, chat? }`**: Settings › Appearance › Tabs before the
  person picks, each `"always"`, `"multiple"` or `"never"`; a family left out
  stays `"always"`. A saved choice still wins, family by family. Registration
  throws on another key or mode. Read at hydration (`startingTabs()` in
  `src/lib/tabsMode.ts`, from `src/state/tabsPrefs.ts`), never kept in a
  module constant. Standalone starts on Always for both, as before.
- **`buddy: { default?, extra?, quokka? }`**: the buddies this build offers
  and the one a fresh install starts with. Rotli's quokka is the first buddy
  and is offered unless the host says `quokka: false`; a host adds its own as `extra`, each
  `{ id, name, Character }`, where `Character` takes the props the quokka's
  does (`name`, the pose Rotli asks for; `size`; `className`; and the quokka's
  own look options, which it may ignore). `default` is `"quokka"` (when
  absent), `"none"`, or one of the host's ids. Registration throws on an
  unknown default, a duplicate id, an id of `"quokka"` or `"none"`, and an id
  that isn't lower-case letters, digits and `-` (at most 40). The ids are
  saved, so a shipped id never changes.
  - **`quokka: false`** withdraws the quokka from this build: it isn't in the
    picker, it can't be the default, and it is never drawn. A saved
    `"quokka"` (from before the host withdrew it, or from a build that
    offered it) is then an id this build doesn't offer, so it shows no buddy
    and goes back to the file untouched; an install that finished first run
    with nothing saved gets the host's default instead of the quokka. With no
    buddy left but None, Appearance shows no picker.
  - **The choice.** Settings › Appearance › Buddy (None, Quokka, then the
    host's buddies, the current one highlighted) shows only under a host;
    standalone gets no new switch and keeps the quokka. The choice is one
    app setting on this Mac, `buddy`: absent until someone picks, then
    `"none"` or an id (`src/state/buddy.ts`).
  - **Which buddy shows** (`resolveBuddy`, a pure function): a saved id this
    build offers, or `"none"`, is that. A saved id it doesn't offer shows no
    buddy, and the value goes back to the file untouched. With nothing saved,
    an install whose app settings say first run finished before
    (`onboarded`, or an `onboardingVersion`) keeps the quokka whatever the
    host's default, and a fresh install gets the host's default. A host build
    saves that default as the choice at a fresh install's first load, so
    finishing first run never turns it into an "existing" install that would
    read as the quokka next launch. Standalone never writes the key, since it
    has no picker.
  - **With `"none"`** no quokka anywhere. `Character` draws nothing, so the
    chat buddy, the Settings banners' character, first run's companion and
    intro, the vault screen and the thank-you banner lose it; the quokka mark
    (the search field) gives way to `productMark`, or to nothing.
  - **With a host's buddy** `Character` draws it in each of those places.
    What belongs to the quokka itself follows the quokka being the buddy, not
    any buddy: its mark (the host's `productMark` stands there otherwise),
    Appearance's Chat buddy studio, its two navigator trails (a stored trail
    falls back to the quiet lines), the intro's hop, and the copy that names
    the quokka (the first-run lede, the Settings hint).
  - Rotli's pane heads keep their objects (a lamp, a shield) without the
    quokka; `paneHeads: "plain"` takes those away too. The thank-you card
    keeps its scenery until the plain first run replaces it with words alone.
  - A pick shows at once in the main window, and in the other windows through
    the main window's appearance broadcast (`src/state/appearanceSync.ts`).
- **`themeFamilyNames`**: the name a theme family shows in Settings ›
  Appearance and first run, keyed by Rotli's family id. The ids, and what is
  saved, don't change. Rotli's own family (`warm`) is called "Rotli" when
  there is no host, and "Warm" (the word its environments already use) under
  a host that doesn't name it. Appearance's Markdown source palette shows
  the same name.
- **`productMark`**: the host's own mark, a component like a Settings glyph
  that takes a `size`, drawn in `.host-product-mark` where the quokka mark
  was, tinted by `--text`. `aboutGlyph` is still the About row's.
- **`themeFamilies`**: the theme families this build offers, by Rotli's ids;
  absent, every one. Registration throws on an empty list, an unknown or
  repeated id, and a `themeFamily` outside the list; with no `themeFamily`
  the first offered family is the starting one. Appearance's family grid and
  first run's Theme choice list only these, in Rotli's order. The titlebar
  sun walks only these: All steps through their environments, My picks drops
  a pick outside them (`nextTheme` in `src/state/themeCycle.ts`). A saved
  family outside the list reads as the host's starting family
  (`offeredThemeFamily`, in `parseSettings`); the file keeps what it had
  until the next save. **With one family** Appearance hides the Theme family
  grid, the Primary color row and the Theme button's cycle, first run hides
  the Theme choice and the accent, and the sun flips that family's light and
  dark whatever cycle was saved. A saved accent still applies.
- **`appearance: { hide }`**: Settings › Appearance sections this build
  doesn't draw: `chatWelcome` (New chat welcome, Calm or Lively),
  `boardBackground`, `markdownSource`, `buddy` (the picker and the quokka's
  studio), `navigator` (Conversation navigator) and `themeCycle` (the Theme
  button). Hidden means not rendered: the saved value isn't reset and keeps
  applying, so a host that hides a section picks its value some other way or
  lives with Rotli's default. An unknown section throws at registration
  (`appearanceShows` in `src/host/look.ts`).
- **`Backdrop`**: a component Rotli draws once, fixed to the full window,
  behind the app's chrome (`components/hostBackdrop.tsx`,
  `.app-window[data-host-backdrop]` in `styles/app.css`). It gets
  `{ theme: "light" | "dark", reducedMotion }`: the mode the window shows now
  and whether the Mac asks for reduced motion (draw it still). Over it the
  titlebar is clear, and the sidebar and Settings' nav keep a tint,
  `--host-sidebar-tint`, which the host's stylesheet may set (a translucent
  `--ground` by default). The content (the note panes, chat, boards, the list
  views, Settings' body) stays a solid `--surface` sheet with a 10px top-left
  radius and one hairline edge on its top and left, so text never sits on
  the picture. It is decoration only (`aria-hidden`). Under Reduce
  transparency (`prefers-reduced-transparency: reduce`) it isn't shown, and
  the chrome is the solid `--ground` again. It draws in the main window
  only; first run and the side windows keep their own grounds.
- **`sidebarLabels`**: `"caps"`, the default, keeps the sidebar's small-caps
  eyebrows; `"sentence"` shows them as written, "System", "Main", "This
  week", "7 days", "Model usage" (`.sidebar[data-labels="sentence"]` in
  `styles/notes.css`). Any other value throws at registration.
- **Not covered:** the tray icon (a host replaces it with `without_tray()` and
  its own), the Dock and app icons (the host's bundle), and the web build's
  favicon and brand mark, which no host ships.

## The Dock icon

Standalone Rotli owns the Dock icon: Settings › Appearance › App icon offers
its six tiles, saves the pick in its settings (`appIcon`), and `set_app_icon`
shows it through `NSApplication.applicationIconImage`. The page sets the
saved one again at launch (`app.tsx`), and a debug build paints its blue
development icon at setup (`apply_dev_dock_icon`). A host that ships its own
icons owns the Dock icon instead, in two halves that go together:

- **Front end: `appIcons: { choices, selected, subscribe?, pick }`.**
  `choices` are `{ id, label, src }`, `src` any image URL the page can load;
  at least one, ids unique, or registration throws. Appearance draws them in
  Rotli's row (the same `.appicon` tiles, one `aria-pressed` button each) in
  place of Rotli's six, marks the one `selected()` answers, and calls
  `pick(id)` on a click; the host saves the choice and shows it.
  `selected` is read while rendering, so it must be cheap and must not
  throw; give `subscribe(onChange)` (a zustand store's `subscribe` is one)
  when the choice can change while Settings is open. With `appIcons`, the
  page never calls `set_app_icon`, at launch or on a pick
  (`rotliSetsDockIcon()`), and Rotli's own `appIcon` setting is left as it
  was. The web build keeps "In the Mac app." either way.
- **Rust: `AppHost::owns_dock_icon()`.** `set_app_icon` does nothing and the
  debug build's launch icon is skipped (`host::rotli_sets_dock_icon`), so
  nothing of Rotli's clears or replaces the host's icon. The host applies its
  saved choice itself, from its own plugin's setup if a launch can start
  with no window.

Without a host nothing changes: the same six tiles, the same saved setting,
the same calls. `src/host/appIcons.test.tsx` covers both paths and the
registration refusals, `host::tests` the Rust guard, and
`e2e/host-identity.spec.ts` a host's row picked in a browser.

## The thank-you card

First run ends with a thank-you card. Standalone Rotli's has its paragraph,
Share, GitHub and X, and `rotli.co` on its scenic banner. All of that is about
Rotli, so **under any host none of it shows**. A host gives its own parts, or
no card, with one field of `registerHost`:

```ts
registerHost({
  thanksCard: {
    body: "Example Host keeps your notes as plain files.",
    repoUrl: "https://github.com/example/example-host",
    share: { text: "I’m trying Example Host.", url: "https://example.com/host" },
  },
});
```

- **Each part stands alone, and an absent one is gone.** No `body` (or an
  empty one) means no paragraph. No `repoUrl` means no GitHub button. No
  `share` means neither Share nor "Share on X". With neither of the last two,
  the whole row goes. With no `thanksCard` at all, a host's card is the
  heading, the thank-you banner, "Take the tour" and "Start now".
- **`repoUrl`** is a `https://github.com/…` link, because the button wears
  GitHub's mark. Like `share`'s link it has no user part, space or invisible
  character. Its label is "Star <productName> on GitHub".
- **`share`** is one line and one https link, with the Mac share sheet's
  limits (`share_sheet.rs`): 1 to 280 characters, trimmed, and a link of at
  most 512 bytes. The share sheet and the browser's sheet carry both (the
  browser's titled `productName`), X's post gets the line as its text, and the
  clipboard fallback copies both. The status names `productName` and the
  host's link.
- **`false`** turns the card off. Setup then ends as "Start now" does: the
  welcome note is open, and the note at Settings shows.
- A card that breaks these rules throws at registration. The registry keeps
  its own frozen copy, so changing the object afterwards changes nothing.
- The scenic banner has no site line under a host. A plain first run's banner
  is words alone, as before.

`thanksCardContent` (`src/lib/thanksBanner.ts`) is the one place that answers
what the card holds.

**Rotli's other links** follow the same rule, `rotliLinks()` in the registry:
they show with no host, and never under one. They are the rest state's
`rotli.co` and "source on GitHub" (all tabs closed), and the three feedback
lanes, which open an issue on Rotli's repository: the sidebar footer's button
(with its switch in Settings › Appearance), the "Send feedback" action, and
About's link when a host gave no `aboutBody`. A host brings its own target for
those lanes instead (see "Feedback"). About's website link and the
third-party credits are unchanged (see `aboutBody`).

## Feedback

Standalone Rotli's three feedback lanes open a new issue on Rotli's repository,
prefilled with the version and the OS family. Under a host that issue never
shows. A host gives its own target, or none, with one field:

```ts
registerHost({ feedback: "mailto:feedback@example.com?subject=Example%20Host" });
```

- **What it can be.** An https link with no user part (so
  `https://a.example@b.example/`, which opens b.example, is refused), or a
  mailto with exactly one address. The address has no `%` escape, `,`, `;` or
  `<>`, and the only fields after `?` are `subject` (one line) and `body`
  (which may break lines); `to`, `cc`, `bcc` and every other header are
  refused, however they are escaped. Either shape is spelled so (lower-case
  scheme), has no space, control or invisible format character, and is at most
  512 bytes. Anything else throws at registration. Rust's `open_url` is looser
  (http, any case, any mailto), so registration is the gate that matters.
- **Absent** means no lane: no sidebar button, no switch for it in Settings ›
  Appearance, no "Send feedback" action, no link in About. This was every
  host's behaviour before the field existed.
- **Given**, the same three lanes standalone has open it exactly as given;
  Rotli adds no version, OS or anything else. The sidebar button's title and
  About's link say where it opens: "Send feedback — opens your mail app" for a
  mailto, "Send feedback — opens in your browser" for a link. About shows the
  link below the credits whatever `aboutBody` is, without Rotli's note about
  public issues.
- **Nowhere else.** The empty pane (all tabs closed) stays without links under
  a host; standalone shows the site and source there, not feedback.

`feedbackTarget` and `feedbackShown` (`src/lib/feedback.ts`) are the one place
that answers. `check:product-name` lists `feedbackTarget` as a name that can
hold Rotli's issue link, so each reader is recorded with how it stays off a
host's screen.

## Shortcut lines

Rust registers Rotli's system-wide chords (⌥Space, ⌥C, ⌥Q, ⌥A and ⌥F) only in
the build that owns shared state. A line that names one is true there and
false anywhere else. So every such line asks one value,
`SYSTEM_SHORTCUTS` (`src/lib/appIdentity.ts`), which comes from the bundle ID.
It never asks whether a host registered: a host module on Rotli's own ID has
the shortcuts and keeps the lines, and another ID with no host loses them.

Where the build registers none:

| Place | What happens |
|---|---|
| Settings › General, the note under the switches | Not drawn |
| Settings › General, Quick note | "A floating note — open any note in it, …", with no chord to summon it |
| Settings › Appearance, the Chat section | "Your chats and their folders." |
| Settings › Security | "quick captures are secure at birth", with no chord |
| Settings › Keybindings | No row for a system-wide action; there is nothing to bind |
| First run | No Shortcuts step, whoever wrote the order. A host's blocks on that step don't show |
| The palette and every other chord hint | No chord for a system-wide action (`currentChordFromBindings`). The actions still run from the palette |
| Empty states and the Quick access hints | The same sentence without the chord |
| The welcome note | "Open **Chat** and ask about one of your notes." in Rotli's note, under any name. A host's own note is its own. The catalog holds the replacement, and Rust (`welcome_seed.rs`) and the page (`welcomeLessons.ts`) both read it |

Standalone Rotli draws exactly what it drew.

## First run under a host

`AppHost.firstRun` (`HostFirstRun` in `src/host/registry.ts`) shapes setup.
Rotli gives the slots and the order; what goes in them is the host's. With no
`firstRun`, setup is Rotli's own four steps, exactly as before.

- **`plain: true`**: one centred column about 760px wide on the theme's flat
  ground. No scenery, no companion column or its lines, no island intro, no
  scene behind Skip's folder prompt, and a thank-you card of words alone. The
  folder step becomes a row ("Notes folder" and its own button): picking a
  folder stays on the step, and the step's primary moves on once a folder is
  chosen. Only a folder picked in this setup counts: a vault the build
  already has, a host's scratch vault included, does not (the owner,
  2026-11-28), so Finish waits for a pick as in the approved mock. The pick is
  kept through Back and on again; a relaunch mid-setup asks again. The row
  says where it stands in words, not color alone: "○ No folder yet" with the
  step's primary disabled, then "● Connected" in the success color with the
  folder's full path below, the home folder written `~` (`lib/homePath.ts`),
  and "Choose another…" as the secondary button. `VaultActivation`'s
  `onPicked` now gets the folder's name and its path; a caller that reads the
  name alone is unchanged.
  Every rule that restyles one of Rotli's own screens is scoped under
  `[data-look="plain"]`; the few new classes (`.setup-host-blocks`,
  `.setup-row`, `.thanks-banner--plain`) mark nodes only a host's first run
  renders, so standalone screens keep their CSS untouched. Re-cut from the
  private merge thread's plain first run, behind this option.
- **`order`**: the step ids in order, Rotli's (`you`, `vault`, `librarian`,
  `shortcuts`) and the host's. Where the build registers no system-wide
  shortcut, `shortcuts` leaves the order, named or not (`offeredSteps`). It
  holds `you` and `vault`, the one thing setup can't do without, and starts
  with `you` or one of the host's own steps (a theme picked before the name,
  say). Whichever step is first sets up the first window, says "Skip setup"
  and shows no Back; the rest say "Skip the rest". Only You first resets to
  the defaults on Skip, as standalone does: a host's first step keeps what it
  chose. Absent: Rotli's four, then the host's steps.
- **`steps`**: a host's own screens (`HostSetupStep`): an id that isn't
  Rotli's, a progress label, a heading, an optional lede and primary, and a
  `Body`. Each must sit in the order.
- **`blocks`**: components a host adds to one of Rotli's steps (`step`,
  `place: "before" | "after"`): after the step's heading and lede, or after
  its own controls. In the plain folder step, "before" is above the folder
  row. A block for a step the order leaves out throws at registration.
- **Readiness.** A step or block may give `ready()` and `subscribeReady()`,
  like a pane's `visible`; the step's primary and its keyboard chord stay
  disabled until every one says yes.
- **`words`**: per step of Rotli's, the progress label, the heading and lede
  (You and the folder step), and the primary button. Each falls back to
  Rotli's.
- **`themeChoice: false`**: the You step drops the theme, mode and accent;
  they wait in Settings › Appearance (or in a host step of its own).
- **`Scene`**: a component drawn behind a plain first run, full window, from
  the first step to the folder step. It takes `{ step, order }`, so it can
  move with the steps and count them. It is mounted once, outside the steps'
  own screens (`setupFlow.tsx`, in `.setup-scene`), so it carries on across a
  step change instead of starting over; the step's flat ground turns clear
  over it. It is decoration: `aria-hidden`, no pointer events, and every step
  reads the same without it. It needs `plain: true`; registration throws
  otherwise.
- **`Arrival`**: a component drawn after Finish in place of the thank-you
  card, over the app, with `{ start, tour }`: Start now and Take the tour, as
  the card's buttons do. It draws everything itself, full window, and stays
  until it calls one of them. With `thanksCard: false` there is neither.
- **Saved phases.** The first step is saved as `preferences`, the phase a
  fresh install, Reset and the end of setup save, so setup always starts on
  the order's first step. You after a host's own first step is `you`. A
  host's step is saved as `host:<id>`. A saved phase the
  order doesn't hold (a host step since removed, a step the host left out, or
  a host's phase read by standalone Rotli) starts setup again at the first
  step (`setupStepNow` in `src/state/setupSequence.ts`).
- **Skip.** "Skip setup" on You, "Skip the rest" on any step before the
  folder, and the plain folder row's "Skip the rest" do what Skip does in
  Rotli: straight into the app when a vault is chosen, else the one prompt for
  a folder. After the folder, "Skip the rest" ends setup. Skip passes over the
  host's own steps and blocks, readiness included: only the vault is required,
  so a host step can't be made mandatory.
- **Step ids** are letters, digits, `_` and `-`, the shape a saved
  `host:<id>` phase reads back as; any other id throws at registration.
- **Not built:** the content of the approved mocks' cards and connect row.
  Those are the host's blocks; this repository's synthetic host
  (`e2e/host-first-run.fixture.ts`) stands in for them with invented tools
  and an invented service.

## What a host still sees

Everything left saying "Rotli" is listed in
`scripts/product-name-allowlist.json` with its category:

- **Rotli's names** (`rotli-name`): Breve's "Rotli linen, cocoa, and clay"
  PDF themes. "A Rotli vault", where it names what kind of vault something
  is, is `vault-format`.
- **Rotli the project** (`rotli-project`). The feedback issue's build line
  ("Rotli 1.9.7"), which a host never opens.
- **Rotli's thank-you card** (`defaults`). Its paragraph and share lines are
  what a host's `thanksCard` replaces.
- **About's own body** (`defaults`) until `aboutBody` replaces it.
- **Standalone only** (`standalone-only`): Breve's scheduler and login item.
  In Settings the updater's words follow `productName`. General has no Finder
  row under a host, because the Quick Action belongs to standalone Rotli and
  a host adds none. Connections has no "Use Rotli for your docs" guide under
  a host, because the guide runs Rotli's own binary by its path. **Web only** (`web-only`): Rotli
  Web, Rotli Helper and "Rotli for Mac". **Development only** (`dev-only`):
  Rotli (dev) and the agent card.
- **What models read** (`model-read`): prompts, tool descriptions and tool
  results. Rewording them needs the model evals.
- **The headless CLI and MCP server** (`cli-mcp`): their sentences are
  Rotli's command line's. They take a host's words only for the welcome note
  of a vault they make (`run_headless_with_host`).
- **The vault's format** (`vault-format`): folder names such as
  "Trash (Rotli)", `MAP.md`'s first line, the format version's wording.
- **Matched words** (`keyed`, `parity-pinned`): sentences another side
  recognises by their words. The settings-unreadable refusal and the
  secure-notes warming notice (a Rust↔TS twin), "Rotli is already finishing
  saves…" (compared in code), "outside Rotli storage", and the Cursor pause
  message (pinned in `scripts/fixtures/parity.json`).
- **Not read by the guard**: the Welcome catalog (`src/assets/welcome.json`)
  and Rotli's own welcome note. A host never sees them as they are: it gets
  its own set or Rotli's under its own name (see "The seed set").

Some words are shared with Settings, so they follow `productName` outside it
too: "Why a copy?", the connected-tool setup steps, and the two action titles.
The command palette lists both "Hide …" and "Open or hide …"; the ⌘-hold list
shows "Hide …" only, since it leaves system-wide chords out. So does
Keybindings where the build registers none (see "Shortcut lines").

## Not built yet

- **Hosts can't add yet:** sidebar fronts.
- **One plain-folder note still names chords.** A build under another ID
  whose host gives neither a `product_name` nor a `welcome_note` starts a
  plain notes folder with Rotli's historical note, which names ⌥Space and ⌥C.
  A host that gives either gets its own note there, or Rotli's without the
  chord.
- **No seam for a host's own windows or pages.** A host plugin can still
  create webviews of its own, and then "Scoping Rotli's commands" applies.
- **The notes rows of General and Connections** still show when notes are off.
- **Not proven yet:** a plugin command passing the capability ACL in a live
  host webview, and one copy of React across two repos at run time.

## Limits of the vault refusal

- **The mark is a file in the folder.** It raises the bar only against a
  writer scoped to the support folder: a sync tool, a restore, or a process
  that can write there and nowhere else. A same-user process with general
  write access can plant `.rotli/bound-by/<bundle ID>` inside a Rotli vault
  next to a planted registry, and the host then binds that vault. The
  refusal stops a planted registry, backup, legacy pointer, helper config or
  scratch folder on its own; it doesn't stop a process that already writes
  to the vault. In the scratch vault, which sits in the support folder, the
  mark counts only together with the walk below it.
- **A host's folder that standalone Rotli opens later stays the host's.** The
  mark can't tell "this host made it" from "this host made it and Rotli now
  uses it too", so the host keeps binding a folder a person also opened in
  Rotli. That is the person's own choice, not an attack. Standalone Rotli
  writes no sign of its own, so nothing tells the host.
- **While the app runs.** After launch a host takes roots and their flags
  only from its open stores, but nothing re-walks an open root: a vault made
  or moved inside one while the app runs is seen at the next launch. The
  registry writers rewrite the registry they read, so an entry planted while
  the app runs is carried forward and vetted at the next launch. Only the
  app's launch (`host_registry::secure_registry`, twice, around the bookmark
  repair) ever sets a registry file aside; the CLI and the MCP server vet it
  in memory and never write it. There is
  also a short window between the vetting and the bind (TOCTOU) that only a
  same-user process can race.
- **The helper and the CLI walk once per process.** `walked_once` remembers
  each root whose walk below it passed and never walks it again, so a
  long-lived MCP server or helper sees a vault made inside a root only after
  it restarts. The mark and the folders around the root are still checked
  on every load.
- **Which open root is a connected vault, and which an added folder, still
  comes from the registry.** A store doesn't record it. A rewrite can name an
  open added folder as a connected vault; if that folder also holds a valid
  `memex.json`, the memex write lane then writes chats and inbox notes there.
  It is still the host's own marked folder, so no Rotli vault is reached. A
  rewrite that drops a connected vault stops its refresh, which fails
  closed.
- **A vault switched away from keeps its store's write right until the next
  launch.** The registry records the demoted vault's perms from its own
  `memex.json`, but its open store stays writable, as it was while current.
  A host's memex lane follows the store, so it may write chats and inbox
  notes to that vault until relaunch. It is still the host's own vault.
- **The bookmark repair** reads the `memex.json` id of the folder a planted
  bookmark resolves to. It binds nothing, and the vetting after the repair
  refuses any path it repointed.
- **Repinning a host.** Folders a host bound before the mark existed carry
  none. At the first launch on this version, the scratch vault, if not empty,
  is set aside and replaced. Registry roots are dropped (the registry is set
  aside first), and the helper stops serving its folder until it is chosen
  again. Nothing is deleted. A folder that has gone missing (an unmounted
  drive, say) is dropped from the registry the same way.
- **Every folder a host binds gets the mark,** a plain folder added with
  "add a folder" included. A code folder then shows `.rotli/bound-by/` in
  `git status`, and any other host ID refuses that folder, since any
  `.rotli/` reads as a vault.
- **The mark travels with the folder.** A copy or a synced replica of a
  host's vault carries it, so the host treats that copy as its own too.
- **A link to a Rotli vault inside the host's own notes** gets that folder
  refused at the next launch. In the scratch vault, the whole scratch vault
  is set aside and replaced; nothing is deleted.
- **A read-only folder** can't take the mark, so a host build can't bind it.
- **A folder that grows past the walk's limit** (50,000 folders) after it was
  chosen is refused at the next launch and dropped like any other refused
  root.
- **Each walk costs a launch's time.** The launch walks every registry root
  twice (before and after the bookmark repair); the helper and each CLI or
  MCP process walk each root once.
- **Two first commands at once on one new folder** aren't serialized. By the
  code, one can be refused while the other is still marking it (a `.rotli/`
  with no mark yet reads as a vault, and a marked one reads as a folder with
  files). The refused command writes nothing, and a later one passes once the
  mark is there. A test covers the half-made mark, not the two processes.
- **The app's private-folder check doesn't follow links** in its list; only
  the command line's claim does. A folder inside what a linked `~/.ssh` points
  at can still be chosen in the app, in standalone Rotli too.

## Limits of the single-instance lock

- **Only builds that carry the lock take part.** A build from before this
  change, running on the same support folder, holds no lock: a new build
  launched beside it takes the lock and runs launch setup anyway, and its
  `rotli open` sees no holder and opens its own bundle.
- **A writer of the support folder can defeat it.** Renaming or replacing
  `instance/` or `instance/lock` while a holder runs lets the next launch
  lock a new file. It is the same attacker as "The host-identity boundary"
  in the threat model, which can already plant a registry.
- **The nudge has no answer.** The CLI can't tell a holder that heard the
  nudge from one whose watcher failed (it prints a line at launch and the
  request waits for the next activation or launch). FSEvents can also
  coalesce or delay events; a missed nudge leaves the request in the mailbox
  until then.
- **One HOME, one folder.** The lock and the CLI find the support folder
  from `HOME`. A CLI run under another `HOME` sees another folder and no
  holder. Whether `open -a` hands the launched app the caller's `HOME` is up
  to Launch Services; the live run that found this issue saw it do so.
- **A probe at the wrong moment slows a launch.** A launch that meets the
  CLI's probe waits it out; one that meets a real holder waits two seconds
  before it exits 75.
- **A home without file locks doesn't start.** Any `flock` error exits 73,
  so a host build on a home whose file system refuses `flock` (an NFS mount
  with `nolocks`, some network homes) never starts. That fails closed on
  purpose: without the lock, two processes could rewrite one support folder.

## Proof

This list says only what was run.

- **The thank-you card and the shortcut lines** (2026-11-28, tests and the
  browser lane; no native build launched).
  - **A second twin.** The test host's lane runs on `com.rotli.app`, where the
    shortcuts exist, so it couldn't show this. `playwright.config.ts` now
    starts a second dev server built as `com.example.host`
    (`ROTLI_APP_IDENTIFIER`, with its own Vite cache).
  - **Red first.** All ten tests of `e2e/host-shortcuts-links.spec.ts` failed
    on `origin/dev`: Rotli's paragraph, buttons and `rotli.co` on the host's
    card, "The link to Rotli is copied", the lines in General, Appearance and
    Security, five Keybindings rows, the Shortcuts step, the feedback button
    and "Press ⌥A" in the welcome note. The extended `check:product-name`,
    run on the old source, failed on the card's strings, its unlisted links
    and nine ungated shortcut lines. Four of the new unit test files failed at
    import, on an export that didn't exist yet; the welcome note's and the
    host Settings tests failed on their assertions, and so did
    `a_build_with_no_system_wide_shortcuts_seeds_no_chord_for_one` against a
    stub with the old behaviour. Review then found the folder step still
    counting the Shortcuts step ("2 of 4" before "3 of 3"); the spec's count
    on every step failed on that before `shownSetupOrder` fixed it.
  - **Both identities.** `bun run verify` passed. Clippy and `cargo test`
    also passed under `ROTLI_APP_IDENTIFIER=com.example.host` with its own
    target directory (1,299 passed, 6 ignored, after the review fixes). The first such run failed
    three corpus tests: an extra change had put the welcome note, with its
    checkboxes, into plain folders that use Rotli's own words. It was
    reverted.
  - **After review.** Three new tests failed first: a checked card changed
    afterwards through the host's own object, a drifted shortcut rewording
    that did nothing on the page, and the guard passing "from any app" with no
    chord in it. The Rust twin of the second "did not panic". The look-alike
    GitHub addresses were already refused; their tests keep it so. The
    standalone shots were retaken after these changes, with the same result.
  - **The synthetic hosts' entry swap.** One `verify` run failed 20 browser
    tests that swap a synthetic host in as the page's entry: each loaded
    standalone Rotli. Once a source file changes under a running dev server,
    Vite serves the entry as `main.tsx?t=<stamp>` for the rest of its life,
    and the three specs' exact-string swap then matched nothing, in silence
    (the same code was on `origin/dev`). On a server stamped that way,
    `host-identity`, `host-panes` and `host-settings-requests` failed 19 of 20
    with the old swap and passed 20 of 20 with `rewriteAppEntry`, which takes
    the stamp and throws when there is no entry. What changed a file during
    that run wasn't established.
  - **Test-host shots** on the `com.example.host` twin: a card with nothing of
    its own (scenic and plain), the host's own card (scenic and plain), a
    repository alone, the card off, and General, Appearance, Security,
    Keybindings, the rest state and the palette. Their text names no
    system-wide chord and no Rotli link; the one chord in the palette shot is
    in a synthetic demo note's snippet.
  - **Standalone, browser lane.** Eight screens (the card, the Shortcuts step,
    General, Appearance, Security, Keybindings, the rest state and the
    palette), three runs on `origin/dev` and three on the change. All 24 after
    shots matched a base run with 0 differing pixels, with the same text.

- **Buddies** (2026-11-30, tests and the browser lane; no native build
  launched).
  - `src/host/registry.test.ts`: a host's buddies and default, the frozen
    list, and each refusal (an unknown default, a duplicate, `"quokka"`,
    `"none"`, a malformed id, no name, no component).
  - `src/state/buddy.test.ts`: `resolveBuddy`'s four cases (saved known or
    none, saved unknown, existing install, fresh install). Standalone writes
    no key; an existing install under a host keeps the quokka; a fresh one
    keeps the host's default after first run and a relaunch; an unknown id
    shows none and goes back to the file unchanged; a pick round-trips.
    `src/state/appearanceSync.test.ts`: a pick reaches the other windows.
  - `src/host/buddy.test.tsx`: the quokka standalone with no picker; no
    quokka and no mark with `"none"`; the host's mark in the quokka mark's
    place; a host's buddy drawn with the pose and size asked for; the
    picker's order and highlight, and the studio only with the quokka.
  - Browser lane: `e2e/host-identity.spec.ts` picks Quokka from the keyboard
    (the studio and four trails appear), then the host's buddy (both go),
    then None, live, with no quokka drawn or named outside the picker;
    `e2e/chat-buddy.spec.ts` finds no picker standalone.

- **The seed set, What's new and Settings' words** (2026-11-28, tests and the
  browser lane; no native build launched).
  - **The guard, red first.** `hostScreens` and the action-title rule went in
    before any string moved, and `check:product-name` then failed on 33
    entries. Those included every string a host's Settings had shown: General's
    Finder row, ambient line and link format, Appearance's "Rotli" family,
    Keybindings' "What's new in Rotli", Security, AI Models and Location. The
    check's unit test keeps those rows and fails against the previous script.
  - **Rust.** `welcome_seed_pin_tests` pins every file a new vault from the
    folder panel holds under Rotli's words, by name and SHA-256. It was green
    on `origin/dev` before the change and is green after. `welcome_seed_tests`
    cover three cases. A host's own set fills a new vault with no "Rotli" in
    any file. A host that only names itself gets Rotli's set in its name. A
    host's text never takes Rotli's history, and a set that can't be seeded
    falls back. `corpus_first_run_tests` and `workspace_host_pin_tests` show
    that a named host's plain folder, the CLI's included, starts with Rotli's
    note in its name. On `origin/dev` that folder got "Welcome to rotli".
  - **Both identities.** Clippy and `cargo test` passed standalone and under
    `ROTLI_APP_IDENTIFIER=com.example.host` with its own target directory
    (1,294 passed).
  - **TypeScript.** `src/host/hostContent.test.ts` (the rules for a seed set,
    What's new and family names), `src/editor/welcomeLessons.test.ts` (the
    catalog unchanged standalone; a host's set, or Rotli's in its name) and
    `src/lib/whatsNew.test.ts` (none for a host without its own; a host's
    own at its version, quiet on its first launch).
  - **Browser lane, synthetic host** (`e2e/host-identity.spec.ts`, `?seed`
    and `?whatsnew`). A plain first run into a new vault opens the host's
    "Start here" with its two lessons, nothing pops over Home, and the palette
    has no What's new. A host that only names itself opens "Welcome to Example
    Host" with Rotli's lessons and no "Rotli". A host's own What's new opens at
    2.0.0 with no changelog link. No Settings pane says "Rotli". All four
    failed on `origin/dev`.
  - **Standalone, browser lane.** Three runs before the change and three
    after cover Settings (all eleven panes), the first run's five screens and
    Home after first run. Every after shot matched its closest before shot
    with 0 differing pixels, and the before runs matched each other.

- **First run under a host** (2026-11-28, tests and the browser lane; no
  native build launched).
  - TypeScript: `src/host/registry.test.ts` (a host's order, steps, blocks,
    words and theme choice, Rotli's own without one, and each refusal at
    registration) and `src/state/setupSequence.test.ts` (Rotli's four steps
    counted and walked as before; `host:<id>` phases; a phase the order
    doesn't hold starting again at the first step). Both failed on the
    previous commit (`src/state/setupSequence.ts` didn't exist).
  - Browser lane, synthetic host (`e2e/host-identity.spec.ts` with
    `?plain`): two steps with the host's words, its tool cards in You and no
    theme choice, companion, scenery or intro; the folder step's Finish held
    until both the host's connect row and a folder say yes, a vault the build
    already has not counting; its keyboard chord held the same way outside the
    plain row; Skip on a host step before the folder asking for one; the
    words-only
    thank-you; Back through a host's own step; Skip's folder prompt with no
    scene. The plain tests failed on the previous commit.
  - The plain steps in all eight families, light and dark, captured for
    review; every one reads.
  - Standalone, browser lane: the same 22 screens, three runs on the
    previous commit and three on this one, back to back. The DOM matched in
    all 66; the pixels that differed were the Settings banners' scenery,
    as two runs of the previous commit differ there too.
- **The CLI's welcome note under a host** (2026-11-28, tests only).
  `a_vault_the_cli_makes_gets_the_hosts_welcome_note`
  (`workspace_host_pin_tests.rs`) runs `notes create` in its own process on an
  empty pinned folder: without host words it seeds `welcome-to-rotli.md` (the
  standalone build); under `ROTLI_APP_IDENTIFIER=com.example.host`, handed a
  synthetic note through `run_headless_with_host`, it seeds
  `welcome-to-synthetic.md` and no `welcome-to-rotli*`. It failed to compile
  before the entry existed, and with an entry that ignored the words it
  seeded `welcome-to-rotli.md`.

- **The words everywhere, the look, and the name guard** (2026-11-28, tests
  and the browser lane; no native build launched).
  - TypeScript: `src/host/registry.test.ts` (`inlineName`, `hostThemeFamily`,
    `productMark`, and the refusal of an unknown family),
    `src/state/appearanceDefaultsHost.test.ts` (a host's family on every
    fresh start, read at each use, and in parsed settings with no family),
    `src/state/chatNavigatorStyle.test.ts` (no quokka trail without the
    quokka), `src/host/buddy.test.tsx` (no quokka drawn, the host's mark in
    the quokka mark's place). Each failed on `origin/dev` before the change.
  - `scripts/check-product-name.test.ts`: what counts as naming the app, in
    TS, JSX and Rust; an unlisted, a stale and an uncategorised entry fail; a
    name read at module load fails; the tree passes. A raw "Files Rotli didn’t
    open" put back into the sidebar failed the guard, and the module-load rule
    lists all 21 reads an earlier cut of this change made.
  - The synthetic host's entry imports Rotli's Settings, chat and first-run
    components and the Main and views stores before it registers, then the
    app's entry, as a host build's entry does. With the earlier cut's
    module-load reads the page threw "A host registers before the app
    starts"; on `origin/dev` and now it doesn't.
  - Rust: `sentences_name_the_app_a_host_names_and_rotli_otherwise`
    (`app_identity_tests.rs`), standalone and under
    `ROTLI_APP_IDENTIFIER=com.example.host`.
  - Browser lane, synthetic host (`e2e/host-identity.spec.ts`): the window
    title, the Ocean family, "Example Host activity" on Home, the host's mark
    in the search field, Settings › Appearance with two navigator trails and
    no studio, About, and first run through Skip to the thank-you card, each
    with no `.quokka`, `.quokka-mark` or `[data-pose]` and no "quokka" in the
    shell's words. The chat composer doesn't render in the twin (no vault), so
    its placeholder is proven by the guard only.
  - Standalone, browser lane: the note, Home's dashboard, chat, all 12
    Settings panes and every first-run screen (the four steps, Skip's folder
    prompt, the thank-you card and the Settings hint), three runs on
    `origin/dev` and three on the change, taken back to back. The DOM matched
    in all 66 after shots (ULIDs and relative times aside). The pixels that
    differed were the Settings banners' scenery (at most 627 against the
    closest base; two base runs differ by up to 3,895) and the note's "19m"
    age line.

- **The command line's mark** (2026-11-28, tests only; no native build
  launched). `workspace_host_pin_tests.rs` re-runs the test binary as one
  `rotli` process per call, with `HOME` and `ROTLI_CORPUS_ROOT` set on it, in
  temporary folders. Under `ROTLI_APP_IDENTIFIER=com.example.host`, before the
  fix, an empty folder's second write, a write after `notes list`, a second MCP
  create and a second write into an emptied scratch vault each failed with the
  vault refusal, and a folder with files, a private folder and a linked support
  folder each took a write. After it, empty folders take both writes and carry
  the mark, an unmarked vault is refused untouched, the diagnostics leave an
  empty folder empty, and the standalone build writes no mark.
  `workspace_librarian_tests.rs` failed before the Librarian reorder and passes
  after it. After review, `app_identity_claim_tests.rs` asks the claim as
  `com.example.host`, so the standalone test run covers it too. Before their
  fixes, a folder inside a linked `~/.ssh`'s target and one under
  `~/.local/share/<bundle ID>` were both claimed. CI runs Rust tests on macOS
  only; none ran on Linux.
- **Pending URLs in `start_hidden`** (2026-11-27, tests and an ordering probe;
  no Rotli build launched).
  - Rust (`host_tests.rs`): held URLs are visible to the predicate's call,
    `file:` URLs left out; asking takes none, the release still hands over
    everything and the hook part of it equals what was seen. Nothing is
    pending after the release or in a process that never received `Opened`;
    the `host.rs` fence keeps the queue's one way in behind the standalone
    gate. The first test fails against a stub that sees nothing and against
    an implementation that consumes the queue; the empty case holds for the
    stub too.
  - Probe (bare tao 0.35.3, `com.example.openorderprobe`, no declared URL
    scheme, `open -a`, macOS 27.0.1): `Opened` before
    `applicationDidFinishLaunching` in 8 cold launches of 8 with a URL; no
    `Opened` on a plain launch; a URL sent to the running app arrived as
    `Opened`; of two sent back to back to a cold app, the first arrived before
    and the second just after (one run).
  - Not run: a host build launched by a click on its own scheme.

- **Opening Settings, a quiet start and held notices** (2026-11-27, tests
  and the browser lane; no native build launched).
  - Rust (`host_tests.rs`, standalone and under
    `ROTLI_APP_IDENTIFIER=com.example.host`): standalone's whole window list
    is unchanged by the launch step, and so is a host's that answers no; a
    yes asks once and changes only `main`'s `visible`; only the page's
    load-time show is skipped, and only after a quiet start; only the main
    page takes what was held, once; a fence keeps every main-bound notice and
    Settings request behind the hold, and the launch step before
    `.build(context)`. A fence ties the quiet start's wires together: launch arms the state
    `show_main_window` reads, setup decides after the identity check and
    before the opened-URL release, `persist.ts` makes its load-time show
    with `atLaunch`, and `tauri.ts` sends it. A predicate always has `main`
    made hidden and is never asked at launch; setup asks it once and shows
    the window on a no. `launched_as_login_item` reads an open-application
    event built in the test, with and without the login flag. Reverting
    each wire fails a test (`red3-wire-reverts.txt` in the PR's evidence). `open_requests::tests`: a file refused under a host
    gets the file sentence; a file in the host's own marked vault mounts.
    `app_identity_tests`: the folder sentence is unchanged and other
    refusals pass through.
  - TypeScript (`src/services/hostRequests.test.ts`): pane judgement
    (built-in, host, hidden, notes-off, web, unknown with and without the
    dev warning); a request that opens nothing opens no Settings and shows
    no window; the store route; listen-then-take order; held items in order;
    the double mount; a mount torn down mid-answer; a host without notes
    gets the pane and no open flag; a held request that opens nothing
    still brings the window forward and a live one doesn't; held notices
    show as one; a failed take warns under the dev server.
  - Each new test failed first against stubs with the old behaviour; the
    red runs are saved with the PR's evidence.
  - Browser lane (`e2e/host-settings-requests.spec.ts`, synthetic host): a
    request lands on Appearance and on a host pane; an unknown id and a
    hidden pane leave notes showing and Settings closed (with the dev
    warning); a hidden pane leaves an open Settings where it is; a held
    notice shows in the sidebar once the page listens; a host without notes
    changes pane with its chrome as it was. The spec calls the
    functions the listeners call: the event transport and Rust's hold are
    proven by unit tests only.
  - Standalone, browser lane: notes, Settings › General and Settings ›
    Appearance captured twice on `c8ae0bef` and twice on this branch. Notes
    matched to the pixel; the Settings panes differed before vs after by no
    more than two runs of the same commit differ (the banner's scenery).
  - AppKit probe (no Rotli): the launch Apple event is current in
    `applicationDidFinishLaunching` only, and `open -n … --args
    --synthetic-login` delivers `oapp` with no login flag.
  - **Live, by the host lead, at `e042daea`** (a host build, before the
    `start_hidden` redesign), all six steps passed:
    1. a quiet start with no window;
    2. `show_main` after it;
    3. a warm `open_settings`;
    4. `open_settings` after a quiet start, both to a pane and with an
       unknown id;
    5. a cold `open_settings`;
    6. the cold refusal notice.

    That run used a forced predicate. It found that a predicate asked in
    `launch()` can't see the login flag, which led to the redesign above.
  - **Live, by the host lead, at `0037af2a`** (the redesign, forced
    predicate, sandbox HOME): a quiet start kept the window hidden for 15 s;
    the predicate was asked 4 to 21 ms before `RunEvent::Ready` with the
    launch event current, and `launched_as_login_item()` was false on a plain
    `open -a`; after a quiet start `open_settings` to a pane showed it and an
    unknown id stayed hidden; a normal launch with the real predicate showed
    the window.
  - **Not proven live:** a real login-item launch (it waits for an installed
    build); standalone's cold refused-folder notice.

- **`asset:` scope (2026-11-27).** In the same synthetic crate, after
  `allow_directory(vault, true)` the scope allowed a note and a file under
  `wiki/_secure/`, and refused `.rotli/main.json` and a dot-file. With
  `requireLiteralLeadingDot: false` it allowed all four. No file was fetched
  from a page.
- **Command scoping (2026-11-27).** A synthetic host crate used the `build.rs`
  and capability from "Scoping Rotli's commands" with the checked-in list (222
  commands), tauri 2.11.5 and tauri-build 2.6.3, and called two stub commands
  under Tauri's mock runtime. `main`, `capture` and a `finder_…` window ran
  them; a host window and a host child webview inside `main`, both on a host
  URI scheme, were refused. With no app manifest all five ran them. A
  `windows` grant let the child webview run them. A list without one command
  refused it in Rotli's windows. One directly named `allow-…` granted only its
  command, and a misspelled or unlisted identifier failed the build.
- **Command scoping, live (2026-11-27, at `d960272f`).** A host build (real
  WKWebView, sandbox HOME) read `app-commands.json` and granted it by
  webview to Rotli's five labels. From the host's own popover and card pages,
  `corpus_read`, `corpus_write_file_bytes` and `app_settings_write` were
  refused by the ACL and changed nothing; `corpus_read` from `main` worked;
  `listen` and `emit` of a Rotli event were refused (no event permission);
  creating a `finder_…` webview was refused; an `asset:` fetch and image
  failed under the host's own CSP. **Not proven:** a positive `asset:`
  control (a file in scope loading in `main` in the same run).
- **One process per support folder, live (2026-11-26, at `0a1a3da0`).** The
  host lead ran a Developer ID signed host build from two bundle copies,
  each binary run directly in a sandbox HOME. All six steps passed:
  1. A first launch came up.
  2. A second launch of the same binary exited 75 after about 2 s, and the
     holder stayed the only process.
  3. A second bundle copy at another path exited 75 the same way.
  4. `open` with a holder exited 0 and launched nothing; the holder's
     FSEvents watcher consumed the request within 4 s.
  5. `open` with no holder launched the bundle containing the CLI's binary,
     with the caller's HOME.
  6. After `kill -9`, an immediate relaunch took the lock and started.

  `open` from a binary outside an `.app` exited 1 and queued nothing.
  **Not run live:** the exit-73 paths (a linked support folder, a missing
  `HOME`, a support-folder mismatch), a home without file locks, and a
  request sent during first run.
- **One process per support folder, tests (2026-11-26).**
  `single_instance_tests.rs`:
  - a second claim on one support folder is refused, and the next succeeds
    once the first descriptor closes; each folder has its own lock;
  - a launch waits out a brief holder; the CLI's probe sees a holder and
    writes nothing;
  - a linked support folder is refused with nothing written to its target;
    a link at the lock or its folder is set aside, not followed;
  - the folder is 0700 and the file 0600, an older looser file included; a
    spawned child doesn't keep the lock;
  - a nudge reaches the holder's watcher (polling backend under test);
  - the standalone ID takes no lock and creates nothing, and its real
    `open_plan()` is `open -a rotli`; a context naming another ID takes no
    lock;
  - `rotli open`'s plan for each identity, holder and binary path, and a
    source fence that the plan comes before the request is queued.

  `launch_checks_identity_then_settles_scratch_before_binding_anything`
  (`app_identity_tests.rs`) also fences the lock before the Tauri builder,
  the headless CLI before `launch()`, and the support-folder check before
  the scratch vault. The red run used a stub module with the old behaviour
  (no lock, `open -b <ID>`), so every test compiled; 11 of the first 14
  failed. Each fence and each later guard was mutation-checked and failed:
  the lock after the builder, the folder check after the scratch vault, the
  request written before the plan, an older lock file left loose, and a
  lock taken whatever the context's ID. Run in the standalone build and
  under `ROTLI_APP_IDENTIFIER=com.example.host`.

- **The after-launch flags (2026-11-25, after `36b36f5b`).**
  `after_launch_a_host_takes_only_the_roots_it_has_open` rewrites the
  registry after launch (a Rotli vault as the current vault with
  `adopted: true`, a writable `brain.perms` on a read-only open vault, an
  active vault that isn't open, and a registry that drops an open root) and
  checks that Settings, the memex write gate, a refresh and the chat and
  note commands take none of it, that a host with no open default store
  shows no vault, and that the standalone build keeps the registry's answer.
  It failed on each of those before the fix. No live host launch has run
  since this change.
- **Live host launches at `14f8636f` and again at `f5c0b217`** (2026-11-25).
  A host build (`bun run mac:build`, Developer ID signed, under a host bundle
  ID) was launched by script in sandbox HOMEs. Every run rendered first run
  with nothing on stderr, apart from the planned exit 73 in run 5:
  1. **A fresh first and second launch.** The first launch made a marked
     scratch vault holding the welcome note, `index.json` and `search/`, plus
     a `corpus.json` naming it. The second launch set nothing aside.
  2. **The unmarked state from before the mark.** The old scratch vault was
     renamed `Scratch vault (set aside <time>)` with its contents kept, a
     fresh marked scratch vault replaced it, and a relaunch set nothing more
     aside.
  3. **A planted `corpus.json` naming a synthetic vault.** The registry was
     set aside whole and rewritten to the scratch vault. The synthetic vault
     was unchanged: no mark, no index.
  4. **A planted legacy `corpus-memex-root.txt`.** It was ignored, and the
     synthetic vault was unchanged.
  5. **A support folder that is a link** (at `f5c0b217` only). Launch exited
     73, and nothing was written to the link's target.
- **The host's CLI at `f5c0b217`.** With a planted `corpus.json` naming the
  synthetic vault, `roots` and `notes list` answered from the scratch vault
  alone and wrote nothing into the synthetic vault. The planted file stays on
  disk until the next app launch sets it aside.
- **Not proven live.** Rotli's own app was never launched. The exit-78 stop
  and the plugin gating are proven by code, unit tests and source-order
  fences only. The notes-off window, a host pane, pane blocks, the nav order
  and the host's words are proven by server-side rendering only.

- **Standalone Settings after the pane heads, Connections, Dock row and About
  words** (2026-11-25, browser lane, synthetic data, no host): every pane was
  captured before and after, three runs each, in the development and the stable
  channel. The DOM matched in all 66 after shots, ids minted per run aside.
  Pixels differed by at most 60, never more than one step in a colour channel.
  In the development channel one after run matched a before run on all 11
  panes. In the stable channel one of six after runs matched on 10; Security
  differed by 9 pixels, as many as two before runs differ by in the
  development channel.
- **The same words under a synthetic host**, injected in the test browser only:
  plain heads, a replaced Connections lead, tagged headings, a reworded Dock
  row, and a replaced About paragraph above the credits, in the light theme.
- **The product name sweep, pane links and hidden panes** (2026-11-26, no
  Rust change). Server markup of every pane, with the Mac shell's copy, a
  connected vault and the armed "Remove vault?" button, was identical before
  and after with no host, text-node boundaries included (56 renders). Browser
  lane, development and stable channels, three runs each side: the DOM matched
  in all 66 after shots, ids minted per run aside. The pixels that differed
  were never more than one step in a colour channel, in places where two runs
  of the unchanged commit also differ or another after run matched exactly.
  Under a synthetic host injected in the test browser only, links opened a
  gated pane and Connections (the latter by keyboard), and the gated pane's
  row appeared, disappeared and fell back to General while Settings was open.
  The markup and screenshot comparisons were repeated after the review fixes,
  with the same results. `e2e/host-panes.spec.ts` now keeps the focus handoff,
  a dropped pane request, the unsubscribe on close and the dev-server throw
  under the same kind of host. No native build was launched.
- **The menu-bar item and opened URLs** (2026-11-27, tests only). The labels
  are pure functions, standalone's strings pinned exactly; the shell options'
  builder; how an `Opened` event splits between the host and Rotli; source
  fences for no tray API outside `build_tray`; the queue that holds `Opened`
  URLs until setup and the fences that it comes first and drains after the
  identity check and the vaults; `host::dispatch` (the hook once, with only
  non-file URLs, before any file opens); `mount_opened_file` mounting a file
  outside any vault and refusing one inside a vault the host doesn't own;
  and `check:vault-binds` on the refusals in `open_from_finder` and
  `mount_opened_file`. Each new test failed with its change reverted. No
  native build was launched, so a host's own tray, a URL in its scheme
  reaching the hook, a Finder-opened file in a host build and a cold launch
  by a file are not proven live.
- **Rust, standalone:** `cargo test` (the `app_identity`, `keychain` and parity
  tests).
- **Rust, under a host identity:** CI's `Rust (host identity: clippy + tests)`
  job in `.github/workflows/regression.yml` runs it, on the same changes as the
  standalone Rust job. It isn't a required check. `bun run verify` doesn't run
  it, so to run it by hand, from the repository root:

  ```sh
  export ROTLI_APP_IDENTIFIER=com.example.host
  export CARGO_TARGET_DIR="$PWD/src-tauri/target/host-identity"
  cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
  cargo test --manifest-path src-tauri/Cargo.toml
  ```

  Use a shell you close afterwards, so no standalone build inherits the host ID.
  Under that identity, the vault refusal and the shared-state refusals run for
  real. Tests that need the Keychain return early there, as the Keychain's own
  host test covers the refusal. The Antigravity path parity test compares the
  fixture's standalone path with the host ID swapped in.
- **Rust tests:** `app_identity_tests.rs`, `app_identity_claim_tests.rs`,
  `host_registry_tests.rs` (each
  registry file and legacy pointer planted, a vault moved to the scratch path
  with and without a readable registry, the host's own vault spelled through
  a link and `..`, and a registry rewritten after launch),
  `helper_vault_identity_tests.rs` (including a vault made inside the served
  folder before the helper starts),
  `breve_dev_roots.rs`, `app_host.rs`, `host.rs` and `host_tests.rs`.
- **TypeScript:** `src/lib/appIdentity.test.ts`, `src/host/registry.test.ts`,
  `src/components/settings/settingsNav.test.ts`,
  `src/components/settings/connectionsSettings.test.tsx`,
  `src/components/settings/settingsSurfaceHost.test.tsx` and, in the browser,
  `e2e/host-panes.spec.ts`.
