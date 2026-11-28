# Wydania

Wszystkie gotowe instalatory są przechowywane lokalnie według platformy, bez usuwania ani nadpisywania poprzednich wydań:

- `release/windows/` – instalatory Windows 10/11 x64 (NSIS, `.exe`),
- `release/macos/` – instalatory macOS (`.dmg`).

Każda ukończona wersja jest też archiwizowana w **GitHub Releases** publicznego repozytorium ([pobieranie bez logowania](https://github.com/pawel-kowalczuk/personal-markdown-editor/releases)) (tag `v<wersja>` na commicie, z którego zbudowano instalator; opis zmian z `CHANGELOG.md` i suma SHA-256 każdego instalatora). Gdy wydanie danej wersji już istnieje, instalator drugiej platformy jest do niego dołączany. Publikacja: `node scripts/publish-release.mjs <wersja> <windows|macos> <plik>` (zasady: `AGENTS.md`). Najnowsza wersja jest opisana w `VERSION.txt`.

Instalatory nie są podpisane cyfrowo (Windows SmartScreen może wyświetlić ostrzeżenie). Instalacja nowszej wersji na istniejącej zachowuje ustawienia, sesję, kopie robocze i skojarzenia plików. Od wersji 1.0.5 instalator po wykryciu wcześniejszej wersji pokazuje ekran „Aktualizacja” z przyciskiem „Aktualizuj” i zachowuje dotychczasowy folder instalacji (starsze instalatory pytały o odinstalowanie i folder).

## Windows (`release/windows/`)

| Wersja | Plik | Rozmiar | SHA-256 | Zmiany |
|---|---|---|---|---|
| 1.0.0 | `Markdown editor by Paweł Kowalczuk_1.0.0_x64-setup.exe` | 4.15 MB | `516751024C3189C4FFE53A356620DB28F0DA54EB9C110C599EA91F2F83DBABD2` | Pierwsze wydanie. |
| 1.0.1 | `Markdown editor by Paweł Kowalczuk_1.0.1_x64-setup.exe` | 4.15 MB | `07B9FF7A847FAC319AB17266BAD80255AA1BA47FD9B9EAC87267447F2A606A47` | Bezpieczny HTML/CSS w podglądzie; nowe zaznaczenie zastępuje poprzednie w obu panelach. |
| 1.0.2 | `Markdown editor by Paweł Kowalczuk_1.0.2_x64-setup.exe` | 4.16 MB | `E5AB670B93D6C231716F206B555A775F74BBFC2C35125C6038C13E89C6260C78` | Motywy własne (zapis zmian przyciskiem, zapis jako nowy motyw, zmiana nazwy, usuwanie), pytanie o niezapisane zmiany kolorów, lista czcionek edytora z Inter. |
| 1.0.3 | `Markdown editor by Paweł Kowalczuk_1.0.3_x64-setup.exe` | 4.16 MB | `2CC73F9A3055AEC9302ABAB37F6094F5E1E82D73BAF3DDFA60CED2C8DB205170` | Ustawienia → Kolory pogrupowane według miejsc w oknie (Interfejs aplikacji, Tekst i zaznaczenie, Edytor, Podgląd dokumentu, Bloki kodu, Komunikaty) z opisem każdego koloru w podpowiedzi. |
| 1.0.4 | `Markdown editor by Paweł Kowalczuk_1.0.4_x64-setup.exe` | 4.16 MB | `FFDA72A19CA5DAEFD878137F80A5E22ADC188B7B01893D2364A8575E3069C979` | Przycisk „+” za ostatnią zakładką tworzy nowy dokument; stabilniejsze przekazanie zaznaczenia z podglądu do edytora. |
| 1.0.5 | `Markdown editor by Paweł Kowalczuk_1.0.5_x64-setup.exe` | 4.16 MB | `8C56D970A1BDBCF40A934DF7452118AF7AA3C1A9FA96F6753972DF2AA5645417` | Uproszczona aktualizacja: przy wykrytej wcześniejszej wersji ekran „Aktualizacja” z przyciskiem „Aktualizuj” (bez pytania o odinstalowanie i bez wyboru folderu). |
| 1.0.6 | `Markdown editor by Paweł Kowalczuk_1.0.6_x64-setup.exe` | 4.16 MB | `1CFC288BF1760620960DCF23AACBAA86C01CCE61CAE84AAC51A3F49875681E4F` | Ustawienia → Kolory w trzech kolumnach (bez przewijania przy standardowym rozmiarze okna); jaśniejsze tło tooltipów i nowa opcja „Tło tooltipów”. |
| 1.0.7 | `Markdown editor by Paweł Kowalczuk_1.0.7_x64-setup.exe` | 4.16 MB | `242567C4F1C6917E5087936B0269466C57C94EE8C11EFC716333C56AB6553A85` | Wspólna wersja z pierwszym wydaniem macOS; mechanizmy testowe tylko w buildzie testowym; działanie w Windows bez zmian. |
| 1.0.8 | `Markdown editor by Paweł Kowalczuk_1.0.8_x64-setup.exe` | 4.16 MB | `5CE998A22B503D0C31C4070F91B9F10E5686E6269DB75AF703043E12D0525B38` | Okno ustawień: wyśrodkowane (wg sekcji „Kolory”), stała górna krawędź przy zmianie zakładek, przesuwanie paskiem tytułu w granicach okna, pozycja domyślna przy każdym otwarciu. |

## macOS (`release/macos/`)

| Wersja | Plik | Rozmiar | SHA-256 | Zmiany |
|---|---|---|---|---|
| 1.0.7 | `Markdown editor by Paweł Kowalczuk_1.0.7_aarch64.dmg` | 4.64 MB | `412350D549173478E986018669D893A22A380A3FBDE7ADD0933D88189DD94EE4` | Pierwsze wydanie macOS (Apple Silicon/ARM64, macOS 14+), podpis ad hoc bez notaryzacji; zbudowane i przetestowane w GitHub Actions (run 46184117103, macOS 26.7.2). Pierwsze uruchomienie: `docs/MACOS.md`, sekcja 6. |
| 1.0.8 | `Markdown editor by Paweł Kowalczuk_1.0.8_aarch64.dmg` | 4.64 MB | `8BC4696471A4229C1FCC02E7505FB2C11800B68A452DFF325A7A0F4BAF7339E3` | Okno ustawień jak w Windows 1.0.8; GitHub Actions run 46188651132 (macOS 26.7.2). |

## GitHub Releases

W GitHub Releases pliki mają nazwy ASCII (GitHub zamienia spacje i polskie znaki), np. `markdown-editor_1.0.6_windows_x64-setup.exe`, obok plik `.sha256`. Zawartość jest identyczna z plikami lokalnymi (ta sama suma SHA-256).

| Wersja | Tag | Commit |
|---|---|---|
| 1.0.0 | `v1.0.0` | `3af0486` |
| 1.0.1 | `v1.0.1` | `6773d7a` |
| 1.0.2 | `v1.0.2` | `5e8f5fe` |
| 1.0.3 | `v1.0.3` | `08eaf69` |
| 1.0.4 | `v1.0.4` | `5afa829` |
| 1.0.5 | `v1.0.5` | `97c25ff` |
| 1.0.6 | `v1.0.6` | `da431b7` |
| 1.0.7 (Windows + macOS) | `v1.0.7` | `9921282` |
| 1.0.8 (Windows + macOS) | `v1.0.8` | `585c677` |
