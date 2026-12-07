; Tauri starts the updater before the current process releases its executable.
; Let that process exit before the stock Restart Manager check tries to close it.
!macro NSIS_HOOK_PREINSTALL
  ${If} $UpdateMode = 1
    Push $0
    Push $1
    Push $2
    Push $3
    Push $R0
    Push $R1

    !insertmacro RestartManager_StartSession $R0
    ${If} $R0 != ""
      !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\${MAINBINARYNAME}.exe"
      ${If} $0 = 0
        StrCpy $R1 80
        ${Do}
          System::Call 'RSTRTMGR::RmGetList(p $R0, *i0 .r1, *i0 .r2, p 0, *i0 .r3) i .r0'
          ${If} $0 <> ${ERROR_MORE_DATA}
            ${ExitDo}
          ${EndIf}
          Sleep 250
          IntOp $R1 $R1 - 1
        ${LoopUntil} $R1 = 0
      ${EndIf}
      !insertmacro RestartManager_EndSession $R0
    ${EndIf}

    Pop $R1
    Pop $R0
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  ${EndIf}
!macroend
