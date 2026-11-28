; Registers the app as a handler for .md/.markdown WITHOUT changing the default program:
; only OpenWithProgids + Applications entries are written (per-user, HKCU), so the app
; appears in "Open with" and can be chosen as default by the user in Windows settings.

!define MDE_PROGID "pl.pawelkowalczuk.markdowneditor.md"

!macro MDE_REGISTER_EXT EXT
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${MDE_PROGID}" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
!macroend

!macro MDE_UNREGISTER_EXT EXT
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${MDE_PROGID}"
  DeleteRegKey /ifempty HKCU "Software\Classes\.${EXT}\OpenWithProgids"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\${MDE_PROGID}" "" "Dokument Markdown"
  WriteRegStr HKCU "Software\Classes\${MDE_PROGID}" "FriendlyTypeName" "Dokument Markdown"
  WriteRegStr HKCU "Software\Classes\${MDE_PROGID}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr HKCU "Software\Classes\${MDE_PROGID}\shell\open" "" "Otwórz w ${PRODUCTNAME}"
  WriteRegStr HKCU "Software\Classes\${MDE_PROGID}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  !insertmacro MDE_REGISTER_EXT "md"
  !insertmacro MDE_REGISTER_EXT "markdown"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro MDE_UNREGISTER_EXT "md"
  !insertmacro MDE_UNREGISTER_EXT "markdown"
  DeleteRegKey HKCU "Software\Classes\${MDE_PROGID}"
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
