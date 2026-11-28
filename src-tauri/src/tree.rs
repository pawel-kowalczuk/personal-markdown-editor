//! Directory tree operations: lazy listing, name search, create / rename / delete.
//! Symbolic links and junctions are listed but never followed by the recursive search,
//! which prevents cycles.

use crate::fsops::{path_string, FsError};
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_link: bool,
}

fn natural_key(s: &str) -> Vec<(u8, u64, String)> {
    // Splits into digit / non-digit runs so "file2" < "file10".
    let mut out = Vec::new();
    let mut buf = String::new();
    let mut digits = false;
    for ch in s.chars() {
        let d = ch.is_ascii_digit();
        if !buf.is_empty() && d != digits {
            out.push(run(&buf, digits));
            buf.clear();
        }
        digits = d;
        buf.push(ch);
    }
    if !buf.is_empty() {
        out.push(run(&buf, digits));
    }
    out
}

fn run(s: &str, digits: bool) -> (u8, u64, String) {
    if digits {
        (0, s.parse::<u64>().unwrap_or(u64::MAX), String::new())
    } else {
        (1, 0, s.to_lowercase())
    }
}

pub fn list_dir(path: &Path) -> Result<Vec<Entry>, FsError> {
    let rd = fs::read_dir(path).map_err(|e| FsError::io(&e, "Nie można odczytać folderu"))?;
    let mut out: Vec<Entry> = rd
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let ft = e.file_type().ok()?;
            let is_link = ft.is_symlink();
            let is_dir = if is_link { e.path().is_dir() } else { ft.is_dir() };
            Some(Entry { name: e.file_name().to_string_lossy().into_owned(), path: path_string(&e.path()), is_dir, is_link })
        })
        .collect();
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| natural_key(&a.name).cmp(&natural_key(&b.name))));
    Ok(out)
}

static SEARCH_GEN: AtomicU64 = AtomicU64::new(0);

pub fn next_search_generation() -> u64 {
    SEARCH_GEN.fetch_add(1, Ordering::SeqCst) + 1
}

const SKIP_DIRS: [&str; 4] = [".git", "node_modules", ".svn", ".hg"];

/// Case-insensitive search by file/folder name. Does not follow links; depth and result
/// counts are bounded; an older search is abandoned when a newer one starts.
pub fn search(root: &Path, query: &str, limit: usize, generation: u64) -> Vec<Entry> {
    let q = query.to_lowercase();
    let mut out = Vec::new();
    if q.trim().is_empty() {
        return out;
    }
    let walker = walkdir::WalkDir::new(root).follow_links(false).max_depth(40).into_iter().filter_entry(|e| {
        !(e.depth() > 0 && e.file_type().is_dir() && SKIP_DIRS.contains(&e.file_name().to_string_lossy().as_ref()))
    });
    for (i, entry) in walker.enumerate() {
        if i % 256 == 0 && SEARCH_GEN.load(Ordering::SeqCst) != generation {
            break;
        }
        let Ok(e) = entry else { continue };
        if e.depth() == 0 {
            continue;
        }
        let name = e.file_name().to_string_lossy();
        if name.to_lowercase().contains(&q) {
            let ft = e.file_type();
            out.push(Entry {
                name: name.into_owned(),
                path: path_string(e.path()),
                is_dir: ft.is_dir(),
                is_link: ft.is_symlink(),
            });
            if out.len() >= limit {
                break;
            }
        }
    }
    out
}

fn validate_name(name: &str) -> Result<(), FsError> {
    let bad = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    let trimmed = name.trim_end_matches([' ', '.']);
    if name.is_empty() || trimmed.is_empty() || name.chars().any(|c| bad.contains(&c) || (c as u32) < 32) {
        return Err(FsError::new("io", "Nazwa zawiera znaki niedozwolone w systemie Windows."));
    }
    if trimmed.len() != name.len() {
        return Err(FsError::new("io", "Nazwa nie może kończyć się spacją ani kropką."));
    }
    let stem = name.split('.').next().unwrap_or("").to_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"];
    if reserved.contains(&stem.as_str()) {
        return Err(FsError::new("io", "Ta nazwa jest zarezerwowana przez system Windows."));
    }
    Ok(())
}

pub fn create_file(dir: &Path, name: &str) -> Result<String, FsError> {
    validate_name(name)?;
    let p = dir.join(name);
    fs::OpenOptions::new().write(true).create_new(true).open(&p).map_err(|e| {
        if e.kind() == std::io::ErrorKind::AlreadyExists {
            FsError::new("exists", "Plik o tej nazwie już istnieje.")
        } else {
            FsError::io(&e, "Nie można utworzyć pliku")
        }
    })?;
    Ok(path_string(&p))
}

pub fn create_dir(dir: &Path, name: &str) -> Result<String, FsError> {
    validate_name(name)?;
    let p = dir.join(name);
    if p.exists() {
        return Err(FsError::new("exists", "Element o tej nazwie już istnieje."));
    }
    fs::create_dir(&p).map_err(|e| FsError::io(&e, "Nie można utworzyć folderu"))?;
    Ok(path_string(&p))
}

pub fn rename(from: &Path, new_name: &str) -> Result<String, FsError> {
    validate_name(new_name)?;
    let parent = from.parent().ok_or_else(|| FsError::new("io", "Nieprawidłowa ścieżka"))?;
    let to = parent.join(new_name);
    let case_only = from.file_name().map(|n| n.to_string_lossy().to_lowercase()) == Some(new_name.to_lowercase());
    if to.exists() && !case_only {
        return Err(FsError::new("exists", "Element o tej nazwie już istnieje."));
    }
    fs::rename(from, &to).map_err(|e| FsError::io(&e, "Nie można zmienić nazwy"))?;
    Ok(path_string(&to))
}

pub fn delete_to_trash(path: &Path) -> Result<(), FsError> {
    #[cfg(target_os = "macos")]
    let result = {
        // NSFileManager instead of the default Finder AppleScript: no Automation permission prompt.
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        let mut ctx = trash::TrashContext::default();
        ctx.set_delete_method(DeleteMethod::NsFileManager);
        ctx.delete(path)
    };
    #[cfg(not(target_os = "macos"))]
    let result = trash::delete(path);
    result.map_err(|e| FsError::new("trash", format!("Nie można przenieść do Kosza: {e}")))
}

pub fn delete_permanently(path: &Path) -> Result<(), FsError> {
    let meta = fs::symlink_metadata(path).map_err(|e| FsError::io(&e, "Nie można usunąć"))?;
    let r = if meta.is_dir() && !meta.file_type().is_symlink() { fs::remove_dir_all(path) } else if meta.is_dir() { fs::remove_dir(path) } else { fs::remove_file(path) };
    r.map_err(|e| FsError::io(&e, "Nie można usunąć"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn listing_sorted_and_search() {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir(d.path().join("Zeta folder")).unwrap();
        fs::create_dir(d.path().join("node_modules")).unwrap();
        fs::write(d.path().join("node_modules").join("hidden-notatka.md"), "").unwrap();
        fs::write(d.path().join("plik10.md"), "").unwrap();
        fs::write(d.path().join("plik2.md"), "").unwrap();
        fs::write(d.path().join("Zeta folder").join("Notatka żółć.md"), "").unwrap();
        let l = list_dir(d.path()).unwrap();
        let names: Vec<_> = l.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["node_modules", "Zeta folder", "plik2.md", "plik10.md"]);
        let g = next_search_generation();
        let r = search(d.path(), "NOTATKA", 100, g);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].name, "Notatka żółć.md");
    }

    #[test]
    fn create_rename_validation() {
        let d = tempfile::tempdir().unwrap();
        let p = create_file(d.path(), "nowy plik ą.md").unwrap();
        assert!(create_file(d.path(), "nowy plik ą.md").is_err());
        assert!(create_file(d.path(), "zły:plik.md").is_err());
        assert!(create_file(d.path(), "CON.md").is_err());
        let r = rename(Path::new(&p), "Nowy Plik Ą.md").unwrap();
        assert!(r.ends_with("Nowy Plik Ą.md"));
        create_dir(d.path(), "folder").unwrap();
        assert!(rename(Path::new(&r), "folder").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn search_does_not_follow_junction_cycles() {
        let d = tempfile::tempdir().unwrap();
        let sub = d.path().join("sub");
        fs::create_dir(&sub).unwrap();
        fs::write(sub.join("cel.md"), "").unwrap();
        // Junction pointing back to the root (cycle). mklink /J needs no admin rights.
        let st = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(sub.join("loop"))
            .arg(d.path())
            .output()
            .unwrap();
        assert!(st.status.success());
        let g = next_search_generation();
        let r = search(d.path(), "cel", 100, g);
        assert_eq!(r.len(), 1, "{r:?}");
        let listing = list_dir(&sub).unwrap();
        assert!(listing.iter().any(|e| e.name == "loop" && e.is_link));
        fs::remove_dir(sub.join("loop")).unwrap();
    }
}
