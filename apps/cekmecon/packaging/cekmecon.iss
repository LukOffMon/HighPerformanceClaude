; Inno Setup 6 script for the Windows installer of Toilet Bamboo Paper GeekMcON.
; Built by packaging/build.py (defines AppVersion, SrcDir, IconFile). Per-user install, no admin rights.
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{6F1B3C2A-7E44-4C1D-9B0E-CEC0B4AB0001}
AppName=GeekMcON
AppVerName=Toilet Bamboo Paper GeekMcON {#AppVersion}
AppVersion={#AppVersion}
AppPublisher=LukOffMon
AppPublisherURL=https://lukoffmon.github.io/HighPerformanceClaude/cekmecon/
DefaultDirName={localappdata}\Programs\Cekmecon
DefaultGroupName=GeekMcON
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputBaseFilename=Cekmecon-Setup-Windows
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\Cekmecon.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; force: the MCP bridges (cekmecon-cli.exe) that Claude Code sessions keep open are console programs
; with no window, so a polite close fails and a silent update would abort
CloseApplications=force

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "startup"; Description: "Iniciar GeekMcON con Windows (oculto en la bandeja)"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; one folder (PyInstaller onedir): Cekmecon.exe (window app), cekmecon-cli.exe (console: MCP bridge) and the shared _internal folder
Source: "{#SrcDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; shortcuts from versions before 1.2, when the app was called Çekmecón
Type: files; Name: "{autoprograms}\Çekmecón.lnk"
Type: files; Name: "{autodesktop}\Çekmecón.lnk"

[Icons]
; AppUserModelID = the one the app sets at runtime, so the pinned icon and the running window are one taskbar entry
Name: "{autoprograms}\GeekMcON"; Filename: "{app}\Cekmecon.exe"; AppUserModelID: "LukOffMon.GeekMcON"
Name: "{autodesktop}\GeekMcON"; Filename: "{app}\Cekmecon.exe"; AppUserModelID: "LukOffMon.GeekMcON"; Tasks: desktopicon

[Registry]
; geekmcon:// links (open a note, search, prefill a capture) from other apps
Root: HKCU; Subkey: "Software\Classes\geekmcon"; ValueType: string; ValueName: ""; ValueData: "URL:GeekMcON"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\geekmcon"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\geekmcon\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\Cekmecon.exe"",0"
Root: HKCU; Subkey: "Software\Classes\geekmcon\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Cekmecon.exe"" ""%1"""
; same value the app writes from Ajustes / the tray ("Iniciar con el sistema")
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "GeekMcON"; ValueData: """{app}\Cekmecon.exe"" --tray"; Tasks: startup

[Run]
Filename: "{app}\Cekmecon.exe"; Description: "{cm:LaunchProgram,GeekMcON}"; Flags: nowait postinstall skipifsilent
; `cekmecon update` runs this installer with /SILENT: reopen the app afterwards
Filename: "{app}\Cekmecon.exe"; Flags: nowait runasoriginaluser; Check: WizardSilent

[UninstallDelete]
; leftovers inside the program folder only; your notes (~\Cekmecon) and ~\.cekmecon are never touched
Type: filesandordirs; Name: "{app}\_internal"

[UninstallRun]
Filename: "{app}\cekmecon-cli.exe"; Parameters: "disconnect"; Flags: runhidden; RunOnceId: "DisconnectClaude"

[Code]
const
  WV2 = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
var
  DownloadPage: TDownloadWizardPage;

function HasPv(Root: Integer; Key: String): Boolean;
var
  V: String;
begin
  Result := RegQueryStringValue(Root, Key, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

{ GeekMcON draws its window with Microsoft Edge WebView2 (preinstalled on Windows 11 and updated Windows 10). }
function WebView2Installed: Boolean;
begin
  Result := HasPv(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\' + WV2)
    or HasPv(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + WV2)
    or HasPv(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\' + WV2);
end;

function OnDownloadProgress(const Url, FileName: String; const Progress, ProgressMax: Int64): Boolean;
begin
  Result := True;
end;

procedure InitializeWizard;
begin
  DownloadPage := CreateDownloadPage(SetupMessage(msgWizardPreparing), SetupMessage(msgPreparingDesc), @OnDownloadProgress);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Code: Integer;
begin
  Result := True;
  if (CurPageID = wpReady) and not WebView2Installed then begin
    DownloadPage.Clear;
    DownloadPage.Add('https://go.microsoft.com/fwlink/p/?LinkId=2124703', 'MicrosoftEdgeWebview2Setup.exe', '');
    DownloadPage.Show;
    try
      try
        DownloadPage.Download;
        Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, Code);
      except
        { offline: GeekMcON still works, it opens in its browser fallback window until WebView2 is installed }
        Log('WebView2 download failed: ' + GetExceptionMessage);
      end;
    finally
      DownloadPage.Hide;
    end;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'GeekMcON');
end;
