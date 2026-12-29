; Tauri supplies the binary, resource paths, version and existing WebView2 bootstrapper.
Target {{installer_target}}
Unicode true
ManifestDPIAware true
ManifestDPIAwareness PerMonitorV2
SetCompressor /SOLID lzma
RequestExecutionLevel user
CRCCheck force
AllowSkipFiles off
!include MUI2.nsh
!include FileFunc.nsh
!include WordFunc.nsh
!include x64.nsh
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!include "Win\RestartManager.nsh"
!include "shell.nsh"
!define PRODUCTNAME "{{product_name}}"
!define VERSION "{{version}}"
!define BUNDLEID "{{bundle_id}}"
!define MANUFACTURER "{{manufacturer}}"
!define KEY "Software\${MANUFACTURER}\${PRODUCTNAME}"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}"
!define EXE "{{main_binary_name}}.exe"
!define INSTALLWEBVIEW2MODE "{{install_webview2_mode}}"
!define WEBVIEW2INSTALLERARGS "{{webview2_installer_args}}"
!define WEBVIEW2BOOTSTRAPPERPATH "{{webview2_bootstrapper_path}}"
!define WEBVIEW2INSTALLERPATH "{{webview2_installer_path}}"
!define MINIMUMWEBVIEW2VERSION "{{minimum_webview2_version}}"
!if "{{allow_downgrades}}" != "false"
  !error "Downgrades must be disabled"
!endif
Name "{{product_name}}"
OutFile "{{out_file}}"
InstallDir "$LOCALAPPDATA\${PRODUCTNAME}"
VIProductVersion "{{version_with_build}}"
VIAddVersionKey "ProductName" "{{product_name}}"
VIAddVersionKey "FileDescription" "{{product_name}}"
VIAddVersionKey "FileVersion" "{{version}}"
VIAddVersionKey "ProductVersion" "{{version}}"
VIAddVersionKey "LegalCopyright" "MIT"
{{#if uninstaller_sign_cmd}}
!uninstfinalize '{{uninstaller_sign_cmd}}'
{{/if}}
!define MUI_ICON "{{installer_icon}}"
!define MUI_UNICON "{{installer_icon}}"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "{{header_image}}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "{{sidebar_image}}"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(DesktopLink)"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"
LangString DesktopLink ${LANG_SIMPCHINESE} "创建桌面快捷方式"
LangString DesktopLink ${LANG_ENGLISH} "Create a desktop shortcut"
LangString Busy ${LANG_SIMPCHINESE} "请保存工作并退出星联，然后重试。"
LangString Busy ${LANG_ENGLISH} "Save your work and close the app, then retry."
LangString Downgrade ${LANG_SIMPCHINESE} "已安装更高版本，无法降级。"
LangString Downgrade ${LANG_ENGLISH} "A newer version is already installed."
LangString InvalidDir ${LANG_SIMPCHINESE} "请使用空目录或原安装目录。若上次安装中断，请先检查 .xinglian-stage 中的备份。"
LangString InvalidDir ${LANG_ENGLISH} "Use an empty or the original directory. Check .xinglian-stage for interrupted installations."
LangString Failed ${LANG_SIMPCHINESE} "安装失败。请检查磁盘空间、权限和文件占用。备份若未还原，请保留 .xinglian-stage 目录。"
LangString Failed ${LANG_ENGLISH} "Install failed. Check disk space, permissions and locks. Keep any remaining backups in .xinglian-stage."
Var OldVersion
Var Previous
Var UpdateMode
Var Session
Var Stage
!include "SimpChinese.nsh"
!include "English.nsh"

!macro Stop reason
  MessageBox MB_ICONSTOP|MB_OK "$(${reason})" /SD IDOK
  Abort
!macroend

; Fail closed on failed detection. Never terminate an application or a transfer.
!macro RequireClosed
  retry_check:
  IfFileExists "$INSTDIR\${EXE}" 0 closed
  !insertmacro RestartManager_StartSession $Session
  StrCmp $Session "" busy
  !insertmacro RestartManager_RegisterFile $Session "$INSTDIR\${EXE}"
  StrCmp $0 0 0 end_session
  System::Call 'RSTRTMGR::RmGetList(p $Session, *i .r1, *i .r2, p 0, *i .r3) i .r0'
  end_session:
  Push $0
  !insertmacro RestartManager_EndSession $Session
  Pop $0
  StrCmp $0 0 closed
  busy:
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(Busy)" /SD IDCANCEL IDRETRY retry_check
  Abort
  closed:
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    Abort
  ${EndIf}
  SetRegView 64
  StrCpy $UpdateMode 0
  ReadRegStr $Previous HKCU "${KEY}" ""
  ReadRegStr $0 HKCU "${UNKEY}" "DisplayVersion"
  StrCpy $OldVersion $0
  ${If} $0 != ""
    ${VersionCompare} "$0" "{{version}}" $1
    ${If} $1 == 1
      !insertmacro Stop Downgrade
    ${EndIf}
  ${EndIf}
  ${If} $Previous == ""
  ${AndIf} $OldVersion != ""
    !insertmacro Stop InvalidDir
  ${EndIf}
  ${If} $Previous != ""
    StrCpy $INSTDIR $Previous
  ${EndIf}
FunctionEnd

Function DesktopShortcut
  IfFileExists "$DESKTOP\${PRODUCTNAME}.lnk" +2
  CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${EXE}"
FunctionEnd

Section Preflight
  StrCpy $Stage "$INSTDIR\.xinglian-stage"
  ${If} ${FileExists} "$Stage\*.*"
    !insertmacro Stop InvalidDir
  ${EndIf}
  ${If} $Previous != ""
    ReadRegStr $0 HKCU "${UNKEY}" "MainBinaryName"
    ${If} $INSTDIR != $Previous
    ${OrIf} $0 != "${EXE}"
      !insertmacro Stop InvalidDir
    ${EndIf}
  ${ElseIf} ${FileExists} "$INSTDIR\*.*"
    ; NSIS reports . and .. for an empty directory. Reject any other entry.
    FindFirst $0 $1 "$INSTDIR\*.*"
    ${DoWhile} $1 != ""
      ${If} $1 != "."
      ${AndIf} $1 != ".."
        FindClose $0
        !insertmacro Stop InvalidDir
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
  ${EndIf}
  !insertmacro RequireClosed
SectionEnd

!include "webview2.nsh"

!macro DeleteResource dir file
  Delete "${dir}\${file}"
!macroend

; Prepare every file before touching the existing installation.
!macro SwapFile file
  IfFileExists "$INSTDIR\${file}" 0 +3
  Rename "$INSTDIR\${file}" "$Stage\previous\${file}"
  IfErrors rollback
  Rename "$Stage\${file}" "$INSTDIR\${file}"
  IfErrors rollback
!macroend

!macro RestoreFile file
  IfFileExists "$Stage\${file}" +2
  Delete "$INSTDIR\${file}"
  IfFileExists "$Stage\previous\${file}" 0 +2
  Rename "$Stage\previous\${file}" "$INSTDIR\${file}"
!macroend

Section Install
  ClearErrors
  CreateDirectory "$Stage\previous"
  IfErrors failed
  SetOutPath "$Stage"
  SetOverwrite on
  File "/oname=${EXE}" "{{main_binary_path}}"
  {{#each resources}}
    File "/oname={{this.[1]}}" "{{no-escape @key}}"
  {{/each}}
  WriteUninstaller "$Stage\uninstall.exe"
  IfErrors failed
  SetOutPath "$INSTDIR"
  !insertmacro SwapFile "${EXE}"
  {{#each resources}}
    !insertmacro SwapFile "{{this.[1]}}"
  {{/each}}
  !insertmacro SwapFile "uninstall.exe"
  WriteRegStr HKCU "${KEY}" "" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "{{product_name}}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "{{manufacturer}}"
  WriteRegStr HKCU "${UNKEY}" "MainBinaryName" "${EXE}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" '"$INSTDIR\${EXE}"'
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" '"$INSTDIR"'
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "{{version}}"
  IfErrors 0 registry_ok
  ${If} $OldVersion == ""
    DeleteRegKey HKCU "${UNKEY}"
    DeleteRegValue HKCU "${KEY}" ""
  ${Else}
    WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "$OldVersion"
  ${EndIf}
  Goto rollback
  registry_ok:
  IfFileExists "$SMPROGRAMS\${PRODUCTNAME}.lnk" +2
  CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${EXE}"
  Delete "$Stage\previous\${EXE}"
  Delete "$Stage\previous\uninstall.exe"
  {{#each resources}}
    !insertmacro DeleteResource "$Stage\previous" "{{this.[1]}}"
  {{/each}}
  RMDir "$Stage\previous"
  RMDir "$Stage"
  Goto done
  rollback:
  !insertmacro RestoreFile "uninstall.exe"
  {{#each resources}}
    !insertmacro RestoreFile "{{this.[1]}}"
  {{/each}}
  !insertmacro RestoreFile "${EXE}"
  failed:
  SetOutPath "$INSTDIR"
  Delete "$Stage\${EXE}"
  Delete "$Stage\uninstall.exe"
  {{#each resources}}
    !insertmacro DeleteResource "$Stage" "{{this.[1]}}"
  {{/each}}
  RMDir "$Stage\previous"
  RMDir "$Stage"
  !insertmacro Stop Failed
  done:
SectionEnd

Section Uninstall
  SetRegView 64
  ReadRegStr $Previous HKCU "${KEY}" ""
  StrCmp $Previous "$INSTDIR" +2
  Abort
  !insertmacro RequireClosed
  ClearErrors
  Delete "$INSTDIR\${EXE}"
  IfErrors 0 +2
  Abort
  {{#each resources}}
    !insertmacro DeleteResource "$INSTDIR" "{{this.[1]}}"
  {{/each}}
  !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${EXE}"
  Pop $0
  StrCmp $0 1 0 +2
  Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  !insertmacro IsShortcutTarget "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${EXE}"
  Pop $0
  StrCmp $0 1 0 +2
  Delete "$DESKTOP\${PRODUCTNAME}.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  DeleteRegValue HKCU "${KEY}" ""
  DeleteRegKey /ifempty HKCU "${KEY}"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
