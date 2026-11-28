//! File system monitoring. Raw `notify` events are coalesced in a background thread
//! (quiet period 180 ms, at most ~1 s latency) and sent to the UI as one `fs-events`
//! batch. The UI never trusts events alone: it re-reads content signatures.

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Serialize, Clone, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub struct FsEvent {
    pub kind: String,
    pub paths: Vec<String>,
}

pub struct WatchState {
    watcher: Mutex<Option<RecommendedWatcher>>,
    watched: Mutex<HashMap<PathBuf, bool>>,
}

impl WatchState {
    pub fn new(app: AppHandle) -> Self {
        let (tx, rx) = channel::<FsEvent>();
        std::thread::Builder::new()
            .name("fs-debounce".into())
            .spawn(move || debounce_loop(rx, app))
            .expect("spawn debounce thread");
        let watcher = make_watcher(tx);
        WatchState { watcher: Mutex::new(watcher), watched: Mutex::new(HashMap::new()) }
    }

    /// Replaces the set of watched directories (`recursive` = true for the workspace root).
    pub fn set(&self, desired: Vec<(PathBuf, bool)>) -> Vec<String> {
        let mut errors = Vec::new();
        let mut guard = self.watcher.lock().unwrap();
        let Some(w) = guard.as_mut() else { return vec!["watcher unavailable".into()] };
        let mut watched = self.watched.lock().unwrap();
        let want: HashMap<PathBuf, bool> = desired.into_iter().collect();
        let remove: Vec<PathBuf> = watched.iter().filter(|(p, r)| want.get(*p) != Some(*r)).map(|(p, _)| p.clone()).collect();
        for p in remove {
            let _ = w.unwatch(&p);
            watched.remove(&p);
        }
        for (p, rec) in want {
            if watched.contains_key(&p) {
                continue;
            }
            let mode = if rec { RecursiveMode::Recursive } else { RecursiveMode::NonRecursive };
            match w.watch(&p, mode) {
                Ok(()) => {
                    watched.insert(p, rec);
                }
                Err(e) => errors.push(format!("{}: {e}", p.display())),
            }
        }
        errors
    }
}

fn make_watcher(tx: Sender<FsEvent>) -> Option<RecommendedWatcher> {
    notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(ev) = res {
            let kind = match ev.kind {
                EventKind::Create(_) => "create",
                EventKind::Remove(_) => "remove",
                EventKind::Modify(notify::event::ModifyKind::Name(notify::event::RenameMode::From)) => "rename-from",
                EventKind::Modify(notify::event::ModifyKind::Name(notify::event::RenameMode::To)) => "rename-to",
                // FSEvents (macOS) reports each side of a rename separately without From/To:
                // the side that no longer exists is the old name.
                EventKind::Modify(notify::event::ModifyKind::Name(notify::event::RenameMode::Any)) if ev.paths.len() == 1 => {
                    if ev.paths[0].exists() {
                        "rename-to"
                    } else {
                        "rename-from"
                    }
                }
                EventKind::Modify(notify::event::ModifyKind::Name(_)) => "rename",
                EventKind::Modify(_) => "modify",
                EventKind::Access(_) => return,
                _ => "other",
            };
            let paths = ev.paths.iter().map(|p| crate::fsops::path_string(p)).collect();
            let _ = tx.send(FsEvent { kind: kind.into(), paths });
        }
    })
    .ok()
}

fn debounce_loop(rx: std::sync::mpsc::Receiver<FsEvent>, app: AppHandle) {
    let quiet = Duration::from_millis(180);
    let max_wait = Duration::from_millis(1000);
    let mut pending: Vec<FsEvent> = Vec::new();
    let mut seen: HashSet<FsEvent> = HashSet::new();
    let mut first: Option<Instant> = None;
    loop {
        let timeout = if pending.is_empty() { Duration::from_secs(3600) } else { quiet };
        match rx.recv_timeout(timeout) {
            Ok(ev) => {
                if seen.insert(ev.clone()) {
                    pending.push(ev);
                }
                first.get_or_insert_with(Instant::now);
                if first.map(|t| t.elapsed() >= max_wait).unwrap_or(false) {
                    flush(&app, &mut pending, &mut seen, &mut first);
                }
            }
            Err(RecvTimeoutError::Timeout) => flush(&app, &mut pending, &mut seen, &mut first),
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn flush(app: &AppHandle, pending: &mut Vec<FsEvent>, seen: &mut HashSet<FsEvent>, first: &mut Option<Instant>) {
    if !pending.is_empty() {
        let batch = std::mem::take(pending);
        let _ = app.emit("fs-events", batch);
    }
    seen.clear();
    *first = None;
}
