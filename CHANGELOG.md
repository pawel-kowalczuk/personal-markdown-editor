# Changelog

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
