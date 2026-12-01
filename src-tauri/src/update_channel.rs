//! The opt-in update channel (docs/operations/update-channels.md). A build may
//! carry one alternate update channel in its Tauri config
//! (`plugins.updateChannel`), compiled into the app's context. Its feed is read
//! only when the webview names that channel, which it does only after the
//! person said yes in Settings › Updates (src/lib/updateChannel.ts). Any other
//! request, and every build without a channel, reads the default endpoints
//! from `plugins.updater`. The signing key is always the updater's own.

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Url};
use tauri_plugin_updater::{Updater, UpdaterExt};

use crate::event_channel::EventChannel;

/// Where a build sets its channel, inside `plugins` in the Tauri config.
pub(crate) const CONFIG_KEY: &str = "updateChannel";
const MAX_ENDPOINTS: usize = 4;
const MAX_TITLE: usize = 120;
const MAX_BODY: usize = 600;

/// The parts of a channel Rust needs. The words are checked so that Rust and
/// the webview refuse the same configs, then dropped.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct UpdateChannel {
    pub id: String,
    pub endpoints: Vec<Url>,
}

fn valid_id(id: &str) -> bool {
    let mut chars = id.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c.is_ascii_digit())
        && id.len() <= 40
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn text(value: Option<&Value>, max: usize) -> bool {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .is_some_and(|t| !t.is_empty() && t.chars().count() <= max)
}

fn https(value: &Value) -> Option<Url> {
    let url = Url::parse(value.as_str()?).ok()?;
    (url.scheme() == "https").then_some(url)
}

/// The channel a build's config carries, or `None` when it is absent or any
/// part is malformed: a bad channel offers nothing.
pub(crate) fn parse_channel(raw: Option<&Value>) -> Option<UpdateChannel> {
    let raw = raw?.as_object()?;
    let id = raw.get("id")?.as_str()?;
    if !valid_id(id) || !text(raw.get("title"), MAX_TITLE) || !text(raw.get("body"), MAX_BODY) {
        return None;
    }
    let listed = raw.get("endpoints")?.as_array()?;
    if listed.is_empty() || listed.len() > MAX_ENDPOINTS {
        return None;
    }
    let endpoints = listed.iter().map(https).collect::<Option<Vec<_>>>()?;
    if let Some(link) = raw.get("link") {
        let link = link.as_object()?;
        if !text(link.get("label"), MAX_TITLE) || link.get("url").and_then(https).is_none() {
            return None;
        }
    }
    Some(UpdateChannel { id: id.to_string(), endpoints })
}

/// The one rule: the channel's endpoints only when the build carries a channel
/// and the request names that same channel. `None` means the default feed.
pub(crate) fn channel_endpoints(compiled: Option<&UpdateChannel>, requested: Option<&str>) -> Option<Vec<Url>> {
    let compiled = compiled?;
    (requested? == compiled.id).then(|| compiled.endpoints.clone())
}

fn compiled_channel(app: &AppHandle) -> Option<UpdateChannel> {
    parse_channel(app.config().plugins.0.get(CONFIG_KEY))
}

fn updater_for(app: &AppHandle, requested: Option<&str>) -> Result<Updater, String> {
    // the updater plugin is registered only in the build that owns shared state
    crate::app_identity::require_shared_state()?;
    let mut builder = app.updater_builder();
    if let Some(endpoints) = channel_endpoints(compiled_channel(app).as_ref(), requested) {
        builder = builder.endpoints(endpoints).map_err(|e| e.to_string())?;
    }
    builder.build().map_err(|e| e.to_string())
}

/// What a check found, in the shape `checkForUpdate` returns.
#[derive(Debug, Serialize, PartialEq)]
pub(crate) struct UpdateStatus {
    available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    notes: Option<String>,
}

/// Check the feed the person chose. The webview calls this only for the
/// channel; an id this build doesn't carry reads the default feed.
#[tauri::command]
pub(crate) async fn update_channel_check(app: AppHandle, channel: Option<String>) -> Result<UpdateStatus, String> {
    let updater = updater_for(&app, channel.as_deref())?;
    Ok(match updater.check().await.map_err(|e| e.to_string())? {
        Some(update) => UpdateStatus { available: true, version: Some(update.version), notes: update.body },
        None => UpdateStatus { available: false, version: None, notes: None },
    })
}

/// Download and install from the feed the person chose, streaming whole
/// percentages. `false` when the feed offers nothing newer. The webview
/// relaunches afterwards through `restart_after_flush`.
#[tauri::command]
pub(crate) async fn update_channel_install(
    app: AppHandle,
    channel: Option<String>,
    on_progress: EventChannel,
) -> Result<bool, String> {
    let updater = updater_for(&app, channel.as_deref())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Ok(false);
    };
    let mut downloaded: u64 = 0;
    let mut last: Option<u64> = None;
    let _ = on_progress.send("0");
    update
        .download_and_install(
            |chunk, total| {
                downloaded += chunk as u64;
                let pct = percent(downloaded, total);
                if last != Some(pct) {
                    last = Some(pct);
                    let _ = on_progress.send(&pct.to_string());
                }
            },
            || {
                let _ = on_progress.send("100");
            },
        )
        .await
        .map_err(|e| e.to_string())?;
    Ok(true)
}

fn percent(downloaded: u64, total: Option<u64>) -> u64 {
    match total {
        Some(total) if total > 0 => (downloaded.saturating_mul(100) / total).min(100),
        _ => 0,
    }
}

#[cfg(test)]
#[path = "parity_update_channel_tests.rs"]
mod parity;

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_build_without_a_channel_only_ever_reads_the_default_feed() {
        assert_eq!(parse_channel(None), None);
        assert_eq!(parse_channel(Some(&json!("example"))), None);
        for requested in [None, Some("example"), Some("")] {
            assert_eq!(channel_endpoints(None, requested), None);
        }
    }

    #[test]
    fn progress_is_whole_percent_and_never_past_one_hundred() {
        assert_eq!(percent(0, Some(200)), 0);
        assert_eq!(percent(50, Some(200)), 25);
        assert_eq!(percent(300, Some(200)), 100);
        assert_eq!(percent(10, None), 0);
        assert_eq!(percent(10, Some(0)), 0);
    }

    #[test]
    fn a_status_serializes_as_the_webview_reads_it() {
        let none = UpdateStatus { available: false, version: None, notes: None };
        assert_eq!(serde_json::to_value(&none).unwrap(), json!({ "available": false }));
        let some = UpdateStatus { available: true, version: Some("2.0.0".into()), notes: None };
        assert_eq!(serde_json::to_value(&some).unwrap(), json!({ "available": true, "version": "2.0.0" }));
    }
}
