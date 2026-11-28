// Builds the NSIS installer with a simplified update flow.
//
// 1. `tauri build --bundles nsis` (frontend, Rust binary, generated installer.nsi, setup.exe)
// 2. installer.nsi is patched at fixed anchors (the build fails if an anchor is missing,
//    e.g. after a Tauri upgrade – then review the patches below):
//    - an existing installation of the same or an older version gets a single
//      "Aktualizacja" page with an "Aktualizuj" button (files replaced in place, no
//      uninstall step: settings, themes, session, recovery copies, file associations and
//      the install location stay as they are),
//    - the directory page is skipped when updating (previous location is kept –
//      Tauri's RestorePreviousInstallLocation already sets $INSTDIR),
//    - on update the finish page's desktop-shortcut checkbox starts unchecked unless a
//      desktop shortcut already exists.
//    First installation and downgrades keep Tauri's standard pages.
// 3. makensis recompiles it and the result replaces Tauri's setup.exe in bundle/nsis.
//
// Usage: node scripts/build-installer.mjs [--debug] [--config <file.json>]
import { execSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, copyFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const debug = args.includes("--debug");
const cfgIdx = args.indexOf("--config");
const configFile = cfgIdx >= 0 ? args[cfgIdx + 1] : null;
const profile = debug ? "debug" : "release";

const env = { ...process.env, PATH: `${process.env.USERPROFILE}\\.cargo\\bin;${process.env.PATH}` };
const tauriArgs = ["tauri", "build", "--bundles", "nsis", ...(debug ? ["--debug"] : []), ...(configFile ? ["--config", configFile] : [])];
console.log(`> npx ${tauriArgs.join(" ")}`);
const r = spawnSync("npx", tauriArgs, { cwd: root, env, stdio: "inherit", shell: true });
if (r.status !== 0) process.exit(r.status ?? 1);

const nsisDir = join(root, "src-tauri", "target", profile, "nsis", "x64");
const nsiPath = join(nsisDir, "installer.nsi");
let nsi = readFileSync(nsiPath, "utf8").replace(/\r\n/g, "\n");
writeFileSync(join(nsisDir, "installer.tauri.nsi"), nsi);

function patch(name, anchor, replacement) {
  const count = nsi.split(anchor).length - 1;
  if (count !== 1) throw new Error(`Installer patch "${name}": anchor found ${count}× (expected 1). Review scripts/build-installer.mjs for this Tauri version.`);
  nsi = nsi.replace(anchor, replacement);
}

// Variables.
patch("vars", "Var WixMode\n", "Var WixMode\nVar MdeUpdate\nVar MdeOldVersion\n");

// Remember the installed version before it is overwritten by the comparison result.
patch(
  "old-version",
  `  \${Else}
    ReadRegStr $R0 SHCTX "\${UNINSTKEY}" "DisplayVersion"
  \${EndIf}
`,
  `  \${Else}
    ReadRegStr $R0 SHCTX "\${UNINSTKEY}" "DisplayVersion"
  \${EndIf}
  StrCpy $MdeOldVersion $R0
`,
);

// Same or older version installed → single "Aktualizacja" page.
patch(
  "update-page",
  `  nsis_tauri_utils::SemverCompare "\${VERSION}" $R0
  Pop $R0
`,
  `  nsis_tauri_utils::SemverCompare "\${VERSION}" $R0
  Pop $R0

  ; [markdown-editor] Update flow: an existing installation of the same or an older
  ; version is updated in place (no uninstall, no directory page).
  \${If} $WixMode = 0
  \${AndIf} $R0 >= 0
    StrCpy $MdeUpdate 1
    \${If} $PassiveMode = 1
      Return
    \${EndIf}
    \${If} $R0 = 1
      !insertmacro MUI_HEADER_TEXT "$(mdeUpdateTitle)" "$(mdeUpdateSubtitle)"
      StrCpy $R1 "$(mdeUpdateText)"
      StrCpy $R3 "$(mdeUpdateButton)"
    \${Else}
      !insertmacro MUI_HEADER_TEXT "$(mdeReinstallTitle)" "$(mdeReinstallSubtitle)"
      StrCpy $R1 "$(mdeReinstallText)"
      StrCpy $R3 "$(mdeReinstallButton)"
    \${EndIf}
    nsDialogs::Create 1018
    Pop $R4
    \${IfThen} $(^RTL) = 1 \${|} nsDialogs::SetRTL $(^RTL) \${|}
    \${NSD_CreateLabel} 0 0 100% 100% $R1
    Pop $R4
    GetDlgItem $R4 $HWNDPARENT 1
    SendMessage $R4 \${WM_SETTEXT} 0 "STR:$R3"
    nsDialogs::Show
    Return
  \${EndIf}
  StrCpy $MdeUpdate 0
`,
);

// Leaving the update page: install over the existing files.
patch(
  "update-leave",
  "Function PageLeaveReinstall\n",
  `Function PageLeaveReinstall
  \${If} $MdeUpdate = 1
    ; restore the standard caption of the Next/Install button
    GetDlgItem $R4 $HWNDPARENT 1
    SendMessage $R4 \${WM_SETTEXT} 0 "STR:$(^NextBtn)"
    Return
  \${EndIf}
`,
);

// Directory page: skipped when updating.
patch(
  "directory-page",
  `; 5. Choose install directory page
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_DIRECTORY`,
  `; 5. Choose install directory page (skipped when updating an existing installation)
!define MUI_PAGE_CUSTOMFUNCTION_PRE MdeSkipDirectoryIfUpdate
!insertmacro MUI_PAGE_DIRECTORY`,
);

// Finish page: on update, do not pre-check the desktop shortcut unless it already exists.
patch(
  "finish-page",
  `!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_FINISH`,
  `!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!define MUI_PAGE_CUSTOMFUNCTION_SHOW MdeFinishShow
!insertmacro MUI_PAGE_FINISH

Function MdeSkipDirectoryIfUpdate
  \${If} $MdeUpdate = 1
    Abort
  \${EndIf}
  Call SkipIfPassive
FunctionEnd

Function MdeFinishShow
  \${If} $MdeUpdate = 1
  \${AndIfNot} \${FileExists} "$DESKTOP\\\${PRODUCTNAME}.lnk"
    \${NSD_Uncheck} $mui.FinishPage.ShowReadme
  \${EndIf}
FunctionEnd`,
);

// Texts (Polish and English).
const englishInclude = nsi.split("\n").find((l) => /^\s*!include ".*\\English\.nsh"\s*$/.test(l));
if (!englishInclude) throw new Error('Installer patch "strings": English.nsh include not found.');
const strings = `
; [markdown-editor] update flow texts
LangString mdeUpdateTitle \${LANG_POLISH} "Aktualizacja"
LangString mdeUpdateSubtitle \${LANG_POLISH} "Wykryto zainstalowaną wcześniejszą wersję aplikacji."
LangString mdeUpdateText \${LANG_POLISH} "Zainstalowana wersja: $MdeOldVersion$\\r$\\nNowa wersja: \${VERSION}$\\r$\\n$\\r$\\nAplikacja zostanie zaktualizowana w dotychczasowej lokalizacji:$\\r$\\n$INSTDIR$\\r$\\n$\\r$\\nUstawienia, motywy, sesja, kopie robocze i skojarzenia plików zostaną zachowane.$\\r$\\n$\\r$\\nZamknij aplikację, jeśli jest uruchomiona, i kliknij „Aktualizuj”."
LangString mdeUpdateButton \${LANG_POLISH} "&Aktualizuj"
LangString mdeReinstallTitle \${LANG_POLISH} "Ponowna instalacja"
LangString mdeReinstallSubtitle \${LANG_POLISH} "Ta wersja aplikacji jest już zainstalowana."
LangString mdeReinstallText \${LANG_POLISH} "Zainstalowana wersja: $MdeOldVersion$\\r$\\n$\\r$\\nAplikacja zostanie zainstalowana ponownie w dotychczasowej lokalizacji:$\\r$\\n$INSTDIR$\\r$\\n$\\r$\\nUstawienia, motywy, sesja, kopie robocze i skojarzenia plików zostaną zachowane."
LangString mdeReinstallButton \${LANG_POLISH} "&Zainstaluj"
LangString mdeUpdateTitle \${LANG_ENGLISH} "Update"
LangString mdeUpdateSubtitle \${LANG_ENGLISH} "An earlier version of the application is installed."
LangString mdeUpdateText \${LANG_ENGLISH} "Installed version: $MdeOldVersion$\\r$\\nNew version: \${VERSION}$\\r$\\n$\\r$\\nThe application will be updated in its current location:$\\r$\\n$INSTDIR$\\r$\\n$\\r$\\nSettings, themes, session, recovery copies and file associations are kept.$\\r$\\n$\\r$\\nClose the application if it is running and click Update."
LangString mdeUpdateButton \${LANG_ENGLISH} "&Update"
LangString mdeReinstallTitle \${LANG_ENGLISH} "Reinstall"
LangString mdeReinstallSubtitle \${LANG_ENGLISH} "This version is already installed."
LangString mdeReinstallText \${LANG_ENGLISH} "Installed version: $MdeOldVersion$\\r$\\n$\\r$\\nThe application will be reinstalled in its current location:$\\r$\\n$INSTDIR$\\r$\\n$\\r$\\nSettings, themes, session, recovery copies and file associations are kept."
LangString mdeReinstallButton \${LANG_ENGLISH} "&Reinstall"
`;
patch("strings", englishInclude + "\n", englishInclude + "\n" + strings);

writeFileSync(nsiPath, nsi);

// Recompile with Tauri's NSIS.
const makensis = join(process.env.LOCALAPPDATA, "tauri", "NSIS", "makensis.exe");
if (!existsSync(makensis)) throw new Error(`makensis not found: ${makensis}`);
console.log("> makensis (patched installer.nsi)");
execSync(`"${makensis}" -INPUTCHARSET UTF8 -OUTPUTCHARSET UTF8 -V2 installer.nsi`, { cwd: nsisDir, stdio: "inherit" });

const bundleDir = join(root, "src-tauri", "target", profile, "bundle", "nsis");
const setups = readdirSync(bundleDir).filter((f) => f.endsWith("-setup.exe"));
const outName = nsi.match(/!define OUTFILE "([^"]+)"/)?.[1] ?? "nsis-output.exe";
const version = nsi.match(/!define VERSION "([^"]+)"/)[1];
const target = setups.find((f) => f.includes(`_${version}_`));
if (!target) throw new Error(`Tauri setup for ${version} not found in ${bundleDir}`);
copyFileSync(join(nsisDir, outName), join(bundleDir, target));
console.log(`Installer with update flow: ${join(bundleDir, target)}`);
