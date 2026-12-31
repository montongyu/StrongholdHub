Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor zlib
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!define APP "卫戍终端"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StrongholdHub"
!define MUI_ICON "${PAYLOAD}\StrongholdHub\build\icon.ico"
!define MUI_UNICON "${MUI_ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动卫戍终端"
!define MUI_FINISHPAGE_TEXT "安装完成。启动时默认监听对局，可在设置中关闭。自动倒转和 AI 代打需单独启动。"

Name "${APP}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\StrongholdHub"
BrandingText "StrongholdHub"
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "0.1.0.4"
VIAddVersionKey "ProductName" "StrongholdHub"
VIAddVersionKey "ProductVersion" "0.1.0.4"
VIAddVersionKey "FileDescription" "卫戍终端安装程序"
VIAddVersionKey "FileVersion" "0.1.0.4"
VIAddVersionKey "LegalCopyright" "StrongholdHub contributors"

!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Var portable
Function .onInit
    ${IfNot} ${RunningX64}
        MessageBox MB_OK|MB_ICONSTOP "需要 64 位 Windows。" /SD IDOK
        Abort
    ${EndIf}
    SetShellVarContext current
    SetRegView 64
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/PORTABLE" $1
    ${IfNot} ${Errors}
        StrCpy $portable 1
        Return
    ${EndIf}
    ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
    IfFileExists "$0\Uninstall.exe" 0 done
    StrCmp $0 "" done
    MessageBox MB_OK|MB_ICONEXCLAMATION "已安装卫戍终端，请先退出并卸载旧版。卸载会保留个人回放。" /SD IDOK
    Abort
    done:
FunctionEnd

Section "卫戍终端"
    StrLen $0 $INSTDIR
    ${If} $0 > ${MAXDIR}
        MessageBox MB_OK|MB_ICONEXCLAMATION "路径过长，请选择较短的安装路径。" /SD IDOK
        SetErrorLevel 2
        Abort
    ${EndIf}
    FindFirst $0 $1 "$INSTDIR\*"
    scan:
        StrCmp $1 "" ready
        StrCmp $1 "." next
        StrCmp $1 ".." next
        FindClose $0
        MessageBox MB_OK|MB_ICONEXCLAMATION "目录中已有文件，请选择空目录，避免覆盖个人数据。" /SD IDOK
        SetErrorLevel 2
        Abort
    next:
        FindNext $0 $1
        Goto scan
    ready:
    FindClose $0
    SetOutPath "$INSTDIR"
    SetOverwrite off
    File /r /x workbench.zip "${PAYLOAD}\*"
    SetOutPath "$INSTDIR\StrongholdHub"
    SetCompress off
    File "${PAYLOAD}\StrongholdHub\workbench.zip"
    SetCompress auto
    SetOutPath "$INSTDIR"
    StrCmp $portable 1 finish
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${APP}.exe"
    CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${APP}.exe"
    WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APP} · StrongholdHub"
    WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "0.1.0.4"
    WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
    WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
    WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
    WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" ${KIB}
    finish:
SectionEnd

Section "Uninstall"
    SetShellVarContext current
    SetRegView 64
    ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
    StrCmp $0 "$INSTDIR" +2
    Abort
    Delete "$SMPROGRAMS\${APP}.lnk"
    Delete "$DESKTOP\${APP}.lnk"
    DeleteRegKey HKCU "${REGKEY}"
    ; Remove only distributed files. Keep user recordings, local preferences and caches.
    !include "${CLEANUP}"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
SectionEnd
