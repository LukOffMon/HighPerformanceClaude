# -*- mode: python -*-
# PyInstaller spec for Windows: ONE folder (fast start, no unpacking to %TEMP% on every launch) holding two programs
# that share the same libraries:
#   Cekmecon.exe      the desktop app (no console): native window, tray, hotkey
#   cekmecon-cli.exe  the console program: MCP stdio bridge for Claude Code, `connect`, `status`, `update`
# Built by build.py, which sets CEKMECON_VERSION_FILE (Windows version resource: "GeekMcON" in Task Manager).
import os
from pathlib import Path

HERE = Path(SPECPATH)
APP = HERE.parent
UI = APP / "cekmecon" / "ui"
SKILL = APP / "cekmecon" / "skill"
VERSION_FILE = os.environ.get("CEKMECON_VERSION_FILE") or None

a = Analysis(
    [str(HERE / "entry.py")],
    pathex=[str(APP)],
    datas=[(str(UI), "cekmecon/ui"), (str(SKILL), "cekmecon/skill")],
    hiddenimports=["cekmecon.desktop", "cekmecon.companion", "cekmecon.mcp", "cekmecon.update", "pystray._win32", "PIL.ImageOps", "PIL.ImageDraw"],
    excludes=["tkinter", "_tkinter"],
    noarchive=False,
)
pyz = PYZ(a.pure)
gui = EXE(pyz, a.scripts, [], exclude_binaries=True, name="Cekmecon", console=False, icon=str(UI / "icon.ico"),
          version=VERSION_FILE, upx=False)
cli = EXE(pyz, a.scripts, [], exclude_binaries=True, name="cekmecon-cli", console=True, icon=str(UI / "icon.ico"),
          version=VERSION_FILE, upx=False)
coll = COLLECT(gui, cli, a.binaries, a.datas, name="Cekmecon", upx=False)
