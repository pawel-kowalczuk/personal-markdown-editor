# macOS – budowanie, testy i wydanie (instrukcja dla agentów)

> **Zasada stała:** domyślną platformą projektu jest Windows. Przy kolejnych zmianach przygotowuj wyłącznie wersję Windows. Wersję macOS przygotowuj **tylko na jednoznaczne, bezpośrednie polecenie użytkownika**. Nie uruchamiaj kompilacji macOS automatycznie i nie pytaj o nią po każdej aktualizacji.

Wersja macOS: Apple Silicon (ARM64, `aarch64-apple-darwin`), najnowszy stabilny macOS (minimum w Info.plist: 14.0). Bez wersji dla procesorów Intel. Jeden kod źródłowy z wersją Windows.

## 1. Co jest specyficzne dla macOS

| Obszar | Rozwiązanie | Plik |
|---|---|---|
| Bezpieczny zapis | plik tymczasowy w folderze docelowym → `copyfile(COPYFILE_METADATA)` (uprawnienia, ACL, atrybuty rozszerzone, np. tagi Findera) → atomowe `rename(2)` + `fsync` folderu; nowy plik przez `link(2)` (nigdy nie nadpisuje pliku, który pojawił się w międzyczasie) | `src-tauri/src/fsops.rs` |
| Kosz | `NSFileManager trashItemAtURL` (bez prośby o uprawnienie Automatyzacji Findera) | `src-tauri/src/tree.rs` |
| Monitorowanie zmian | `notify` → FSEvents (ten sam mechanizm koalescencji co w Windows) | `src-tauri/src/watcher.rs` |
| Otwieranie z Findera | Apple Event `odoc` → `RunEvent::Opened` → ta sama kolejka co argumenty wiersza poleceń; kolejne pliki trafiają do istniejącego okna | `src-tauri/src/lib.rs` |
| Menu systemowe | własne menu aplikacji (Ukryj, Zakończ ⌘Q przez prośbę o zamknięcie okna – pyta o niezapisane zmiany), Edycja (dla pól tekstowych), Okno; menu w oknie aplikacji bez zmian | `src-tauri/src/lib.rs` (`mac_menu`) |
| Skróty | „Ctrl” w definicjach = ⌘ w macOS; ⌃Tab/⌃⇧Tab – zakładki, ⇧⌘Z – ponów, ⌥⌘F – znajdź i zamień (⌘H ukrywa aplikację); etykiety ⌘⇧⌥ w menu, podpowiedziach i oknie skrótów | `src/app/platform.ts`, `src/app/commands.ts` |
| Ścieżki | POSIX (`/`), porównywanie z rozróżnianiem wielkości liter (woluminy APFS mogą je rozróżniać) | `src/markdown/urls.ts` |
| Obrazy lokalne | `mdasset://localhost/…` (WKWebView) zamiast `http://mdasset.localhost/…` | `src/markdown/urls.ts` |
| Fonty systemowe | CoreText `CTFontManagerCopyAvailableFontFamilyNames` | `src-tauri/src/lib.rs` |
| Nowe dokumenty | LF (Windows: CRLF); istniejące pliki zachowują swoje zakończenia wierszy | `src/app/platform.ts` |
| Dane aplikacji | `~/Library/Application Support/pl.pawelkowalczuk.markdowneditor` (ustawienia, sesja, `recovery/`) | Tauri `app_local_data_dir` |
| Skojarzenie `.md`/`.markdown` | `CFBundleDocumentTypes`, rola Editor, `LSHandlerRank = Alternate` – aplikacja jest na liście „Otwórz za pomocą”, ale nie przejmuje programu domyślnego | `src-tauri/tauri.macos.conf.json` |
| Pakiet | `.app` + `.dmg`, podpis ad hoc (`signingIdentity: "-"`) | `src-tauri/tauri.macos.conf.json` |

`tauri.macos.conf.json` jest łączony z `tauri.conf.json` tylko przy budowaniu na macOS – nie wpływa na wersję Windows.

## 2. Limit GitHub Actions (sprawdź PRZED uruchomieniem)

Repozytorium jest prywatne: minuty macOS zużywają bezpłatny limit konta (macOS ma wyższą stawkę niż Linux/Windows). Po wyczerpaniu limitu, na koncie bez metody płatności, zadania są blokowane; na koncie z metodą płatności dalsze minuty byłyby płatne – wtedy konieczny jest budżet 0 USD z blokadą.

```powershell
& "C:\Program Files\GitHub CLI\gh.exe" api "users/pawel-kowalczuk/settings/billing/usage/summary" -H "X-GitHub-Api-Version: 2026-03-10"
```

Stan na 2026-11-28: nawet z zakresem `user` endpointy rozliczeń zwracają dla tokenu GitHub CLI błąd 400/403, więc zużycia nie da się odczytać automatycznie. Użytkownik potwierdził (2026-11-28): konto **GitHub Free bez metody płatności** – po wyczerpaniu limitu zadania są blokowane, bez opłat. Jeżeli to się zmieni (dodana karta), przed uruchomieniem wymagany jest budżet Actions 0 USD z blokadą. W razie wątpliwości poproś użytkownika o sprawdzenie stron `github.com/settings/billing/usage` i `.../payment_information`. Jeżeli nie da się potwierdzić, że uruchomienie nie spowoduje kosztów – **nie uruchamiaj** workflow i poinformuj użytkownika. Nie używaj runnerów `-xlarge`/`-large` (zawsze płatne).

Orientacyjny koszt: pełne uruchomienie (E2E + DMG) ok. 14 min z cache, ok. 13–14 min bez cache; uruchomienie tylko wybranych testów E2E bez DMG 3–5 min. Środowisko `macos-26`: macOS 26.7.2, arm64, Apple M2 Pro (Virtual), ekran 1024×768.

## 3. Uruchomienie workflow (wyłącznie ręcznie)

Workflow: `.github/workflows/macos.yml` – jedyny wyzwalacz `workflow_dispatch`, uprawnienia `contents: read`, limit czasu 45 min, cache npm i Rust.

```powershell
& "C:\Program Files\GitHub CLI\gh.exe" workflow run macos.yml --ref main -f runner=macos-26
& "C:\Program Files\GitHub CLI\gh.exe" run list --workflow macos.yml --limit 3
& "C:\Program Files\GitHub CLI\gh.exe" run watch <run-id> --exit-status
```

Parametry:
- `runner` – `macos-26` (standardowy, Apple Silicon), `xcode-27`, `macos-15`,
- `e2e_filter` – po poprawce błędu uruchamiaj tylko testy zmienionego mechanizmu (np. `G2`, `A`, `Synchronizacja`); pełny zestaw przed wydaniem,
- `run_e2e` / `package` – wyłączenie testów E2E lub pakietu, gdy nie są potrzebne.

Kroki zadania: środowisko (`sw_vers`, `uname -m`) → testy TypeScript/Vitest → testy Rust → build testowy E2E (`.app` z wbudowanym serwerem WebDriver) → testy E2E w WKWebView (+ zrzuty ekranu) → DMG produkcyjny → `scripts/macos-verify-dmg.sh` → artefakty `macos-dmg` (14 dni) i `macos-test-results` (7 dni).

## 4. Testy na macOS

- **Jednostkowe/frontendu:** `npx vitest run` (m.in. `tests/unit/platform.test.ts` – skróty ⌘, ścieżki POSIX).
- **Rust:** `cargo test` (na macOS dodatkowo: zachowanie uprawnień i xattr przy zapisie, brak nadpisania nowego pliku).
- **Działająca aplikacja (E2E):** `tests/e2e/run.mjs` przez wbudowany serwer W3C WebDriver (`tauri-plugin-wdio-webdriver` – dostawca `embedded` z `@wdio/tauri-service`; WKWebView nie ma zewnętrznego sterownika). Ten sam zestaw scenariuszy co w Windows, plus `G2` (otwieranie z Findera przez Apple Event) i `S1` (zrzuty ekranu). Klawisze są wysyłane jako zdarzenia DOM (nie natywne zdarzenia systemu).
- **Pakiet:** `scripts/macos-verify-dmg.sh` – SHA-256, `hdiutil verify`, `lipo` (tylko arm64), `codesign --verify --deep --strict` (ad hoc), Info.plist, brak mechanizmów testowych, kopiowanie do `/Applications`, uruchomienie z dokumentem, zrzut ekranu, zakończenie.

Build testowy (`node scripts/build-e2e.mjs`) zawiera serwer WebDriver i hooki testowe; **DMG/instalator nigdy ich nie zawiera** (sprawdzane w `macos-verify-dmg.sh`).

## 5. Pobranie DMG, suma kontrolna i wydanie

```powershell
& "C:\Program Files\GitHub CLI\gh.exe" run download <run-id> -n macos-dmg -D release\macos\.download
```

1. Przenieś `.dmg` do `release/macos/` (nazwa z numerem wersji; nigdy nie nadpisuj istniejących plików), sprawdź SHA-256 z pliku `.sha256` z artefaktu (`Get-FileHash -Algorithm SHA256`).
2. Uzupełnij `release/RELEASES.md` (sekcja macOS), `release/VERSION.txt`.
3. Opublikuj w GitHub Releases, dołączając do wydania tej samej wersji co instalator Windows: `node scripts/publish-release.mjs <wersja> macos release\macos\<plik>.dmg`.

## 6. Podpis i Gatekeeper

Aplikacja ma bezpłatny podpis **ad hoc** (bez certyfikatu Apple Developer ID i bez notaryzacji). Na Apple Silicon jest on wymagany do uruchomienia, ale Gatekeeper nie uznaje go za zaufany: przy pierwszym uruchomieniu pobranej aplikacji macOS pokaże komunikat, że nie może sprawdzić aplikacji.

Bezpieczne pierwsze uruchomienie (bez wyłączania zabezpieczeń systemu):
1. Otwórz DMG i przeciągnij aplikację do folderu „Aplikacje”.
2. Uruchom ją raz (pojawi się ostrzeżenie) i zamknij komunikat.
3. Ustawienia systemowe → Prywatność i ochrona → sekcja „Ochrona” → przy komunikacie o aplikacji „Markdown editor by Paweł Kowalczuk” kliknij „Otwórz mimo to” i potwierdź hasłem/Touch ID. Kolejne uruchomienia działają normalnie.

Zrób to tylko dla pakietu, którego sumę SHA-256 sprawdzono z `release/RELEASES.md`. Nie wyłączaj Gatekeepera globalnie (`spctl --master-disable`) i nie usuwaj atrybutów kwarantanny z całych folderów.
