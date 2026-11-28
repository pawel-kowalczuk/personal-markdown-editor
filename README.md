# Markdown editor by Paweł Kowalczuk

Lokalny, szybki edytor plików Markdown dla Windows 10/11 (x64) oraz macOS na komputerach Apple Silicon z podglądem na żywo i dwukierunkową synchronizacją zaznaczenia oraz przewijania. Działa bez internetu, kont i subskrypcji. Pracuje bezpośrednio na plikach `.md` na dysku — nie ma własnego formatu ani bazy danych.

Wersja: **1.0.8** · Instalatory: [`release/windows/`](release/windows/), [`release/macos/`](release/macos/) · Dokumentacja techniczna: [`docs/TECHNICAL.md`](docs/TECHNICAL.md) · macOS: [`docs/MACOS.md`](docs/MACOS.md) · Testy: [`docs/TESTING.md`](docs/TESTING.md)

## Funkcje

- **Edytor źródłowy** (CodeMirror 6): kolorowanie składni Markdown i bloków kodu, wyszukiwanie i zamiana, cofanie/ponawianie, zawijanie i numery wierszy (przełączane), kontynuacja list Enterem (Enter w pustym elemencie kończy listę), wcięcia Tab/Shift+Tab, konfigurowalna czcionka, rozmiar i wysokość wiersza.
- **Pasek formatowania**: pogrubienie, kursywa, przekreślenie, H1–H6, listy punktowane/numerowane/checklisty, cytat, kod w tekście, blok kodu (z opcjonalnym językiem), link (okno z tekstem i adresem), linia pozioma. Działa na zaznaczeniu (także wielowierszowym) lub w miejscu kursora, ponowne użycie usuwa formatowanie, wszystko w historii cofania.
- **Podgląd na żywo** (CommonMark + GFM): nagłówki, listy (zagnieżdżone, checklisty), cytaty, linki, tabele, kod z kolorowaniem, obrazy lokalne, przypisy, front matter YAML oraz bezpieczny podzbiór HTML/CSS (np. kolory `<span style="color:…">`, `<br>`, `<u>`, `<mark>`, `<kbd>`, `<details>`, wyrównanie `<div align>`). Zdalne obrazy ładowane dopiero po kliknięciu „Załaduj”. Linki zewnętrzne otwierają się w domyślnej przeglądarce.
- **Dwukierunkowa synchronizacja**: zaznaczenie tekstu w edytorze wyróżnia ten sam tekst w podglądzie i odwrotnie (z dokładnością do znaków, także w tabelach, kodzie, linkach, z emoji, encjami i znakami ucieczki); przewijanie dopasowane do rzeczywistych wysokości bloków. Obie synchronizacje można wyłączyć niezależnie.
- **Interaktywne checklisty**: kliknięcie pola w podglądzie zmienia `[ ]`/`[x]` w źródle (z cofaniem; bez automatycznego zapisu).
- **Struktura dokumentu**: hierarchia nagłówków (także Setext), zwijanie sekcji, wyróżnienie bieżącej sekcji, kliknięcie przenosi edytor i podgląd.
- **Pliki i foldery**: drzewo z leniwym wczytywaniem, wyszukiwanie po nazwie, tworzenie/zmiana nazwy/usuwanie do Kosza, „Pokaż w Eksploratorze”, kopiowanie ścieżki, przeciąganie plików i folderów z Eksploratora, ostatnie pliki i foldery, automatyczne odświeżanie.
- **Zakładki**: przycisk „+” za ostatnią zakładką (nowy dokument jednym kliknięciem), przeciąganie kolejności, zamykanie (pojedynczo, pozostałe, wszystkie), gwiazdka przy niezapisanych (`plik.md*`), zachowanie historii cofania, kursora i przewinięcia.
- **Bezpieczny zapis**: plik tymczasowy + atomowa zamiana systemowa, weryfikacja wersji na dysku tuż przed zapisem, zachowanie kodowania (UTF-8 z BOM/bez BOM) i zakończeń wierszy (LF/CRLF), brak zapisu niezmienionej treści.
- **Zmiany zewnętrzne** (np. przez agentów AI): automatyczne odświeżenie niezmienionego dokumentu, czytelny konflikt przy lokalnych zmianach (wczytaj / zachowaj / zapisz jako / nadpisz), informacja o usunięciu lub przeniesieniu pliku.
- **Sesja i odzyskiwanie**: przywracanie folderu, zakładek i pozycji; kopie robocze niezapisanych dokumentów (także nigdy niezapisanych) co 3 s w katalogu danych aplikacji i ich odzyskanie po awarii.
- **Wygląd**: wbudowane motywy Deep Dark (domyślny) i Dark oraz własne motywy; edycja wszystkich kolorów (selektor + HEX) z podglądem na żywo i zapisem przyciskiem „Zapisz zmiany”, „Zapisz jako nowy motyw…”, zmiana nazwy i usuwanie motywów własnych, przywracanie domyślnych kolorów motywów wbudowanych; czcionki Inter i JetBrains Mono dołączone do aplikacji (obie dostępne także dla edytora).
- **Integracja z Windows**: instalator NSIS, skrót w menu Start (opcjonalnie na pulpicie), skojarzenie `.md` („Otwórz za pomocą”), jedna instancja (kolejne pliki z Eksploratora otwierają się jako zakładki), poprawne zakończenie procesu po zamknięciu.

## Instalacja

1. Uruchom najnowszy instalator z `release/windows/` (obecnie `Markdown editor by Paweł Kowalczuk_1.0.8_x64-setup.exe`; wszystkie wydania i ich sumy kontrolne: [`release/RELEASES.md`](release/RELEASES.md)). Aktualizacja wcześniejszej wersji: zamknij aplikację i uruchom nowy instalator – wyświetli ekran „Aktualizacja” z przyciskiem „Aktualizuj”; program zostanie zaktualizowany w dotychczasowym folderze, a ustawienia, motywy, sesja, kopie robocze i skojarzenia plików zostaną zachowane (od wersji 1.0.5; starsze instalatory pytały o odinstalowanie i folder – należało wybrać opcje domyślne).
2. Instalator nie wymaga uprawnień administratora (instalacja dla bieżącego użytkownika w `%LOCALAPPDATA%\Programs`).
3. Jeśli w systemie brakuje Microsoft Edge WebView2 (Windows 11 i aktualny Windows 10 mają go wbudowanego), instalator pobierze go z serwerów Microsoft — tylko w tym przypadku potrzebny jest internet.
4. Na ostatniej stronie instalatora można zaznaczyć utworzenie skrótu na pulpicie.

**Podpis cyfrowy:** instalator nie jest podpisany certyfikatem (projekt niekomercyjny, bez płatnego certyfikatu). Windows SmartScreen może wyświetlić ostrzeżenie „System Windows ochronił ten komputer”. Jeśli instalator pochodzi z zaufanego źródła (Twojej kompilacji), wybierz „Więcej informacji” → „Uruchom mimo to”. Nie wyłączaj SmartScreen ani innych zabezpieczeń systemu.

Odinstalowanie: *Ustawienia → Aplikacje → Markdown editor by Paweł Kowalczuk → Odinstaluj* (lub skrót „Uninstall” w menu Start). Ustawienia i kopie robocze pozostają w `%LOCALAPPDATA%\pl.pawelkowalczuk.markdowneditor` — można je usunąć ręcznie.

### macOS (Apple Silicon)

1. Otwórz plik `Markdown editor by Paweł Kowalczuk_1.0.8_aarch64.dmg` z [`release/macos/`](release/macos/) (sumę SHA-256 porównaj z [`release/RELEASES.md`](release/RELEASES.md)) i przeciągnij aplikację do folderu „Aplikacje”.
2. Aplikacja ma bezpłatny podpis ad hoc (bez notaryzacji Apple), więc przy pierwszym uruchomieniu macOS wyświetli ostrzeżenie. Zamknij je, otwórz *Ustawienia systemowe → Prywatność i ochrona*, w sekcji „Ochrona” kliknij **Otwórz mimo to** przy „Markdown editor by Paweł Kowalczuk” i potwierdź. Kolejne uruchomienia działają normalnie. Nie wyłączaj Gatekeepera globalnie.
3. Pliki `.md` można otwierać z Findera (*Otwórz za pomocą*, przeciągnięcie na ikonę w Docku) – kolejne pliki otwierają się jako zakładki w istniejącym oknie. Aplikacja nie zmienia programu domyślnego; aby ją ustawić: *Finder → Informacje (⌘I) o pliku .md → Otwórz za pomocą → Zmień wszystkie…*.
4. Skróty używają ⌘ zamiast Ctrl (np. ⌘S, ⌘⇧S, ⌘W); wyjątki: ⌃Tab / ⌃⇧Tab – zakładki, ⇧⌘Z – ponów, ⌥⌘F – znajdź i zamień, ⌘Q – zakończ (z pytaniem o niezapisane zmiany). Dane: `~/Library/Application Support/pl.pawelkowalczuk.markdowneditor`.

## Ustawienie jako domyślnego edytora `.md`

Aplikacja rejestruje się jako program obsługujący `.md`/`.markdown`, ale nie zmienia na siłę domyślnych skojarzeń. Aby ustawić ją jako domyślną:

1. Kliknij prawym przyciskiem dowolny plik `.md` w Eksploratorze → **Otwórz za pomocą** → **Wybierz inną aplikację**.
2. Wybierz **Markdown editor by Paweł Kowalczuk**, zaznacz **Zawsze używaj tej aplikacji do otwierania plików .md** i kliknij OK.

Alternatywnie: *Ustawienia → Aplikacje → Aplikacje domyślne → Wybierz domyślne aplikacje według typu pliku → `.md`*.

## Podstawowa obsługa

- **Plik → Otwórz folder…** (Ctrl+Shift+O) pokazuje drzewo plików w lewym panelu; pliki otwierają się kliknięciem. Prawy przycisk w drzewie: nowy plik/folder, zmiana nazwy (F2), usuwanie do Kosza (Delete), kopiowanie ścieżki, Eksplorator.
- Pliki i foldery można też przeciągnąć z Eksploratora do okna.
- Panele zmieniają szerokość przez przeciąganie separatorów. Panel boczny, strukturę dokumentu, edytor i podgląd można ukrywać (menu **Widok**, przyciski na pasku stanu po prawej, Ctrl+\\, Ctrl+Alt+1/2/3). Edytora i podglądu nie da się ukryć jednocześnie.
- Zaznacz tekst w edytorze lub podglądzie — odpowiadający fragment wyróżni się w drugim panelu. Nowe zaznaczenie zastępuje poprzednie w obu panelach; kliknięcie w podglądzie usuwa wyróżnienia.
- Konflikty zmian zewnętrznych pokazuje pasek nad edytorem; zamknięcie paska nie jest zgodą na nadpisanie pliku.
- **Ustawienia** (Ctrl+,): motyw, kolory (kliknij próbkę lub wpisz HEX), czcionki, rozmiary, wysokość wiersza, zawijanie, numery wierszy, synchronizacje, przywracanie sesji.
- **Motywy** (Ustawienia → Kolory): kolory są pogrupowane według miejsc w oknie (Interfejs aplikacji, Tekst i zaznaczenie, Edytor, Podgląd dokumentu, Bloki kodu, Komunikaty); najechanie na nazwę koloru pokazuje, gdzie jest używany. Wybierz edytowany motyw, zmień kolory (zmiany aktywnego motywu widać od razu) i kliknij **Zapisz zmiany** albo **Odrzuć zmiany**. **Zapisz jako nowy motyw…** tworzy kopię pod własną nazwą, nie zmieniając motywu źródłowego. Motywy własne mają przyciski **Zmień nazwę…** i **Usuń motyw…**; wbudowane Dark i Deep Dark – **Przywróć domyślne kolory**. Przy zamykaniu ustawień lub zmianie motywu z niezapisanymi zmianami aplikacja zapyta: Zapisz / Odrzuć / Anuluj.

## Skróty klawiaturowe

| Działanie | Skrót | Działanie | Skrót |
|---|---|---|---|
| Nowy dokument | Ctrl+N | Pogrubienie | Ctrl+B |
| Otwórz plik | Ctrl+O | Kursywa | Ctrl+I |
| Otwórz folder | Ctrl+Shift+O | Przekreślenie | Ctrl+Shift+X |
| Zapisz | Ctrl+S | Kod w tekście | Ctrl+E |
| Zapisz jako | Ctrl+Shift+S | Blok kodu | Ctrl+Shift+C |
| Zapisz wszystko | Ctrl+Alt+S | Link | Ctrl+K |
| Zamknij zakładkę | Ctrl+W / Ctrl+F4 | Nagłówek 1–6 | Ctrl+1 … Ctrl+6 |
| Następna / poprzednia zakładka | Ctrl+Tab / Ctrl+Shift+Tab | Lista punktowana / numerowana / checklista | Ctrl+Shift+8 / 7 / 9 |
| Cofnij / Ponów | Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) | Cytat | Ctrl+Shift+Q |
| Wytnij / Kopiuj / Wklej | Ctrl+X / Ctrl+C / Ctrl+V | Panel boczny | Ctrl+\\ |
| Zaznacz wszystko | Ctrl+A | Tylko edytor / oba / tylko podgląd | Ctrl+Alt+1 / 2 / 3 |
| Szukaj | Ctrl+F | Zawijanie wierszy | Alt+Z |
| Szukaj i zamień | Ctrl+H | Ustawienia | Ctrl+, |
| Menu | F10, Alt+P/E/F/W/O | Lista skrótów | F1 |

## Wymagania systemowe

- Windows 10 (1809+) lub Windows 11, x64; albo macOS 14+ na Apple Silicon (testowane na macOS 26).
- Microsoft Edge WebView2 Runtime (instalowany automatycznie, jeśli brak).
- ok. 30 MB miejsca na dysku.

## Znane ograniczenia

- Instalator nie jest podpisany cyfrowo (ostrzeżenie SmartScreen przy pierwszym uruchomieniu instalatora). Aplikacja macOS ma tylko podpis ad hoc bez notaryzacji (jednorazowe „Otwórz mimo to” w ustawieniach Prywatności i ochrony).
- Zapis obsługuje kodowania UTF-8 i UTF-8 z BOM. Pliki UTF-16 oraz pliki nie-UTF-8 (otwierane bezstratnie jako Windows-1250) można edytować, ale zapis wymaga zgody na konwersję do UTF-8.
- Mieszane zakończenia wierszy w jednym pliku są ujednolicane przy zapisie (aplikacja informuje o tym po otwarciu).
- HTML w dokumentach jest renderowany tylko w bezpiecznym zakresie (lista dozwolonych znaczników, atrybutów i właściwości CSS); skrypty, style globalne, ramki, SVG i formularze są pokazywane jako tekst, komentarze HTML są ukrywane. Blok HTML na najwyższym poziomie dokumentu nie obejmuje następujących po nim bloków Markdown (np. `<div align="center">`, pusta linia, nagłówek Markdown – nagłówek nie zostanie wyśrodkowany).
- Synchronizacja przewijania dla bardzo długich, zawijanych wierszy opiera się na szacowanych przez CodeMirror wysokościach wierszy poza widokiem — możliwe niewielkie odchylenia.
- Wykrywanie zmian zewnętrznych minimalizuje, lecz nie eliminuje całkowicie wyścigów z innymi programami zapisującymi plik w tej samej chwili co aplikacja.
- Poza zakresem wersji 1.0: tryb jasny, eksport (PDF/DOCX), edytor tabel, wstawianie obrazów, integracje zewnętrzne.

Szczegóły wyników testów i pomiarów: [`docs/TESTING.md`](docs/TESTING.md).
