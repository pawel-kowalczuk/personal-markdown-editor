#!/usr/bin/env bash
# Verifies the production macOS DMG (runs on macOS, used by .github/workflows/macos.yml):
#  - SHA-256, DMG integrity (hdiutil verify), contents (app + Applications link),
#  - architecture (arm64 only), ad-hoc code signature (codesign --verify --deep --strict),
#  - Info.plist (version, minimum macOS, .md association with rank Alternate),
#  - no test mechanisms in the production binary (no WebDriver server, no test hooks),
#  - install by copying into /Applications, launch from there with a Markdown file,
#    screenshot, Apple Event "quit", process exit.
# Results: tests/e2e/.work/macos-package/report.txt (+ screenshot).
set -euo pipefail

APP_NAME="${APP_NAME:-Markdown editor by Paweł Kowalczuk}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/tests/e2e/.work/macos-package"
mkdir -p "$OUT"
REPORT="$OUT/report.txt"
: > "$REPORT"
log() { echo "$*" | tee -a "$REPORT"; }
fail() { log "FAIL: $*"; exit 1; }

DMG="$(ls "$ROOT"/src-tauri/target/release/bundle/dmg/*.dmg | head -1)"
[ -f "$DMG" ] || fail "brak pliku DMG"
log "DMG: $(basename "$DMG") ($(stat -f %z "$DMG") B)"
( cd "$(dirname "$DMG")" && shasum -a 256 "$(basename "$DMG")" > "$(basename "$DMG").sha256" )
log "SHA-256: $(cut -d' ' -f1 "$DMG.sha256")"

log "--- hdiutil verify"
hdiutil verify "$DMG" 2>&1 | tail -2 | tee -a "$REPORT"
hdiutil imageinfo "$DMG" | grep -E "^Format:|Checksum Type|Checksum Value" | tee -a "$REPORT" || true

MNT="$(mktemp -d)/dmg"
mkdir -p "$MNT"
hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$DMG" > /dev/null
trap 'hdiutil detach "$MNT" -quiet 2>/dev/null || true' EXIT
log "--- zawartość DMG"
ls -la "$MNT" | tee -a "$REPORT"
APP="$MNT/$APP_NAME.app"
[ -d "$APP" ] || fail "brak aplikacji w DMG"
[ -L "$MNT/Applications" ] || log "UWAGA: brak skrótu Applications w DMG"
BIN="$APP/Contents/MacOS/markdown-editor"

log "--- architektura"
ARCHS="$(lipo -archs "$BIN")"
log "lipo: $ARCHS"
file "$BIN" | tee -a "$REPORT"
[ "$ARCHS" = "arm64" ] || fail "oczekiwano wyłącznie arm64"

log "--- podpis"
codesign --verify --deep --strict --verbose=2 "$APP" 2>&1 | tee -a "$REPORT"
codesign -dv --verbose=4 "$APP" 2>&1 | grep -E "^(Identifier|Format|CodeDirectory|Signature|Authority|TeamIdentifier|Runtime|Sealed)" | tee -a "$REPORT" || true
codesign -dv "$APP" 2>&1 | grep -q "Signature=adhoc" || fail "oczekiwano podpisu ad hoc"
log "--- Gatekeeper (spctl) – odrzucenie jest oczekiwane dla podpisu ad hoc bez notaryzacji"
spctl --assess --type execute -vv "$APP" 2>&1 | tee -a "$REPORT" || true

log "--- Info.plist"
plutil -p "$APP/Contents/Info.plist" | grep -E "CFBundleIdentifier|CFBundleShortVersionString|CFBundleVersion|LSMinimumSystemVersion|LSHandlerRank|CFBundleTypeExtensions|CFBundleTypeRole|md\"|markdown\"" | tee -a "$REPORT"
plutil -p "$APP/Contents/Info.plist" | grep -q '"LSHandlerRank" => "Alternate"' || fail "skojarzenie .md powinno mieć rangę Alternate (bez przejmowania programu domyślnego)"

log "--- brak mechanizmów testowych w wersji produkcyjnej"
if strings -a "$BIN" | grep -q "TAURI_WEBDRIVER_PORT\|wdio-webdriver"; then fail "plik binarny zawiera serwer WebDriver"; fi
if strings -a "$BIN" | grep -q "__MDE__"; then fail "plik binarny zawiera hooki testowe"; fi
log "OK: brak serwera WebDriver i hooków testowych"

log "--- instalacja: kopiowanie do /Applications"
DEST="/Applications/$APP_NAME.app"
rm -rf "$DEST"
ditto "$APP" "$DEST"
codesign --verify --deep --strict "$DEST" && log "OK: podpis po skopiowaniu"
hdiutil detach "$MNT" -quiet
trap - EXIT

log "--- uruchomienie z /Applications z dokumentem Markdown"
DOC_DIR="$OUT/doc"
mkdir -p "$DOC_DIR"
printf '# Test pakietu DMG\n\nZażółć **gęślą** jaźń.\n\n- [x] uruchomienie z /Applications\n' > "$DOC_DIR/Test pakietu ł.md"
# Even if test variables are set, the production app must not start a WebDriver server.
open --env MDE_TEST=1 --env TAURI_WEBDRIVER_PORT=4599 -a "$DEST" "$DOC_DIR/Test pakietu ł.md"
for i in $(seq 1 30); do pgrep -x markdown-editor > /dev/null && break; sleep 1; done
pgrep -x markdown-editor > /dev/null || fail "aplikacja nie uruchomiła się"
sleep 6
log "proces: $(ps -o pid=,rss=,command= -p "$(pgrep -x markdown-editor | head -1)")"
if curl -s -m 2 "http://127.0.0.1:4599/status" > /dev/null; then fail "wersja produkcyjna odpowiada jako serwer WebDriver"; fi
log "OK: brak serwera WebDriver w uruchomionej wersji produkcyjnej"
screencapture -x "$OUT/dmg-app-z-applications.png" 2>&1 | tee -a "$REPORT" || log "UWAGA: screencapture niedostępne"
[ -s "$OUT/dmg-app-z-applications.png" ] && log "zrzut ekranu: dmg-app-z-applications.png"
osascript -e "tell application \"System Events\" to get name of every window of (first process whose name is \"markdown-editor\")" 2>&1 | tee -a "$REPORT" || log "UWAGA: odczyt okien przez System Events niedostępny"
log "--- zakończenie przez Apple Event (quit)"
osascript -e "tell application id \"pl.pawelkowalczuk.markdowneditor\" to quit" 2>&1 | tee -a "$REPORT" || true
for i in $(seq 1 15); do pgrep -x markdown-editor > /dev/null || break; sleep 1; done
if pgrep -x markdown-editor > /dev/null; then
  log "UWAGA: aplikacja nie zakończyła się po Apple Event quit – zamykam"
  pkill -x markdown-editor || true
else
  log "OK: aplikacja zakończyła się"
fi
log "WYNIK: weryfikacja pakietu zakończona"
