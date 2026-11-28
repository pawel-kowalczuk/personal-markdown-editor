# Testy i wyniki

Środowisko: Windows 10 Home 19045, i7-6700K (4C/8T), 32 GB RAM, WebView2 158.0.4370.45, skalowanie 100%. Data: 2026-11-28.

## Uruchamianie

```powershell
npm test                      # Vitest (73 testy: mapowanie zaznaczeń, komendy, ustawienia, URL, render)
npm run test:rust             # cargo test (16 testów: zapis, kodowania, konflikty, blokady, junction, mdasset)
npm run testdata              # dane wydajnościowe w test-data/generated
node tests/e2e/run.mjs        # 24 scenariusze WebDriver na prawdziwej aplikacji (MDE_EXE = inny exe)
node tests/e2e/perf.mjs       # pomiary wydajności
node tests/e2e/screens.mjs    # zrzuty do kontroli wizualnej
```
E2E wymaga `tauri-driver` (`cargo install tauri-driver`) i `msedgedriver.exe` w wersji WebView2 w `tests/e2e/.work/driver/`. Wszystkie testy plikowe działają na fiksturach w `tests/e2e/.work` z osobnym katalogiem danych (`MDE_DATA_DIR`).

## Wyniki

| Zestaw | Wynik |
|---|---|
| Vitest (jednostkowe/integracyjne, jsdom) | **73/73 PASS** |
| cargo test | **16/16 PASS** |
| E2E na buildzie release (`target/release`) | **24/24 PASS** |
| E2E na aplikacji zainstalowanej instalatorem | **24/24 PASS** |

## Powiązanie wymagań z testami

| Wymaganie | Test | Status |
|---|---|---|
| A: otwieranie/edycja/zapis, BOM, CRLF, polskie znaki, brak zmian po otwarciu | E2E A1, Rust roundtrip_preserves_bom_and_crlf, decode_variants | PASS |
| A: zakładki, gwiazdka, cofanie po przełączeniu, znikanie gwiazdki, duplikat wielkości liter | E2E A2 | PASS |
| A: zamykanie niezapisanych (Zapisz/Nie zapisuj/Anuluj), zapisz wszystko | E2E A3 | PASS |
| A: błędy zapisu, tylko do odczytu, plik zablokowany | E2E A4, Rust readonly/locked/missing_directory | PASS |
| A: anulowanie wyboru lokalizacji (Save As) | logika w kodzie; natywny dialog nieobsługiwany przez WebDriver | NOT RUN |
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
| D: zaznaczenie edytor→podgląd (15 przypadków, powtórzenia, kierunek odwrotny, fokus) | E2E D1, Vitest selection (27) | PASS |
| D: zaznaczenie podgląd→edytor (12 przypadków × 2 kierunki) | E2E D2 | PASS |
| D: mysz, klawiatura, brak pętli, po edycji, po przełączeniu | E2E D3 | PASS |
| D: przewijanie w obu kierunkach, stabilność, wyłączenie | E2E D4 | PASS |
| E: motywy, nadpisania per motyw, walidacja HEX, przywracanie, panele, trwałość | E2E E1 | PASS |
| E: przywracanie sesji | E2E E2 | PASS |
| E: skróty i kontekst pól tekstowych | E2E E3 | PASS |
| E: kontrola wizualna | zrzuty `tests/e2e/screens.mjs`; poprawiono 4 usterki | PASS (ręcznie) |
| E: skalowanie 125% / 150% | wymaga zmiany ustawień ekranu użytkownika | BLOCKED |
| F: skrypty, aktywny HTML, schematy URL, brak żądań sieciowych, brak API Tauri | E2E F1, Vitest url policy | PASS |
| F: obrazy lokalne poza obszarem, ../, junction | E2E F2, Rust asset_resolution_* | PASS |
| F: działanie bez internetu | brak żądań sieciowych (F1), fonty lokalne; fizyczne odłączenie sieci nie wykonane | NOT RUN |
| G: build produkcyjny, instalator | `tauri build` → NSIS 4,15 MB | PASS |
| G: instalacja, uruchomienie zainstalowanej wersji | instalacja `/S` (per user), E2E 24/24 na zainstalowanym exe | PASS |
| G: rejestracja .md bez zmiany domyślnej | rejestr przed/po: domyślny program bez zmian, wpis OpenWithProgids dodany | PASS |
| G: otwieranie z Eksploratora (komenda ProgID), spacje i polskie znaki, istniejące okno, przywracanie z minimalizacji | test ręczny skryptem PowerShell + E2E G1 | PASS |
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
- Natywne okna Windows (Otwórz/Zapisz jako) nie są dostępne dla WebDriver.
