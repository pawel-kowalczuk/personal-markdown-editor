//! Document file I/O: encoding detection, content signatures and the safe save procedure.
//!
//! Safe save (Windows):
//!  1. encode editor content (BOM / line endings preserved),
//!  2. read the current file and compare its signature with the version the UI knows
//!     (conflict → abort without touching the file),
//!  3. write a temporary file in the same directory and flush it to disk,
//!  4. re-check the signature right before replacing (minimal race window),
//!  5. `ReplaceFileW` (with a backup name, so the original is never lost if the
//!     rename step fails) or `MoveFileExW` for new files (never overwrites a file that
//!     appeared in the meantime),
//!  6. remove the backup; on any failure the temporary file is removed and the original
//!     stays untouched.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Encoding {
    Utf8,
    Utf8Bom,
    Utf16le,
    Utf16be,
    Windows1250,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineEnding {
    Lf,
    Crlf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadResult {
    pub path: String,
    pub content: String,
    pub encoding: Encoding,
    pub line_ending: LineEnding,
    pub mixed_line_endings: bool,
    pub hash: String,
    pub readonly: bool,
    pub size: u64,
    pub mtime: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStatus {
    pub exists: bool,
    pub hash: Option<String>,
    pub readonly: bool,
    pub size: u64,
    pub mtime: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveOk {
    pub path: String,
    pub hash: String,
    pub mtime: u64,
    pub written: bool,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FsError {
    /// conflict | exists | missing | readonly | locked | notfound | encoding | binary | isdir | io
    pub kind: String,
    pub message: String,
    pub disk_hash: Option<String>,
}

impl FsError {
    pub fn new(kind: &str, message: impl Into<String>) -> Self {
        FsError { kind: kind.into(), message: message.into(), disk_hash: None }
    }
    pub fn io(e: &std::io::Error, ctx: &str) -> Self {
        use std::io::ErrorKind as K;
        let kind = match e.kind() {
            K::NotFound => "notfound",
            K::PermissionDenied => "locked",
            _ => match e.raw_os_error() {
                Some(32) | Some(33) => "locked", // sharing / lock violation
                Some(5) => "locked",
                _ => "io",
            },
        };
        FsError::new(kind, format!("{ctx}: {e}"))
    }
}

pub fn hash_bytes(b: &[u8]) -> String {
    format!("{:016x}", xxhash_rust::xxh3::xxh3_64(b))
}

fn mtime_of(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn path_string(p: &Path) -> String {
    dunce::simplified(p).to_string_lossy().into_owned()
}

/// Canonical form of a path (resolves `..`, 8.3 names, letter case of existing parts, links).
pub fn canonical(p: &Path) -> PathBuf {
    dunce::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}

/// Decodes raw file bytes. Never loses characters: unknown 8-bit text is decoded as
/// Windows-1250 (a total, reversible mapping) and flagged so the UI asks before converting.
pub fn decode(bytes: &[u8]) -> Result<(String, Encoding), FsError> {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return std::str::from_utf8(&bytes[3..])
            .map(|s| (s.to_string(), Encoding::Utf8Bom))
            .map_err(|_| FsError::new("encoding", "Plik ma znacznik BOM UTF-8, ale zawiera niepoprawne sekwencje UTF-8."));
    }
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        let le = bytes[0] == 0xFF;
        let body = &bytes[2..];
        if body.len() % 2 != 0 {
            return Err(FsError::new("encoding", "Niepoprawny plik UTF-16 (nieparzysta liczba bajtów)."));
        }
        let units: Vec<u16> = body
            .chunks_exact(2)
            .map(|c| if le { u16::from_le_bytes([c[0], c[1]]) } else { u16::from_be_bytes([c[0], c[1]]) })
            .collect();
        return String::from_utf16(&units)
            .map(|s| (s, if le { Encoding::Utf16le } else { Encoding::Utf16be }))
            .map_err(|_| FsError::new("encoding", "Niepoprawne dane UTF-16."));
    }
    if bytes.contains(&0) {
        return Err(FsError::new("binary", "Plik wygląda na plik binarny i nie może zostać otwarty jako tekst."));
    }
    match std::str::from_utf8(bytes) {
        Ok(s) => Ok((s.to_string(), Encoding::Utf8)),
        Err(_) => {
            let (s, _, _) = encoding_rs::WINDOWS_1250.decode(bytes);
            Ok((s.into_owned(), Encoding::Windows1250))
        }
    }
}

pub fn detect_line_ending(s: &str) -> (LineEnding, bool) {
    let b = s.as_bytes();
    let (mut crlf, mut lf, mut cr) = (0usize, 0usize, 0usize);
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'\r' => {
                if i + 1 < b.len() && b[i + 1] == b'\n' {
                    crlf += 1;
                    i += 1;
                } else {
                    cr += 1;
                }
            }
            b'\n' => lf += 1,
            _ => {}
        }
        i += 1;
    }
    let mixed = [crlf, lf, cr].iter().filter(|&&n| n > 0).count() > 1;
    (if crlf > 0 && crlf >= lf { LineEnding::Crlf } else { LineEnding::Lf }, mixed)
}

/// Encodes editor content (always `\n` line breaks) for writing. Only UTF-8 variants are
/// written; other encodings must be converted explicitly by the user first.
pub fn encode(content: &str, enc: Encoding, le: LineEnding) -> Result<Vec<u8>, FsError> {
    let normalized: String = if content.contains('\r') {
        content.replace("\r\n", "\n").replace('\r', "\n")
    } else {
        content.to_string()
    };
    let text = match le {
        LineEnding::Lf => normalized,
        LineEnding::Crlf => normalized.replace('\n', "\r\n"),
    };
    match enc {
        Encoding::Utf8 => Ok(text.into_bytes()),
        Encoding::Utf8Bom => {
            let mut v = Vec::with_capacity(text.len() + 3);
            v.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            v.extend_from_slice(text.as_bytes());
            Ok(v)
        }
        _ => Err(FsError::new("encoding", "Zapis w tym kodowaniu wymaga konwersji do UTF-8.")),
    }
}

pub fn read_file(path: &Path) -> Result<ReadResult, FsError> {
    let meta = fs::metadata(path).map_err(|e| FsError::io(&e, "Nie można odczytać pliku"))?;
    if meta.is_dir() {
        return Err(FsError::new("isdir", "Wskazana ścieżka jest folderem."));
    }
    let bytes = fs::read(path).map_err(|e| FsError::io(&e, "Nie można odczytać pliku"))?;
    let (content, encoding) = decode(&bytes)?;
    let (line_ending, mixed) = detect_line_ending(&content);
    Ok(ReadResult {
        path: path_string(&canonical(path)),
        content,
        encoding,
        line_ending,
        mixed_line_endings: mixed,
        hash: hash_bytes(&bytes),
        readonly: meta.permissions().readonly(),
        size: meta.len(),
        mtime: mtime_of(&meta),
    })
}

pub fn file_status(path: &Path, with_hash: bool) -> FileStatus {
    match fs::metadata(path) {
        Ok(meta) if meta.is_file() => {
            let hash = if with_hash { fs::read(path).ok().map(|b| hash_bytes(&b)) } else { None };
            FileStatus { exists: true, hash, readonly: meta.permissions().readonly(), size: meta.len(), mtime: mtime_of(&meta) }
        }
        _ => FileStatus { exists: false, hash: None, readonly: false, size: 0, mtime: 0 },
    }
}

/// What the caller expects to find on disk before the write.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", content = "hash", rename_all = "lowercase")]
pub enum Expect {
    /// Any state is acceptable (user confirmed overwrite in the Save As dialog).
    Any,
    /// The file must not exist (e.g. re-creating a deleted document).
    Missing,
    /// The file must exist with exactly this content signature.
    Hash(String),
}

static COUNTER: AtomicU64 = AtomicU64::new(0);

fn temp_name(target: &Path, suffix: &str) -> PathBuf {
    let name = target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let dir = target.parent().unwrap_or(Path::new("."));
    dir.join(format!(".{name}.{}-{n}.{suffix}", std::process::id()))
}

fn read_disk(path: &Path) -> Result<Option<Vec<u8>>, FsError> {
    match fs::read(path) {
        Ok(b) => Ok(Some(b)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(FsError::io(&e, "Nie można odczytać aktualnej wersji pliku")),
    }
}

fn check_expectation(disk: &Option<Vec<u8>>, expect: &Expect) -> Result<(), FsError> {
    match (expect, disk) {
        (Expect::Any, _) => Ok(()),
        (Expect::Missing, None) => Ok(()),
        (Expect::Missing, Some(b)) => Err(FsError {
            kind: "exists".into(),
            message: "W tej lokalizacji istnieje już plik.".into(),
            disk_hash: Some(hash_bytes(b)),
        }),
        (Expect::Hash(_), None) => Err(FsError::new("missing", "Plik został usunięty lub przeniesiony poza aplikacją.")),
        (Expect::Hash(h), Some(b)) => {
            let cur = hash_bytes(b);
            if &cur == h {
                Ok(())
            } else {
                Err(FsError {
                    kind: "conflict".into(),
                    message: "Plik na dysku został zmieniony przez inny program.".into(),
                    disk_hash: Some(cur),
                })
            }
        }
    }
}

pub fn save_file(path: &Path, content: &str, enc: Encoding, le: LineEnding, expect: &Expect) -> Result<SaveOk, FsError> {
    let bytes = encode(content, enc, le)?;
    let new_hash = hash_bytes(&bytes);

    // Write through symbolic links to the real file.
    let target: PathBuf = match fs::symlink_metadata(path) {
        Ok(m) if m.file_type().is_symlink() => canonical(path),
        _ => path.to_path_buf(),
    };
    if target.is_dir() {
        return Err(FsError::new("isdir", "Wskazana ścieżka jest folderem."));
    }
    let parent = target.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    if !parent.is_dir() {
        return Err(FsError::new("notfound", format!("Folder docelowy nie istnieje lub jest niedostępny: {}", path_string(parent))));
    }

    let disk = read_disk(&target)?;
    check_expectation(&disk, expect)?;

    if let Some(cur) = &disk {
        if *cur == bytes {
            // Nothing to do: do not touch the file at all.
            let meta = fs::metadata(&target).map_err(|e| FsError::io(&e, "Błąd odczytu atrybutów"))?;
            return Ok(SaveOk { path: path_string(&target), hash: new_hash, mtime: mtime_of(&meta), written: false });
        }
        let meta = fs::metadata(&target).map_err(|e| FsError::io(&e, "Błąd odczytu atrybutów"))?;
        if meta.permissions().readonly() {
            return Err(FsError::new("readonly", "Plik jest oznaczony jako tylko do odczytu."));
        }
        // macOS: Finder's "Locked" (uchg) and append-only flags block replacing the file.
        #[cfg(target_os = "macos")]
        {
            use std::os::macos::fs::MetadataExt;
            const LOCK_FLAGS: u32 = 0x2 | 0x4 | 0x20000 | 0x40000; // UF_IMMUTABLE | UF_APPEND | SF_IMMUTABLE | SF_APPEND
            if meta.st_flags() & LOCK_FLAGS != 0 {
                return Err(FsError::new("locked", "Plik jest zablokowany (opcja „Zablokowany” w Finderze lub flaga systemowa). Oryginalny plik pozostał bez zmian."));
            }
        }
    }

    let tmp = temp_name(&target, "mde-tmp");
    {
        let mut f = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| FsError::io(&e, "Nie można utworzyć pliku tymczasowego w folderze docelowym"))?;
        let res = f.write_all(&bytes).and_then(|_| f.sync_all());
        if let Err(e) = res {
            drop(f);
            let _ = fs::remove_file(&tmp);
            return Err(FsError::io(&e, "Błąd zapisu pliku tymczasowego"));
        }
    }

    // Re-verify immediately before replacing.
    let recheck = read_disk(&target).and_then(|d| {
        let same = match (&disk, &d) {
            (None, None) => true,
            (Some(a), Some(b)) => a == b,
            _ => false,
        };
        if same {
            Ok(())
        } else {
            Err(FsError {
                kind: "conflict".into(),
                message: "Plik na dysku został zmieniony podczas zapisu.".into(),
                disk_hash: d.as_ref().map(|b| hash_bytes(b)),
            })
        }
    });
    if let Err(e) = recheck {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }

    let replaced = if disk.is_some() { replace_existing(&target, &tmp) } else { move_new(&target, &tmp) };
    if let Err(e) = replaced {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    let meta = fs::metadata(&target).map_err(|e| FsError::io(&e, "Błąd odczytu atrybutów"))?;
    Ok(SaveOk { path: path_string(&target), hash: new_hash, mtime: mtime_of(&meta), written: true })
}

#[cfg(windows)]
fn wide(p: &Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    p.as_os_str().encode_wide().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
fn replace_existing(target: &Path, tmp: &Path) -> Result<(), FsError> {
    use windows_sys::Win32::Foundation::GetLastError;
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, ReplaceFileW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH};
    const ERROR_UNABLE_TO_MOVE_REPLACEMENT: u32 = 1176;
    const ERROR_UNABLE_TO_MOVE_REPLACEMENT_2: u32 = 1177;
    const RETRYABLE: [u32; 5] = [5, 32, 33, 1175, 1176];

    let backup = temp_name(target, "mde-bak");
    let (wt, wr, wb) = (wide(target), wide(tmp), wide(&backup));
    let mut last = 0u32;
    for attempt in 0..6 {
        let ok = unsafe { ReplaceFileW(wt.as_ptr(), wr.as_ptr(), wb.as_ptr(), 0, std::ptr::null(), std::ptr::null()) };
        if ok != 0 {
            let _ = fs::remove_file(&backup);
            return Ok(());
        }
        last = unsafe { GetLastError() };
        if last == ERROR_UNABLE_TO_MOVE_REPLACEMENT_2 {
            // The original now has the backup name: put it back before reporting the error.
            unsafe { MoveFileExW(wb.as_ptr(), wt.as_ptr(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) };
            break;
        }
        if !RETRYABLE.contains(&last) || attempt == 5 {
            break;
        }
        let _ = ERROR_UNABLE_TO_MOVE_REPLACEMENT;
        std::thread::sleep(std::time::Duration::from_millis(80 * (attempt + 1) as u64));
    }
    if backup.exists() && target.exists() {
        let _ = fs::remove_file(&backup);
    }
    let kind = if [5u32, 32, 33, 1175].contains(&last) { "locked" } else { "io" };
    Err(FsError::new(
        kind,
        format!(
            "Nie można zastąpić pliku (kod systemowy {last}). Plik może być zablokowany przez inny program. Oryginalny plik pozostał bez zmian."
        ),
    ))
}

#[cfg(windows)]
fn move_new(target: &Path, tmp: &Path) -> Result<(), FsError> {
    use windows_sys::Win32::Foundation::GetLastError;
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};
    let ok = unsafe { MoveFileExW(wide(tmp).as_ptr(), wide(target).as_ptr(), MOVEFILE_WRITE_THROUGH) };
    if ok != 0 {
        return Ok(());
    }
    let code = unsafe { GetLastError() };
    if code == 80 || code == 183 {
        return Err(FsError::new("exists", "W międzyczasie w tej lokalizacji pojawił się plik. Zapis przerwano."));
    }
    Err(FsError::new("io", format!("Nie można utworzyć pliku (kod systemowy {code}).")))
}

/// macOS/Unix: the temporary file takes over the original's permissions (and on macOS
/// its ACL and extended attributes such as Finder tags), then `rename(2)` replaces the
/// original atomically – other programs see either the old or the new content, never a
/// partial file, and the original stays untouched if anything fails before the rename.
#[cfg(not(windows))]
fn replace_existing(target: &Path, tmp: &Path) -> Result<(), FsError> {
    copy_metadata(target, tmp);
    fs::rename(tmp, target).map_err(|e| FsError::io(&e, "Nie można zastąpić pliku. Oryginalny plik pozostał bez zmian"))?;
    sync_parent(target);
    Ok(())
}

/// Creates a new file without ever overwriting one that appeared in the meantime:
/// `link(2)` fails atomically when the target exists. Volumes without hard links
/// (e.g. exFAT, some network shares) fall back to check + rename.
#[cfg(not(windows))]
fn move_new(target: &Path, tmp: &Path) -> Result<(), FsError> {
    let exists = || FsError::new("exists", "W międzyczasie w tej lokalizacji pojawił się plik. Zapis przerwano.");
    match fs::hard_link(tmp, target) {
        Ok(()) => {
            let _ = fs::remove_file(tmp);
        }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => return Err(exists()),
        Err(_) => {
            if target.exists() {
                return Err(exists());
            }
            fs::rename(tmp, target).map_err(|e| FsError::io(&e, "Nie można utworzyć pliku"))?;
        }
    }
    sync_parent(target);
    Ok(())
}

#[cfg(target_os = "macos")]
fn copy_metadata(from: &Path, to: &Path) {
    use std::os::unix::ffi::OsStrExt;
    let (Ok(a), Ok(b)) = (std::ffi::CString::new(from.as_os_str().as_bytes()), std::ffi::CString::new(to.as_os_str().as_bytes())) else { return };
    // Mode, ACL and extended attributes; the data stays the new content.
    let ok = unsafe { libc::copyfile(a.as_ptr(), b.as_ptr(), std::ptr::null_mut(), libc::COPYFILE_METADATA) };
    if ok != 0 {
        if let Ok(m) = fs::metadata(from) {
            let _ = fs::set_permissions(to, m.permissions());
        }
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn copy_metadata(from: &Path, to: &Path) {
    if let Ok(m) = fs::metadata(from) {
        let _ = fs::set_permissions(to, m.permissions());
    }
}

/// Persists the directory entry change (rename/link) on Unix file systems.
#[cfg(not(windows))]
fn sync_parent(p: &Path) {
    if let Some(d) = p.parent() {
        if let Ok(f) = fs::File::open(d) {
            let _ = f.sync_all();
        }
    }
}

/// Writes an application data file atomically (temp + replace). Used for settings,
/// session and recovery copies.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), FsError> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| FsError::io(&e, "Nie można utworzyć folderu danych"))?;
    }
    let tmp = temp_name(path, "tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| FsError::io(&e, "Błąd zapisu"))?;
        f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| FsError::io(&e, "Błąd zapisu"))?;
    }
    if path.exists() {
        replace_existing(path, &tmp).or_else(|_| fs::rename(&tmp, path).map_err(|e| FsError::io(&e, "Błąd zapisu")))
    } else {
        move_new(path, &tmp).or_else(|_| fs::rename(&tmp, path).map_err(|e| FsError::io(&e, "Błąd zapisu")))
    }
    .map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir() -> tempfile::TempDir {
        tempfile::Builder::new().prefix("mde-test-żółć ").tempdir().unwrap()
    }

    #[test]
    fn decode_variants() {
        assert_eq!(decode("zażółć".as_bytes()).unwrap().1, Encoding::Utf8);
        let mut bom = vec![0xEF, 0xBB, 0xBF];
        bom.extend_from_slice("ąę".as_bytes());
        assert_eq!(decode(&bom).unwrap(), ("ąę".to_string(), Encoding::Utf8Bom));
        let u16le: Vec<u8> = [0xFF, 0xFE].into_iter().chain("Łódź".encode_utf16().flat_map(|u| u.to_le_bytes())).collect();
        assert_eq!(decode(&u16le).unwrap(), ("Łódź".to_string(), Encoding::Utf16le));
        // "żółw" in Windows-1250
        let cp = [0xBF, 0xF3, 0xB3, 0x77];
        assert_eq!(decode(&cp).unwrap(), ("żółw".to_string(), Encoding::Windows1250));
        assert_eq!(decode(&[b'a', 0, b'b']).unwrap_err().kind, "binary");
    }

    #[test]
    fn line_endings() {
        assert_eq!(detect_line_ending("a\r\nb\r\n"), (LineEnding::Crlf, false));
        assert_eq!(detect_line_ending("a\nb\n"), (LineEnding::Lf, false));
        assert_eq!(detect_line_ending("a\r\nb\n").1, true);
        assert_eq!(encode("a\nb", Encoding::Utf8, LineEnding::Crlf).unwrap(), b"a\r\nb");
        assert_eq!(encode("a\nb", Encoding::Utf8Bom, LineEnding::Lf).unwrap(), b"\xEF\xBB\xBFa\nb");
        assert!(encode("a", Encoding::Windows1250, LineEnding::Lf).is_err());
    }

    #[test]
    fn roundtrip_preserves_bom_and_crlf() {
        let d = dir();
        let p = d.path().join("dokument ąę 😀.md");
        let original = b"\xEF\xBB\xBF# Tytu\xC5\x82\r\n\r\nTre\xC5\x9B\xC4\x87\r\n".to_vec();
        fs::write(&p, &original).unwrap();
        let r = read_file(&p).unwrap();
        assert_eq!(r.encoding, Encoding::Utf8Bom);
        assert_eq!(r.line_ending, LineEnding::Crlf);
        // Opening must not modify the file.
        assert_eq!(fs::read(&p).unwrap(), original);
        // Saving the (normalized) editor content reproduces identical bytes and skips the write.
        let editor = r.content.replace("\r\n", "\n");
        let s = save_file(&p, &editor, r.encoding, r.line_ending, &Expect::Hash(r.hash.clone())).unwrap();
        assert!(!s.written);
        assert_eq!(fs::read(&p).unwrap(), original);
        let s = save_file(&p, &(editor + "x\n"), r.encoding, r.line_ending, &Expect::Hash(r.hash)).unwrap();
        assert!(s.written);
        assert_eq!(fs::read(&p).unwrap(), [original.as_slice(), b"x\r\n"].concat());
    }

    #[test]
    fn conflict_detected_and_file_untouched() {
        let d = dir();
        let p = d.path().join("a.md");
        fs::write(&p, "one").unwrap();
        let h = hash_bytes(b"one");
        fs::write(&p, "external").unwrap();
        let e = save_file(&p, "mine", Encoding::Utf8, LineEnding::Lf, &Expect::Hash(h)).unwrap_err();
        assert_eq!(e.kind, "conflict");
        assert_eq!(e.disk_hash, Some(hash_bytes(b"external")));
        assert_eq!(fs::read_to_string(&p).unwrap(), "external");
        // Overwrite only with the signature the user actually saw.
        save_file(&p, "mine", Encoding::Utf8, LineEnding::Lf, &Expect::Hash(hash_bytes(b"external"))).unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "mine");
        // No temp/backup files left behind.
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 1);
    }

    #[test]
    fn missing_and_exists_expectations() {
        let d = dir();
        let p = d.path().join("new.md");
        let e = save_file(&p, "x", Encoding::Utf8, LineEnding::Lf, &Expect::Hash("0".into())).unwrap_err();
        assert_eq!(e.kind, "missing");
        save_file(&p, "x", Encoding::Utf8, LineEnding::Lf, &Expect::Missing).unwrap();
        let e = save_file(&p, "y", Encoding::Utf8, LineEnding::Lf, &Expect::Missing).unwrap_err();
        assert_eq!(e.kind, "exists");
        assert_eq!(fs::read_to_string(&p).unwrap(), "x");
    }

    #[test]
    fn readonly_file_is_not_written() {
        let d = dir();
        let p = d.path().join("ro.md");
        fs::write(&p, "ro").unwrap();
        let mut perm = fs::metadata(&p).unwrap().permissions();
        perm.set_readonly(true);
        fs::set_permissions(&p, perm.clone()).unwrap();
        let e = save_file(&p, "new", Encoding::Utf8, LineEnding::Lf, &Expect::Any).unwrap_err();
        assert_eq!(e.kind, "readonly");
        assert_eq!(fs::read_to_string(&p).unwrap(), "ro");
        #[allow(clippy::permissions_set_readonly_false)]
        perm.set_readonly(false);
        fs::set_permissions(&p, perm).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn locked_file_is_reported_and_preserved() {
        use std::os::windows::fs::OpenOptionsExt;
        let d = dir();
        let p = d.path().join("locked.md");
        fs::write(&p, "orig").unwrap();
        // Open with share mode READ only (no write/delete sharing), like an exclusive editor lock.
        let lock = fs::OpenOptions::new().read(true).share_mode(1).open(&p).unwrap();
        let e = save_file(&p, "new", Encoding::Utf8, LineEnding::Lf, &Expect::Any).unwrap_err();
        assert!(e.kind == "locked" || e.kind == "io", "{e:?}");
        drop(lock);
        assert_eq!(fs::read_to_string(&p).unwrap(), "orig");
        let leftovers: Vec<_> = fs::read_dir(d.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(leftovers.len(), 1, "{leftovers:?}");
    }

    #[test]
    fn missing_directory_reports_error() {
        let d = dir();
        let p = d.path().join("nope").join("a.md");
        let e = save_file(&p, "x", Encoding::Utf8, LineEnding::Lf, &Expect::Any).unwrap_err();
        assert_eq!(e.kind, "notfound");
    }

    #[cfg(unix)]
    #[test]
    fn unix_save_keeps_permissions_and_replaces_atomically() {
        use std::os::unix::fs::PermissionsExt;
        let d = dir();
        let p = d.path().join("Notatka ł.md");
        fs::write(&p, "stara treść").unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(0o640)).unwrap();
        let s = save_file(&p, "nowa treść", Encoding::Utf8, LineEnding::Lf, &Expect::Hash(hash_bytes("stara treść".as_bytes()))).unwrap();
        assert!(s.written);
        assert_eq!(fs::read_to_string(&p).unwrap(), "nowa treść");
        assert_eq!(fs::metadata(&p).unwrap().permissions().mode() & 0o777, 0o640);
        // No temporary files are left behind.
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn unix_new_file_never_overwrites_existing() {
        let d = dir();
        let t = d.path().join("b.md");
        let tmp = d.path().join(".b.md.tmp");
        fs::write(&tmp, "nowy").unwrap();
        fs::write(&t, "istniejący").unwrap();
        assert_eq!(move_new(&t, &tmp).unwrap_err().kind, "exists");
        assert_eq!(fs::read_to_string(&t).unwrap(), "istniejący");
        let e = save_file(&t, "x", Encoding::Utf8, LineEnding::Lf, &Expect::Missing).unwrap_err();
        assert_ne!(e.kind, "ok");
        assert_eq!(fs::read_to_string(&t).unwrap(), "istniejący");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_save_keeps_extended_attributes() {
        let d = dir();
        let p = d.path().join("tag.md");
        fs::write(&p, "a").unwrap();
        let ok = std::process::Command::new("xattr").args(["-w", "pl.mde.test", "zachowaj"]).arg(&p).status().unwrap();
        assert!(ok.success());
        save_file(&p, "b", Encoding::Utf8, LineEnding::Lf, &Expect::Any).unwrap();
        let out = std::process::Command::new("xattr").args(["-p", "pl.mde.test"]).arg(&p).output().unwrap();
        assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), "zachowaj");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_finder_locked_file_is_not_replaced_and_leaves_no_temp_file() {
        let d = dir();
        let p = d.path().join("zablokowany.md");
        fs::write(&p, "oryginał").unwrap();
        assert!(std::process::Command::new("chflags").arg("uchg").arg(&p).status().unwrap().success());
        let e = save_file(&p, "nowa", Encoding::Utf8, LineEnding::Lf, &Expect::Any).unwrap_err();
        let _ = std::process::Command::new("chflags").arg("nouchg").arg(&p).status();
        assert_eq!(e.kind, "locked");
        assert_eq!(fs::read_to_string(&p).unwrap(), "oryginał");
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 1, "pliki tymczasowe");
    }

    #[test]
    fn canonical_matches_case_insensitive() {
        let d = dir();
        let p = d.path().join("Plik.md");
        fs::write(&p, "x").unwrap();
        let a = canonical(&d.path().join("PLIK.MD"));
        let b = canonical(&p);
        assert_eq!(path_string(&a).to_lowercase(), path_string(&b).to_lowercase());
    }
}
