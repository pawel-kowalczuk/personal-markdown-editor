# Testy i wyniki

Środowisko: Windows 10 Home 19045, i7-6700K (4C/8T), 32 GB RAM, WebView2 158.0.4370.45, skalowanie 100%. Data: 2026-11-28. Wersja: **1.0.8** (Windows i macOS).

## Uruchamianie

```powershell
npm test                      # Vitest (95 testów: mapowanie zaznaczeń, komendy, ustawienia, URL, render)
npm run test:rust             # cargo test (16 testów: zapis, kodowania, konflikty, blokady, junction, mdasset)
npm run testdata              # dane wydajnościowe w test-data/generated
node tests/e2e/run.mjs        # 31 scenariuszy WebDriver na prawdziwej aplikacji (MDE_EXE = inny exe)
node tests/e2e/perf.mjs       # pomiary wydajności
node tests/e2e/screens.mjs    # zrzuty do kontroli wizualnej
node tests/e2e/upgrade-check.mjs <exe> <kopia-danych>   # wczytanie ustawień/sesji poprzedniej wersji
powershell -File scripts/upgrade-snapshot.ps1 -Out <plik.json>   # stan instalacji/danych/rejestru przed i po aktualizacji
```
E2E wymaga `tauri-driver` (`cargo install tauri-driver`) i `msedgedriver.exe` w wersji WebView2 w `tests/e2e/.work/driver/`. Wszystkie testy plikowe działają na fiksturach w `tests/e2e/.work` z osobnym katalogiem danych (`MDE_DATA_DIR`).

## Wersja 1.0.8 – okno ustawień (commit wydania `585c677`)

Zakres testów dopasowany do zmiany (pozycjonowanie i przesuwanie okna ustawień); tolerancja pozycji w testach: 5 px.

| Rodzaj | Windows 10 (lokalnie) | macOS 26.7.2 ARM64 (GitHub Actions) |
|---|---|---|
| Jednostkowe/frontend (Vitest) | **100/100** (nowe: `tests/unit/dialogPosition.test.ts` – centrowanie, ograniczenie do okna, małe okna, zmiana rozmiaru/skali, maks. wysokość) | **100/100** |
| Rust | **16/16** | **17/17** |
| E2E działającej aplikacji | pełny zestaw **33/33** (tauri-driver, natywne wejście); grupa E **8/8** także przez wbudowany WebDriver | grupa E (z E7), G1, G2, S1: **10/11** w run 46188651132 – E7 nie przeszedł z powodu oczekiwania testu (na ekranie 1024 px okno stoi przy lewej krawędzi, przesunięcie zostało poprawnie ograniczone); po poprawce testu **E7 PASS** w run 46189114650 (kod aplikacji bez zmian) |
| Pakiet | instalator NSIS `npm run bundle`, brak mechanizmów testowych | weryfikacja DMG **PASS** (arm64, ad hoc, Info.plist 1.0.8, `/Applications`, uruchomienie) |

E7 sprawdza: wyśrodkowanie w poziomie i w pionie względem wysokości strony „Kolory”, tę samą górną krawędź na wszystkich zakładkach przy różnych wysokościach, przesunięcie paskiem tytułu, brak przesunięcia przy przeciąganiu poza paskiem, ograniczenie do obszaru okna (prawo/dół, lewo/góra), stałą górną krawędź po przesunięciu i zmianie zakładki bez wychodzenia poza okno, zamknięcie przyciskiem w pasku tytułu i pozycję domyślną po ponownym otwarciu. Dwa rozmiary okna: 1400×900 (Windows) i 1024×645 (ekran runnera macOS). Zmiana skali systemu (DPI) – tylko testy jednostkowe (pozycje w pikselach CSS); okno nie było skalowane w trakcie E2E. Przeciąganie na macOS – zdarzenia DOM wbudowanego WebDrivera (bez natywnego wejścia).

Uruchomienia GitHub Actions dla 1.0.8: 2 (run 46188651132 – 4 min 47 s, run 46189114650 – 2 min 28 s).

Izolacja testów: build testowy ma identyfikator `pl.pawelkowalczuk.markdowneditor.e2e` – testy można uruchamiać przy otwartej zainstalowanej aplikacji (wcześniej wspólny identyfikator powodował przekazanie uruchomienia do niej przez mechanizm pojedynczej instancji).

## Wersja 1.0.7 – Windows i macOS (commit wydania `9921282`)

Rodzaje testów są rozdzielone; wynik dotyczy wyłącznie wymienionego zestawu.

| Rodzaj | Windows 10 (lokalnie) | macOS 26.7.2 ARM64 (GitHub Actions, run 46184117103) |
|---|---|---|
| Testy jednostkowe/frontendu – TypeScript + Vitest (jsdom) | **95/95 PASS** | **95/95 PASS** |
| Testy jednostkowe Rust (`cargo test`) | **16/16 PASS** | **17/17 PASS** (w tym testy tylko dla macOS: zachowanie uprawnień i xattr, blokada Findera, brak nadpisania nowego pliku) |
| Testy działającej aplikacji desktopowej (E2E, WebDriver, build testowy) | **32/32 PASS** przez tauri-driver/msedgedriver (natywne wejście WebView2) i **32/32 PASS** przez wbudowany serwer WebDriver; 2 scenariusze tylko dla macOS pominięte | **34/34 PASS** w WKWebView przez wbudowany serwer WebDriver (`tauri-plugin-wdio-webdriver` 1.5.1 – dostawca `embedded` z `@wdio/tauri-service`) |
| Testy finalnego pakietu | instalator NSIS zbudowany `npm run bundle`; brak mechanizmów testowych w pliku programu (0 wystąpień); skrypt instalatora bez zmian od 1.0.5 (scenariusze aktualizacji sprawdzone przy 1.0.5) | `scripts/macos-verify-dmg.sh`: SHA-256, `hdiutil verify` (UDZO, CRC32 poprawne), `lipo` = arm64, `codesign --verify --deep --strict` (ad hoc, także po skopiowaniu), Info.plist (1.0.7, minimum 14.0, `.md`/`.markdown` z `LSHandlerRank = Alternate`), brak serwera WebDriver w uruchomionej aplikacji, kopiowanie do `/Applications`, uruchomienie z dokumentem, zrzut ekranu, zakończenie przez Apple Event – **PASS**; `spctl`: *rejected* (oczekiwane bez notaryzacji) |

**Testowanie graficzne na macOS (faktycznie wykonane):** aplikacja działała w sesji graficznej runnera (okno widoczne, fokus, ok. 61 klatek/s). Interfejs był sprawdzany przez DOM i obliczone style (motywy, kolory, układ, tooltipy, menu, okna dialogowe), a zrzuty ekranu wykonano przez WebDriver (`WKWebView takeSnapshot`) oraz `screencapture` całego ekranu: [`docs/screenshots/macos/`](screenshots/macos/) – Deep Dark z synchronizacją zaznaczenia, Dark, ustawienia kolorów, lista skrótów (⌘), aplikacja z DMG uruchomiona z `/Applications` (z menu systemowym). Nie oceniano automatycznie wyglądu na podstawie pikseli.

**Ograniczenia testów na macOS (rzeczywiste):**
- Wbudowany serwer WebDriver wysyła zdarzenia DOM, nie natywne zdarzenia systemu. Dwuklik/zaznaczanie myszą, kółko, najechanie kursorem, kliknięcie i wpisywanie w pola są w tym trybie emulowane w `tests/e2e/driver.mjs` (zaznaczenie przez Selection API, przewinięcie elementu, zdarzenia mouseover, `execCommand('insertText')`). Logika aplikacji reagująca na te zdarzenia jest testowana; natywne przetwarzanie wejścia przez WKWebView – nie. Te same scenariusze z natywnym wejściem przechodzą w Windows (tauri-driver).
- Skróty klawiaturowe (⌘ itd.) są testowane jako zdarzenia klawiatury w stronie; skróty menu systemowego macOS (⌘Q, ⌘H, Edycja → Kopiuj/Wklej) nie były wywoływane natywnie. Zakończenie aplikacji przez Apple Event „quit” – sprawdzone.
- Otwieranie z Findera sprawdzono równoważnym poleceniem `open -a <aplikacja> <plik>` (ten sam Apple Event `odoc`), nie przez klikanie w oknie Findera.
- Ekran runnera ma 1024×768, więc okno nie osiąga standardowego rozmiaru 1400×900: układ kolorów sprawdzono w wariancie dwukolumnowym (dla wąskich okien); układu trzech kolumn bez przewijania nie dało się sprawdzić na macOS (jest sprawdzony w Windows).
- Nie testowano: pierwszego uruchomienia pakietu pobranego z internetu (kwarantanna/Gatekeeper „Otwórz mimo to” – wymaga interakcji użytkownika), Retina/skalowania (ekran runnera dpr = 1), wydajności na dużych plikach, pracy offline na macOS, innych wersji macOS niż 26.7.2.

**Uruchomienia GitHub Actions (runner `macos-26`, standardowy, Apple M2 Pro (Virtual), Xcode 26.6, obraz 20261123.0526.1):**

| Nr | Run | Zakres | Czas | Wynik |
|---|---|---|---|---|
| 1 | 46180705183 | pełny (bez cache) | 13 min 9 s | E2E 20/33, DMG zbudowany |
| 2 | 46182241660 | E2E: wybrane + DMG | 5 min 22 s | E2E 14/20, weryfikacja DMG PASS |
| 3 | 46182838165 | omyłkowy (stary commit) | 11 s | anulowany |
| 4 | 46182886440 | diagnostyka X0, E5 | 2 min 51 s | diagnoza środowiska |
| 5 | 46183299425 | diagnostyka X0, E5, C4 | 2 min 24 s | wykryty błąd pokazywania okna |
| 6 | 46183605861 | E2E: C4, grupy D i E | 4 min 18 s | 19/19 PASS |
| 7 | 46184117103 | **pełny – wydanie 1.0.7** | 13 min 32 s | 95 + 17 + **34/34** + DMG PASS |

Łącznie 7 uruchomień, ok. 42 min czasu zadań (rozliczane z zaokrągleniem w górę do pełnych minut na zadanie: ok. 46 min macOS ≈ 2,85 USD z 12 USD miesięcznie wliczonych w GitHub Free według cennika 0,062 USD/min). Konto bez metody płatności – po wyczerpaniu limitu zadania są blokowane, bez opłat. Dokładnego zużycia nie udało się odczytać przez API (`/settings/billing/usage` zwraca 400/403 dla tokenu GitHub CLI) – wartości są wyliczone z czasów zadań.

**Błędy wykryte i poprawione podczas testów macOS:** okno pojawiało się dopiero po ok. 4 s (WKWebView nie wykonuje `requestAnimationFrame` dla niepokazanego okna); zmiana nazwy pliku przez inny program nie była rozpoznawana (FSEvents bez par From/To); przy pliku z blokadą Findera pozostawał plik tymczasowy (dziedziczył flagę `uchg`).

## Wyniki

| Zestaw | Wynik |
|---|---|
| Vitest (jednostkowe/integracyjne, jsdom) | **89/89 PASS** |
| cargo test | **16/16 PASS** |
| E2E na buildzie release 1.0.6 (`target/release`) | **31/31 PASS** |
| E2E na aplikacji zaktualizowanej z 1.0.1 do 1.0.2 instalatorem z `release/` | **29/29 PASS** |
| Aktualizacja 1.0.0 → 1.0.1, 1.0.1 → 1.0.2 oraz 1.0.2 → 1.0.3 na rzeczywistej instalacji (stan przed/po + wczytanie kopii danych) | **PASS** (szczegóły niżej) |

## Powiązanie wymagań z testami

| Wymaganie | Test | Status |
|---|---|---|
| A: otwieranie/edycja/zapis, BOM, CRLF, polskie znaki, brak zmian po otwarciu | E2E A1, Rust roundtrip_preserves_bom_and_crlf, decode_variants | PASS |
| A: zakładki, gwiazdka, cofanie po przełączeniu, znikanie gwiazdki, duplikat wielkości liter | E2E A2 | PASS |
| A: zamykanie niezapisanych (Zapisz/Nie zapisuj/Anuluj), zapisz wszystko | E2E A3 | PASS |
| A: błędy zapisu, tylko do odczytu, plik zablokowany | E2E A4, Rust readonly/locked/missing_directory | PASS |
| A: nowy dokument bez ścieżki, anulowanie wyboru lokalizacji (dokument zostaje otwarty), Zapisz jako, nadpisanie istniejącego pliku | E2E A5 – odpowiedź natywnego okna podstawiana w trybie testowym (WebDriver nie steruje natywnymi oknami Windows); sam natywny dialog nie był klikany automatycznie | PASS |
| B: odświeżanie, zastąpienie pliku | E2E B1 | PASS |
| B: konflikt, brak cichego nadpisania, ponowna zgoda | E2E B2, Rust conflict_detected | PASS |
| B: usunięcie / zmiana nazwy poza aplikacją | E2E B3 | PASS |
| B: zmiany w trakcie zapisu | E2E B5 (pisanie w trakcie zapisu), Rust ponowna weryfikacja | PASS |
| B: odzyskiwanie po wymuszonym zakończeniu (także nowy dokument) | E2E B4 (taskkill /F) | PASS |
| B: nowsza kopia robocza zachowana | E2E B5 | PASS |
| B: uszkodzone ustawienia/sesja | E2E B6, Vitest persistence parsing | PASS |
| C: formatowanie (zaznaczenie, bez, wielowierszowe, cofanie, skróty, pasek) | Vitest commands (27), E2E C1 | PASS |
| C: render CommonMark/GFM, aktualizacja, przełączanie dokumentów | E2E C2, Vitest rendering | PASS |
| C: checklisty (właściwy element, zagnieżdżenie, cofanie, brak zapisu) | E2E C3, Vitest task toggling | PASS |
| C: struktura dokumentu (Setext, kod, nawigacja, bieżąca sekcja) | E2E C4, Vitest outline | PASS |
| C (1.0.1): bezpieczne znaczniki HTML i style CSS interpretowane zamiast pokazywane jako kod (przykład ze zgłoszenia), Markdown wewnątrz `<span>`, bloki `<div>`/`<details>`, tekst HTML w synchronizacji zaznaczenia | E2E C5, Vitest (7 nowych testów HTML/CSS/mapowania) | PASS |
| D: zaznaczenie edytor→podgląd (15 przypadków, powtórzenia, kierunek odwrotny, fokus) | E2E D1, Vitest selection (27) | PASS |
| D: zaznaczenie podgląd→edytor (12 przypadków × 2 kierunki) | E2E D2 | PASS |
| D: mysz, klawiatura, brak pętli, po edycji, po przełączeniu | E2E D3 | PASS |
| D: przewijanie w obu kierunkach, stabilność, wyłączenie | E2E D4 | PASS |
| D (1.0.1): nowe zaznaczenie zastępuje poprzednie w obu panelach (edytor→podgląd, podgląd→edytor, kolejne zaznaczenia w podglądzie, klawiatura, dwuklik myszą, kliknięcie czyści) | E2E D5, D2 (brak pozostałego zaznaczenia edytora, fokus w podglądzie) | PASS |
| E: motywy, nadpisania per motyw, walidacja HEX, przywracanie, panele, trwałość | E2E E1 | PASS |
| E: przywracanie sesji | E2E E2 | PASS |
| E: skróty i kontekst pól tekstowych | E2E E3 | PASS |
| E (1.0.6): strona Kolory w trzech kolumnach bez przewijania przy standardowym rozmiarze okna (1400×900; sprawdzane `scrollHeight` strony), tooltip jaśniejszy niż menu i okna, opcja „Tło tooltipów” – zmiana, zapis i zastosowanie w tooltipie | E2E E6, zrzut `tests/e2e/screens-colors.mjs`, Vitest „colour groups” | PASS |
| E (1.0.4): przycisk „+” za ostatnią zakładką – brak bez dokumentów (ekran pusty bez zmian), pozycja bezpośrednio za ostatnią zakładką, nowy aktywny dokument na końcu paska, pisanie od razu po kliknięciu, ukrycie po zamknięciu wszystkich | E2E E5, zrzuty `tests/e2e/screens-tabs.mjs` | PASS |
| E (1.0.3): grupy kolorów według miejsc w oknie, każdy kolor palety dokładnie raz, opis każdego koloru i grupy w podpowiedzi | Vitest „colour groups”, zrzuty `tests/e2e/screens-colors.mjs` (podpowiedzi wyświetlane po najechaniu myszą), E1/E4 | PASS |
| E (1.0.2): kolory zapisywane przyciskiem „Zapisz zmiany” (podgląd na żywo bez zapisu), „Odrzuć zmiany”, „Zapisz jako nowy motyw” (źródło bez zmian, walidacja zajętej nazwy w oknie), edycja/zapis/zmiana nazwy/usunięcie motywu własnego, brak zmiany nazwy/usuwania dla Dark i Deep Dark, przywracanie domyślnych tylko dla wbudowanych, pytanie Zapisz/Odrzuć/Anuluj przy zamykaniu ustawień i przełączaniu motywu, motywy własne w menu, trwałość po restarcie, Inter na liście czcionek edytora i jego zastosowanie | E2E E4, E1 (zaktualizowany), Vitest themes (8 testów) | PASS |
| E: kontrola wizualna | zrzuty `tests/e2e/screens.mjs`; poprawiono 4 usterki | PASS (ręcznie) |
| E: skalowanie 125% / 150% | emulacja WebView2 `--force-device-scale-factor=1.25/1.5` + zrzuty okna (`tests/e2e/.work/screens/scale-*.png`): układ, pasek narzędzi, zakładki i pasek stanu poprawne. Zmiana systemowego skalowania Windows nie była wykonywana (ingerencja w ustawienia użytkownika) | PASS (emulacja) |
| F: skrypty, aktywny HTML, schematy URL, brak żądań sieciowych, brak API Tauri | E2E F1, Vitest url policy | PASS |
| F (1.0.1): po włączeniu HTML – brak `on*`/`id`/`class` z dokumentu, `javascript:` w `<a href>` (także z encjami) zablokowany, `<style>`/`<svg>`/`<object>`/formularze jako tekst, CSS bez `position`/`url()`, styl dokumentu nie wpływa na interfejs | E2E F1 (rozszerzony), Vitest „CSS is sanitized”, „HTML links and images follow the URL policy” | PASS |
| F: obrazy lokalne poza obszarem, ../, junction | E2E F2, Rust asset_resolution_* | PASS |
| F: brak zasobów z CDN, lokalne fonty | E2E F3 – wszystkie zasoby z tauri.localhost/ipc/mdasset, Inter i JetBrains Mono załadowane z aplikacji; backend nie zawiera klienta HTTP | PASS |
| F: działanie przy fizycznie odłączonej sieci | wymagałoby wyłączenia karty sieciowej (uprawnienia administratora, ingerencja w system) | NOT RUN |
| G: build produkcyjny, instalator | `tauri build` → NSIS 4,15 MB | PASS |
| G: instalacja, uruchomienie zainstalowanej wersji | instalacja `/S` (per user), E2E 26/26 na zainstalowanym exe | PASS |
| G: rejestracja .md bez zmiany domyślnej | rejestr przed/po: domyślny program bez zmian, wpis OpenWithProgids dodany | PASS |
| G: otwieranie z Eksploratora (komenda ProgID zarejestrowana przez instalator), spacje i polskie znaki, istniejące okno, przywracanie z minimalizacji | uruchomienie komendy z rejestru (jak Eksplorator) + E2E G1 | PASS |
| G: zainstalowany plik exe | identyczny rozmiar i wersja co build; skrót do menu Start; wpis deinstalacji | PASS |
| G: zakończenie procesu po zamknięciu | E2E G1, test ręczny | PASS |
| G: deinstalacja | `uninstall.exe /S` – pliki, skróty, klucze usunięte | PASS |
| G: instalacja brakującego WebView2 | WebView2 obecny w systemie; nie można go odinstalować | BLOCKED |

## Wydajność (release, `tests/e2e/perf.mjs`)

Metoda: pomiary w działającej aplikacji przez WebDriver (`performance.now()`), mediana z 12 naciśnięć; przełączanie zakładek – 40 przełączeń, czas do drugiej klatki.

| Dokument | Parsowanie | Klawisz → klatka | Klawisz → podgląd | Wklejenie 20 KB → podgląd | Otwarcie + 1. render | Przewijanie (śr./maks. klatka) |
|---|---|---|---|---|---|---|
| typowy 30 KB | 40 ms | 14 ms | **62 ms** (cel <150) | 125 ms | 79 ms | 16,5 / 25 ms |
| długi 250 KB | 273 ms | 11 ms | 771 ms | 821 ms | 966 ms | 16,6 / 22 ms |
| duży 1 MB | 1276 ms | 14 ms | 1962 ms | 2049 ms | 2863 ms | 23 / 46 ms |

- Przełączanie zakładek (23 otwarte): mediana **62 ms**, maks. 118 ms (cel <200); do poprawnego podglądu 74 ms.
- Synchronizacja zaznaczenia: < 1 ms na zmianę zaznaczenia.
- Drzewo 1000 plików: otwarcie folderu 36 ms; wyszukiwanie 237 ms (w tym 220 ms opóźnienia na pisanie).
- Pamięć: sterta JS 45 MB (23 dokumenty, w tym 1 MB); zestaw roboczy procesu + wszystkich procesów WebView2: ~385 MB przy jednym dokumencie, ~1,2 GB przy 23 dokumentach.
- Wniosek: pisanie pozostaje płynne niezależnie od rozmiaru (parsowanie w workerze); przy 250 KB+ podgląd aktualizuje się z opóźnieniem – zgodnie z priorytetem specyfikacji. Możliwa optymalizacja: parsowanie przyrostowe tylko zmienionych bloków.

## Ograniczenia testów

- msedgedriver nie przekazuje argumentów wiersza poleceń aplikacjom WebView2 – w E2E pliki otwierane są hakiem testowym (ta sama funkcja co CLI); obsługa argumentów sprawdzona testem Rust, G1 i ręcznie.
- Natywne okna Windows (Otwórz/Zapisz jako) nie są dostępne dla WebDriver; w trybie testowym (`MDE_TEST=1`) ich odpowiedź jest podstawiana, a reszta ścieżki zapisu działa bez zmian.
- Instalator w trybie cichym (`/S`) tworzy też skrót na pulpicie; w trybie graficznym jest to pole wyboru na ostatniej stronie.
- Tauri wpisuje do instalowanego pliku exe znacznik typu paczki, dlatego jego skrót SHA różni się od `target/release` (rozmiar i wersja identyczne).

## Aktualizacja 1.0.0 → 1.0.1 (rzeczywista instalacja użytkownika)

Procedura: zrzut stanu (`scripts/upgrade-snapshot.ps1`) przed i po cichej instalacji `setup.exe /S` wersji 1.0.1 na istniejącej instalacji 1.0.0 (aplikacja zamknięta). Dane użytkownika nie były modyfikowane przez test – funkcjonalne sprawdzenie wczytania ustawień i sesji wykonano na ich kopii (`tests/e2e/upgrade-check.mjs`).

| Element | Przed | Po | Wynik |
|---|---|---|---|
| Wersja pliku exe / wpis deinstalacji | 1.0.0 / 1 wpis | 1.0.1 / 1 wpis | PASS |
| `settings.json`, `session.json` (SHA-256), kopie robocze | — | identyczne | PASS |
| Stan okna (`.window-state.json`) | — | identyczny | PASS |
| `.md`: wartość domyślna HKCU, UserChoice (Markdown Monster) | — | bez zmian | PASS |
| `OpenWithProgids` (.md, .markdown), ProgID i komenda otwierania, wpis `Applications` | — | identyczne | PASS |
| Skrót w menu Start | jest | jest | PASS |
| Skrót na pulpicie | brak | tryb cichy NSIS zawsze go tworzy → usunięty po teście (w trybie graficznym jest to pole wyboru) | uwaga |
| 1.0.1 wczytuje ustawienia 1.0.0 (motyw, własne kolory, czcionki, układ, synchronizacje, ostatnie pliki) | — | zgodne | PASS |
| 1.0.1 przywraca sesję 1.0.0 (3/3 zakładki, aktywna zakładka, brak zmian w dokumentach) | — | zgodne | PASS |
| Czas instalacji aktualizacji | — | 1,6 s | — |

## Aktualizacja 1.0.1 → 1.0.2 (rzeczywista instalacja użytkownika)

Ta sama procedura co dla 1.0.1. Wynik: wersja exe i wpisu deinstalacji 1.0.1 → 1.0.2; `settings.json`, `session.json`, kopie robocze i `.window-state.json` identyczne (SHA-256); wartość domyślna `.md`, UserChoice, `OpenWithProgids`, ProgID, wpis `Applications` – bez zmian; skrót w menu Start zachowany; skrót na pulpicie utworzony przez tryb cichy usunięty (nie istniał wcześniej). Wersja 1.0.2 wczytuje ustawienia 1.0.1 – w tym zapisane wcześniej zmiany kolorów motywu Deep Dark jako zmiany motywu wbudowanego – oraz przywraca sesję (3/3 zakładki, aktywna zakładka). E2E na zaktualizowanej instalacji: 29/29 PASS.

## Aktualizacja 1.0.2 → 1.0.3 (rzeczywista instalacja użytkownika)

Ta sama procedura. Wynik: wersja exe i wpisu deinstalacji 1.0.2 → 1.0.3; dane użytkownika, stan okna, wartość domyślna `.md`, UserChoice, `OpenWithProgids`, ProgID i wpis `Applications` – bez zmian; skrót w menu Start zachowany; skrót na pulpicie z trybu cichego usunięty (nie istniał wcześniej). Wersja 1.0.3 wczytuje ustawienia (motyw, zmiany kolorów, czcionki, układ, synchronizacje, ostatnie pliki) i przywraca sesję (1/1 zakładka, aktywna zakładka) z kopii danych – wszystkie sprawdzenia PASS.

## Uwaga o stabilności testu D5 (1.0.4)

Podczas pełnego przebiegu na buildzie 1.0.4 test D5 raz (1 z 5 uruchomień) wykazał utratę zaznaczenia w podglądzie, gdy zaznaczenie powstawało przy fokusie wciąż w edytorze. Przyczyna: wyścig przy przekazywaniu fokusu (edytor resetował zaznaczenie dokumentu). Poprawka w `PreviewPane.tsx` przywraca zaznaczenie podglądu, jeśli zostało wyczyszczone, a fokus pozostał w podglądzie. Po poprawce: D5 5/5 PASS z rzędu, pełny zestaw 30/30 PASS.

## Instalator 1.0.5 – pierwsza instalacja i aktualizacja

Test na izolowanym produkcie testowym („MDE Installer Test”, identyfikator `pl.pawelkowalczuk.markdowneditor.installertest`, wersje 0.9.0 i 0.9.1) zbudowanym tym samym skryptem `scripts/build-installer.mjs` – bez wpływu na instalację użytkownika. Strony instalatora obsługiwane komunikatami okien (`scripts/click-button.ps1`, `set-edit-text.ps1`), zrzuty okien (`capture-window.ps1`).

| Scenariusz | Oczekiwane | Wynik |
|---|---|---|
| Pierwsza instalacja 0.9.0 | strona powitalna, wybór folderu (jak dotychczas), instalacja w wybranym folderze `C:\Users\Public\MDE-installer-test\Inna lokalizacja ąę`, strona końcowa z zaznaczonymi „Uruchom” i „Utwórz skrót na pulpicie” | PASS |
| Aktualizacja 0.9.0 → 0.9.1 | po stronie powitalnej strona „Aktualizacja” (wersja 0.9.0 → 0.9.1, dotychczasowy folder, informacja o zachowaniu danych) z przyciskiem „Aktualizuj”; brak pytania o odinstalowanie; brak strony wyboru folderu; instalacja w tym samym folderze; „Utwórz skrót na pulpicie” niezaznaczone (skrót nie istniał) | PASS |
| Zachowanie danych i rejestracji przy aktualizacji | `settings.json`, `session.json`, kopia robocza – identyczne (SHA-256); ProgID, `OpenWithProgids`, folder w rejestrze, skrót w menu Start – bez zmian; domyślny folder nie został utworzony; rejestracje prawdziwej aplikacji nienaruszone | PASS |
| Zaktualizowana aplikacja wczytuje dane | aktywny motyw własny „Motyw testowy aktualizacji” (akcent #AA5500), zapisana zmiana motywu Deep Dark, ostatnie pliki, propozycja odzyskania kopii roboczej | PASS |
| Ponowna instalacja tej samej wersji | strona „Ponowna instalacja” z przyciskiem „Zainstaluj” (etykietę skrócono po teście – wcześniejsza „Zainstaluj ponownie” nie mieściła się w przycisku) | PASS |
| Instalacja starszej wersji (0.9.0 na 0.9.1) | standardowa strona Tauri z wyborem odinstalowania (bez zmian) | PASS |
| Sprzątanie | deinstalacja produktu testowego usuwa jego pliki, wpisy i klucze skojarzeń; klucze aplikacji użytkownika i inne programy w `OpenWithProgids` bez zmian | PASS |

Instalator 1.0.5 zawiera te zmiany (6 znaczników `MdeUpdate` w skrypcie, plik w `bundle/nsis` identyczny z wynikiem `makensis` po zmianach). Na komputerze użytkownika wersja 1.0.5 nie była instalowana w ramach testów (zainstalowana pozostaje 1.0.3).
