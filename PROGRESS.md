# Stan realizacji (plik roboczy)

Specyfikacja: `docs/SPEC.md`. Aktualizowany po każdym istotnym etapie.

## Środowisko
- Windows 10 Home 19045, i7-6700K (4C/8T), 32 GB RAM, WebView2 158.0.4370.45.
- Node 26.13.1 / npm 11.20, Rust 1.100.1 (rustup, user-level), VS 2022 Build Tools (C++), Windows SDK 22621 – zainstalowane przez winget.
- `src-tauri/.cargo/config.toml`: `jobs = 1` (równoległy rustc losowo zgłaszał „only metadata stub found for rlib dependency core”).
- E2E: tauri-driver 2.1.0 (`cargo install`), msedgedriver 158.0.4370.45 w `tests/e2e/.work/driver/` (oficjalne źródło Microsoft).

## Zakończone
- [x] Backend Rust (odczyt/kodowania, bezpieczny zapis, drzewo, watcher, magazyn, `mdasset`, single instance, nawigacja). 16 testów Rust.
- [x] Parser + renderer z mapą źródłową, synchronizacja zaznaczenia i przewijania.
- [x] Pełny frontend: edytor, formatowanie, zakładki, drzewo, outline, podgląd, checklisty, dialogi, menu, ustawienia, motywy, sesja, odzyskiwanie, D&D.
- [x] Testy jednostkowe: 73 (Vitest). E2E WebDriver: 26 scenariuszy – wszystkie PASS (debug, release, wersja zainstalowana).
- [x] Kontrola wizualna na zrzutach (tests/e2e/screens.mjs) – poprawione: kolizja klasy `.md` w drzewie, zaznaczenie pod aktywnym wierszem, warstwy menu/dialogów, punkty list mieszanych.
- [x] Instalator NSIS: polskie komunikaty (`src-tauri/nsis/Polish.nsh`), własne hooki skojarzeń (`src-tauri/nsis/hooks.nsh`) – tylko „Otwórz za pomocą”, bez zmiany domyślnego programu.
- [x] Dokumentacja: README, docs/TECHNICAL.md, CHANGELOG, THIRD_PARTY_LICENSES (generowane).

## Zakończone w etapie końcowym
- [x] Porządek repozytorium (usunięte dane deweloperskie, instalator poza gitem, rozszerzony .gitignore).
- [x] Nowe E2E: A5 (anulowanie/Zapisz jako/nadpisanie), F3 (zasoby wyłącznie lokalne, fonty). 26/26 PASS na release i na wersji zainstalowanej.
- [x] Emulacja skalowania 125%/150%, instalacja/deinstalacja z weryfikacją rejestru, aktualny instalator w release/.

## Wersja 1.0.1
- [x] Bezpieczny podzbiór HTML/CSS w podglądzie (`src/markdown/html.ts`, renderer), dotychczasowe zabezpieczenia zachowane i rozszerzone testy F1.
- [x] Nowe zaznaczenie zastępuje poprzednie w obu panelach (`src/ui/PreviewPane.tsx`).
- [x] Testy: 80 Vitest, 16 Rust, 28/28 E2E (release i aktualizacja instalacji), weryfikacja aktualizacji 1.0.0 → 1.0.1.

## Wersja 1.0.2
- [x] Motywy własne i zapis kolorów przyciskiem (`src/settings/themeEditor.ts`, `src/ui/Dialogs.tsx`), pytanie Zapisz/Odrzuć/Anuluj, motywy w menu.
- [x] Lista rozwijana czcionek (Inter dostępny dla edytora).
- [x] Testy: 88 Vitest, 16 Rust, 29/29 E2E (release i aktualizacja 1.0.1 → 1.0.2).
- [x] `release/` zawiera wszystkie wydania (1.0.0, 1.0.1, 1.0.2) + `RELEASES.md`.

## Wersja 1.0.3
- [x] Strona Kolory pogrupowana według miejsc w oknie, opisy kolorów w podpowiedziach. Testy: 89 Vitest, 16 Rust, 29/29 E2E (release).

## Wersja 1.0.4
- [x] Przycisk „+” za ostatnią zakładką (`src/ui/TabBar.tsx`, `newDocument({ atEnd })`), poprawka wyścigu zaznaczenia podglądu. Testy: 89 Vitest, 16 Rust, 30/30 E2E (release).

## Wersja 1.0.5
- [x] Uproszczona aktualizacja w instalatorze (`scripts/build-installer.mjs`, `npm run bundle`), hooki skojarzeń oparte na `${BUNDLEID}`. Scenariusze instalatora sprawdzone na izolowanym produkcie testowym; 89 Vitest, 16 Rust, 30/30 E2E (release).

## Wersja 1.0.6
- [x] Kolory w trzech kolumnach (bez przewijania), token `tooltipBg` i opcja „Tło tooltipów”. 89 Vitest, 16 Rust, 31/31 E2E (release).

## Wersja 1.0.7 (Windows + pierwsza wersja macOS)
- [x] Adaptacja do macOS Apple Silicon (zapis, Kosz, FSEvents, Finder, menu, skróty ⌘, ścieżki POSIX, fonty CoreText, okno bez czekania na klatkę animacji).
- [x] Mechanizmy testowe tylko w buildzie testowym (`npm run build:e2e`), wbudowany serwer WebDriver dla macOS (i opcjonalnie Windows).
- [x] Workflow `macOS (ręcznie)`; 7 uruchomień, finalne 34/34 E2E + weryfikacja DMG. Windows: 32/32 E2E (oba sterowniki), instalator 1.0.7.
- [x] Wydanie v1.0.7 w GitHub Releases z instalatorem Windows i DMG.

## Wersja 1.0.8
- [x] Okno ustawień: centrowanie wg sekcji „Kolory”, przesuwanie paskiem tytułu w granicach okna, pozycja domyślna przy otwarciu. Windows E2E 33/33, macOS grupa E + DMG; wydanie v1.0.8.

## Pozostałe (wymagają ingerencji w system lub ręcznej akcji)
- Test przy fizycznie odłączonej sieci, systemowe skalowanie Windows, instalacja na systemie bez WebView2.

## Decyzje techniczne
- Instalator budować przez `npm run bundle` (nie samo `tauri build`) – inaczej brak uproszczonej aktualizacji.
- Wydania: każdy instalator zostaje w `release/windows/` lub `release/macos/` (bez usuwania i nadpisywania starszych), indeks w `release/RELEASES.md`; każda ukończona wersja jest też publikowana w GitHub Releases (zasady: `AGENTS.md`).
- Własny renderer mdast→DOM (mapa źródłowa, brak innerHTML); parsowanie w Web Workerze z fallbackiem na wątek główny (Vite dev wstrzykuje klienta HMR do workera).
- Jeden EditorView, EditorState per dokument.
- Okno tworzone w `setup()` (on_navigation), pokazywane po pierwszym renderze.
- Pliki nie-UTF-8 dekodowane bezstratnie jako Windows-1250, zapis po zgodzie na konwersję.
- msedgedriver nie przekazuje argumentów do aplikacji WebView2 → w E2E pliki otwierane hakiem `openFile` (ta sama ścieżka kodu); argumenty CLI testowane w G1 (druga instancja), teście Rust i ręcznie.
- Edycja JSON w PowerShell 5 bez `-Encoding UTF8` psuje polskie znaki – edytować pliki narzędziami zachowującymi UTF-8.

## Problemy otwarte
- Brak załączonego zrzutu referencyjnego w zleceniu – kierunek wizualny wg opisu i palet.
