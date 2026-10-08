Unicode True

!include "MUI2.nsh"

Name "SKU Server"
OutFile "release\SKU Server Setup.exe"

InstallDir "$PROGRAMFILES64\SKU Server"

InstallDirRegKey HKLM \
  "Software\CompuClear\SKU Server" \
  "InstallLocation"

RequestExecutionLevel admin

SetCompressor /SOLID lzma

BrandingText "CompuClear"

VIProductVersion "1.0.0.0"

VIAddVersionKey "ProductName" "SKU Server"
VIAddVersionKey "FileDescription" "CompuClear SKU Server Setup"
VIAddVersionKey "CompanyName" "CompuClear"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "ProductVersion" "1.0.0"

!define MUI_ABORTWARNING

!define MUI_FINISHPAGE_SHOWREADME \
  "$INSTDIR\server-address.txt"

!define MUI_FINISHPAGE_SHOWREADME_TEXT \
  "Open server address"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"


Section "SKU Server" SEC01

  SetRegView 64

  SetOutPath "$PLUGINSDIR\SkuServerPayload"

  File /r "Deployment\*.*"

  DetailPrint "Configuring SKU Server..."

  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\SkuServerPayload\install-server.ps1" -InstallDirectory "$INSTDIR"' $0

  ${If} $0 != 0

    MessageBox MB_ICONSTOP|MB_OK \
      "SKU Server configuration failed.$\r$\n$\r$\nThe installer cannot continue."

    Abort

  ${EndIf}

  WriteRegStr HKLM \
    "Software\CompuClear\SKU Server" \
    "InstallLocation" \
    "$INSTDIR"

  WriteUninstaller \
    "$INSTDIR\Uninstall.exe"

  WriteRegStr HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "DisplayName" \
    "SKU Server"

  WriteRegStr HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "DisplayVersion" \
    "1.0.0"

  WriteRegStr HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "Publisher" \
    "CompuClear"

  WriteRegStr HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "InstallLocation" \
    "$INSTDIR"

  WriteRegStr HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "UninstallString" \
    '"$INSTDIR\Uninstall.exe"'

  WriteRegDWORD HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "NoModify" \
    1

  WriteRegDWORD HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server" \
    "NoRepair" \
    1

SectionEnd


Section "Uninstall"

  SetRegView 64

  DetailPrint "Stopping SKU Server service..."

  nsExec::ExecToLog \
    'sc.exe stop SkuServerService'

  Sleep 2000

  nsExec::ExecToLog \
    'sc.exe delete SkuServerService'

  DetailPrint "Removing SKU Server firewall rule..."

  nsExec::ExecToLog \
    'powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "Get-NetFirewallRule -DisplayName $\'SKU Server API$\' -ErrorAction SilentlyContinue | Remove-NetFirewallRule"'

  Delete \
    "$INSTDIR\SkuServerService.exe"

  Delete \
    "$INSTDIR\server-address.txt"

  RMDir /r \
    "$INSTDIR\Backend"

  Delete \
    "$INSTDIR\Uninstall.exe"

  RMDir \
    "$INSTDIR"

  DeleteRegKey HKLM \
    "Software\CompuClear\SKU Server"

  DeleteRegKey HKLM \
    "Software\Microsoft\Windows\CurrentVersion\Uninstall\SKU Server"

  MessageBox MB_ICONINFORMATION|MB_OK \
    "SKU Server has been removed.$\r$\n$\r$\nThe PostgreSQL database has been left intact to protect your SKU data."

SectionEnd