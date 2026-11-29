//! Standalone Rotli's seed set, pinned by name and bytes: what a new vault
//! made from the folder panel holds after `scaffold_memex` and `seed_welcome`.
//! A host's seed (docs/architecture/host-seams.md, "The seed set") must never
//! move these. Another app's build rewords the welcome note's system-wide
//! chord (`welcome_seed_tests`), so the pin asks for the standalone build's
//! set by name and holds under any app identifier.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use sha2::{Digest, Sha256};

use super::*;
use crate::app_identity::HostWords;
use crate::memex::scaffold_memex_with;
use crate::welcome_seed::{seed, seed_in_build};

/// Every file under `root` by relative path, with the SHA-256 of its bytes,
/// leaving out the marker (a fresh id and time) and Rotli's own `.rotli/`.
fn tree(root: &Path) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            let rel = path.strip_prefix(root).unwrap().to_string_lossy().into_owned();
            if rel == "memex.json" || rel == ".rotli" || rel.starts_with(".rotli/") {
                continue;
            }
            if path.is_dir() {
                stack.push(path);
            } else {
                let digest = Sha256::digest(fs::read(&path).unwrap());
                out.insert(rel, digest.iter().map(|byte| format!("{byte:02x}")).collect());
            }
        }
    }
    out
}

const PINNED: &[(&str, &str)] = &[
    (".gitignore", "ed40ec6aeedd8a60dcbad819a2effb66187eab52d0c2ce1a8e34d409a0dd3318"),
    ("MAP.md", "3218c332d0794029cbc40d594137f745a8c5fb52afe00efdb00e12678cbd7345"),
    ("Welcome to Rotli.md", "071eb1767e187101fb86aa06a5781c47536a923c9ddf56cd345f30baeac4ecf9"),
    ("inbox.md", "318376a979610e979b60efc8a4df3a9e68395400fff2758ec2352a63aaf24ae9"),
    ("wiki/Welcome/01 Writing.md", "fb2a6f4c8af7ae7396fc7dc4d9a2045695fdf7f675a616084303b444dfd93d6c"),
    ("wiki/Welcome/02 Organizing and finding.md", "9a8ad94a2fbfe1b848a7ddae0696c216ab49af9ffe1a615a69a9f90b944d9866"),
    ("wiki/Welcome/03 AI and privacy.md", "2f73a8e73a47dbff6047df35dbf8f0228dbb4f82e654f02df8be114aac1206d5"),
];

#[test]
fn a_new_vault_holds_exactly_rotlis_seed_set() {
    let rotlis = seed_in_build(&HostWords::default(), true);
    // in the standalone build, that is the set every writer reads
    if crate::app_identity::owns_shared_state() {
        assert_eq!(&rotlis, seed());
    }
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("vault");
    scaffold_memex_with(&root, &rotlis).unwrap();
    let mut store = CorpusStore::open(root.clone()).unwrap();
    seed_welcome_with(&mut store, &rotlis).unwrap();
    drop(store);
    let found = tree(&root);
    let pinned: BTreeMap<String, String> =
        PINNED.iter().map(|(rel, hash)| ((*rel).to_string(), (*hash).to_string())).collect();
    assert_eq!(found, pinned);
}
