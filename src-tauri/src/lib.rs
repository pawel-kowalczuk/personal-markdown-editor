//! Markdown editor by Paweł Kowalczuk — Tauri backend.
//!
//! Modules:
//! * `fsops`   – document reading/encoding and the safe save procedure,
//! * `tree`    – directory listing, search and file management,
//! * `watcher` – coalesced file system notifications,
//! * this file – Tauri commands, app data storage, controlled local image protocol,
//!   single-instance / command-line handling and window setup.

mod fsops;
mod tree;
mod watcher;

use fsops::{Encoding, Expect, FsError, LineEnding};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::http::{Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

const MAIN: &str = "main";

// ---------------------------------------------------------------------------------------
// Shared state

#[derive(Default)]
struct OpenQueue {
    ready: bool,
    pending: Vec<String>,
}

#[derive(Default)]
struct AssetRoots(Mutex<Vec<PathBuf>>);

struct DataDir(PathBuf);

fn data_dir(app: &AppHandle) -> PathBuf {
    // Data folder override exists only in the E2E test build.
    #[cfg(feature = "e2e")]
    if let Ok(d) = std::env::var("MDE_DATA_DIR") {
        if !d.trim().is_empty() {
            return PathBuf::from(d);
        }
    }
    app.path().app_local_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("markdown-editor-data"))
}

/// Test hooks are compiled only into the E2E test build (cargo feature `e2e`);
/// installers and the DMG are built without it.
fn test_mode() -> bool {
    cfg!(feature = "e2e") && std::env::var("MDE_TEST").map(|v| v == "1").unwrap_or(false)
}

// ---------------------------------------------------------------------------------------
// Document commands

#[tauri::command]
async fn read_file(path: String) -> Result<fsops::ReadResult, FsError> {
    tauri::async_runtime::spawn_blocking(move || fsops::read_file(Path::new(&path)))
        .await
        .map_err(|e| FsError::new("io", e.to_string()))?
}

#[tauri::command]
async fn file_status(path: String, with_hash: bool) -> fsops::FileStatus {
    tauri::async_runtime::spawn_blocking(move || fsops::file_status(Path::new(&path), with_hash))
        .await
        .unwrap_or(fsops::FileStatus { exists: false, hash: None, readonly: false, size: 0, mtime: 0 })
}

#[tauri::command]
async fn save_file(path: String, content: String, encoding: Encoding, line_ending: LineEnding, expect: Expect) -> Result<fsops::SaveOk, FsError> {
    tauri::async_runtime::spawn_blocking(move || fsops::save_file(Path::new(&path), &content, encoding, line_ending, &expect))
        .await
        .map_err(|e| FsError::new("io", e.to_string()))?
}

#[tauri::command]
fn canonical_path(path: String) -> String {
    fsops::path_string(&fsops::canonical(Path::new(&path)))
}

#[tauri::command]
fn path_kind(path: String) -> String {
    let p = Path::new(&path);
    if p.is_dir() {
        "dir".into()
    } else if p.is_file() {
        "file".into()
    } else {
        "none".into()
    }
}

// ---------------------------------------------------------------------------------------
// Tree commands

#[tauri::command]
async fn list_dir(path: String) -> Result<Vec<tree::Entry>, FsError> {
    tauri::async_runtime::spawn_blocking(move || tree::list_dir(Path::new(&path)))
        .await
        .map_err(|e| FsError::new("io", e.to_string()))?
}

#[tauri::command]
async fn search_files(root: String, query: String, limit: usize) -> Vec<tree::Entry> {
    let gen = tree::next_search_generation();
    tauri::async_runtime::spawn_blocking(move || tree::search(Path::new(&root), &query, limit.min(2000), gen))
        .await
        .unwrap_or_default()
}

#[tauri::command]
fn create_file(dir: String, name: String) -> Result<String, FsError> {
    tree::create_file(Path::new(&dir), &name)
}

#[tauri::command]
fn create_dir(dir: String, name: String) -> Result<String, FsError> {
    tree::create_dir(Path::new(&dir), &name)
}

#[tauri::command]
fn rename_path(path: String, new_name: String) -> Result<String, FsError> {
    tree::rename(Path::new(&path), &new_name)
}

#[tauri::command]
async fn delete_to_trash(path: String) -> Result<(), FsError> {
    tauri::async_runtime::spawn_blocking(move || tree::delete_to_trash(Path::new(&path)))
        .await
        .map_err(|e| FsError::new("io", e.to_string()))?
}

#[tauri::command]
async fn delete_permanently(path: String) -> Result<(), FsError> {
    tauri::async_runtime::spawn_blocking(move || tree::delete_permanently(Path::new(&path)))
        .await
        .map_err(|e| FsError::new("io", e.to_string()))?
}

#[tauri::command]
fn watch_set(state: State<watcher::WatchState>, dirs: Vec<String>, recursive_root: Option<String>) -> Vec<String> {
    let mut desired: Vec<(PathBuf, bool)> = dirs.into_iter().map(|d| (PathBuf::from(d), false)).collect();
    if let Some(r) = recursive_root {
        let rp = PathBuf::from(&r);
        desired.retain(|(p, _)| p != &rp);
        desired.push((rp, true));
    }
    desired.retain(|(p, _)| p.is_dir());
    state.set(desired)
}

// ---------------------------------------------------------------------------------------
// App data storage (settings, session, recovery copies)

const STORE_NAMES: [&str; 2] = ["settings", "session"];

fn check_store_name(name: &str) -> Result<(), FsError> {
    if STORE_NAMES.contains(&name) {
        Ok(())
    } else {
        Err(FsError::new("io", "invalid store name"))
    }
}

fn check_id(id: &str) -> Result<(), FsError> {
    if !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        Ok(())
    } else {
        Err(FsError::new("io", "invalid id"))
    }
}

#[tauri::command]
fn store_load(dir: State<DataDir>, name: String) -> Result<Option<String>, FsError> {
    check_store_name(&name)?;
    let p = dir.0.join(format!("{name}.json"));
    match std::fs::read(&p) {
        Ok(b) => Ok(Some(String::from_utf8_lossy(&b).into_owned())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(FsError::io(&e, "store")),
    }
}

#[tauri::command]
fn store_save(dir: State<DataDir>, name: String, content: String) -> Result<(), FsError> {
    check_store_name(&name)?;
    fsops::write_atomic(&dir.0.join(format!("{name}.json")), content.as_bytes())
}

/// Moves a corrupted store file aside so the app can start with defaults.
#[tauri::command]
fn store_quarantine(dir: State<DataDir>, name: String) -> Result<(), FsError> {
    check_store_name(&name)?;
    let p = dir.0.join(format!("{name}.json"));
    let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let _ = std::fs::rename(&p, dir.0.join(format!("{name}.corrupt-{ts}.json")));
    Ok(())
}

#[tauri::command]
fn recovery_write(dir: State<DataDir>, id: String, content: String) -> Result<(), FsError> {
    check_id(&id)?;
    fsops::write_atomic(&dir.0.join("recovery").join(format!("{id}.json")), content.as_bytes())
}

#[tauri::command]
fn recovery_list(dir: State<DataDir>) -> Vec<String> {
    let Ok(rd) = std::fs::read_dir(dir.0.join("recovery")) else { return vec![] };
    rd.filter_map(|e| e.ok())
        .filter(|e| e.path().extension().map(|x| x == "json").unwrap_or(false))
        .filter_map(|e| std::fs::read(e.path()).ok())
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .collect()
}

#[tauri::command]
fn recovery_delete(dir: State<DataDir>, id: String) -> Result<(), FsError> {
    check_id(&id)?;
    let p = dir.0.join("recovery").join(format!("{id}.json"));
    match std::fs::remove_file(&p) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(FsError::io(&e, "recovery")),
    }
}

// ---------------------------------------------------------------------------------------
// Misc

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    data_dir: String,
    test_mode: bool,
}

#[tauri::command]
fn app_info(app: AppHandle, dir: State<DataDir>) -> AppInfo {
    AppInfo { version: app.package_info().version.to_string(), data_dir: fsops::path_string(&dir.0), test_mode: test_mode() }
}

#[tauri::command]
fn set_asset_roots(roots: State<AssetRoots>, paths: Vec<String>) {
    let canon: Vec<PathBuf> = paths.iter().map(|p| fsops::canonical(Path::new(p))).filter(|p| p.is_dir()).collect();
    *roots.0.lock().unwrap() = canon;
}

#[tauri::command]
fn frontend_ready(queue: State<Mutex<OpenQueue>>) -> Vec<String> {
    let mut q = queue.lock().unwrap();
    q.ready = true;
    std::mem::take(&mut q.pending)
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        ensure_on_screen(&w);
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[tauri::command]
fn list_system_fonts() -> Vec<String> {
    #[cfg(windows)]
    {
        use std::collections::BTreeSet;
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        let mut set = BTreeSet::new();
        for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            let root = winreg::RegKey::predef(hive);
            if let Ok(k) = root.open_subkey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts") {
                for (name, _) in k.enum_values().filter_map(|v| v.ok()) {
                    let base = name.split(" (").next().unwrap_or(&name);
                    for part in base.split(" & ") {
                        let fam = strip_style(part.trim());
                        if !fam.is_empty() && fam.len() < 64 {
                            set.insert(fam);
                        }
                    }
                }
            }
        }
        set.into_iter().collect()
    }
    #[cfg(target_os = "macos")]
    {
        use objc2_core_foundation::{CFArray, CFRetained, CFString};
        use std::collections::BTreeSet;
        // SAFETY: documented to return an array of CFStrings.
        let names = unsafe { CFRetained::cast_unchecked::<CFArray<CFString>>(objc2_core_text::CTFontManagerCopyAvailableFontFamilyNames()) };
        // Families starting with "." are private system fonts.
        let set: BTreeSet<String> = names.iter().map(|n| n.to_string()).filter(|n| !n.is_empty() && !n.starts_with('.') && n.len() < 64).collect();
        set.into_iter().collect()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        vec![]
    }
}

#[cfg(windows)]
fn strip_style(s: &str) -> String {
    const STYLES: [&str; 16] = ["Bold", "Italic", "Oblique", "Light", "Semibold", "SemiBold", "Black", "Medium", "Thin", "ExtraLight", "ExtraBold", "Regular", "Condensed", "Semilight", "Demibold", "Heavy"];
    let mut words: Vec<&str> = s.split_whitespace().collect();
    while let Some(last) = words.last() {
        if STYLES.contains(last) {
            words.pop();
        } else {
            break;
        }
    }
    words.join(" ")
}

// ---------------------------------------------------------------------------------------
// Controlled local image protocol: http://mdasset.localhost/<percent-encoded absolute path>

const IMAGE_EXT: [(&str, &str); 10] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("svg", "image/svg+xml"),
    ("bmp", "image/bmp"),
    ("ico", "image/x-icon"),
    ("avif", "image/avif"),
    ("apng", "image/apng"),
];

pub fn resolve_asset(raw_path: &str, roots: &[PathBuf]) -> Result<(PathBuf, &'static str), StatusCode> {
    let decoded = percent_encoding::percent_decode_str(raw_path.trim_start_matches('/')).decode_utf8().map_err(|_| StatusCode::BAD_REQUEST)?;
    let p = PathBuf::from(decoded.as_ref());
    if !p.is_absolute() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let canon = dunce::canonicalize(&p).map_err(|_| StatusCode::NOT_FOUND)?;
    let ext = canon.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mime = IMAGE_EXT.iter().find(|(e, _)| *e == ext).map(|(_, m)| *m).ok_or(StatusCode::FORBIDDEN)?;
    if !canon.is_file() {
        return Err(StatusCode::NOT_FOUND);
    }
    let lc = fsops::path_string(&canon).to_lowercase();
    let allowed = roots.iter().any(|r| {
        let rs = fsops::path_string(r).to_lowercase();
        let rs = rs.trim_end_matches('\\');
        lc.starts_with(&format!("{rs}\\")) || lc.starts_with(&format!("{rs}/"))
    });
    if !allowed {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok((canon, mime))
}

fn asset_response(app: &AppHandle, uri_path: &str) -> Response<Vec<u8>> {
    let roots = app.state::<AssetRoots>().0.lock().unwrap().clone();
    let result = resolve_asset(uri_path, &roots).and_then(|(p, mime)| std::fs::read(&p).map(|b| (b, mime)).map_err(|_| StatusCode::NOT_FOUND));
    match result {
        Ok((bytes, mime)) => Response::builder()
            .status(StatusCode::OK)
            .header("Content-Type", mime)
            .header("X-Content-Type-Options", "nosniff")
            .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
            .header("Cache-Control", "no-cache")
            .body(bytes)
            .unwrap(),
        Err(code) => Response::builder().status(code).body(Vec::new()).unwrap(),
    }
}

// ---------------------------------------------------------------------------------------
// Command line / single instance

fn collect_paths(args: &[String], cwd: &Path) -> Vec<String> {
    args.iter()
        .filter(|a| !a.starts_with('-') && !a.trim().is_empty())
        .map(|a| {
            let p = PathBuf::from(a.trim_matches('"'));
            let abs = if p.is_absolute() { p } else { cwd.join(p) };
            fsops::path_string(&fsops::canonical(&abs))
        })
        .collect()
}

fn deliver_paths(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let queue = app.state::<Mutex<OpenQueue>>();
    let mut q = queue.lock().unwrap();
    if q.ready {
        let _ = app.emit_to(MAIN, "open-paths", paths);
    } else {
        q.pending.extend(paths);
    }
}

fn ensure_on_screen(w: &tauri::WebviewWindow) {
    let (Ok(pos), Ok(size), Ok(monitors)) = (w.outer_position(), w.outer_size(), w.available_monitors()) else { return };
    let cx = pos.x + size.width as i32 / 2;
    let cy = pos.y + 16;
    let visible = monitors.iter().any(|m| {
        let mp = m.position();
        let ms = m.size();
        cx >= mp.x && cx < mp.x + ms.width as i32 && cy >= mp.y && cy < mp.y + ms.height as i32
    });
    if !visible {
        let _ = w.center();
    }
}

/// macOS: files opened from Finder ("Open", "Open With", drag onto the Dock icon)
/// arrive as Apple Events, not as command-line arguments.
#[cfg(target_os = "macos")]
fn deliver_opened_urls(app: &AppHandle, urls: &[tauri::Url]) {
    let paths: Vec<String> = urls.iter().filter_map(|u| u.to_file_path().ok()).map(|p| fsops::path_string(&fsops::canonical(&p))).collect();
    let ready = app.state::<Mutex<OpenQueue>>().lock().unwrap().ready;
    if ready {
        if let Some(w) = app.get_webview_window(MAIN) {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
    deliver_paths(app, paths);
}

/// macOS application menu. The app keeps its own in-window menu bar; the system menu
/// provides the standard items (Hide, Quit, Edit for text fields, Window).
/// "Quit" goes through the window close request, so unsaved changes are confirmed.
#[cfg(target_os = "macos")]
fn mac_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    let quit = MenuItem::with_id(app, "mde-quit", "Zakończ Markdown editor", true, Some("CmdOrCtrl+Q"))?;
    let app_menu = Submenu::with_items(
        app,
        "Markdown editor",
        true,
        &[
            &P::services(app, Some("Usługi"))?,
            &P::separator(app)?,
            &P::hide(app, Some("Ukryj Markdown editor"))?,
            &P::hide_others(app, Some("Ukryj pozostałe"))?,
            &P::show_all(app, Some("Pokaż wszystkie"))?,
            &P::separator(app)?,
            &quit,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edycja",
        true,
        &[
            &P::undo(app, Some("Cofnij"))?,
            &P::redo(app, Some("Ponów"))?,
            &P::separator(app)?,
            &P::cut(app, Some("Wytnij"))?,
            &P::copy(app, Some("Kopiuj"))?,
            &P::paste(app, Some("Wklej"))?,
            &P::select_all(app, Some("Zaznacz wszystko"))?,
        ],
    )?;
    let window = Submenu::with_items(app, "Okno", true, &[&P::minimize(app, Some("Minimalizuj"))?, &P::maximize(app, Some("Powiększ"))?, &P::fullscreen(app, Some("Pełny ekran"))?])?;
    Menu::with_items(app, &[&app_menu, &edit, &window])
}

fn is_allowed_navigation(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" => true,
        "http" | "https" => {
            let host = url.host_str().unwrap_or("");
            host == "tauri.localhost" || (cfg!(debug_assertions) && (host == "localhost" || host == "127.0.0.1"))
        }
        _ => false,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Single instance must be the first plugin (a second process exits before anything else starts).
    let builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        let paths = collect_paths(&argv.iter().skip(1).cloned().collect::<Vec<_>>(), Path::new(&cwd));
        if let Some(w) = app.get_webview_window(MAIN) {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        deliver_paths(app, paths);
    }));
    // Embedded W3C WebDriver server (E2E test build only; port from TAURI_WEBDRIVER_PORT).
    #[cfg(feature = "e2e")]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    #[cfg(target_os = "macos")]
    let builder = builder.menu(mac_menu).on_menu_event(|app, ev| {
        if ev.id() == "mde-quit" {
            if let Some(w) = app.get_webview_window(MAIN) {
                let _ = w.close();
            }
        }
    });
    builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(tauri_plugin_window_state::StateFlags::all() & !tauri_plugin_window_state::StateFlags::VISIBLE)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(Mutex::new(OpenQueue::default()))
        .manage(AssetRoots::default())
        .register_asynchronous_uri_scheme_protocol("mdasset", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let path = request.uri().path().to_string();
            tauri::async_runtime::spawn_blocking(move || responder.respond(asset_response(&app, &path)));
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = data_dir(&handle);
            let _ = std::fs::create_dir_all(dir.join("recovery"));
            app.manage(DataDir(dir));
            app.manage(watcher::WatchState::new(handle.clone()));

            let cwd = std::env::current_dir().unwrap_or_default();
            let args: Vec<String> = std::env::args().skip(1).collect();
            deliver_paths(&handle, collect_paths(&args, &cwd));

            let win = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
                .title("Markdown editor by Paweł Kowalczuk")
                .inner_size(1400.0, 900.0)
                .min_inner_size(640.0, 420.0)
                .visible(false)
                .theme(Some(tauri::Theme::Dark))
                .background_color(tauri::window::Color(21, 21, 22, 255))
                .on_navigation(|url| is_allowed_navigation(url))
                .build()?;
            // Fallback: show the window even if the UI fails to signal readiness.
            let w2 = win.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(4));
                if !w2.is_visible().unwrap_or(true) {
                    ensure_on_screen(&w2);
                    let _ = w2.show();
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_file,
            file_status,
            save_file,
            canonical_path,
            path_kind,
            list_dir,
            search_files,
            create_file,
            create_dir,
            rename_path,
            delete_to_trash,
            delete_permanently,
            watch_set,
            store_load,
            store_save,
            store_quarantine,
            recovery_write,
            recovery_list,
            recovery_delete,
            app_info,
            set_asset_roots,
            frontend_ready,
            show_main_window,
            list_system_fonts
        ])
        .build(tauri::generate_context!())
        .expect("error while building application")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &_event {
                deliver_opened_urls(_app, urls);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asset_resolution_is_confined_to_roots() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("docs");
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("obraz ą.png"), b"png").unwrap();
        std::fs::write(d.path().join("secret.png"), b"png").unwrap();
        std::fs::write(root.join("notes.txt"), b"txt").unwrap();
        let roots = vec![fsops::canonical(&root)];
        let enc = |p: &Path| percent_encoding::utf8_percent_encode(&fsops::path_string(p), percent_encoding::NON_ALPHANUMERIC).to_string();
        assert!(resolve_asset(&enc(&root.join("obraz ą.png")), &roots).is_ok());
        // Traversal out of the root is rejected after canonicalization.
        assert_eq!(resolve_asset(&enc(&root.join("..").join("secret.png")), &roots).unwrap_err(), StatusCode::FORBIDDEN);
        // Non-image files are rejected.
        assert_eq!(resolve_asset(&enc(&root.join("notes.txt")), &roots).unwrap_err(), StatusCode::FORBIDDEN);
        // Relative paths are rejected.
        assert_eq!(resolve_asset("obraz.png", &roots).unwrap_err(), StatusCode::BAD_REQUEST);
        // Prefix trick: "docs-evil" must not match root "docs".
        let evil = d.path().join("docs-evil");
        std::fs::create_dir(&evil).unwrap();
        std::fs::write(evil.join("x.png"), b"png").unwrap();
        assert_eq!(resolve_asset(&enc(&evil.join("x.png")), &roots).unwrap_err(), StatusCode::FORBIDDEN);
    }

    #[cfg(windows)]
    #[test]
    fn asset_resolution_blocks_junction_escape() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("docs");
        let outside = d.path().join("outside");
        std::fs::create_dir(&root).unwrap();
        std::fs::create_dir(&outside).unwrap();
        std::fs::write(outside.join("x.png"), b"png").unwrap();
        let ok = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).arg(root.join("link")).arg(&outside).output().unwrap();
        assert!(ok.status.success());
        let roots = vec![fsops::canonical(&root)];
        let enc = percent_encoding::utf8_percent_encode(&fsops::path_string(&root.join("link").join("x.png")), percent_encoding::NON_ALPHANUMERIC).to_string();
        assert_eq!(resolve_asset(&enc, &roots).unwrap_err(), StatusCode::FORBIDDEN);
        std::fs::remove_dir(root.join("link")).unwrap();
    }

    #[test]
    fn navigation_policy() {
        assert!(is_allowed_navigation(&"http://tauri.localhost/index.html".parse().unwrap()));
        assert!(!is_allowed_navigation(&"https://example.com/".parse().unwrap()));
        assert!(!is_allowed_navigation(&"file:///C:/Windows/".parse().unwrap()));
        assert!(!is_allowed_navigation(&"javascript:alert(1)".parse().unwrap()));
    }

    #[test]
    fn command_line_paths_resolved() {
        let d = tempfile::tempdir().unwrap();
        std::fs::write(d.path().join("Plik z spacją ł.md"), "x").unwrap();
        let r = collect_paths(&["Plik z spacją ł.md".into(), "--flag".into()], d.path());
        assert_eq!(r.len(), 1);
        assert!(r[0].ends_with("Plik z spacją ł.md"));
        assert!(Path::new(&r[0]).is_absolute());
    }
}
