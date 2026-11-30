//! The seed set under Rotli's words and under a synthetic host's
//! (docs/architecture/host-seams.md, "The seed set"). The words are passed in,
//! so these run the same under any app identifier.

use std::fs;
use std::path::Path;

use super::*;
use crate::app_identity::usable_words;
use crate::corpus::CorpusStore;
use crate::memex::scaffold_memex_with;
use crate::welcome_lessons::seed_welcome_with;

const HOST: &str = "Example Host";

fn named() -> HostWords {
    HostWords { product_name: Some(HOST.into()), ..HostWords::default() }
}

fn hosts_own_set() -> HostWords {
    HostWords {
        welcome_note: Some("# Start here\n\nExample Host keeps your notes as files.\n\n- [ ] Read this\n".into()),
        welcome_lessons: Some(vec![
            SeedNote { filename: "1 · Capture.md".into(), body: "# Capture\n\nWrite it down.\n".into() },
            SeedNote { filename: "2 · Find.md".into(), body: "# Find\n\nSearch for it.\n".into() },
        ]),
        ..named()
    }
}

/// Every Markdown file a new vault holds, by relative path.
fn markdown(root: &Path) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            let rel = path.strip_prefix(root).unwrap().to_string_lossy().into_owned();
            if rel.starts_with(".rotli") {
                continue;
            }
            if path.is_dir() {
                stack.push(path);
            } else if rel.ends_with(".md") {
                out.push((rel, fs::read_to_string(&path).unwrap()));
            }
        }
    }
    out.sort();
    out
}

/// A new vault made the way the folder panel makes one, with `set`.
fn new_vault(set: &SeedSet) -> (tempfile::TempDir, CorpusStore, Vec<String>) {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("vault");
    scaffold_memex_with(&root, set).unwrap();
    let mut store = CorpusStore::open(root).unwrap();
    let seeded = seed_welcome_with(&mut store, set).unwrap();
    (tmp, store, seeded.note_ids)
}

#[test]
fn rotlis_words_seed_rotlis_catalog_exactly_whatever_else_a_host_says() {
    let catalog = rotli_catalog();
    let words = HostWords { shared_state: "Synthetic refusal.".into(), ..HostWords::default() };
    for set in [seed_in_build(&HostWords::default(), true), seed_in_build(&words, true)] {
        assert!(set.own);
        assert_eq!(set.welcome_rel(), WELCOME_PRESET_FILE);
        assert_eq!((set.welcome.body.as_str(), set.welcome.rotlis), (catalog[0].2, true));
        let lessons: Vec<_> = set.lessons.iter().map(|l| (l.id.as_str(), l.filename.as_str(), l.body.as_str())).collect();
        assert_eq!(lessons, catalog[1..]);
        assert!(set.lessons.iter().all(|l| l.rotlis));
        assert_eq!(set.map, "# MAP\n\nThe index of this Rotli vault.\n");
        assert_eq!(set.first_note, None);
    }
}

/// Rotli's text goes into a host's name by replacing "Rotli", so every
/// "Rotli" in the catalog must mean the running app. A new one is a choice:
/// add it here if it does, or say it another way.
#[test]
fn the_catalog_says_rotli_only_where_it_means_the_app() {
    let lines: Vec<String> = rotli_catalog()
        .iter()
        .flat_map(|(_, filename, body)| std::iter::once(*filename).chain(body.lines()))
        .filter(|line| line.contains("Rotli"))
        .map(str::to_owned)
        .collect();
    assert_eq!(
        lines,
        [
            "Welcome to Rotli.md",
            "# Welcome to Rotli",
            "1. Change this sentence. Rotli saves as you type: the small dot above the note dims while you write and fills in again once the change is on disk. There is nothing to press.",
            "- **Library** is where Rotli organizes lasting notes.",
            "Type `| Step | Owner |` on a fresh line and press Enter; Rotli adds the divider row for you.",
        ]
    );
    assert!(rotli_catalog().iter().all(|(_, _, body)| !body.contains("rotli")), "a lower-case rotli needs a decision too");
}

#[test]
fn a_hosts_own_set_fills_a_new_vault_and_rotlis_never_appears() {
    let set = seed_for(&hosts_own_set());
    assert!(!set.own);
    assert_eq!(set.welcome_rel(), "wiki/Welcome/Start here.md");
    let (tmp, mut store, ids) = new_vault(&set);
    let files = markdown(&tmp.path().join("vault"));
    let names: Vec<&str> = files.iter().map(|(rel, _)| rel.as_str()).collect();
    assert_eq!(
        names,
        ["MAP.md", "inbox.md", "wiki/Welcome/1 · Capture.md", "wiki/Welcome/2 · Find.md", "wiki/Welcome/Start here.md"]
    );
    assert!(files.iter().all(|(_, text)| !text.contains("Rotli")), "{files:#?}");
    assert_eq!(fs::read_to_string(tmp.path().join("vault/MAP.md")).unwrap(), "# MAP\n\nThe index of this Example Host vault.\n");
    // the welcome note first, then the lessons, each a note the sidebar shows
    let listed = store.list().unwrap();
    let title = |id: &String| listed.notes.iter().find(|n| &n.id == id).map(|n| n.title.clone()).unwrap();
    assert_eq!(ids.iter().map(title).collect::<Vec<_>>(), ["Start here", "Capture", "Find"]);
    // the app opens the welcome note by the same path it was written to
    assert_eq!(store.wire_id_of(&set.welcome_rel()).unwrap(), ids[0]);
    // a second call writes nothing and keeps every id
    let again = seed_welcome_with(&mut store, &set).unwrap();
    assert_eq!((again.created, again.note_ids), (false, ids));
}

#[test]
fn a_host_that_only_names_itself_gets_rotlis_set_in_its_name() {
    let set = seed_for(&named());
    assert!(!set.own);
    assert_eq!(set.welcome.filename, "Welcome to Example Host.md");
    assert!(set.welcome.body.starts_with("# Welcome to Example Host\n"));
    assert!(set.welcome.body.contains("Example Host saves as you type"));
    assert_eq!(set.lessons.len(), 3);
    assert!(set.lessons[0].body.contains("Example Host adds the divider row"));
    assert!([&set.welcome].into_iter().chain(&set.lessons).all(|note| !note.rotlis));
    // a plain notes folder (the CLI's) starts with the same welcome note
    assert_eq!(set.first_note.as_deref(), Some(set.welcome.body.as_str()));

    let (tmp, store, ids) = new_vault(&set);
    let files = markdown(&tmp.path().join("vault"));
    assert!(!tmp.path().join("vault").join(WELCOME_PRESET_FILE).exists());
    assert!(files.iter().any(|(rel, _)| rel == "wiki/Welcome/Welcome to Example Host.md"));
    assert!(files.iter().all(|(_, text)| !text.contains("Rotli")), "{files:#?}");
    assert_eq!(ids.len(), 4);
    drop(store);
}

#[test]
fn a_hosts_text_never_takes_rotlis_history() {
    // a lesson on disk that is Rotli's own, current body stays as it is under
    // a host: the host's copy has no history to refresh from
    let set = seed_for(&named());
    let (_tmp, mut store, ids) = new_vault(&set);
    let rotlis_writing = rotli_catalog()[1].2;
    store.write(&ids[1], rotlis_writing).unwrap();
    seed_welcome_with(&mut store, &set).unwrap();
    assert_eq!(store.read(&ids[1]).unwrap().body, rotlis_writing);
}

#[test]
fn a_host_set_that_cant_be_seeded_falls_back_to_rotlis_in_its_name() {
    let (kept, usable) = usable_words(hosts_own_set());
    assert!(usable);
    assert_eq!(kept, hosts_own_set());
    let lesson = |filename: &str, body: &str| SeedNote { filename: filename.into(), body: body.into() };
    for lessons in [
        vec![lesson("a.txt", "# A\n")],
        vec![lesson("../a.md", "# A\n")],
        vec![lesson(".a.md", "# A\n")],
        vec![lesson("a.md", "no heading\n")],
        vec![lesson("a.md", "# A\n"), lesson("A.md", "# B\n")],
        vec![lesson("a.md", "# A\n"), lesson("b.md", "# A\n")],
        vec![lesson("a.md", "# Start here\n")],
    ] {
        let (words, usable) = usable_words(HostWords { welcome_lessons: Some(lessons.clone()), ..hosts_own_set() });
        assert!(!usable, "{lessons:?}");
        assert_eq!(words.welcome_lessons, None);
        assert_eq!(seed_for(&words).lessons.len(), 3);
    }
    let (words, usable) = usable_words(HostWords { welcome_note: Some("Start here\n".into()), ..named() });
    assert_eq!((words.welcome_note, usable), (None, false));
    // no lessons at all is a choice, not a mistake
    let (words, usable) = usable_words(HostWords { welcome_lessons: Some(vec![]), ..named() });
    assert!(usable);
    assert!(seed_for(&words).lessons.is_empty());
}

#[test]
fn a_welcome_titles_file_name_is_always_a_plain_file() {
    for (title, file) in [
        ("Start here", "Start here.md"),
        ("A/B: notes?", "A-B- notes-.md"),
        ("..hidden", "hidden.md"),
        ("   ", "Welcome.md"),
    ] {
        assert_eq!(file_for(title), file, "{title:?}");
    }
}

/// One note of a hand-built set, for `SeedSet::is_distinct`'s own cases.
fn note(filename: &str, body: &str) -> Seeded {
    Seeded { id: filename.into(), filename: filename.into(), body: body.into(), rotlis: false }
}

/// A set that is distinct, then each one change that must make it not:
/// `is_distinct` is what the resolved sets below are checked with, so it has
/// to catch every way two notes can collide.
#[test]
fn is_distinct_catches_every_collision() {
    let set = |welcome: Seeded, lessons: Vec<Seeded>| SeedSet {
        own: false,
        welcome,
        lessons,
        map: String::new(),
        first_note: None,
    };
    let start = || note("Start here.md", "# Start here\n");
    let capture = || note("1 · Capture.md", "# Capture\n");
    let find = || note("2 · Find.md", "# Find\n");
    assert!(set(start(), vec![capture(), find()]).is_distinct());
    assert!(set(start(), vec![]).is_distinct());
    let collisions = [
        // two lessons with one title, under different file names
        ("a lesson's title twice", set(start(), vec![capture(), note("3 · Again.md", "# Capture\n")])),
        // two lessons whose file names differ only in case
        ("a file name twice, case aside", set(start(), vec![capture(), note("1 · CAPTURE.md", "# Other\n")])),
        // the welcome note titled like a lesson
        ("the welcome note's title on a lesson", set(note("Welcome.md", "# Find\n"), vec![capture(), find()])),
        // a lesson filed under the welcome note's name
        ("the welcome note's file name on a lesson", set(start(), vec![capture(), note("start here.md", "# Third\n")])),
        // the very same lesson twice
        ("one lesson twice", set(start(), vec![capture(), capture()])),
    ];
    for (what, set) in collisions {
        assert!(!set.is_distinct(), "{what}");
    }
}

#[test]
fn a_welcome_note_titled_like_rotlis_lesson_falls_back_to_rotlis_welcome() {
    let (words, usable) =
        usable_words(HostWords { welcome_note: Some("# Writing\n\nA host's first note.\n".into()), ..named() });
    assert!(!usable);
    assert_eq!(words.welcome_note, None);
    let set = seed_for(&words);
    assert!(set.is_distinct());
    assert_eq!(crate::corpus::title_of(&set.welcome.body), "Welcome to Example Host");
    assert!(seed_for(&usable_words(hosts_own_set()).0).is_distinct());
}

#[test]
fn a_lesson_named_like_the_welcome_notes_file_is_refused() {
    let lessons = vec![SeedNote { filename: "Start here.md".into(), body: "# Another title\n".into() }];
    let (words, usable) = usable_words(HostWords { welcome_lessons: Some(lessons), ..hosts_own_set() });
    assert!(!usable);
    assert_eq!(words.welcome_lessons, None);
    assert!(seed_for(&words).is_distinct());
}

#[test]
fn a_lesson_name_the_store_refuses_is_refused_before_seeding() {
    for filename in ["Lesson: One.md", "Bell\u{7}.md", "..md"] {
        let lessons = vec![SeedNote { filename: filename.into(), body: "# One\n".into() }];
        let (words, usable) = usable_words(HostWords { welcome_lessons: Some(lessons), ..named() });
        assert!(!usable, "{filename:?}");
        assert_eq!(words.welcome_lessons, None, "{filename:?}");
    }
    // every name a host's set may use is one the store writes
    let set = seed_for(&hosts_own_set());
    for note in std::iter::once(&set.welcome).chain(&set.lessons) {
        crate::corpus::validate_component(&note.filename).unwrap();
    }
}

/// Where the build registers no system-wide shortcut (every ID but Rotli's),
/// the welcome note teaches no chord for one: `src/editor/welcomeLessons.ts`
/// is the page's twin.
#[test]
fn a_build_with_no_system_wide_shortcuts_seeds_no_chord_for_one() {
    for words in [HostWords::default(), named()] {
        assert!(seed_in_build(&words, true).welcome.body.contains("5. Press **⌥A** to open Chat"));
        let plain = seed_in_build(&words, false);
        assert!(plain.welcome.body.contains("5. Open **Chat** and ask about one of your notes.\n"));
        assert!(std::iter::once(&plain.welcome).chain(&plain.lessons).all(|note| !note.body.contains('⌥')));
        // no longer byte for byte Rotli's, so no history rewrites it
        assert!(!plain.welcome.rotlis);
        assert!(plain.lessons.iter().zip(&seed_in_build(&words, true).lessons).all(|(a, b)| a == b));
    }
    // a host that names itself starts a plain notes folder with the same note
    let plain = seed_in_build(&named(), false);
    assert_eq!(plain.first_note.as_deref(), Some(plain.welcome.body.as_str()));
    // a host's own words are its own, and this build's set follows its ID
    assert_eq!(seed_in_build(&hosts_own_set(), false), seed_in_build(&hosts_own_set(), true));
    assert_eq!(seed_for(&named()), seed_in_build(&named(), crate::app_identity::owns_shared_state()));
}

/// A rewording whose line has drifted would leave the chord in another app's
/// welcome note without a word, so it stops instead.
#[test]
#[should_panic(expected = "welcome rewording is stale")]
fn a_shortcut_rewording_whose_line_is_gone_stops_the_seed() {
    crate::welcome_lessons::without_system_shortcuts("welcome", "# Welcome\n\nA body without that line.\n");
}
