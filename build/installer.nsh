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
!define MUI_DIRECTORYPAGE_TEXT_TOP "选择 IKUN Translator 的安装位置。$\r$\n$\r$\nPython、翻译引擎、版面模型与字体均已包含，安装时无需联网下载组件。"
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "安装文件夹"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "安装完成"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "离线组件已就绪。"
!endif

!macro customPageAfterChangeDir
 !define MUI_PAGE_HEADER_TEXT "正在安装"
 !define MUI_PAGE_HEADER_SUBTEXT "正在释放离线组件并创建应用入口，请稍候。"
!macroend

!macro customWelcomePage
 !define MUI_WELCOMEPAGE_TITLE "安装 IKUN Translator"
 !define MUI_WELCOMEPAGE_TEXT "让论文阅读更轻松。$\r$\n$\r$\n连接 Zotero，生成中文译文与双语对照 PDF，并随时查看真实翻译进度。$\r$\n$\r$\n完整离线安装 · 仅为当前用户安装$\r$\n$\r$\n在线翻译服务需要网络；使用自有 API 的服务还需配置密钥。"
 !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customFinishPage
 !define MUI_FINISHPAGE_TITLE "安装已完成"
 !define MUI_FINISHPAGE_TEXT "IKUN Translator 已准备就绪。$\r$\n$\r$\n从桌面或开始菜单打开应用，然后在“Zotero 与自检”中连接插件。$\r$\n$\r$\n已有设置与译文会继续保留。"
 !define MUI_FINISHPAGE_BUTTON "完成"
 !insertmacro MUI_PAGE_FINISH
!macroend

; 升级保留配置；卸载默认保留论文与设置，交互卸载可明确选择清除。
!macro customInstallMode
 StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInstall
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
