; 原生向导沿用应用的雾蓝视觉，中文使用清晰的微软雅黑 UI。
; 保持键盘导航、系统 DPI 缩放和高对比度支持。
SetFont "Microsoft YaHei UI" 10
ManifestDPIAware true
!define MUI_BGCOLOR "F5F8FC"
!define MUI_TEXTCOLOR "20344B"
!define MUI_HEADER_TRANSPARENT_TEXT
!define MUI_HEADERIMAGE_BITMAP_STRETCH "FitControl"
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH "FitControl"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP_STRETCH "FitControl"
!define MUI_ABORTWARNING
!ifndef BUILD_UNINSTALLER
!define MUI_PAGE_HEADER_TEXT "选择安装位置"
!define MUI_PAGE_HEADER_SUBTEXT "安装到当前账户可写的文件夹，无需管理员权限。"
!define MUI_DIRECTORYPAGE_TEXT_TOP "选择 IKUN Translator 的安装位置。$\r$\n$\r$\nPython、翻译引擎、版面模型与中英核心字体均已内置，安装时无需联网下载组件。"
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "安装文件夹"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "安装完成"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "离线组件已就绪。"
!endif

!macro customPageAfterChangeDir
 !define MUI_PAGE_HEADER_TEXT "正在安装"
 !define MUI_PAGE_HEADER_SUBTEXT "正在全核并行流式释放离线组件，请稍候。"
!macroend

!macro customWelcomePage
 !define MUI_WELCOMEPAGE_TITLE "安装 IKUN Translator"
 !define MUI_WELCOMEPAGE_TEXT "让论文阅读更轻松。$\r$\n$\r$\n连接 Zotero，生成中文译文与双语对照 PDF，并随时查看真实翻译进度。$\r$\n$\r$\n极速离线安装 · 仅为当前用户安装$\r$\n$\r$\n在线翻译服务需要网络；使用自有 API 的服务还需配置密钥。"
 !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customFinishPage
 !define MUI_FINISHPAGE_TITLE "安装已完成"
 !define MUI_FINISHPAGE_TEXT "IKUN Translator 已准备就绪。$\r$\n$\r$\n打开应用后，可在“环境配置”中一键连接 Zotero 插件并立即开始翻译。"
 !define MUI_FINISHPAGE_RUN "$appExe"
 !define MUI_FINISHPAGE_RUN_TEXT "立即启动 IKUN Translator"
 !define MUI_FINISHPAGE_BUTTON "完成"
 !insertmacro MUI_PAGE_FINISH
!macroend

; 仅为当前用户安装；卸载默认保留个人数据，交互卸载可明确勾选一并清除。
!macro customInstallMode
 StrCpy $isForceCurrentInstall "1"
!macroend

; 使用原生 Win32 nsProcess 替代默认 PowerShell + WMI 进程检测，启动与安装提速数秒。
!macro customCheckAppRunning
 ${IfNot} ${Silent}
  SetDetailsPrint textonly
  DetailPrint "正在检查运行状态…"
 ${EndIf}
 ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
 ${If} $R0 == 0
  ${If} ${isUpdated}
   Sleep 300
  ${Else}
   StrCpy $R9 0
   MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK +2
   StrCpy $R9 1
   ${If} $R9 == 1
    ${nsProcess::Unload}
    Quit
   ${EndIf}
  ${EndIf}
  ${IfNot} ${Silent}
   DetailPrint "正在关闭运行中的 IKUN Translator…"
  ${EndIf}
  ${nsProcess::CloseProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  Sleep 500
  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${If} $R0 == 0
   Sleep 800
   ${nsProcess::KillProcess} "${APP_EXECUTABLE_FILENAME}" $R0
   Sleep 400
   ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
   ${If} $R0 == 0
    ${nsProcess::Unload}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(appCannotBeClosed)"
    Quit
   ${EndIf}
  ${EndIf}
 ${EndIf}
 ${nsProcess::Unload}
!macroend

; 覆盖升级或卸载时直接原地清理 $INSTDIR，消除跨盘向 TEMP 搬运造成的卡顿。
!macro customRemoveFiles
 ${IfNot} ${Silent}
  SetDetailsPrint textonly
  DetailPrint "正在清理旧版本程序文件…"
 ${EndIf}
 SetOutPath $TEMP
 RMDir /r "$INSTDIR"
!macroend

!macro customInstall
 ; 全新 64 位零中转多线程流式解压：直接从安装包尾部并行读取并写入目标目录，实时驱动百分比与速度进度条。
 ${If} ${FileExists} "$INSTDIR\.ikun-extract.exe"
  ${IfNot} ${Silent}
   SetDetailsPrint textonly
   DetailPrint "正在并行释放离线组件与运行环境…"
   nsExec::Exec '"$INSTDIR\.ikun-extract.exe" "$EXEPATH" "$INSTDIR" "$HWNDPARENT"'
  ${Else}
   nsExec::Exec '"$INSTDIR\.ikun-extract.exe" "$EXEPATH" "$INSTDIR" "0"'
  ${EndIf}
  Pop $0
  Delete "$INSTDIR\.ikun-extract.exe"
  ${If} $0 != 0
  ${OrIfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
   MessageBox MB_OK|MB_ICONSTOP "离线组件释放失败（错误码 $0），请确认安装包完整且磁盘空间充足后重试。"
   Abort
  ${EndIf}
 ${EndIf}

 ${IfNot} ${Silent}
  SetDetailsPrint textonly
  DetailPrint "正在创建应用入口与快捷方式…"
 ${EndIf}
 ; 使用真实文件路径供 Windows Shell 读取，不能指向 app.asar 内的图标。
 ; 覆盖升级时仅更新仍存在的入口，尊重用户主动删除快捷方式的选择。
 ${If} ${FileExists} "$newStartMenuLink"
  CreateShortCut "$newStartMenuLink" "$appExe" "" "$INSTDIR\resources\icons\app.ico" 0 "" "" "IKUN Translator"
  WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
 ${EndIf}
 ${If} ${FileExists} "$newDesktopLink"
  CreateShortCut "$newDesktopLink" "$appExe" "" "$INSTDIR\resources\icons\app.ico" 0 "" "" "IKUN Translator"
  WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
 ${EndIf}
 System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
 ${IfNot} ${Silent}
  DetailPrint "离线组件已就绪。"
 ${EndIf}
!macroend

!macro customUnInstall
 ${IfNot} ${isUpdated}
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "IKUN Translator"
  IfSilent keepUserData
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "是否同时删除 IKUN Translator 的设置、缓存、历史和译文？$\r$\n选择“否”会保留这些个人数据，方便以后重装。" IDNO keepUserData
  RMDir /r "$LOCALAPPDATA\IKUN Translator"
  RMDir /r "$APPDATA\IKUN Translator"
  keepUserData:
 ${EndIf}
!macroend
