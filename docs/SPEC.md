# Projekt: Markdown editor by Paweł Kowalczuk

> Specyfikacja projektowa przekazana przez zleceniodawcę (2026-11-28). Dokument zachowany jako punkt odniesienia do weryfikacji kompletności realizacji; przed upublicznieniem repozytorium zanonimizowano jedną wzmiankę o środowisku pracy (nazwę dotychczas używanego programu).

## 1. Cel i oczekiwany rezultat

Zaprojektuj, zaimplementuj, przetestuj i przygotuj do instalacji kompletną aplikację desktopową do edycji plików Markdown.

**Nazwa aplikacji:** Markdown editor by Paweł Kowalczuk  
**Wersja początkowa:** 1.0.0  
**Platforma:** Windows 10 i Windows 11, x64  
**Przeznaczenie:** prywatny, codzienny użytek

Aplikacja ma zastąpić obecnie wykorzystywany edytor Markdown, zachowując jego najbardziej przydatne funkcje, eliminując zbędne elementy oraz poprawiając komfort pracy.

Głównym zastosowaniem będzie tworzenie, edytowanie i przeglądanie dokumentacji, notatek, specyfikacji projektowych oraz plików Markdown generowanych przez agentów AI.

Priorytety projektu, w kolejności ważności:

1. Bezpieczeństwo dokumentów i niezawodność zapisu.
2. Poprawność działania wszystkich wymaganych funkcjonalności.
3. Wydajność i responsywność aplikacji.
4. Ergonomia codziennej pracy.
5. Spójność i jakość wizualna interfejsu.
6. Prostota architektury i możliwość dalszego rozwoju.

Aplikacja musi działać lokalnie, bez połączenia z internetem, serwera, kont użytkowników, abonamentów i płatnych usług.

Oczekuję kompletnej aplikacji oraz gotowego instalatora Windows. Zadanie nie kończy się na przygotowaniu planu, prototypu, makiety, aplikacji działającej w przeglądarce ani uruchomieniu projektu w trybie deweloperskim.

## 2. Technologie i architektura

Preferowany zestaw technologii:

- Tauri 2 – aplikacja desktopowa, integracja z Windows, obsługa lokalnych plików i instalator.
- React i TypeScript – interfejs użytkownika oraz logika aplikacji.
- CodeMirror 6 – silnik edytora Markdown.
- Remark, Remark GFM oraz kompatybilne biblioteki renderujące – parsowanie i wyświetlanie Markdown.
- Lucide Icons – ikony interfejsu.
- CSS Custom Properties – motywy i personalizacja wyglądu.
- Rust – operacje backendowe wymagające integracji z systemem, bezpieczeństwa lub niezawodności.

Korzystaj z aktualnych, stabilnych i wzajemnie kompatybilnych wersji bibliotek. Zapisz konkretne wersje zależności w odpowiednich plikach projektu i lockfile'ach, aby zapewnić powtarzalność procesu budowania.

Wykorzystuj gotowe biblioteki i oficjalne pluginy Tauri tam, gdzie rozwiązują wymagane problemy.

Jeżeli zastąpienie lub uzupełnienie konkretnej biblioteki jest technicznie uzasadnione, podejmij tę decyzję samodzielnie i krótko ją udokumentuj.

Nie przeprowadzaj rozbudowanych benchmarków ani porównań alternatywnych stosów technologicznych przed rozpoczęciem implementacji.

Zachowaj modularny podział odpowiedzialności:

- Interfejs użytkownika.
- Edytor i operacje formatowania.
- Parser i renderer Markdown.
- Mapowanie pozycji tekstu źródłowego na podgląd.
- Synchronizacja przewijania i zaznaczania.
- Zarządzanie dokumentami i zakładkami.
- Operacje na systemie plików.
- Monitorowanie zmian zewnętrznych.
- Zarządzanie sesją i odzyskiwanie dokumentów.
- Ustawienia i motywy kolorystyczne.

Nie komplikuj architektury na zapas. Nie twórz mikroserwisów, serwera HTTP, własnego systemu pluginów ani rozbudowanych warstw abstrakcji, jeżeli nie są potrzebne.

Nie wykorzystuj płatnych bibliotek, usług zewnętrznych ani zależności wymagających kluczy API.

## 3. Główny układ aplikacji

Interfejs powinien mieć klasyczny układ profesjonalnej aplikacji desktopowej.

### Górna część

- Pasek tytułowy.
- Menu aplikacji.
- Kompaktowy pasek narzędzi formatowania.
- Pasek zakładek otwartych dokumentów.

Menu powinno zapewniać dostęp do operacji na plikach, edycji, ustawień widoku, ustawień aplikacji oraz informacji o aplikacji.

### Lewy panel boczny

- Drzewo katalogów i plików.
- Wyszukiwanie plików.
- Struktura aktualnie otwartego dokumentu (Document Outline).

### Centralny panel

- Edytor źródłowy Markdown.
- Kolorowanie składni.
- Bezpośrednia edycja zwykłego tekstu.

### Prawy panel

- Podgląd sformatowanego dokumentu Markdown aktualizowany na żywo.

### Dolny pasek statusu

- Status zapisania dokumentu.
- Aktualny wiersz i kolumna.
- Kodowanie pliku.
- Liczba słów i znaków.

Umożliwiaj zmianę szerokości paneli poprzez przeciąganie separatorów oraz niezależne ukrywanie panelu bocznego, edytora i podglądu.

Użytkownik powinien móc korzystać wyłącznie z edytora, wyłącznie z podglądu lub z obu paneli jednocześnie.

Nie dopuszczaj do sytuacji, w której ukrycie paneli pozbawia użytkownika możliwości ich ponownego wyświetlenia.

Zapamiętuj ustawienia układu pomiędzy uruchomieniami aplikacji.

## 4. Obsługa plików i katalogów

Aplikacja ma pracować bezpośrednio na rzeczywistych plikach Markdown znajdujących się na dysku.

Nie twórz własnego formatu dokumentów ani bazy danych przechowującej właściwą zawartość plików Markdown.

Zaimplementuj:

- Tworzenie nowych dokumentów.
- Otwieranie istniejących plików Markdown.
- Otwieranie całych folderów.
- Przeglądanie drzewa katalogów.
- Wyszukiwanie plików po nazwie w otwartym katalogu i jego podkatalogach.
- Przechodzenie pomiędzy folderami.
- Tworzenie plików i folderów z poziomu drzewa katalogów.
- Zmianę nazw plików i folderów.
- Usuwanie plików i folderów po potwierdzeniu użytkownika, z wykorzystaniem systemowego kosza. Jeżeli kosz jest niedostępny, nie wykonuj trwałego usunięcia bez odrębnej, jednoznacznej zgody.
- Otwieranie lokalizacji pliku w Eksploratorze Windows.
- Kopiowanie pełnej ścieżki do pliku.
- Przeciąganie plików i folderów z Eksploratora Windows do aplikacji.
- Listę ostatnio otwieranych plików i folderów.
- Automatyczne odświeżanie drzewa katalogów po zmianach dokonanych poza aplikacją.

Drzewo katalogów powinno obsługiwać foldery z dużą liczbą plików bez blokowania interfejsu. Wczytuj zawartość podkatalogów w sposób leniwy, jeżeli jest to uzasadnione.

Nie podążaj bez ograniczeń za dowiązaniami symbolicznymi i punktami połączeń katalogów. Zapobiegaj cyklicznemu przeszukiwaniu systemu plików.

Obsługuj polskie znaki, Unicode, spacje i znaki specjalne dozwolone przez Windows w nazwach plików oraz ścieżkach systemowych.

Domyślnie wykorzystuj UTF-8. Zapewnij obsługę UTF-8 z BOM i bez BOM oraz zachowanie zakończeń wierszy LF i CRLF.

W przypadku innych lub nierozpoznanych kodowań nie dopuszczaj do cichej utraty znaków. Jeżeli kodowanie nie jest obsługiwane, poinformuj użytkownika i nie nadpisuj oryginalnego pliku bez świadomej decyzji o konwersji.

Samo otwarcie dokumentu nie może modyfikować jego zawartości.

## 5. Zakładki i obsługa dokumentów

Umożliwiaj jednoczesne otwieranie wielu dokumentów w osobnych zakładkach.

Zaimplementuj:

- Przełączanie pomiędzy zakładkami.
- Zmianę kolejności zakładek metodą przeciągnij i upuść.
- Zamykanie pojedynczej zakładki.
- Zamykanie wszystkich zakładek.
- Zamykanie pozostałych zakładek.
- Otwieranie pliku z drzewa katalogów.
- Aktywowanie istniejącej zakładki zamiast ponownego otwierania tego samego pliku.
- Zapamiętywanie ostatniej pozycji kursora, zaznaczenia i przewijania poszczególnych dokumentów.
- Zachowanie niezapisanych zmian oraz historii cofania podczas przełączania zakładek.
- Przywracanie otwartych zakładek po ponownym uruchomieniu aplikacji.

Uwzględnij specyfikę ścieżek Windows, w tym różnice wielkości liter, aby ten sam plik nie był przypadkowo otwierany w kilku niezależnych zakładkach.

Każdy dokument zawierający niezapisane zmiany musi mieć gwiazdkę przy nazwie, np. `projekt.md*`.

Gwiazdka powinna znikać po zapisaniu dokumentu lub cofnięciu wszystkich zmian do ostatniej zapisanej wersji.

W przypadku próby zamknięcia niezapisanego dokumentu wyświetl opcje:

- Zapisz.
- Nie zapisuj.
- Anuluj.

Analogiczne zabezpieczenie zastosuj przy zamykaniu wielu zakładek oraz całej aplikacji.

Jeżeli zapis zakończy się błędem lub użytkownik anuluje wybór lokalizacji nowego dokumentu, dokument musi pozostać otwarty.

## 6. Edytor Markdown

Wykorzystaj CodeMirror 6 jako podstawowy silnik edytora.

Edytor powinien zapewniać:

- Kolorowanie składni Markdown.
- Wizualne rozróżnienie nagłówków i znaczników formatowania.
- Kolorowanie bloków kodu dla popularnych języków programowania.
- Standardowe zaznaczanie tekstu.
- Kopiowanie, wycinanie i wklejanie.
- Cofanie i ponawianie zmian.
- Zaznaczanie całego dokumentu.
- Wyszukiwanie tekstu.
- Wyszukiwanie i zamianę tekstu.
- Możliwość włączenia i wyłączenia zawijania wierszy.
- Możliwość włączenia i wyłączenia numeracji wierszy.
- Automatyczne kontynuowanie list podczas naciskania Enter.
- Zakończenie listy po naciśnięciu Enter w pustym elemencie.
- Obsługę wcięć i zagnieżdżonych list.
- Konfigurowalną czcionkę, rozmiar tekstu i wysokość wierszy.

Nie twórz edytora WYSIWYG. Użytkownik ma przez cały czas pracować na rzeczywistej składni Markdown.

Zachowaj naturalne działanie kursora, zaznaczania i skrótów klawiaturowych. Nie implementuj od podstaw mechanizmów dostępnych już w CodeMirror.

## 7. Pasek narzędzi formatowania

Przygotuj kompaktowy pasek narzędzi z czytelnymi ikonami.

### Operacje na dokumentach

- Nowy dokument.
- Otwórz plik.
- Otwórz folder.
- Zapisz.
- Cofnij.
- Ponów.

### Formatowanie tekstu

- Pogrubienie.
- Kursywa.
- Przekreślenie.

### Nagłówki

- H1.
- H2.
- H3.
- H4.
- H5.
- H6.

### Listy

- Lista punktowana.
- Lista numerowana.
- Checklista.

### Pozostałe formatowanie

- Cytat.
- Kod wewnątrz akapitu (inline code).
- Blok kodu.
- Wstawianie linku.
- Wstawianie poziomej linii rozdzielającej (`---`).

Operacje formatowania powinny działać kontekstowo na zaznaczonym tekście lub aktualnej pozycji kursora.

Kliknięcie narzędzia nie może powodować utraty zaznaczonego tekstu.

Jeżeli tekst nie jest zaznaczony, aplikacja powinna wstawić właściwą składnię i umieścić kursor w pozycji umożliwiającej natychmiastowe rozpoczęcie pisania.

Ponowne użycie narzędzia powinno usuwać istniejące formatowanie tam, gdzie jest to uzasadnione.

Zmiana poziomu nagłówka powinna zastępować istniejące oznaczenie nagłówka zamiast dodawać kolejne znaki.

W przypadku list, cytatów i nagłówków uwzględnij formatowanie wielu zaznaczonych wierszy.

Przy wstawianiu linii rozdzielającej zapewnij odpowiednie oddzielenie jej od sąsiednich akapitów, aby nie została przypadkowo zinterpretowana jako nagłówek Setext.

Wstawianie linku powinno wykorzystywać proste, kompaktowe okno z polem tekstu i adresu URL, z uwzględnieniem aktualnego zaznaczenia.

Blok kodu powinien umożliwiać opcjonalne podanie języka bez rozbudowanego kreatora.

Wszystkie operacje formatowania muszą być uwzględniane w historii cofania zmian.

Dodaj podpowiedzi po najechaniu kursorem na ikonę, zawierające nazwę funkcji oraz jej skrót klawiaturowy, jeżeli został przypisany.

## 8. Podgląd sformatowanego Markdown

Prawy panel powinien prezentować dokument z uwzględnieniem jego rzeczywistego formatowania.

Podgląd musi aktualizować się automatycznie podczas edycji tekstu, bez konieczności zapisywania pliku.

Zapewnij obsługę standardu CommonMark i rozszerzeń GitHub Flavored Markdown, w szczególności:

- Nagłówków H1–H6.
- Akapitów.
- Pogrubienia i kursywy.
- Przekreśleń.
- List punktowanych i numerowanych.
- List zagnieżdżonych.
- Checklist.
- Cytatów.
- Linków.
- Tabel.
- Poziomych linii rozdzielających.
- Kodu wewnątrz akapitów.
- Bloków kodu z kolorowaniem składni.
- Obrazów osadzonych w istniejących dokumentach.

Zadbaj o czytelną typografię podglądu, proporcje nagłówków, odstępy między akapitami, wygląd tabel, cytatów, list oraz bloków kodu.

Obsługuj lokalne obrazy i ścieżki względne względem aktualnie otwartego pliku, z uwzględnieniem ograniczeń bezpieczeństwa.

Nie pobieraj automatycznie zdalnych zasobów. Jeżeli dokument zawiera zdalny obraz, wyświetl odpowiedni placeholder i umożliwiaj świadome załadowanie obrazu przez użytkownika.

Linki zewnętrzne powinny otwierać się w domyślnej przeglądarce systemowej po świadomym kliknięciu użytkownika.

Podgląd powinien zachowywać pozycję przewijania i nie przeskakiwać na początek dokumentu po każdej zmianie.

Zastosuj mechanizm ograniczający koszt częstego renderowania, jeżeli jest to potrzebne dla płynności pisania. Nie dopuszczaj do wyświetlania nieaktualnych wyników renderowania po przełączeniu dokumentu.

W przypadku chwilowego błędu renderowania aplikacja powinna zachować ostatni poprawny podgląd lub wyświetlić czytelny komunikat. Kolejna poprawna aktualizacja dokumentu powinna automatycznie przywrócić działający podgląd.

## 9. Dwukierunkowa synchronizacja edytora i podglądu

Jest to jedna z najważniejszych funkcjonalności projektu.

Przed rozbudową interfejsu zaimplementuj i zweryfikuj podstawowy mechanizm mapowania pozycji tekstu źródłowego na tekst wyrenderowanego dokumentu.

Nie jest to osobny etap wymagający mojej akceptacji. Jest to część właściwej implementacji, mająca ograniczyć ryzyko późniejszej przebudowy aplikacji.

### Synchronizacja przewijania

Podczas przewijania dokumentu w edytorze podgląd powinien automatycznie przewijać się do odpowiadającego fragmentu dokumentu.

Analogicznie przewijanie podglądu powinno synchronizować pozycję edytora.

Synchronizacja musi uwzględniać różnice wysokości wynikające z formatowania Markdown. Nie opieraj jej wyłącznie na procentowej pozycji paska przewijania.

Wykorzystaj pozycje źródłowe elementów dokumentu oraz odpowiadające im położenie w podglądzie.

Zapobiegaj:

- Zapętlaniu zdarzeń przewijania.
- Przeskakiwaniu dokumentów.
- Walce obu paneli o pozycję przewijania.
- Niepotrzebnemu przewijaniu podczas wpisywania tekstu.
- Używaniu nieaktualnego mapowania po zmianie dokumentu.

Dodaj możliwość niezależnego włączenia i wyłączenia synchronizacji przewijania.

### Synchronizacja zaznaczania tekstu

Zaznaczenie fragmentu tekstu w edytorze Markdown powinno automatycznie zaznaczać odpowiadający mu fragment tekstu w sformatowanym podglądzie.

Zaznaczenie tekstu w podglądzie powinno analogicznie zaznaczać odpowiadający fragment w edytorze Markdown.

Przykład:

Źródło: `To jest **ważna informacja**.`

Zaznaczenie słów „ważna informacja” w dowolnym panelu powinno wyróżnić te same słowa w drugim panelu.

Mechanizm musi uwzględniać:

- Różnice wynikające z obecności znaczników Markdown.
- Nagłówki.
- Pogrubienie i kursywę.
- Przekreślenia.
- Linki, w tym różnicę między widoczną etykietą a adresem URL.
- Listy i checklisty.
- Cytaty.
- Tabele.
- Kod.
- Zagnieżdżone formatowanie.
- Zaznaczenia części słów.
- Zaznaczenia obejmujące wiele wierszy i akapitów.
- Powtarzające się fragmenty tekstu.
- Polskie znaki, Unicode, emoji i znaki złożone.
- Encje znakowe oraz znaki specjalne poprzedzone znakiem ucieczki.
- Różnice między tekstem źródłowym a tekstem widocznym po renderowaniu.

Wykorzystaj informacje o pozycjach źródłowych dostępne w parserze Markdown oraz własną warstwę mapowania zakresów tekstu.

Samo mapowanie całych bloków lub węzłów drzewa składniowego jest niewystarczające. Mechanizm powinien umożliwiać odwzorowanie zaznaczenia na poziomie znaków i fragmentów tekstu.

Zachowaj powiązanie pozycji źródłowych z końcowym DOM podglądu również po zastosowaniu dodatkowego formatowania i kolorowania składni.

Ujednolić należy sposób interpretacji indeksów znaków pomiędzy parserem, edytorem i DOM, szczególnie w przypadku Unicode.

Nie ograniczaj implementacji do wyszukiwania identycznego ciągu znaków w obu panelach.

Zaznaczenie powinno pozostać widoczne w obu panelach jednocześnie, bez odbierania fokusu aktywnemu panelowi i bez modyfikowania dokumentu.

Wykorzystaj odpowiednie mechanizmy wizualnego wyróżniania zakresów, np. dekoracje CodeMirror i kompatybilny mechanizm podświetlania tekstu w WebView. Nie uzależniaj całego rozwiązania od jednoczesnego utrzymania dwóch natywnych zaznaczeń systemowych.

Wyróżnienie w drugim panelu powinno pojawiać się podczas zaznaczania tekstu, a nie dopiero po wykonaniu dodatkowej czynności.

### Przypadki szczególne

- Jeżeli użytkownik zaznaczy wyłącznie niewidoczne znaczniki formatowania, nie zaznaczaj przypadkowego tekstu w podglądzie.
- Jeżeli zaznaczenie obejmuje tekst i znaczniki formatowania, wyróżnij odpowiadający tekst widoczny w podglądzie.
- Jeżeli zaznaczenie w podglądzie obejmuje kilka różnych elementów formatowania, wyznacz odpowiadający zakres źródłowy w sposób deterministyczny.
- Jeżeli element nie ma jednoznacznego odpowiednika tekstowego, zastosuj bezpieczne, przewidywalne zachowanie bez błędnego zaznaczania innych fragmentów.
- Zmiana dokumentu nie może pozostawiać nieaktualnych zaznaczeń pochodzących z innej wersji tekstu.
- Programowa synchronizacja zaznaczenia nie może wywoływać nieskończonej pętli zdarzeń.
- Samo zaznaczanie tekstu nie może zmieniać statusu zapisania dokumentu.

Dodaj możliwość niezależnego włączenia i wyłączenia synchronizacji zaznaczania.

## 10. Interaktywne checklisty

Checklisty powinny być obsługiwane zarówno w edytorze źródłowym, jak i w sformatowanym podglądzie.

Checkboxy w podglądzie powinny być interaktywne.

Kliknięcie checkboxa powinno zmieniać odpowiedni fragment dokumentu źródłowego pomiędzy:

- `- [ ]` – zadanie niewykonane.
- `- [x]` – zadanie wykonane.

Uwzględnij także inne poprawne warianty składni checklist obsługiwane przez GFM.

Zmiana musi dotyczyć właściwego elementu listy, również w przypadku powtarzających się nazw zadań i list zagnieżdżonych.

Identyfikuj checkbox na podstawie jego pozycji źródłowej, a nie treści zadania.

Przed wykonaniem zmiany upewnij się, że pozycja checkboxa odpowiada aktualnej wersji dokumentu.

Operacja powinna:

- Modyfikować wyłącznie właściwy znacznik checklisty.
- Być uwzględniona w historii cofania zmian.
- Aktualizować podgląd.
- Oznaczać dokument jako zmodyfikowany.
- Powodować pojawienie się gwiazdki przy nazwie pliku.

Zmiana nie powinna automatycznie zapisywać oryginalnego pliku na dysku.

## 11. Struktura dokumentu – Document Outline

W lewym panelu bocznym, pod drzewem katalogów, umieść sekcję przedstawiającą hierarchiczną strukturę nagłówków aktualnie otwartego dokumentu.

Zaimplementuj:

- Automatyczne wykrywanie nagłówków H1–H6.
- Hierarchiczną prezentację struktury.
- Wizualne rozróżnienie poziomów nagłówków.
- Aktualizację struktury podczas edycji dokumentu.
- Kliknięcie nagłówka przenoszące do właściwego miejsca w edytorze i podglądzie.
- Wyróżnianie aktualnie przeglądanej sekcji.
- Obsługę nagłówków o identycznych nazwach.
- Możliwość zwijania i rozwijania sekcji.
- Możliwość ukrycia całego panelu struktury dokumentu.
- Możliwość zmiany proporcji pomiędzy drzewem katalogów a strukturą dokumentu.

Wykorzystaj parser Markdown, aby prawidłowo rozpoznawać nagłówki, w tym nagłówki Setext.

Nie interpretuj przykładowej składni znajdującej się wewnątrz bloków kodu jako rzeczywistej struktury dokumentu.

## 12. Zapisywanie dokumentów i bezpieczeństwo danych

Niezawodność zapisywania dokumentów jest priorytetem.

Zaimplementuj:

- Zapis aktualnego dokumentu.
- Zapisz jako.
- Zapis wszystkich otwartych dokumentów.
- Obsługę nowych dokumentów bez przypisanej ścieżki.
- Obsługę błędów zapisu.
- Obsługę plików tylko do odczytu.
- Obsługę niedostępnych lokalizacji.
- Ostrzeżenia przed nadpisaniem istniejących plików.
- Obsługę zmiany nazwy lub lokalizacji aktualnie otwartego dokumentu.

Zastosuj bezpieczny mechanizm zapisu odpowiedni dla Windows.

Preferuj zapis do pliku tymczasowego w tym samym katalogu, a następnie bezpieczne zastąpienie pliku docelowego przy wykorzystaniu mechanizmów systemowych odpowiednich dla tej platformy.

Uwzględnij obsługę błędów zastępowania plików, blokad systemowych i nieudanych operacji zapisu. Nie usuwaj oryginalnego pliku przed upewnieniem się, że mechanizm zastąpienia jest bezpieczny.

Nie oznaczaj dokumentu jako zapisanego, dopóki operacja zapisu nie zakończy się powodzeniem.

Jeżeli użytkownik wprowadzi kolejne zmiany podczas trwającej operacji zapisu, zachowaj ich status jako niezapisanych.

Nie wprowadzaj automatycznego formatowania, normalizacji ani przepisywania całego dokumentu przez parser podczas zapisu.

Zapisuj rzeczywistą zawartość edytora źródłowego, zachowując kodowanie, zakończenia wierszy i pozostałe właściwości dokumentu w zakresie obsługiwanych formatów.

Zapis niezmodyfikowanego dokumentu nie powinien niepotrzebnie zmieniać zawartości pliku na dysku.

## 13. Wykrywanie zmian wprowadzanych przez inne aplikacje

Aplikacja będzie często wykorzystywana równolegle z agentami AI, którzy mogą modyfikować dokumenty Markdown bezpośrednio na dysku.

Zaimplementuj mechanizm monitorowania zmian w otwartych dokumentach oraz katalogach.

Uwzględnij typowe sposoby modyfikowania plików przez edytory i agentów, w tym bezpośredni zapis, zastąpienie pliku, zmianę nazwy oraz sekwencje wielu zdarzeń systemu plików.

### Dokument nie zawiera niezapisanych zmian

Automatycznie odśwież jego zawartość po wykryciu zewnętrznej modyfikacji pliku, zachowując w miarę możliwości pozycję kursora i przewijania.

Zaktualizuj również podgląd i strukturę dokumentu.

### Dokument zawiera niezapisane zmiany

Nie nadpisuj automatycznie zawartości edytora.

Wyświetl czytelny, możliwie nieinwazyjny komunikat informujący o konflikcie pomiędzy lokalną edycją a wersją zapisaną na dysku.

Umożliwiaj:

- Wczytanie aktualnej wersji z dysku po potwierdzeniu utraty lokalnych zmian.
- Zachowanie lokalnych zmian w edytorze.
- Zapisanie lokalnej wersji jako osobnego pliku.
- Świadome nadpisanie wersji znajdującej się na dysku.

Samo zamknięcie komunikatu nie oznacza zgody na nadpisanie pliku.

Jeżeli plik zostanie usunięty lub przeniesiony poza aplikacją, zachowaj otwartą zawartość dokumentu i poinformuj użytkownika.

### Zabezpieczenia techniczne

- Rozróżniaj zmiany dokonane przez aplikację od zmian zewnętrznych.
- Grupuj powtarzające się zdarzenia monitorowania plików.
- Nie wyświetlaj wielu komunikatów dotyczących tej samej zmiany.
- Utrzymuj informację o ostatniej znanej wersji pliku, wykorzystując odpowiednią sygnaturę zawartości lub równoważny mechanizm.
- Bezpośrednio przed zapisem ponownie weryfikuj zgodność aktualnej wersji pliku na dysku z wersją znaną aplikacji.
- Nie polegaj wyłącznie na zdarzeniach obserwatora ani znaczniku czasu modyfikacji.
- Minimalizuj okno czasowe pomiędzy weryfikacją pliku a operacją zapisu.
- Jeżeli wykryjesz kolejną zmianę po wyświetleniu komunikatu o konflikcie, nie traktuj wcześniejszej zgody jako automatycznej akceptacji nadpisania nowej wersji.
- Zwalniaj niepotrzebne obserwatory po zamknięciu dokumentu lub katalogu.

Nie dopuszczaj do cichej utraty danych. Nie deklaruj gwarancji całkowitego wyeliminowania wyścigów z niezależnymi procesami systemowymi, jeżeli zastosowany mechanizm nie zapewnia takiej gwarancji.

## 14. Przywracanie sesji i odzyskiwanie dokumentów

Zapamiętuj pomiędzy uruchomieniami:

- Ostatnio otwarty katalog.
- Otwarte dokumenty.
- Kolejność zakładek.
- Aktywną zakładkę.
- Pozycje kursora i przewijania.
- Rozmiary i widoczność paneli.
- Rozmiar i pozycję okna aplikacji.
- Wybrany motyw.
- Pozostałe ustawienia użytkownika.

Przywracając pozycję okna, uwzględnij możliwość zmiany konfiguracji monitorów.

Zaimplementuj lokalny mechanizm okresowego zapisywania kopii roboczych niezapisanych dokumentów.

Kopie robocze przechowuj oddzielnie od oryginalnych plików, w katalogu danych aplikacji odpowiednim dla bieżącego użytkownika Windows.

Wykorzystaj standardowe lokalizacje danych aplikacji zamiast folderu instalacyjnego lub katalogów dokumentów użytkownika.

Po ponownym uruchomieniu umożliwiaj odzyskanie niezapisanych dokumentów, w tym dokumentów, które nigdy wcześniej nie zostały zapisane.

Odzyskiwanie musi uwzględniać możliwość zmiany oryginalnego pliku poza aplikacją.

Automatyczne odzyskiwanie nie może nadpisywać oryginalnych plików na dysku.

Usuwaj kopie robocze po skutecznym zapisaniu odpowiadającej im wersji dokumentu lub świadomym odrzuceniu zmian przez użytkownika.

Nie usuwaj kopii zawierających nowsze, nadal niezapisane zmiany.

Uszkodzone ustawienia lub dane sesji nie powinny uniemożliwiać uruchomienia aplikacji. Zastosuj bezpieczny mechanizm obsługi takich sytuacji.

## 15. Skróty klawiaturowe

Zastosuj standardowe skróty klawiaturowe zgodne z konwencjami Windows.

Uwzględnij przynajmniej:

- Ctrl+N – nowy dokument.
- Ctrl+O – otwórz plik.
- Ctrl+S – zapisz.
- Ctrl+Shift+S – zapisz jako.
- Ctrl+W – zamknij zakładkę.
- Ctrl+Tab – następna zakładka.
- Ctrl+Shift+Tab – poprzednia zakładka.
- Ctrl+Z – cofnij.
- Ctrl+Y – ponów.
- Ctrl+F – wyszukaj.
- Ctrl+H – wyszukaj i zamień.
- Ctrl+B – pogrubienie.
- Ctrl+I – kursywa.
- Ctrl+K – wstaw link.
- Ctrl+A – zaznacz wszystko.
- Ctrl+C – kopiuj.
- Ctrl+X – wytnij.
- Ctrl+V – wklej.

Dobierz pozostałe skróty zgodnie z konwencjami systemowymi.

Uwzględnij kontekst aktywnego elementu interfejsu. Skróty edytora nie mogą zakłócać wpisywania tekstu w ustawieniach, wyszukiwarkach i oknach dialogowych.

Zapobiegaj konfliktom pomiędzy skrótami aplikacji, CodeMirror i WebView2.

## 16. UI – kierunek wizualny

Zaprojektuj interfejs, wykorzystując jeden załączony zrzut ekranu jako referencję stylistyczną.

Zwróć szczególną uwagę na:

- Kolorystykę.
- Wygląd rozwijanych menu.
- Ikony.
- Zakładki.
- Aktywne narzędzia.
- Obramowania.
- Proporcje i odstępy pomiędzy elementami interfejsu.
- Różnice kolorystyczne pomiędzy obszarami roboczymi.

Materiał referencyjny określa wyłącznie kierunek wizualny. Układ i funkcjonalność aplikacji mają wynikać z niniejszej specyfikacji.

Nie kopiuj układu funkcjonalnego aplikacji przedstawionej na screenie, jej logotypu ani charakterystycznych elementów identyfikacji wizualnej.

Interfejs powinien być minimalistyczny, kompaktowy i utrzymany w stylistyce profesjonalnych aplikacji desktopowych. Priorytetem jest ergonomia pracy i maksymalne wykorzystanie przestrzeni roboczej.

### Założenia wizualne

- Monochromatyczne ikony konturowe Lucide.
- Kompaktowe paski narzędzi i menu.
- Subtelne separatory pomiędzy panelami.
- Niewielkie zaokrąglenia elementów interaktywnych, około 4–6 px.
- Stonowane wyróżnienie aktywnych narzędzi i zakładek.
- Niewielkie różnice kolorystyczne pomiędzy obszarami interfejsu.
- Brak gradientów.
- Brak efektów glassmorphism.
- Brak dekoracyjnych cieni.
- Brak nadmiernych odstępów i dużych elementów interfejsu.
- Czytelne rozróżnienie kolorystyczne pomiędzy edytorem źródłowym a podglądem sformatowanego dokumentu.

Aplikacja powinna wizualnie przypominać natywne, profesjonalne narzędzie desktopowe, a nie aplikację webową typu SaaS.

Nie stosuj rozbudowanych kart, ekranów marketingowych, zbędnych animacji ani elementów dekoracyjnych zajmujących przestrzeń roboczą.

Zadbaj o spójność stylistyczną wszystkich elementów, w tym rozwijanych menu, menu kontekstowych, okien dialogowych, pól formularzy, selektorów kolorów, pasków przewijania i podpowiedzi.

Systemowe okna wyboru plików mogą zachować natywny wygląd Windows.

Zapewnij czytelne stany hover, active, focus i disabled. Użytkownik powinien móc korzystać z podstawowych elementów interfejsu również za pomocą klawiatury.

Zachowaj poprawne działanie przy różnych rozdzielczościach ekranów oraz skalowaniu interfejsu Windows.

### Domyślne motywy kolorystyczne

Przygotuj dwa kompletne motywy ciemne.

| Element | Dark | Deep Dark |
|---|---|---|
| Interfejs | #1C1C1C | #151516 |
| Panele boczne | #212121 | #1A1A1C |
| Edytor Markdown | #181818 | #19191B |
| Podgląd dokumentu | #0F131B | #101011 |
| Separatory | #303030 | #2B2B2E |
| Tekst | #D4D4D4 | #D1D1D5 |

Motyw Dark wykorzystuje ciemnoszary interfejs oraz ciemnogranatowe tło podglądu.

Motyw Deep Dark powinien nawiązywać do przesłanego materiału referencyjnego, wykorzystując ciemny grafit oraz prawie czarne tło podglądu.

Nie stosuj czystej czerni jako dominującego tła.

### Dodatkowe kolory dla Deep Dark

- Aktywna zakładka: #252527
- Element po najechaniu kursorem: #2C2C30
- Nieaktywny tekst i ikony: #929299
- Kolor akcentowy: #8278B5
- Tło aktywnego narzędzia: #302A43
- Zaznaczenie tekstu: #30465F

Uzupełnij obie palety o pozostałe niezbędne kolory stanów interaktywnych, komunikatów i kolorowania składni.

Podane kolory traktuj jako bazowe wartości projektowe. Drobne korekty są dopuszczalne, jeżeli poprawiają czytelność, kontrast lub spójność interfejsu.

Nie zmieniaj podstawowego charakteru palet.

Jako motyw domyślny ustaw Deep Dark.

### Typografia

- Interfejs: Inter.
- Podgląd dokumentu: Inter.
- Edytor źródłowy: JetBrains Mono.

Dołącz odpowiednie fonty lokalnie, zgodnie z ich licencjami, tak aby aplikacja nie wymagała pobierania ich z internetu.

Zapewnij możliwość zmiany kroju i rozmiaru czcionek w ustawieniach, z wykorzystaniem dołączonych lub dostępnych systemowo fontów.

## 17. Personalizacja wyglądu i ustawienia

Kolorystyka powinna być oparta na centralnie zdefiniowanych zmiennych CSS i tokenach projektowych.

Nie rozpraszaj definicji kolorów po komponentach interfejsu.

Przygotuj osobne okno lub panel ustawień aplikacji.

### Ustawienia wyglądu

Umożliwiaj:

- Przełączanie pomiędzy motywami Dark i Deep Dark.
- Zmianę koloru tła interfejsu.
- Zmianę koloru panelu bocznego.
- Zmianę koloru tła edytora.
- Zmianę koloru tła podglądu.
- Zmianę koloru tekstu.
- Zmianę koloru akcentowego.
- Zmianę koloru zaznaczenia.
- Zmianę kolorów separatorów.
- Personalizację kolorowania składni Markdown.
- Zmianę czcionki interfejsu.
- Zmianę czcionki edytora.
- Zmianę czcionki podglądu.
- Zmianę rozmiaru czcionek.
- Zmianę wysokości wierszy.

Zastosuj wygodny selektor kolorów z możliwością bezpośredniego wprowadzania wartości HEX.

Zmiany powinny być widoczne bez konieczności ponownego uruchamiania aplikacji.

Waliduj wprowadzane wartości.

Zachowuj indywidualne modyfikacje każdego motywu po przełączeniu na drugi motyw.

Dodaj możliwość przywrócenia domyślnych ustawień wybranego motywu.

### Ustawienia edytora i aplikacji

Uwzględnij:

- Zawijanie wierszy.
- Numerację wierszy.
- Synchronizację przewijania.
- Synchronizację zaznaczania.
- Przywracanie ostatniej sesji.
- Widoczność paneli.

Domyślnie włącz synchronizację przewijania, synchronizację zaznaczania oraz przywracanie ostatniej sesji.

Wszystkie ustawienia przechowuj lokalnie.

## 18. Funkcjonalności wyłączone z pierwszej wersji

Nie implementuj:

- Wizualnego edytora tabel.
- Dedykowanego narzędzia do wstawiania obrazów.
- Rozbudowanego kreatora bloków kodu.
- Selektora emoji.
- Eksportowania do PDF, DOCX i innych formatów.
- Integracji z GitHubem.
- Integracji z usługami zewnętrznymi.
- Integracji z modelami AI.
- Edytora WYSIWYG.
- Kont użytkowników.
- Synchronizacji w chmurze.
- Współdzielenia dokumentów.
- Systemu wtyczek.
- Telemetrii i analityki użytkowników.
- Automatycznych aktualizacji wymagających zewnętrznej infrastruktury.
- Trybu jasnego.

Brak dedykowanych narzędzi do tworzenia tabel, obrazów lub rozbudowanych bloków kodu nie oznacza rezygnacji z prawidłowego wyświetlania tych elementów w istniejących dokumentach Markdown.

Nie rozszerzaj zakresu projektu o dodatkowe funkcjonalności, które nie są konieczne do realizacji opisanych wymagań.

Standardowe decyzje implementacyjne nie wymagają konsultacji, ale nie powinny prowadzić do samodzielnego rozszerzania zakresu produktu.

## 19. Integracja z systemem Windows

Przygotuj aplikację jako samodzielny program desktopowy.

Zaimplementuj:

- Standardową instalację w systemie Windows.
- Skrót do aplikacji w menu Start.
- Opcjonalny skrót na pulpicie.
- Możliwość odinstalowania aplikacji.
- Rejestrację obsługi rozszerzenia `.md`.
- Otwieranie plików Markdown przez dwukrotne kliknięcie w Eksploratorze Windows po ustawieniu aplikacji jako domyślnej.
- Obsługę ścieżek plików przekazywanych aplikacji podczas uruchamiania.

Wykorzystaj mechanizm skojarzeń plików dostępny w Tauri oraz oficjalny plugin Single Instance lub równoważne rozwiązanie.

Jeżeli aplikacja jest już uruchomiona, otwarcie kolejnego pliku Markdown z Eksploratora powinno otworzyć ten plik jako nową zakładkę w istniejącym oknie aplikacji.

Jeżeli plik jest już otwarty, aktywuj jego zakładkę.

Obsłuż argumenty przekazywane zarówno podczas pierwszego uruchomienia aplikacji, jak i do istniejącej instancji.

Nie gub argumentów przekazanych przed zakończeniem inicjalizacji interfejsu.

Jeżeli aplikacja jest zminimalizowana, przywróć jej okno podczas otwierania dokumentu z Eksploratora.

Nie zmieniaj na siłę domyślnych skojarzeń plików Windows. Użytkownik powinien móc samodzielnie ustawić aplikację jako domyślną.

Po zamknięciu aplikacji jej proces powinien zostać zakończony. Aplikacja nie powinna pozostawać ukryta w zasobniku systemowym ani niepotrzebnie działać w tle.

Nie dodawaj mechanizmu automatycznego uruchamiania aplikacji wraz ze startem Windows.

Nie wyświetlaj komunikatów marketingowych, próśb o donacje, powiadomień promocyjnych ani zbędnych okien dialogowych.

## 20. Identyfikacja wizualna aplikacji

Nazwa aplikacji:

**Markdown editor by Paweł Kowalczuk**

Zachowaj dokładną nazwę wraz z polskimi znakami.

Przygotuj prostą, minimalistyczną ikonę nawiązującą do Markdown lub edycji dokumentów.

Ikona powinna być czytelna również w małych rozmiarach i wykorzystywana w:

- Oknie aplikacji.
- Eksploratorze Windows.
- Menu Start.
- Pasku zadań.
- Instalatorze.

Wybór koncepcji ikony pozostawiam Tobie.

Nie wykorzystuj logotypów innych aplikacji ani materiałów wymagających zakupu licencji.

Jeżeli ekran startowy aplikacji jest technicznie uzasadniony, możesz przygotować jego prostą, spójną wizualnie wersję.

Nie wprowadzaj sztucznego opóźnienia uruchamiania aplikacji w celu wyświetlania ekranu startowego.

Preferowane jest bezpośrednie otwieranie ostatniej sesji lub pustego edytora.

## 21. Bezpieczeństwo aplikacji

Dokumenty Markdown mogą pochodzić z niezaufanych źródeł.

Traktuj zawartość dokumentów jako dane, a nie jako kod aplikacji.

Zaimplementuj odpowiednie zabezpieczenia:

- Wyłącz wykonywanie skryptów i aktywnego HTML pochodzącego z dokumentów.
- Surowy HTML pomijaj lub wyświetlaj w bezpiecznej, nieaktywnej formie.
- Nie dopuszczaj do wykonywania zdarzeń JavaScript zawartych w dokumentach.
- Blokuj niebezpieczne schematy adresów URL.
- Nie zezwalaj dokumentom na bezpośrednie wywoływanie komend Tauri ani funkcji systemowych.
- Nie zezwalaj na dowolną nawigację głównego WebView do zewnętrznych stron.
- Ogranicz uprawnienia Tauri do rzeczywiście potrzebnych operacji.
- Skonfiguruj odpowiednią Content Security Policy.
- Nie przyznawaj zewnętrznej zawartości dostępu do lokalnego systemu plików.
- Lokalnie osadzone zasoby udostępniaj wyłącznie poprzez kontrolowany mechanizm z walidacją ścieżek.
- Blokuj nieautoryzowany dostęp do plików spoza dozwolonego obszaru, w tym próby wykorzystania ścieżek względnych i dowiązań.
- Nie wykonuj automatycznych żądań sieciowych wynikających z zawartości dokumentu.
- Nie pobieraj fontów, skryptów i zasobów interfejsu z CDN podczas działania aplikacji.

Nie wyłączaj zabezpieczeń Tauri ani WebView w celu uproszczenia implementacji.

Mechanizmy testowe, diagnostyczne i deweloperskie nie powinny pozostawiać niepotrzebnych uprawnień w wersji produkcyjnej.

## 22. Wydajność i stabilność

Aplikacja powinna być zoptymalizowana pod kątem codziennego użytkowania.

Zwróć szczególną uwagę na:

- Czas uruchamiania.
- Płynność pisania.
- Czas aktualizacji podglądu.
- Przełączanie pomiędzy zakładkami.
- Obsługę długich dokumentów.
- Obsługę wielu otwartych plików.
- Zużycie pamięci RAM.
- Wydajne monitorowanie systemu plików.
- Synchronizację przewijania.
- Synchronizację zaznaczenia.
- Brak narastających wycieków pamięci.
- Poprawne zwalnianie zasobów po zamknięciu dokumentu.

Unikaj niepotrzebnego renderowania nieaktywnych zakładek oraz kosztownych operacji wykonywanych przy każdym naciśnięciu klawisza.

Wprowadzaj optymalizacje tam, gdzie mają rzeczywiste uzasadnienie.

### Scenariusze wydajnościowe

Przygotuj reprezentatywne dane testowe:

- Typowy dokument Markdown o wielkości około 10–50 KB.
- Długi dokument o wielkości około 250 KB.
- Duży dokument o wielkości około 1 MB.
- Sesję z co najmniej 20 otwartymi dokumentami.
- Drzewo katalogów zawierające co najmniej 1000 plików.

Przetestuj pisanie, wklejanie większych fragmentów tekstu, przewijanie, zaznaczanie, przełączanie zakładek i aktualizację podglądu.

Na typowych dokumentach dąż do aktualizacji podglądu w czasie poniżej 150 ms oraz przełączania już otwartych zakładek w czasie poniżej 200 ms.

W przypadku dokumentów o wielkości około 1 MB priorytetem jest zachowanie płynnego działania edytora i stabilności aplikacji, nawet jeżeli aktualizacja podglądu będzie wymagała dłuższego czasu.

Podane czasy są celami wydajnościowymi, a nie podstawą do deklarowania niepowodzenia projektu bez uwzględnienia sprzętu i rzeczywistych warunków testowych.

Zmierz i udokumentuj rzeczywiste wyniki wraz z metodą pomiaru i konfiguracją środowiska.

Nie wykonuj rozbudowanych porównań konkurencyjnych technologii.

## 23. Testowanie i kryteria odbioru

Nie ograniczaj testowania do sprawdzenia, czy kod się kompiluje.

Przeprowadź testy jednostkowe, integracyjne oraz testy działania rzeczywistej aplikacji desktopowej.

Wykorzystaj dostępne bezpłatne narzędzia, np. testy TypeScript, testy Rust oraz kompatybilne z Tauri testy WebDriver.

Testy samego interfejsu uruchomionego w przeglądarce mogą być pomocnicze, ale nie zastępują testów integracji z Windows.

Wszystkie testy wykorzystujące operacje na plikach wykonuj na przygotowanych danych testowych i w wydzielonych katalogach. Nie wykorzystuj rzeczywistych dokumentów użytkownika jako danych do testów destrukcyjnych.

### A. Obsługa dokumentów

Zweryfikuj:

- Tworzenie, otwieranie, edytowanie i zapisywanie plików.
- Polskie znaki, Unicode, UTF-8, BOM, LF i CRLF.
- Brak niezamierzonych zmian pliku po jego otwarciu.
- Obsługę wielu zakładek.
- Zachowanie historii cofania po przełączeniu zakładki.
- Gwiazdkę przy niezapisanych dokumentach.
- Znikanie gwiazdki po cofnięciu zmian.
- Zamykanie niezapisanych dokumentów.
- Anulowanie zapisu.
- Zapis wszystkich dokumentów.
- Obsługę błędów zapisu.
- Obsługę zablokowanych plików.

### B. Zmiany zewnętrzne i odzyskiwanie danych

Zweryfikuj:

- Automatyczne odświeżanie niezmodyfikowanego dokumentu.
- Konflikt z zewnętrzną edycją przy niezapisanych zmianach.
- Brak cichego nadpisania pliku.
- Zmianę nazwy, usunięcie lub zastąpienie pliku poza aplikacją.
- Zmiany dokonane podczas zapisywania.
- Odzyskiwanie niezapisanych dokumentów po wymuszonym zakończeniu procesu testowej instancji aplikacji.
- Odzyskiwanie dokumentów, które nigdy wcześniej nie zostały zapisane.
- Zachowanie nowszej kopii roboczej, gdy zapisano starszą wersję dokumentu.
- Uruchomienie aplikacji po uszkodzeniu danych sesji lub ustawień.

### C. Edytor i renderowanie Markdown

Zweryfikuj:

- Wszystkie wymagane narzędzia formatowania.
- Formatowanie zaznaczonego tekstu.
- Formatowanie bez zaznaczenia.
- Formatowanie wielowierszowe.
- Cofanie i ponawianie zmian.
- Poprawne renderowanie CommonMark i GFM w zakresie objętym specyfikacją.
- Automatyczne aktualizowanie podglądu.
- Przełączanie dokumentów bez pozostawania nieaktualnego podglądu.
- Obsługę tabel, kodu i zagnieżdżonego formatowania.
- Interaktywne checklisty wraz z cofaniem zmian.
- Nawigację po strukturze dokumentu.

### D. Dwukierunkowa synchronizacja

Przygotuj osobne testy synchronizacji zaznaczenia i przewijania.

Uwzględnij:

- Zaznaczenie pojedynczego słowa.
- Zaznaczenie fragmentu słowa.
- Zaznaczenie kilku słów.
- Zaznaczenie tekstu pogrubionego i pisanego kursywą.
- Zaznaczenie obejmujące kilka typów formatowania.
- Zaznaczenie etykiety linku.
- Zaznaczenie fragmentu tabeli.
- Zaznaczenie fragmentu bloku kodu.
- Zaznaczenie tekstu z polskimi znakami i emoji.
- Zaznaczenie tekstu zawierającego encje i znaki ucieczki.
- Zaznaczenie wielowierszowe.
- Zaznaczenie powtarzającego się tekstu w różnych częściach dokumentu.
- Zaznaczenie samych znaczników formatowania.
- Zaznaczenie w odwrotnym kierunku, od końca fragmentu do początku.
- Zaznaczenie wykonane myszą i klawiaturą.
- Zaznaczanie w obu kierunkach: edytor–podgląd i podgląd–edytor.
- Zachowanie fokusu aktywnego panelu.
- Brak modyfikacji dokumentu przez samo zaznaczanie.
- Brak zapętlania zdarzeń.
- Poprawne działanie po przełączeniu zakładki i zmianie dokumentu.

Porównuj oczekiwane zakresy znaków z rzeczywiście wyznaczonymi zakresami. Nie ograniczaj testów do wizualnego sprawdzenia, czy zaznaczone zostało cokolwiek.

### E. Interfejs i ustawienia

Zweryfikuj:

- Oba motywy kolorystyczne.
- Personalizację kolorów i typografii.
- Niezależne ustawienia motywów.
- Przywracanie ustawień domyślnych.
- Zmianę szerokości paneli.
- Ukrywanie i ponowne wyświetlanie paneli.
- Zapamiętywanie ustawień.
- Przywracanie sesji.
- Czytelność menu i ikon.
- Poprawność skrótów klawiaturowych.
- Skalowanie Windows przy 100%, 125% i 150%, w zakresie dostępnym w środowisku testowym.

Przeprowadź wizualną kontrolę interfejsu na podstawie rzeczywistych zrzutów działającej aplikacji.

Porównaj wygląd z dostarczonym materiałem referencyjnym.

Jeżeli wykryjesz niespójności wizualne, popraw je przed przygotowaniem finalnego instalatora.

### F. Bezpieczeństwo

Zweryfikuj:

- Blokowanie skryptów zawartych w Markdown i HTML.
- Blokowanie niebezpiecznych adresów URL.
- Brak nieautoryzowanego dostępu do funkcji systemowych.
- Brak nieautoryzowanego dostępu do lokalnych plików.
- Brak automatycznych żądań sieciowych wynikających z zawartości dokumentów.
- Działanie aplikacji bez internetu.

### G. Windows i instalator

Zweryfikuj:

- Budowanie wersji produkcyjnej.
- Wygenerowanie rzeczywistego instalatora.
- Instalację aplikacji w dostępnym środowisku testowym.
- Uruchomienie zainstalowanej aplikacji bez środowiska deweloperskiego.
- Rejestrację obsługi plików `.md`.
- Otwieranie dokumentów z Eksploratora Windows.
- Ścieżki zawierające spacje i polskie znaki.
- Otwieranie kolejnych dokumentów w istniejącym oknie.
- Zakończenie procesu po zamknięciu aplikacji.
- Możliwość odinstalowania aplikacji.

Nie zmieniaj automatycznie domyślnych skojarzeń plików na komputerze użytkownika w ramach testów.

Jeżeli rzeczywista instalacja, test na konkretnym systemie lub inna operacja wymaga niedostępnego środowiska albo ingerencji w konfigurację komputera użytkownika, nie omijaj ograniczeń. Udokumentuj, którego testu nie wykonano i dlaczego.

### Zasady odbioru

Każde kluczowe wymaganie musi mieć odpowiadający mu test lub udokumentowaną weryfikację.

Stosuj jednoznaczne statusy:

- PASS – wykonany test zakończony powodzeniem.
- FAIL – wykonany test zakończony niepowodzeniem.
- NOT RUN – test niewykonany.
- BLOCKED – test zablokowany przez rzeczywiste ograniczenie środowiska.

Nie traktuj testów wykorzystujących wyłącznie mocki jako dowodu prawidłowej integracji z systemem Windows.

Nie deklaruj pozytywnych wyników testów, których nie wykonano.

Usuń wykryte błędy przed zakończeniem projektu. Jeżeli usunięcie błędu lub wykonanie testu okaże się niemożliwe, przedstaw rzeczywiste ograniczenie i jego wpływ na użytkowanie aplikacji.

## 24. Dokumentacja projektu

Przygotuj zwięzłą dokumentację w formacie Markdown.

### README.md

- Opis aplikacji.
- Lista funkcjonalności.
- Instrukcja instalacji.
- Podstawowa instrukcja obsługi.
- Skróty klawiaturowe.
- Instrukcja ustawienia aplikacji jako domyślnego edytora `.md` w Windows.
- Wymagania systemowe.
- Znane ograniczenia.

### Dokumentacja techniczna

- Architektura projektu.
- Wykorzystane technologie.
- Struktura katalogów.
- Instrukcja uruchomienia środowiska deweloperskiego.
- Instrukcja budowania aplikacji.
- Instrukcja tworzenia instalatora.
- Lokalizacja ustawień i kopii roboczych.
- Opis mechanizmu synchronizacji zaznaczenia.
- Opis mechanizmu synchronizacji przewijania.
- Opis mechanizmu monitorowania plików.
- Opis mechanizmu bezpiecznego zapisu.
- Opis zabezpieczeń aplikacji.
- Najważniejsze decyzje techniczne.

### Dokumentacja testów

- Instrukcja uruchamiania testów.
- Powiązanie kluczowych wymagań z testami.
- Rzeczywiste wyniki testów.
- Wyniki pomiarów wydajności.
- Informacje o niewykonanych testach i rzeczywistych ograniczeniach.

### Pozostałe dokumenty

- CHANGELOG.md – zakres pierwszej wersji.
- Informacje o licencjach wykorzystywanych bibliotek i fontów.

Dokumentacja powinna umożliwiać późniejszy rozwój projektu przez innych agentów AI bez konieczności ponownego analizowania całej architektury od podstaw.

Nie twórz niepotrzebnie rozbudowanej dokumentacji ani powielających się plików.

## 25. Instalator i wersja produkcyjna

Przygotuj gotowy instalator Windows w formacie EXE lub MSI.

Preferowany jest standardowy instalator EXE wykorzystujący NSIS, dostępny w Tauri.

Instalacja powinna być możliwie prosta i nie wymagać od użytkownika ręcznego instalowania:

- Node.js.
- Rust.
- Środowiska deweloperskiego.
- Bibliotek JavaScript.
- Narzędzi kompilacji.

Uwzględnij wymagania środowiska Microsoft Edge WebView2.

Zapewnij prawidłowe wykrywanie dostępności WebView2 oraz odpowiednią obsługę jego instalacji, jeżeli nie jest dostępny w systemie.

Preferuj standardowy, lekki instalator wykorzystujący istniejące środowisko WebView2, z mechanizmem instalacji brakującego runtime.

Po zainstalowaniu wszystkich wymaganych składników aplikacja musi działać bez internetu. Nie jest wymagane, aby sam proces instalacji brakującego WebView2 odbywał się bez dostępu do internetu.

Zachowaj stabilny identyfikator aplikacji, aby przyszłe wersje mogły wykorzystywać tę samą konfigurację i lokalizację danych użytkownika.

Nie korzystaj z płatnych certyfikatów podpisywania kodu.

Jeżeli instalator nie będzie podpisany cyfrowo, poinformuj o tym w dokumentacji i opisz możliwość wystąpienia standardowych ostrzeżeń Windows SmartScreen.

Nie zalecaj wyłączania systemowych zabezpieczeń Windows.

Przygotuj katalog z finalnym instalatorem oraz informacją o wersji aplikacji.

## 26. Organizacja pracy i samodzielność realizacji

Przed rozpoczęciem sprawdź dostępne środowisko, narzędzia oraz zawartość katalogu projektu.

Nie usuwaj istniejących plików niezwiązanych z projektem i nie modyfikuj innych projektów użytkownika.

Jeżeli katalog projektu jest pusty, przygotuj kompletną strukturę od podstaw.

Samodzielnie skonfiguruj potrzebne zależności projektowe.

Nie dokonuj nieuzasadnionych zmian w globalnej konfiguracji systemu, nie wyłączaj zabezpieczeń i nie instaluj globalnych komponentów wymagających specjalnych uprawnień bez respektowania mechanizmów autoryzacji środowiska.

### Kolejność realizacji

1. Zweryfikuj środowisko i przygotuj wewnętrzny plan implementacji.
2. Skonfiguruj projekt i jego podstawową architekturę.
3. Zaimplementuj podstawowy edytor oraz renderowanie Markdown.
4. Zaimplementuj i zweryfikuj podstawowy mechanizm mapowania pozycji tekstu oraz synchronizacji zaznaczenia.
5. Zaimplementuj zarządzanie dokumentami, zakładkami i plikami.
6. Zaimplementuj bezpieczny zapis, monitorowanie zmian oraz odzyskiwanie danych.
7. Zaimplementuj pozostałe funkcjonalności edytora, podglądu i paneli.
8. Zaprojektuj i dopracuj interfejs zgodnie z referencją wizualną.
9. Zaimplementuj motywy i ustawienia.
10. Zintegruj aplikację z systemem Windows.
11. Przeprowadź kompletne testy.
12. Usuń wykryte błędy.
13. Przygotuj dokumentację.
14. Zbuduj finalny instalator.
15. Zweryfikuj końcowy rezultat względem niniejszej specyfikacji.

Kolejność etapów możesz dostosować do rzeczywistych zależności technicznych. Nie zmieniaj ich końcowego zakresu.

### Zarządzanie kontekstem i postępem

Ze względu na możliwość wyczerpania okna kontekstowego agenta utrzymuj w katalogu projektu jeden aktualizowany plik roboczy opisujący:

- Aktualny stan realizacji.
- Zakończone zadania.
- Pozostałe zadania.
- Podjęte decyzje techniczne.
- Wyniki dotychczasowych testów.
- Wykryte problemy.
- Najbliższe kroki.

Aktualizuj go po zakończeniu istotnych etapów.

W przypadku wznowienia pracy wykorzystaj specyfikację projektu, kod i zapisany stan realizacji. Nie rozpoczynaj implementacji od początku bez uzasadnienia.

Zachowaj również niniejszą specyfikację jako dokument projektowy, aby można było jednoznacznie zweryfikować kompletność realizacji.

### Samodzielność

Realizuj zadanie samodzielnie.

Nie zatrzymuj się po przygotowaniu planu ani po zakończeniu poszczególnych etapów w celu uzyskania mojej akceptacji.

Podejmuj samodzielnie standardowe decyzje implementacyjne, które nie zmieniają zakresu projektu.

Nie wymagaj ode mnie zatwierdzania każdej biblioteki, elementu interfejsu, ikony czy szczegółu technicznego.

Korzystaj z dostępnych narzędzi do analizy kodu, wykonywania poleceń, testowania i wizualnej kontroli aplikacji.

Jeżeli napotkasz problem techniczny, najpierw samodzielnie przeanalizuj jego przyczynę, sprawdź dokumentację i spróbuj go rozwiązać.

Jeżeli dostępne środowisko uniemożliwia realizację konkretnego kroku, wykonaj wszystkie pozostałe możliwe zadania i przedstaw dokładną informację o rzeczywistym ograniczeniu.

Nie pozostawiaj atrap funkcjonalności, niedziałających przycisków, danych demonstracyjnych w produkcyjnym interfejsie ani mechanizmów oznaczonych jako TODO zamiast rzeczywistej implementacji.

## 27. Definicja ukończenia projektu

Projekt jest ukończony, jeżeli:

- Aplikacja działa jako samodzielny program desktopowy.
- Wszystkie wymagane funkcjonalności zostały rzeczywiście zaimplementowane.
- Interfejs jest spójny z dostarczoną referencją wizualną.
- Oba motywy kolorystyczne działają poprawnie.
- Personalizacja wyglądu działa i jest zapamiętywana.
- Edytor i podgląd działają poprawnie.
- Dwukierunkowa synchronizacja zaznaczenia oraz przewijania została zaimplementowana i zweryfikowana.
- Interaktywne checklisty działają poprawnie.
- Struktura dokumentu działa poprawnie.
- Obsługa plików, zapis, konflikty i odzyskiwanie danych zostały zweryfikowane.
- Aplikacja działa lokalnie i nie wymaga płatnych usług.
- Został przygotowany rzeczywisty instalator Windows.
- Zostały wykonane dostępne testy i udokumentowane ich wyniki.
- Została przygotowana dokumentacja umożliwiająca dalszy rozwój projektu.
- Nie występują znane nierozwiązane błędy krytyczne dotyczące bezpieczeństwa, utraty danych lub podstawowych funkcjonalności.

Nie uznawaj projektu za w pełni zweryfikowany, jeżeli krytyczne testy nie zostały wykonane.

## 28. Raport końcowy

Po zakończeniu realizacji przedstaw krótkie, konkretne podsumowanie zawierające:

1. Status realizacji projektu.
2. Zakres faktycznie zaimplementowanych funkcjonalności.
3. Informację o wykorzystanych technologiach.
4. Rzeczywiste wyniki testów.
5. Wyniki pomiarów wydajności.
6. Ewentualne znane błędy i ograniczenia.
7. Informację o testach niewykonanych lub zablokowanych.
8. Dokładną lokalizację kodu źródłowego.
9. Dokładną lokalizację dokumentacji.
10. Dokładną lokalizację gotowego instalatora Windows.
11. Informację o podpisie cyfrowym instalatora.

Nie przedstawiaj planowanych funkcjonalności jako wykonanych.

Nie ukrywaj problemów technicznych ani odstępstw od specyfikacji.

Oczekuję gotowej aplikacji, którą mogę zainstalować i wykorzystywać w codziennej pracy.
