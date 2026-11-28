# Markdown editor by Paweł Kowalczuk – instrukcje dla agentów

Stałe zasady projektu, niezależne od narzędzia agentowego. Specyfikacja: `docs/SPEC.md`, stan prac: `PROGRESS.md`, szczegóły techniczne: `docs/TECHNICAL.md`, testy: `docs/TESTING.md`.

## Platforma domyślna: Windows

- Domyślną platformą projektu jest Windows. Podczas kolejnych modyfikacji aplikacji przygotowuj wyłącznie wersję Windows.
- Nigdy nie uruchamiaj kompilacji macOS automatycznie ani nie pytaj o jej wykonanie po każdej aktualizacji. Wersję macOS przygotowuj wyłącznie na jednoznaczne, bezpośrednie polecenie użytkownika (instrukcja: `docs/MACOS.md`).
- Jeden kod źródłowy i jedno repozytorium dla obu platform. Kod zależny od systemu jest wydzielony (`#[cfg(target_os = "macos")]` / `#[cfg(windows)]` w Rust, `src/app/platform.ts` i `pathSep`/`pathKey` w `src/markdown/urls.ts` we frontendzie). Zmiany dla macOS nie mogą zmieniać działania wersji Windows.

## Budowanie instalatorów

- Instalator Windows buduj wyłącznie przez `npm run bundle` (`scripts/build-installer.mjs` łata skrypt NSIS Tauri: ekran „Aktualizuj”, zachowanie folderu instalacji). Samo `tauri build` gubi uproszczoną aktualizację.
- Pakiet DMG macOS (Apple Silicon, podpis ad hoc) powstaje wyłącznie w GitHub Actions: workflow `.github/workflows/macos.yml`, uruchamiany tylko ręcznie (`workflow_dispatch`). Nie dodawaj innych wyzwalaczy (push, tag, release, schedule).
- Mechanizmy testowe (wbudowany serwer WebDriver, hooki `window.__MDE__`, `MDE_DATA_DIR`) istnieją tylko w buildzie testowym (`npm run build:e2e`: cargo feature `e2e` + `MDE_E2E=1`, katalog `src-tauri/target-e2e`). Instalatory i DMG budowane są bez nich.
- Nie zmieniaj programu domyślnego dla `.md` (Windows: tylko „Otwórz za pomocą”; macOS: `LSHandlerRank` = `Alternate`).
- Wersje są wspólne dla obu platform: instalator Windows i DMG o tym samym numerze pochodzą z tego samego commita (tag `v<wersja>`).

## GitHub Actions – koszty

- Repozytorium jest prywatne, więc minuty macOS są liczone z bezpłatnego limitu konta. Przed uruchomieniem sprawdź zużycie (`docs/MACOS.md`, sekcja „Limit”) i nie uruchamiaj kompilacji, jeżeli nie da się potwierdzić, że nie powstaną koszty.
- Nie aktywuj płatnych runnerów (`-xlarge`, `-large`), usług ani subskrypcji. Ograniczaj liczbę uruchomień: po poprawce uruchamiaj tylko testy dotyczące zmienionego mechanizmu (pole `e2e_filter`), pełne testy przed wydaniem.

## Wydania – lokalne archiwum

- Każdy ukończony instalator zapisuj lokalnie z numerem wersji w nazwie:
  - Windows: `release/windows/`,
  - macOS: `release/macos/`.
- Nigdy nie usuwaj ani nie nadpisuj wcześniejszych instalatorów. Nowa wersja = nowy plik.
- Aktualizuj `release/RELEASES.md` (wersja, plik, rozmiar, SHA-256, zmiany), `release/VERSION.txt` (najnowsza wersja) i `CHANGELOG.md`.
- Instalatory nie są śledzone przez git (`.gitignore`); trafiają do repozytorium tylko jako zasoby GitHub Releases.

## Wydania – GitHub Releases

- Każdą nową, ukończoną wersję instalacyjną Windows lub macOS publikuj także w GitHub Releases repozytorium `pawel-kowalczuk/personal-markdown-editor`:
  - tag `v<wersja>` na commicie, z którego zbudowano instalator (commit wersji musi być wypchnięty),
  - opis zmian z sekcji danej wersji w `CHANGELOG.md`,
  - suma kontrolna SHA-256 instalatora w opisie wydania i w pliku `<instalator>.sha256`.
- Jeżeli wydanie dla danego numeru wersji już istnieje, uzupełnij je o instalator drugiej platformy (i jego SHA-256) zamiast tworzyć nowe.
- Nigdy nie usuwaj, nie nadpisuj i nie zastępuj istniejących wydań, tagów ani zasobów (bez `--clobber`, bez `gh release delete`, bez przesuwania tagów).
- Publikuj skryptem (nic nie kompiluje, sprawdza prywatność repozytorium, nie nadpisuje zasobów):

  ```
  node scripts/publish-release.mjs <wersja> <windows|macos> <ścieżka-instalatora> [--commit <sha>]
  ```

- Nie uruchamiaj dodatkowych kompilacji wyłącznie w celu publikacji istniejących instalatorów – publikuj plik z `release/windows/` lub `release/macos/`.
- DMG pobieraj z prywatnego artefaktu GitHub Actions (`gh run download <id> -n macos-dmg`) do `release/macos/`, sprawdź SHA-256 z pliku `.sha256` artefaktu i dopiero wtedy publikuj (`node scripts/publish-release.mjs <wersja> macos <plik.dmg>`), dołączając go do istniejącego wydania tej wersji.
- Repozytorium jest prywatne i takie ma pozostać: nie zmieniaj jego widoczności; przed publikacją sprawdź `gh repo view --json visibility` (skrypt robi to sam).
- Logowanie do GitHub (`gh auth login`) wykonuje użytkownik; agent nie wpisuje haseł ani tokenów.

## Instalacja użytkownika

- Użytkownik codziennie korzysta z zainstalowanej aplikacji na prawdziwych plikach. Nie zamykaj jej, nie testuj destrukcyjnie na jego dokumentach ani danych w `%LOCALAPPDATA%\pl.pawelkowalczuk.markdowneditor`; aktualizacje weryfikuj na kopii danych.
