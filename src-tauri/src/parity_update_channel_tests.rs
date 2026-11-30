// Parity for the opt-in update channel: Rust and the webview
// (src/lib/updateChannel.ts) refuse the same channel configs, and read the
// channel's feed only for a request naming the build's own channel, never
// before and never after switching back. Declared from update_channel.rs, so
// parity_tests.rs stays under its size floor; check:parity reads this file.

use serde_json::Value;

use super::{channel_endpoints, parse_channel};

fn fixture() -> Value {
    let parity: Value = serde_json::from_str(include_str!("../../scripts/fixtures/parity.json")).unwrap();
    parity["entries"]["updateChannel"]["value"].clone()
}

/// `channel` with `patch` merged over it (null removes a key).
fn patched(channel: &Value, patch: &Value) -> Value {
    let mut out = channel.clone();
    for (key, value) in patch.as_object().expect("a case is an object") {
        if value.is_null() {
            out.as_object_mut().unwrap().remove(key);
        } else {
            out[key] = value.clone();
        }
    }
    out
}

#[test]
fn update_channel() {
    let fixture = fixture();
    let base = &fixture["channel"];
    for case in fixture["accepted"].as_array().unwrap() {
        assert!(parse_channel(Some(&patched(base, case))).is_some(), "accepted: {case}");
    }
    for case in fixture["refused"].as_array().unwrap() {
        assert_eq!(parse_channel(Some(&patched(base, case))), None, "refused: {case}");
    }
    let channel = parse_channel(Some(base)).expect("the base channel parses");
    assert_eq!(channel.endpoints.len(), 1);
    for request in fixture["requests"].as_array().unwrap() {
        let requested = request["requested"].as_str();
        let reads = channel_endpoints(Some(&channel), requested).is_some();
        assert_eq!(reads, request["readsChannel"].as_bool().unwrap(), "{request}");
        // a build without a channel never reads one, whatever is requested
        assert_eq!(channel_endpoints(None, requested), None);
    }
}
