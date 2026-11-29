//! The seed set: the notes a new vault starts with, in one place for every
//! writer. The folder panel's new vault (`memex::scaffold_memex`), Settings →
//! Open welcome folder and the lessons after it (`welcome_lessons`), and the
//! first note of a plain notes folder, the headless CLI's included
//! (`CorpusStore::first_run`), all read `seed()`.
//!
//! With Rotli's own words the set is `src/assets/welcome.json` exactly, the
//! welcome note at the vault root (`memex::WELCOME_PRESET_FILE`).
//! A host either supplies its own set (`HostWords::welcome_note` and
//! `welcome_lessons`) or, for any part it leaves out, gets Rotli's text in its
//! own name. A host's welcome note sits in the Welcome folder beside the
//! lessons, never at the root: the root's one sanctioned note keeps Rotli's
//! fixed name, so no host input reaches the corpus gate
//! (docs/architecture/host-seams.md, "The seed set").

use std::path::Path;
use std::sync::LazyLock;

use crate::app_identity::{app_name_in, host_words, HostWords, STANDALONE_APP_NAME};
use crate::memex::WELCOME_PRESET_FILE;
use crate::welcome_lessons::{rotli_catalog, without_system_shortcuts, DIR};

/// One note a host seeds into a new vault's Welcome folder: its file name
/// there and its whole Markdown body, `# Title` first and no frontmatter.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeedNote {
    pub filename: String,
    pub body: String,
}

/// One note of the resolved set.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Seeded {
    /// Rotli's catalog id, or the host's file name.
    pub id: String,
    pub filename: String,
    pub body: String,
    /// Byte for byte one of Rotli's own notes, so an untouched older copy may
    /// be refreshed to it (`welcome-history.json`). Never true for a host's
    /// text, or for Rotli's text in a host's name.
    pub rotlis: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SeedSet {
    /// Rotli's own set, untouched by any host word.
    pub own: bool,
    pub welcome: Seeded,
    pub lessons: Vec<Seeded>,
    /// `MAP.md`'s whole text.
    pub map: String,
    /// The first note of a new plain notes folder (its Inbox). `None` keeps
    /// Rotli's historical one (`corpus::WELCOME_BODY`).
    pub first_note: Option<String>,
}

impl SeedSet {
    /// Where a new vault keeps the welcome note, relative to its root.
    pub fn welcome_rel(&self) -> String {
        if self.own {
            WELCOME_PRESET_FILE.into()
        } else {
            format!("{DIR}/{}", self.welcome.filename)
        }
    }

    /// No two notes share a title or (case aside) a file name. `seed_welcome`
    /// finds each note by its title, so a welcome note titled like a lesson
    /// would stand in for that lesson and the lesson would never be written.
    pub fn is_distinct(&self) -> bool {
        let notes: Vec<&Seeded> = std::iter::once(&self.welcome).chain(&self.lessons).collect();
        let titles: std::collections::HashSet<String> =
            notes.iter().map(|note| crate::corpus::title_of(&note.body)).collect();
        let names: std::collections::HashSet<String> = notes.iter().map(|note| note.filename.to_lowercase()).collect();
        titles.len() == notes.len() && names.len() == notes.len()
    }

    /// `MAP.md` and the welcome note, written into a new vault's spine.
    pub fn write_into(&self, root: &Path, write: impl Fn(&Path, &str) -> Result<(), String>) -> Result<(), String> {
        write(&root.join("MAP.md"), &self.map)?;
        let welcome = root.join(self.welcome_rel());
        if let Some(parent) = welcome.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        write(&welcome, &self.welcome.body)
    }
}

/// Rotli's text in `name`: every "Rotli" in the catalog names the running app
/// (`welcome_seed_tests` pins the lines that say it).
fn in_words(text: &str, name: &str) -> String {
    text.replace(STANDALONE_APP_NAME, name)
}

/// A file name from a note's title: the characters a file name can't hold
/// become `-`, and a name that would hide (a leading dot) or vanish doesn't.
fn file_for(title: &str) -> String {
    let safe: String =
        title.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '-' } else { c }).collect();
    let safe = safe.trim().trim_start_matches('.').chars().take(100).collect::<String>();
    let safe = safe.trim();
    format!("{}.md", if safe.is_empty() { "Welcome" } else { safe })
}

/// The set these words seed in this build, whose bundle ID says whether it
/// registers system-wide shortcuts at all.
pub(crate) fn seed_for(words: &HostWords) -> SeedSet {
    seed_in_build(words, crate::app_identity::owns_shared_state())
}

/// The set these words seed where system-wide shortcuts are, or aren't,
/// registered: without them Rotli's text teaches none. A host's own text is
/// never reworded.
pub(crate) fn seed_in_build(words: &HostWords, system_shortcuts: bool) -> SeedSet {
    let catalog = rotli_catalog();
    let name = app_name_in(words);
    let own = words.welcome_note.is_none() && words.welcome_lessons.is_none() && name == STANDALONE_APP_NAME;
    let rotlis = |id: &str, filename: &str, body: &str| {
        let said = if system_shortcuts { body.to_owned() } else { without_system_shortcuts(id, body) };
        Seeded {
            id: id.into(),
            filename: in_words(filename, name),
            // reworded, it is no longer Rotli's byte for byte
            rotlis: own && said == body,
            body: in_words(&said, name),
        }
    };
    let (id, filename, body) = catalog[0];
    let welcome = match &words.welcome_note {
        Some(note) => Seeded {
            id: id.into(),
            filename: file_for(&crate::corpus::title_of(note)),
            body: note.clone(),
            rotlis: false,
        },
        None => rotlis(id, filename, body),
    };
    let lessons = match &words.welcome_lessons {
        Some(notes) => notes
            .iter()
            .map(|note| Seeded {
                id: note.filename.clone(),
                filename: note.filename.clone(),
                body: note.body.clone(),
                rotlis: false,
            })
            .collect(),
        None => catalog[1..].iter().map(|(id, filename, body)| rotlis(id, filename, body)).collect(),
    };
    SeedSet {
        own,
        // Rotli's historical first note names two system-wide chords
        first_note: (!own || !system_shortcuts).then(|| welcome.body.clone()),
        welcome,
        lessons,
        map: format!("# MAP\n\nThe index of this {name} vault.\n"),
    }
}

/// A host's lessons are kept only when each is a note that names itself under
/// a `.md` file name the vault's store writes (`corpus::validate_component`,
/// so no `:`), with no backslash or control character; otherwise `None`, and the
/// host gets Rotli's lessons in its own name. Names and titles must also be
/// distinct across the whole set (`SeedSet::is_distinct`).
pub(crate) fn usable_lessons(lessons: &[SeedNote]) -> bool {
    lessons.iter().all(|note| {
        let name = note.filename.as_str();
        name.len() > 3
            && name.ends_with(".md")
            && crate::corpus::validate_component(name).is_ok()
            && !name.contains('\\')
            && !name.chars().any(char::is_control)
            && crate::app_identity::is_note_body(&note.body)
    })
}

static SEED: LazyLock<SeedSet> = LazyLock::new(|| seed_for(host_words()));

/// This build's seed set, from the words its host gave before it started.
pub(crate) fn seed() -> &'static SeedSet {
    &SEED
}

#[cfg(test)]
#[path = "welcome_seed_tests.rs"]
mod tests;
