# Markdown editor by Paweł Kowalczuk – instrukcje dla agentów

Stałe zasady projektu, niezależne od narzędzia agentowego. Specyfikacja: `docs/SPEC.md`, stan prac: `PROGRESS.md`, szczegóły techniczne: `docs/TECHNICAL.md`, testy: `docs/TESTING.md`.

## Budowanie instalatorów

- Instalator Windows buduj wyłącznie przez `npm run bundle` (`scripts/build-installer.mjs` łata skrypt NSIS Tauri: ekran „Aktualizuj”, zachowanie folderu instalacji). Samo `tauri build` gubi uproszczoną aktualizację.
- Nie zmieniaj programu domyślnego dla `.md` (instalator rejestruje tylko „Otwórz za pomocą”).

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
- Repozytorium jest prywatne i takie ma pozostać: nie zmieniaj jego widoczności; przed publikacją sprawdź `gh repo view --json visibility` (skrypt robi to sam).
- Logowanie do GitHub (`gh auth login`) wykonuje użytkownik; agent nie wpisuje haseł ani tokenów.

## Instalacja użytkownika

- Użytkownik codziennie korzysta z zainstalowanej aplikacji na prawdziwych plikach. Nie zamykaj jej, nie testuj destrukcyjnie na jego dokumentach ani danych w `%LOCALAPPDATA%\pl.pawelkowalczuk.markdowneditor`; aktualizacje weryfikuj na kopii danych.
