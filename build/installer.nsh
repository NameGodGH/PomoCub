; 自定义安装器脚本(electron-builder 自动 include 本文件)
; 本应用面向学生个人电脑:强制「仅为我安装」并跳过「为谁安装」选择页。
; customInstallmode 宏在 multiUserUi.nsh 的 INSTALL_MODE 页 Pre 回调中调用,
; 将 $isForceCurrentInstall 置 1 即跳过该页并直接 setInstallModePerUser(不弹 UAC)。
!macro customInstallmode
  StrCpy $isForceCurrentInstall "1"
!macroend
