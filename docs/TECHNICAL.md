# Dokumentacja techniczna

Markdown editor by Paweł Kowalczuk 1.0.6 — Tauri 2 + React 19 + TypeScript + CodeMirror 6 + remark.
Dokument opisuje architekturę na tyle, by kolejny programista lub agent mógł rozwijać projekt bez ponownej analizy całości.

## 1. Architektura

```
┌────────────────────────── WebView2 (frontend, src/) ──────────────────────────┐
│ React UI (ui/)  ──►  zustand store (state/store.ts) ◄── command registry      │
│      │                                                    (app/commands.ts)   │
│      ▼                                                                         │
│ Document manager (docs/documents.ts) ── runtime (EditorState per doc, 1 view)  │
│      │            │                         │                                  │
│      │            ├─ recovery.ts (kopie robocze)   persist.ts (ustawienia/sesja)│
│      ▼            ▼                                                            │
│ RenderService ─► Web Worker (markdown/worker.ts → parse.ts: remark+GFM+lowlight)│
│      ▼                                                                         │
│ PreviewDoc (markdown/render.ts: mdast → DOM + mapa źródłowa)                   │
│      ├─ sync/selectionMap.ts  (zaznaczenie, poziom znaków)                     │
│      └─ sync/scrollSync.ts    (przewijanie, mapa wiersz ⇄ y)                   │
└──────────────────────────────── invoke() ──────────────────────────────────────┘
┌──────────────────────────── Rust (src-tauri/src) ─────────────────────────────┐
│ lib.rs   – komendy, magazyn danych aplikacji, protokół mdasset, single        │
│            instance, argumenty, blokada nawigacji, okno                       │
│ fsops.rs – odczyt + wykrywanie kodowania, sygnatura xxh3, bezpieczny zapis     │
│ tree.rs  – listowanie, wyszukiwanie, tworzenie/zmiana nazwy/kosz               │
│ watcher.rs – notify + koalescencja zdarzeń → zdarzenie `fs-events`            │
└────────────────────────────────────────────────────────────────────────────────┘
```

Zasady:
- Zawartość dokumentu żyje w `EditorState` CodeMirror (po jednym na dokument, poza Reactem). React renderuje tylko metadane (zakładki, status) — pisanie nie powoduje re-renderów Reacta.
- Jeden `EditorView`; przełączenie zakładki = `view.setState()` (natychmiastowe, zachowuje historię cofania, zaznaczenie i przewinięcie).
- Cały dostęp do plików idzie przez komendy Rust; frontend nie ma uprawnień `fs`.

## 2. Technologie (wersje w `package.json` / `Cargo.lock`)

| Obszar | Biblioteka |
|---|---|
| Powłoka desktopowa | Tauri 2.x, pluginy: dialog, opener, clipboard-manager, single-instance, window-state |
| UI | React 19, zustand 5, lucide-react |
| Edytor | CodeMirror 6 (`@codemirror/*`, lang-markdown z GFM, language-data) |
| Markdown | unified 11, remark-parse 11, remark-gfm 4, remark-frontmatter, lowlight 3 (highlight.js) |
| Fonty | @fontsource/inter, @fontsource/jetbrains-mono (OFL, w paczce aplikacji) |
| Rust | notify 9, trash 5, encoding_rs, xxhash-rust (xxh3), walkdir, dunce, windows-sys, winreg |
| Testy | Vitest + jsdom, cargo test, WebDriver (tauri-driver + msedgedriver) |

Decyzje odbiegające od „domyślnych”:
- **Własny renderer mdast → DOM** zamiast remark-rehype/rehype-react: daje bezpośredni dostęp do każdego węzła tekstowego (mapa źródłowa) i eliminuje `innerHTML` (bezpieczeństwo).
- **lowlight** do kolorowania kodu w podglądzie (wynik hast renderowany tym samym rendererem, mapowanie zachowane).
- **remark-frontmatter**: nagłówki YAML (częste w plikach agentów) nie są błędnie renderowane jako linia + nagłówek Setext.
- **Własny debouncer zdarzeń** zamiast `notify-debouncer-*` (prostsze API, pełna kontrola nad grupowaniem).

## 3. Struktura katalogów

```
src/
  main.tsx, App.tsx          – wejście, układ, routing skrótów klawiaturowych
  app/commands.ts            – rejestr komend (menu, pasek narzędzi, skróty)
  app/startup.ts             – start, przywracanie sesji, odzyskiwanie, zamykanie, D&D
  app/persist.ts             – ustawienia i sesja (JSON w katalogu danych)
  app/nav.ts                 – nawigacja z panelu struktury
  app/testHooks.ts           – API inspekcji dla testów E2E (tylko MDE_TEST=1)
  docs/runtime.ts            – EditorState per dokument, jedyny EditorView
  docs/documents.ts          – otwieranie, zapis, zamykanie, konflikty, zmiany zewnętrzne
  docs/recovery.ts           – kopie robocze
  editor/setup.ts            – rozszerzenia CM, motyw (zmienne CSS), dekoracja synchronizacji
  editor/commands.ts         – komendy formatowania (czyste StateCommand)
  markdown/parse.ts          – parser + outline + kolorowanie kodu
  markdown/worker.ts         – Web Worker parsera
  markdown/renderService.ts  – harmonogram renderowania, odrzucanie nieaktualnych wyników
  markdown/render.ts         – renderer DOM z mapą źródłową i reużyciem bloków
  markdown/textmap.ts        – wyrównanie tekstu wyrenderowanego ze źródłem (znaki)
  markdown/urls.ts           – polityka URL i obrazów
  markdown/html.ts           – tokenizer HTML, dozwolone znaczniki/atrybuty, sanityzacja CSS
  sync/selectionMap.ts       – mapowanie zaznaczeń
  sync/scrollSync.ts         – synchronizacja przewijania
  settings/themes.ts         – tokeny kolorów obu motywów
  settings/settings.ts       – schemat, walidacja, zastosowanie ustawień, lista motywów
  settings/themeEditor.ts    – edycja kolorów: szkic, zapis, zapis jako nowy, zmiana nazwy, usuwanie, pytanie o niezapisane zmiany
  ui/                        – komponenty
  styles/                    – app.css, preview.css (tylko zmienne CSS)
src-tauri/                   – backend Rust, konfiguracja, ikony, uprawnienia (capabilities/)
tests/unit/                  – testy Vitest
tests/e2e/                   – testy WebDriver rzeczywistej aplikacji
scripts/                     – generator danych testowych, ikony, licencji, pomiary, zrzut okna
docs/                        – specyfikacja, dokumentacja techniczna i testów
release/                     – finalny instalator + informacja o wersji
```

## 4. Środowisko deweloperskie

Wymagania: Windows 10/11 x64, Node.js ≥ 20, Rust stable (rustup), Visual Studio Build Tools (C++ + Windows SDK), WebView2.

```powershell
npm install
npm run tauri dev        # aplikacja z HMR (port 1420)
npm test                 # testy jednostkowe (Vitest)
npm run test:rust        # testy Rust
```

Uwaga (maszyna deweloperska): `src-tauri/.cargo/config.toml` ustawia `jobs = 1`, bo równoległa kompilacja rustc losowo kończyła się błędem „only metadata stub found for rlib dependency core” (pliki toolchaina blokowane podczas skanowania). Na innych maszynach można to usunąć, aby przyspieszyć kompilację.

W trybie deweloperskim Vite wstrzykuje klienta HMR do Web Workera, co uniemożliwia jego start; `RenderService` wtedy automatycznie przechodzi na parsowanie w wątku głównym. W wersji produkcyjnej worker działa normalnie.

## 5. Budowanie i instalator

```powershell
npm run bundle           # = node scripts/build-installer.mjs
```

`scripts/build-installer.mjs` uruchamia `tauri build --bundles nsis`, a następnie modyfikuje wygenerowany skrypt `target/release/nsis/x64/installer.nsi` w ściśle określonych miejscach (oryginał zostaje w `installer.tauri.nsi`) i kompiluje go ponownie `makensis` z instalacji NSIS Tauri (`%LOCALAPPDATA%\tauri\NSIS`). Zmiany:
- wykryta instalacja tej samej lub starszej wersji → jedna strona „Aktualizacja” / „Ponowna instalacja” z przyciskiem „Aktualizuj” / „Zainstaluj”; pliki są zastępowane w miejscu (bez uruchamiania deinstalatora), więc dane i skojarzenia nie są ruszane,
- strona wyboru folderu jest pomijana przy aktualizacji (`$INSTDIR` ustawia standardowe `RestorePreviousInstallLocation`),
- przy aktualizacji pole „Utwórz skrót na pulpicie” jest zaznaczone tylko, gdy skrót już istnieje,
- pierwsza instalacja i instalacja starszej wersji – bez zmian (standardowe strony Tauri).
Jeżeli po aktualizacji Tauri któryś punkt zaczepienia nie zostanie znaleziony, budowanie kończy się błędem z nazwą zmiany – wtedy należy przejrzeć `scripts/build-installer.mjs`. Teksty nowych stron są w tym samym skrypcie (polski i angielski).

Test scenariuszy instalatora bez wpływu na instalację użytkownika: zbuduj wariant testowy z innym identyfikatorem (`node scripts/build-installer.mjs --debug --config <plik.json>` z polami `productName`, `identifier`, `mainBinaryName`, `version`), a strony instalatora obsługuj skryptami `scripts/click-button.ps1`, `scripts/set-edit-text.ps1` i `scripts/capture-window.ps1`. Skojarzenia w `nsis/hooks.nsh` używają `${BUNDLEID}`, więc wariant testowy ma własne klucze rejestru.
Wynik: `src-tauri/target/release/markdown-editor.exe` oraz `src-tauri/target/release/bundle/nsis/*-setup.exe`. Gotowy instalator kopiowany jest do `release/windows/`.

macOS (DMG, Apple Silicon): wyłącznie w GitHub Actions, workflow `.github/workflows/macos.yml` uruchamiany ręcznie – szczegóły w [`docs/MACOS.md`](MACOS.md).

Build testowy (oba systemy): `npm run build:e2e` – frontend z hookami testowymi (`MDE_E2E=1`, stała `__MDE_E2E__`), backend z cargo feature `e2e` (wbudowany serwer W3C WebDriver `tauri-plugin-wdio-webdriver`, zmienne `MDE_TEST`/`MDE_DATA_DIR`), osobny katalog `src-tauri/target-e2e` (lokalnie można wskazać inny przez `MDE_E2E_TARGET_DIR`). Instalatory są budowane bez tych mechanizmów.

Konfiguracja instalatora (`src-tauri/tauri.conf.json`):
- NSIS, `installMode: currentUser` (bez uprawnień administratora), języki polski/angielski,
- `webviewInstallMode: downloadBootstrapper` — jeśli WebView2 nie jest zainstalowany, instalator pobiera i uruchamia bootstrapper Microsoft (wymaga internetu tylko wtedy),
- skojarzenia `.md`/`.markdown` — własne hooki NSIS (`src-tauri/nsis/hooks.nsh`) zapisują tylko `OpenWithProgids` i `Applications` w HKCU („Otwórz za pomocą”), bez zmiany programu domyślnego; deinstalacja je usuwa,
- skrót w menu Start; skrót na pulpicie jest opcjonalny (pole wyboru na ostatniej stronie instalatora NSIS Tauri),
- stały identyfikator `pl.pawelkowalczuk.markdowneditor` (lokalizacja danych i aktualizacje).

Instalator nie jest podpisany cyfrowo (brak płatnego certyfikatu) — Windows SmartScreen może pokazać ostrzeżenie.

## 5a. Kod zależny od systemu

Jeden kod źródłowy dla Windows i macOS. Różnice:
- Rust: `#[cfg(windows)]` – `ReplaceFileW`/`MoveFileExW`, fonty z rejestru; `#[cfg(target_os = "macos")]` – `copyfile`+`rename(2)`/`link(2)`, flagi blokady Findera, Kosz przez `NSFileManager`, fonty z CoreText, menu systemowe, `RunEvent::Opened` (Finder), mapowanie zmian nazw z FSEvents,
- frontend: `src/app/platform.ts` (`IS_MAC`, skróty ⌘ i ich etykiety, domyślne LF w macOS, „Pokaż w Finderze”), `src/markdown/urls.ts` (`pathSep`, `pathKey`, ścieżki POSIX, adres `mdasset://localhost` w WKWebView),
- konfiguracja: `src-tauri/tauri.macos.conf.json` (łączona z `tauri.conf.json` tylko na macOS).

## 6. Lokalizacja danych

`%LOCALAPPDATA%\pl.pawelkowalczuk.markdowneditor\`
- `settings.json` – ustawienia (walidowane przy odczycie; uszkodzony plik → `settings.corrupt-<czas>.json` i wartości domyślne),
- `session.json` – sesja (folder, zakładki, kursory, rozwinięte foldery),
- `recovery\<id>.json` – kopie robocze niezapisanych dokumentów.

Rozmiar i pozycja okna: plugin window-state (`%APPDATA%\pl.pawelkowalczuk.markdowneditor\.window-state.json`); po przywróceniu aplikacja sprawdza, czy okno leży na którymś z monitorów, w przeciwnym razie centruje je.

Zmienne środowiskowe (testy): `MDE_DATA_DIR` – inny katalog danych; `MDE_TEST=1` – instaluje `window.__MDE__` (inspekcja dla WebDriver). Nie dodają uprawnień Tauri.

## 7. Mapowanie pozycji i synchronizacja zaznaczenia

1. Parser (micromark) daje pozycje węzłów mdast w jednostkach UTF-16 — tych samych, których używają łańcuchy JS, CodeMirror i węzły `Text` w DOM. Nie ma konwersji indeksów; emoji (pary zastępcze) i znaki złożone mapują się jednostka po jednostce.
2. `textmap.ts` wyrównuje wartość każdego węzła tekstowego ze źródłem: dla każdej jednostki *i* wyznacza zakres `[starts[i], ends[i])` w źródle. Obsługuje: znaki ucieczki (`\*` → tylko `*`), encje (`&amp;` → cała encja), pominięte znaki (znaczniki `>` cytatów, wcięcia list, spacje przed miękkim łamaniem), kod inline (backticki, łamania → spacje), bloki kodu (bez ogrodzeń). Nieodnalezione jednostki dostają zakres zerowej szerokości (nigdy same nie zaznaczają).
3. `render.ts` tworzy DOM wyłącznie przez API DOM i rejestruje każdy węzeł tekstowy jako *segment* z tymi tablicami (offsety względne wobec bloku najwyższego poziomu). Kolorowanie kodu (hast z lowlight) dzieli tablice na kolejne węzły tekstowe, więc mapowanie przetrwa formatowanie.
4. Edytor → podgląd (`sourceToDom`): bloki nachodzące na zaznaczenie (wyszukiwanie binarne), w segmentach wyszukiwanie binarne pierwszej i ostatniej jednostki przecinającej zakres. Wynik to zakresy DOM pokazywane przez **CSS Custom Highlight API** (`::highlight(md-sync)`) — bez zmiany natywnego zaznaczenia i fokusu. Zaznaczenie samych znaczników → brak jednostek → brak wyróżnienia.
5. Podgląd → edytor (`domToSource`): z zakresu DOM (`selectionchange`) wyznaczany jest zakres źródłowy od początku pierwszej do końca ostatniej zaznaczonej jednostki (deterministyczny, niezależny od kierunku). Edytor pokazuje go dekoracją CodeMirror (`cm-sync-highlight`) — natywne zaznaczenie edytora i fokus podglądu pozostają nietknięte.
6. Zastępowanie zaznaczeń (od 1.0.1): zaznaczenie w podglądzie zwija zaznaczenie edytora do początku odpowiadającego zakresu (fokus zostaje w podglądzie), a kliknięcie w podglądzie usuwa wyróżnienia w obu panelach. Każda zmiana zaznaczenia edytora, która nie pochodzi z synchronizacji (mysz, klawiatura, wyszukiwanie, komendy), usuwa dekorację pochodzącą z podglądu. Pętle są niemożliwe: E→P nie zmienia zaznaczenia DOM, a zmiana zaznaczenia edytora wykonywana przez P→E jest oznaczona i nie wraca do podglądu.
7. Aktualność: podgląd zna rewizję dokumentu, którą wyświetla. Mapowanie (zaznaczenie, przewijanie, checkboxy) używane jest tylko, gdy rewizja podglądu = rewizja edytora; każda zmiana dokumentu czyści podświetlenia (dekoracja jest też czyszczona przy każdej transakcji zmieniającej dokument).
8. Bloki, których źródło się nie zmieniło, są reużywane (ten sam element DOM, przesunięcie offsetu bazowego) — tanie aktualizacje i brak skoków przewijania.

## 8. Synchronizacja przewijania

- Z kotwic bloków (akapit, nagłówek, element listy, wiersz tabeli, blok kodu, cytat, linia, przypis) budowana jest monotoniczna, odcinkowo-liniowa funkcja *wiersz źródła ⇄ y podglądu* (`buildScrollMap`) — uwzględnia rzeczywiste wysokości (obrazy, tabele, kod).
- Pozycja edytora to ułamkowy numer wiersza na górze widoku (`lineBlockAtHeight`), więc zawijane wiersze też są poprawne.
- „Kierowcą” jest panel, w którym użytkownik wykonał akcję (kółko, wskaźnik, klawiatura). Zdarzenia przewijania drugiego panelu (wynik przewinięcia programowego) są ignorowane → brak zapętleń i „walki”.
- Mapa jest unieważniana przy zmianie dokumentu i odbudowywana po renderze oraz przy zmianie rozmiaru (ResizeObserver, np. wczytanie obrazów).
- Brzegi: początek/koniec jednego panelu odpowiada początkowi/końcowi drugiego. Synchronizację można wyłączyć (pasek narzędzi, menu Widok, ustawienia).

## 9. Monitorowanie plików

- Rust obserwuje katalogi nadrzędne otwartych dokumentów (nierekurencyjnie) i folder roboczy (rekurencyjnie). Zbiór jest aktualizowany przy każdej zmianie zakładek/folderu (`watch_set`), zbędne obserwatory są zwalniane.
- Zdarzenia są grupowane (cisza 180 ms, maks. ~1 s) i deduplikowane, wysyłane jako jedna paczka `fs-events`.
- Frontend nie ufa samym zdarzeniom: dla dotkniętego dokumentu odczytuje sygnaturę treści (xxh3 z bajtów pliku) i porównuje z ostatnią znaną wersją. Dodatkowo: kontrola przy powrocie fokusu do okna oraz lekki odczyt metadanych co 4 s.
- Własne zapisy: w trakcie zapisu kontrola jest odkładana; po zapisie sygnatura = nowa wersja, więc zdarzenie z własnego zapisu nie wywołuje akcji.
- Brak niezapisanych zmian → automatyczne przeładowanie minimalną zmianą (zachowuje kursor i przewinięcie; operacja jest w historii cofania).
- Niezapisane zmiany → baner konfliktu (jeden na daną wersję dysku): wczytaj z dysku (z potwierdzeniem), zachowaj moje zmiany, zapisz jako, nadpisz. „Zachowaj” nie jest zgodą na nadpisanie — następny zapis znów wykryje konflikt. „Nadpisz” dotyczy tylko wersji pokazanej użytkownikowi.
- Usunięcie/przeniesienie: zawartość zostaje, dokument oznaczony jako niezapisany, baner. Zmiana nazwy rozpoznana na podstawie zdarzenia rename i zgodnej sygnatury aktualizuje ścieżkę zakładki.
- Zastąpienie pliku (zapis tymczasowy + rename) i sekwencje usuń+utwórz: kontrola odczekuje 350 ms, zanim uzna plik za usunięty.

Ograniczenie: mechanizm minimalizuje, ale nie eliminuje całkowicie wyścigów z niezależnymi procesami (np. zapis innego programu dokładnie między ostatnią weryfikacją a zamianą pliku).

## 10. Bezpieczny zapis (fsops.rs)

1. Kodowanie treści (UTF-8 / UTF-8 z BOM, LF/CRLF jak w oryginale). Inne kodowania (UTF-16, Windows-1250) zapisywane są dopiero po świadomej zgodzie na konwersję do UTF-8.
2. Odczyt bieżącej wersji i porównanie sygnatury z oczekiwaną (`Expect::Hash`/`Missing`/`Any`). Niezgodność → błąd `conflict` bez dotykania pliku.
3. Identyczna treść → brak zapisu (plik nie jest modyfikowany).
4. Atrybut tylko do odczytu → błąd `readonly`.
5. Zapis do pliku tymczasowego w tym samym katalogu (`create_new`), `fsync`.
6. Ponowna weryfikacja wersji na dysku tuż przed zamianą.
7. `ReplaceFileW` z nazwą kopii zapasowej (oryginał nigdy nie znika, nawet gdy etap zmiany nazwy się nie powiedzie; przypadek ERROR_UNABLE_TO_MOVE_REPLACEMENT_2 jest odwracany) — zachowuje ACL i atrybuty; ponawianie przy blokadach (antywirus, synchronizacja). Nowy plik: `MoveFileExW` bez nadpisywania.
8. Każdy błąd usuwa plik tymczasowy; oryginał pozostaje nietknięty. Dokument jest oznaczany jako zapisany dopiero po sukcesie, i to tylko gdy w międzyczasie nie było kolejnych zmian (porównanie z migawką treści z chwili rozpoczęcia zapisu).

## 11. Zabezpieczenia

- Treść dokumentu nigdy nie trafia do `innerHTML` ani do parsera HTML przeglądarki. Surowy HTML (od 1.0.1) jest tokenizowany w `markdown/html.ts` i odtwarzany przez `document.createElement` wyłącznie dla listy dozwolonych znaczników (formatowanie tekstu, bloki, listy, tabele, `details`, `a`, `img`, `font`). Atrybuty: tylko dozwolone dla danego znacznika (`title`, `style`, `align`, `dir`, `lang`, `colspan`, `rowspan`, `start`, `open`, `color`, `href`, `src`, `alt`, `width`, `height`); nigdy `on*`, `id`, `class`. `style` jest filtrowany do właściwości wizualnych (kolory, czcionka, tekst, obramowania, marginesy, wymiary, ograniczone `display`/`float`); wartości z `url()`, `image()`, `expression`, `var()`, `attr()`, ukośnikiem wstecznym lub `<>{}` są odrzucane, `position` nie jest dozwolone, więc dokument nie może nakryć interfejsu. `href`/`src` przechodzą przez tę samą politykę URL/obrazów co Markdown. Pozostałe znaczniki (`script`, `style`, `iframe`, `svg`, `math`, `object`, formularze…) są wyświetlane jako nieaktywny tekst, komentarze są ukrywane. Znaczniki inline (osobne węzły mdast) są parowane stosem, więc Markdown między `<span>` a `</span>` trafia do środka elementu; tekst wewnątrz HTML ma mapę źródłową. Ograniczenie: blok HTML na najwyższym poziomie nie obejmuje kolejnych bloków Markdown (każdy blok najwyższego poziomu jest renderowany i reużywany osobno).
- Linki: dozwolone `http(s)`, `mailto`, kotwice i ścieżki lokalne; `javascript:`, `vbscript:`, `data:`, `file:` i inne schematy są blokowane (po usunięciu znaków sterujących). Linki nie nawigują WebView — kliknięcie otwiera adres w domyślnej przeglądarce (plugin opener, lista dozwolonych schematów w capabilities).
- `on_navigation` w Rust dopuszcza tylko `tauri.localhost` (i serwer deweloperski w trybie debug).
- CSP (`tauri.conf.json`): `script-src 'self'`, `object-src 'none'`, `frame-src 'none'`, `connect-src ipc:`; obrazy: self, data, `mdasset`, http(s) (zdalne tylko po kliknięciu „Załaduj”).
- Obrazy lokalne: protokół `mdasset` w Rust — kanonizacja ścieżki (rozwiązuje `..`, dowiązania, junction), wymóg rozszerzenia obrazu i położenia w dozwolonym obszarze (folder roboczy + foldery otwartych dokumentów), nagłówek CSP dla odpowiedzi.
- Zdalne obrazy: placeholder; pobranie dopiero po świadomym kliknięciu.
- Uprawnienia Tauri (`capabilities/default.json`): minimalny zestaw (zdarzenia, kilka operacji okna, dialog open/save, schowek tekstowy, opener URL/reveal). Brak pluginu `fs`, brak `withGlobalTauri`, `freezePrototype: true`, brak devtools w wydaniu.
- Haki testowe (`window.__MDE__`) są instalowane tylko przy `MDE_TEST=1` i nie dają nowych uprawnień.

## 12. Najważniejsze decyzje techniczne

| Decyzja | Uzasadnienie |
|---|---|
| Parsowanie w Web Workerze + reużycie bloków DOM | płynne pisanie także przy dokumentach 1 MB |
| Mapa jednostek UTF-16 zamiast wyszukiwania tekstu | jednoznaczność przy powtórzeniach, encjach, ucieczkach, emoji |
| CSS Highlight API + dekoracje CM | dwa wyróżnienia naraz bez dwóch natywnych zaznaczeń i bez kradzieży fokusu |
| Sygnatury treści (xxh3) zamiast mtime | niezawodne odróżnienie własnych i obcych zmian |
| ReplaceFileW z backupem | atomowa zamiana z zachowaniem metadanych, oryginał nigdy nie ginie |
| Windows-1250 jako bezstratny fallback | brak cichej utraty znaków dla starszych plików |
| Tryb instalacji „currentUser” | instalacja bez uprawnień administratora |
| Okno tworzone w `setup()` | możliwość podpięcia `on_navigation` i pokazania okna dopiero po pierwszym renderze (brak białego błysku, bez sztucznego ekranu startowego) |

## 13. Motywy (od 1.0.2)

- `settings.theme` to identyfikator motywu: wbudowany (`deepDark`, `dark`) albo własny (`c_…`). Wbudowane motywy mają paletę domyślną (`DEFAULT_PALETTES`) i zapisane zmiany w `themeOverrides` (tylko różnice – „Przywróć domyślne kolory” czyści je). Motywy własne (`customThemes`: `id`, `name`, `base`, pełna `palette`) są walidowane przy wczytaniu (unikalne nazwy, poprawne HEX, braki uzupełniane z motywu bazowego). Ustawienia 1.0.0/1.0.1 pozostają zgodne.
- Edycja kolorów nie zapisuje ustawień: zmiany trafiają do szkicu `themeDraft` w stanie aplikacji (`settings/themeEditor.ts`), który jest stosowany do zmiennych CSS na żywo, jeśli dotyczy aktywnego motywu. „Zapisz zmiany” zapisuje szkic w motywie, „Odrzuć zmiany” go usuwa, „Zapisz jako nowy motyw” tworzy motyw własny ze szkicu i porzuca szkic źródła (źródło bez zmian; nowy motyw staje się aktywny, jeśli źródło było aktywne).
- `resolveUnsavedTheme()` pyta „Zapisz / Odrzuć / Anuluj”, gdy szkic różni się od zapisanej palety; używają go: zamykanie ustawień (przycisk, Esc), `switchTheme()` (ustawienia, menu Widok → Motyw, komendy) i zmiana edytowanego motywu na stronie Kolory.
- Pozostałe ustawienia (czcionki, układ, edytor) zapisują się jak dotąd automatycznie.
- Strona Kolory jest budowana z `COLOR_GROUPS` (`settings/themes.ts`): grupy według miejsc w oknie, a każde pole ma `hint` – opis użycia pokazywany jako podpowiedź (`data-tip` + `data-tip-wrap` – zawijana podpowiedź komponentu `Tooltip`). Test jednostkowy pilnuje, by każdy kolor palety wystąpił dokładnie raz i miał opis; przy dodawaniu koloru uzupełnij `hint` zgodnie z rzeczywistym użyciem w CSS.

## 14. Rozszerzanie — wskazówki

- Nowa komenda: dodaj wpis w `app/commands.ts` (etykieta, skrót, `run`) — automatycznie trafia do skrótów; dodaj do menu (`ui/MenuBar.tsx`) lub paska (`ui/Toolbar.tsx`).
- Nowy typ węzła mdast w podglądzie: `renderNode` w `markdown/render.ts`; każdy widoczny tekst dodawaj przez `addSeg` z mapą z `alignValue`, a elementy blokowe przez `anchor()`.
- Nowy kolor: pole w `Palette` + wartości w obu motywach + wpis w `COLOR_GROUPS`; w CSS używaj `var(--nazwa-w-kebab-case)`. Motywy własne bez tego pola dostaną wartość z motywu bazowego przy wczytaniu.
- Wydania: każdy nowy instalator dodawaj do `release/windows/` (macOS: `release/macos/`) obok poprzednich (nie usuwaj ani nie nadpisuj starszych), zaktualizuj `release/RELEASES.md` i `release/VERSION.txt`, a następnie opublikuj go w GitHub Releases: `node scripts/publish-release.mjs <wersja> <windows|macos> <plik>` (pełne zasady w `AGENTS.md`). Instalatory w `release/` nie są śledzone przez git.
- Nowa komenda Rust: funkcja w `lib.rs`, rejestracja w `generate_handler!`, wrapper w `src/lib/api.ts`.
