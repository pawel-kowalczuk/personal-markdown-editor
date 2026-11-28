# Changelog

## 1.0.8 — 2026-11-28

### Zmieniono (Windows i macOS)
- Okno ustawień otwiera się wyśrodkowane w poziomie i w pionie względem okna aplikacji; środek pionowy wyznacza najwyższa sekcja („Kolory”), dzięki czemu górna krawędź okna nie zmienia położenia przy przełączaniu zakładek (wysokość nadal zależy od zawartości zakładki).
- Okno ustawień można przesuwać myszą, przeciągając jego pasek tytułu. Nie da się go wysunąć poza obszar okna aplikacji (także po zmianie rozmiaru okna lub skali); przy wysokiej zakładce okno nie wychodzi poza dolną krawędź (zawartość przewija się).
- Każde ponowne otwarcie ustawień przywraca domyślną, wyśrodkowaną pozycję.

### Testy
- Build testowy ma własny identyfikator aplikacji (`…markdowneditor.e2e`), więc testy E2E mogą działać przy uruchomionej zainstalowanej aplikacji, bez przekazywania do niej uruchomienia.

## 1.0.7 — 2026-11-28

Pierwsza wersja dla macOS (Apple Silicon, ARM64) – ten sam kod źródłowy i ten sam numer wersji co instalator Windows.

### Dodano (macOS)
- Pakiet DMG z aplikacją podpisaną ad hoc (bez notaryzacji), skojarzenie `.md`/`.markdown` na liście „Otwórz za pomocą” bez przejmowania programu domyślnego (`LSHandlerRank = Alternate`).
- Otwieranie dokumentów z Findera (Apple Event): kolejne pliki otwierają się jako zakładki w istniejącym oknie.
- Menu systemowe macOS (Ukryj, Zakończ ⌘Q z pytaniem o niezapisane zmiany, Edycja dla pól tekstowych, Okno); skróty z ⌘ (⌃Tab – zakładki, ⇧⌘Z – ponów, ⌥⌘F – znajdź i zamień) i etykiety ⌘⇧⌥ w menu, podpowiedziach i liście skrótów.
- Bezpieczny zapis na macOS: atomowe `rename(2)` z zachowaniem uprawnień, ACL i atrybutów rozszerzonych (np. tagów Findera); nowy plik nigdy nie nadpisuje pliku, który pojawił się w międzyczasie; Kosz przez `NSFileManager` (bez prośby o uprawnienia Findera); lista fontów systemowych z CoreText.
- Workflow GitHub Actions `macOS (ręcznie)` – kompilacja, testy jednostkowe, testy E2E działającej aplikacji w WKWebView, budowa i weryfikacja DMG; uruchamiany wyłącznie ręcznie.

### Zmieniono
- Mechanizmy testowe (hooki `window.__MDE__`, zmiana folderu danych, serwer WebDriver) są kompilowane tylko do buildu testowego (`npm run build:e2e`); instalator Windows i DMG ich nie zawierają (dotąd w wersji Windows były obecne, ale nieaktywne bez zmiennej `MDE_TEST`).
- Kod zależny od systemu wydzielony (`src/app/platform.ts`, ścieżki POSIX w `src/markdown/urls.ts`, `#[cfg]` w Rust). Działanie wersji Windows bez zmian.
- Testy E2E mogą korzystać z wbudowanego serwera WebDriver (`MDE_DRIVER=embedded`) także w Windows.

## 1.0.6 — 2026-11-28

### Zmieniono
- Ustawienia → Kolory: kolory w trzech kolumnach (szersze okno ustawień, ciaśniejsze odstępy), dzięki czemu przy standardowym rozmiarze okna aplikacji cała strona mieści się bez przewijania; w wąskich oknach układ automatycznie przechodzi na dwie kolumny.
- Tooltipy mają domyślnie nieco jaśniejsze tło (Deep Dark #303036, Dark #383838) i jaśniejszy tekst, przez co odróżniają się od menu i okien.

### Dodano
- Opcja „Tło tooltipów” w grupie „Interfejs aplikacji” (z podpowiedzią). Istniejące motywy własne otrzymują wartość domyślną swojego motywu bazowego.

## 1.0.5 — 2026-11-28

### Zmieniono
- Uproszczona aktualizacja: jeśli instalator wykryje zainstalowaną wcześniejszą wersję, zamiast pytania o odinstalowanie i wyboru folderu pokazuje ekran „Aktualizacja” (wersja zainstalowana, nowa wersja, dotychczasowa lokalizacja) z przyciskiem „Aktualizuj”. Pliki programu są zastępowane w miejscu – folder instalacji, ustawienia, motywy, sesja, kopie robocze i skojarzenia plików pozostają bez zmian. Pole „Utwórz skrót na pulpicie” przy aktualizacji jest zaznaczone tylko wtedy, gdy skrót już istnieje. Ta sama wersja: ekran „Ponowna instalacja”. Pierwsza instalacja i instalacja starszej wersji działają jak dotychczas.
- Budowanie instalatora: `npm run bundle` (`scripts/build-installer.mjs`) – Tauri generuje skrypt NSIS, skrypt nanosi zmiany przepływu aktualizacji i kompiluje instalator ponownie.
- Rejestracja skojarzeń w instalatorze korzysta z identyfikatora aplikacji (bez zmian w zapisywanych kluczach).

## 1.0.4 — 2026-11-28

### Dodano
- Przycisk „+” na pasku zakładek, bezpośrednio za ostatnią zakładką: jednym kliknięciem tworzy nowy dokument na końcu paska i otwiera go w aktywnej zakładce z kursorem w edytorze (podpowiedź: „Nowy dokument”, Ctrl+N). Przycisk jest widoczny tylko przy co najmniej jednym otwartym dokumencie; bez dokumentów pozostaje ekran z przyciskiem „Nowy dokument”.

### Poprawiono
- Zaznaczenie w podglądzie wykonane, gdy fokus był jeszcze w edytorze, mogło sporadycznie znikać podczas przekazywania fokusu – jest teraz przywracane.

## 1.0.3 — 2026-11-28

### Zmieniono
- Ustawienia → Kolory: kolory są pogrupowane według miejsc w oknie – **Interfejs aplikacji**, **Tekst i zaznaczenie** (wspólne), **Edytor** (dawniej „Składnia Markdown”, teraz razem z tłem edytora i aktywnym wierszem), **Podgląd dokumentu**, **Bloki kodu (edytor i podgląd)**, **Komunikaty**. Po najechaniu na nazwę koloru (i nazwę grupy) pojawia się podpowiedź z opisem, gdzie dokładnie kolor jest używany. Kilka nazw doprecyzowano (np. „Separatory i obramowania”, „Element aktywny / zaznaczony”, „Pola i przyciski”, „Tło kodu i tabel”). Kolory i zapisane motywy nie zmieniły się.

## 1.0.2 — 2026-11-28

### Dodano
- Motywy własne: „Zapisz jako nowy motyw…” zapisuje zmodyfikowaną paletę pod własną nazwą bez zmiany motywu źródłowego; motywy własne można edytować, zapisywać, zmieniać im nazwy i usuwać (usunięcie aktywnego motywu przełącza na jego motyw bazowy). Motywy własne są dostępne w ustawieniach (Wygląd, Kolory) i w menu Widok → Motyw.
- Pytanie „Zapisz / Odrzuć / Anuluj” przy zamykaniu ustawień, przełączaniu motywu (ustawienia, menu) i przejściu do edycji innego motywu, jeśli są niezapisane zmiany kolorów.

### Zmieniono
- Zmiany kolorów nie są już zapisywane automatycznie: są widoczne na żywo i zapisywane przyciskiem „Zapisz zmiany” (lub odrzucane przyciskiem „Odrzuć zmiany”).
- „Przywróć domyślne kolory” jest dostępne tylko dla wbudowanych motywów Dark i Deep Dark (wstawia kolory domyślne, zapis przyciskiem „Zapisz zmiany”). Motywów wbudowanych nie można usuwać ani zmieniać ich nazw.
- Wybór czcionek jest listą rozwijaną (czcionki dołączone do aplikacji i zainstalowane w systemie); lista czcionek edytora źródłowego zawiera Inter. Wcześniej pole z podpowiedziami filtrowało listę po bieżącej wartości, przez co Inter nie był widoczny dla edytora.

## 1.0.1 — 2026-11-28

### Zmieniono
- Podgląd interpretuje bezpieczne znaczniki HTML i style CSS zamiast pokazywać je jako kod (np. `<span style="color:orange">`, `<br>`, `<u>`, `<mark>`, `<kbd>`, `<div align="center">`, `<details>`, tabele HTML). HTML jest budowany z listy dozwolonych znaczników, atrybutów i właściwości CSS (bez `url()`, pozycjonowania, atrybutów zdarzeń, `id`/`class`); `<script>`, `<style>`, `<iframe>`, `<svg>`, formularze itp. nadal są pokazywane jako nieaktywny tekst. Linki i obrazy w HTML podlegają tym samym zasadom co w Markdown. Tekst wewnątrz znaczników HTML uczestniczy w synchronizacji zaznaczenia.
- Nowe zaznaczenie w edytorze lub podglądzie zastępuje poprzednie w obu panelach: zaznaczenie w podglądzie usuwa wcześniejsze zaznaczenie edytora, kliknięcie w podglądzie czyści wyróżnienia, a każde nowe zaznaczenie w edytorze (mysz, klawiatura, wyszukiwanie) usuwa wyróżnienie pochodzące z podglądu.

## 1.0.0 — 2026-11-28

Pierwsze wydanie. Instalator w `release/` zawiera wszystkie poprawki z testów (m.in. ikony drzewa, widoczność zaznaczenia, warstwy menu/okien, rejestracja .md bez zmiany programu domyślnego, polskie komunikaty instalatora).

### Dodano
- Edytor Markdown (CodeMirror 6): kolorowanie składni i bloków kodu, wyszukiwanie/zamiana, cofanie/ponawianie, zawijanie i numery wierszy, kontynuacja list, wcięcia, konfigurowalna typografia.
- Pasek formatowania: pogrubienie, kursywa, przekreślenie, H1–H6, listy (punktowana, numerowana, checklista), cytat, kod w tekście, blok kodu z językiem, link, linia pozioma — kontekstowo, wielowierszowo, z przełączaniem i historią cofania.
- Podgląd CommonMark + GFM z kolorowaniem kodu, tabelami, checklistami, obrazami lokalnymi, przypisami i front matter; zdalne obrazy tylko po kliknięciu.
- Dwukierunkowa synchronizacja zaznaczenia (na poziomie znaków) i przewijania (wg pozycji źródłowych bloków), niezależnie wyłączane.
- Interaktywne checklisty w podglądzie.
- Panel struktury dokumentu ze zwijaniem i wyróżnieniem bieżącej sekcji.
- Drzewo plików (leniwe, wirtualizowane), wyszukiwanie po nazwie, operacje na plikach i folderach (Kosz), przeciąganie z Eksploratora, ostatnie pliki/foldery.
- Zakładki z przeciąganiem kolejności i zamykaniem (pojedynczo/pozostałe/wszystkie), gwiazdka niezapisanych zmian.
- Bezpieczny zapis (plik tymczasowy + ReplaceFileW, weryfikacja sygnatury), zachowanie BOM i LF/CRLF, obsługa plików tylko do odczytu i zablokowanych.
- Wykrywanie zmian zewnętrznych: automatyczne odświeżanie, konflikty, usunięcie/przeniesienie pliku.
- Przywracanie sesji i kopie robocze niezapisanych dokumentów z odzyskiwaniem po awarii.
- Motywy Deep Dark (domyślny) i Dark, pełna edycja kolorów per motyw, ustawienia czcionek; fonty Inter i JetBrains Mono w paczce.
- Integracja z Windows: instalator NSIS (per użytkownik), skojarzenia `.md`, jedna instancja z przekazywaniem plików, menu Start/pulpit.
