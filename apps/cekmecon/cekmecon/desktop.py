"""The native desktop shell: GeekMcON in its own window, not in a browser.

  * window: pywebview (WebView2 on Windows, WKWebView on macOS, GTK/Qt on Linux) showing the same UI the
    local server serves; own title, icon, taskbar entry (AppUserModelID) and remembered size/position
  * single instance: a second launch, the CLI or a geekmcon:// link brings the running window forward
  * tray icon: open, quick capture, today's note, pause Claude, start with the system, quit; it changes
    while Claude works and announces Claude's pairing requests
  * global hotkey (Windows, default Ctrl+Alt+Space): a small always-on-top quick-capture window
  * start with the system (Windows Run key, macOS LaunchAgent, Linux autostart), hidden in the tray

If no native webview can run here, run() falls back to server.serve() (a browser window) and says so.
"""
from __future__ import annotations

import ctypes
import hashlib
import json
import os
import queue
import re
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

from . import DEFAULT_PORT, SHORT_NAME, __version__, paths, server

IS_WIN = sys.platform == "win32"
IS_MAC = sys.platform == "darwin"
AUMID = "LukOffMon.GeekMcON"
UI_DIR = server.UI_DIR
HOTKEY_DEFAULT = "ctrl+alt+space"
WEBVIEW2_ID = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
QUICK_W, QUICK_H = 720, 200  # pywebview sizes frameless windows smaller than asked; this fits hint + input at 100–150 % scaling


# ---------------------------------------------------------------- environment checks

def webview2_version() -> str:
    """Installed Microsoft Edge WebView2 Runtime version ('' if none). Windows only."""
    import winreg
    for root, key in ((winreg.HKEY_LOCAL_MACHINE, rf"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_ID}"),
                      (winreg.HKEY_LOCAL_MACHINE, rf"SOFTWARE\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_ID}"),
                      (winreg.HKEY_CURRENT_USER, rf"Software\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_ID}")):
        try:
            with winreg.OpenKey(root, key) as k:
                v = str(winreg.QueryValueEx(k, "pv")[0])
                if v and v != "0.0.0.0":
                    return v
        except OSError:
            pass
    return ""


def unavailable_reason() -> str:
    """'' when the native window can run here; otherwise why not (the app then uses the browser fallback)."""
    if os.environ.get("CEKMECON_BROWSER_WINDOW"):
        return "CEKMECON_BROWSER_WINDOW is set"
    try:
        import webview  # noqa: F401
    except Exception as exc:  # ImportError, or pythonnet/GTK failing to load
        return f"pywebview is not available ({exc.__class__.__name__}: {exc})"
    if IS_WIN and not webview2_version():
        return "Microsoft Edge WebView2 Runtime is not installed"
    if sys.platform.startswith("linux") and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
        return "no graphical display"
    return ""


def system_dark() -> bool:
    if IS_WIN:
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as k:
                return winreg.QueryValueEx(k, "AppsUseLightTheme")[0] == 0
        except OSError:
            return False
    return False


# ---------------------------------------------------------------- start with the system

def launch_command(*args: str) -> list:
    """The command that starts the window app without a console (pythonw on Windows when run from source)."""
    cmd = paths.self_command(*args, console=False)
    if IS_WIN and not getattr(sys, "frozen", False):
        pyw = Path(sys.executable).with_name("pythonw.exe")
        if pyw.exists():
            cmd[0] = str(pyw)
    return cmd


def _autostart_file() -> Path:
    if IS_MAC:
        return Path.home() / "Library" / "LaunchAgents" / "io.github.lukoffmon.geekmcon.plist"
    return Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "autostart" / "geekmcon.desktop"


def autostart_enabled() -> bool:
    if IS_WIN:
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
                return bool(winreg.QueryValueEx(k, SHORT_NAME)[0])
        except OSError:
            return False
    return _autostart_file().exists()


def set_autostart(on: bool) -> None:
    cmd = launch_command("--tray")
    if IS_WIN:
        import winreg
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
            if on:
                winreg.SetValueEx(k, SHORT_NAME, 0, winreg.REG_SZ, subprocess.list2cmdline(cmd))
            else:
                try:
                    winreg.DeleteValue(k, SHORT_NAME)
                except OSError:
                    pass
        return
    f = _autostart_file()
    if not on:
        f.unlink(missing_ok=True)
        return
    f.parent.mkdir(parents=True, exist_ok=True)
    if IS_MAC:
        import plistlib
        f.write_bytes(plistlib.dumps({"Label": "io.github.lukoffmon.geekmcon", "ProgramArguments": cmd, "RunAtLoad": True}))
    else:
        f.write_text("[Desktop Entry]\nType=Application\nName=GeekMcON\nExec=" + " ".join(f'"{c}"' for c in cmd) +
                     "\nX-GNOME-Autostart-enabled=true\n", encoding="utf-8")


# ---------------------------------------------------------------- global hotkey (Windows)

MODS = {"alt": 0x1, "ctrl": 0x2, "control": 0x2, "shift": 0x4, "win": 0x8}
KEY_NAMES = {"space": ("Espacio", 0x20), "enter": ("Enter", 0x0D), "tab": ("Tab", 0x09)}


def parse_hotkey(spec: str) -> tuple:
    """'ctrl+alt+space' -> (modifiers | MOD_NOREPEAT, virtual key, 'Ctrl+Alt+Espacio'). Raises ValueError."""
    mods, vk, label = 0, 0, []
    for part in spec.lower().replace(" ", "").split("+"):
        if part in MODS:
            mods |= MODS[part]
            label.append({"alt": "Alt", "ctrl": "Ctrl", "control": "Ctrl", "shift": "Mayús", "win": "Win"}[part])
        elif part in KEY_NAMES:
            label.append(KEY_NAMES[part][0])
            vk = KEY_NAMES[part][1]
        elif re.fullmatch(r"[a-z0-9]", part):
            vk = ord(part.upper())
            label.append(part.upper())
        elif re.fullmatch(r"f([1-9]|1[0-2])", part):
            vk = 0x6F + int(part[1:])
            label.append(part.upper())
        else:
            raise ValueError(f"unknown key {part!r}")
    if not vk or not mods:
        raise ValueError("a hotkey needs at least one modifier (Ctrl, Alt, Shift, Win) and one key")
    return mods | 0x4000, vk, "+".join(label)


class Hotkey(threading.Thread):
    """RegisterHotKey on its own message loop. .ok tells whether Windows accepted it (another app may own it)."""

    def __init__(self, spec: str, callback):
        super().__init__(daemon=True, name="cekmecon-hotkey")
        self.spec, self.callback = spec, callback
        self.ok, self.tid, self.ready = False, 0, threading.Event()

    def run(self):
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        self.tid = ctypes.windll.kernel32.GetCurrentThreadId()
        try:
            mods, vk, _ = parse_hotkey(self.spec)
            self.ok = bool(user32.RegisterHotKey(None, 1, mods, vk))
        except ValueError:
            self.ok = False
        self.ready.set()
        if not self.ok:
            return
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            if msg.message == 0x0312:  # WM_HOTKEY
                try:
                    self.callback()
                except Exception:
                    pass
        user32.UnregisterHotKey(None, 1)

    def stop(self):
        if self.tid:
            ctypes.windll.user32.PostThreadMessageW(self.tid, 0x0012, 0, 0)  # WM_QUIT


# ---------------------------------------------------------------- single instance

def single_instance_lock():
    """Hold a per-user (per state dir) lock while the window app runs. None if another instance holds it."""
    name = "GeekMcON-" + hashlib.sha1(str(paths.state_dir()).lower().encode()).hexdigest()[:12]
    if IS_WIN:
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateMutexW.restype = ctypes.c_void_p
        handle = k32.CreateMutexW(None, False, "Local\\" + name)
        if not handle or ctypes.get_last_error() == 183:  # ERROR_ALREADY_EXISTS
            return None
        return handle
    import fcntl
    f = open(paths.state_dir() / "desktop.lock", "w")
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return None
    return f


def hand_off(url: str = "", hidden: bool = False, wait: float = 8.0) -> bool:
    """Another GeekMcON is running (or starting): ask it to show its window, then exit."""
    deadline = time.time() + wait
    while time.time() < deadline:
        port = server.already_running()
        if port:
            if hidden:
                return True
            if IS_WIN:
                ctypes.windll.user32.AllowSetForegroundWindow(-1)  # ASFW_ANY: let it come to the front
            req = urllib.request.Request(f"http://127.0.0.1:{port}/api/app/show", method="POST",
                                         data=json.dumps({"view": "main", "url": url}).encode(),
                                         headers={"Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=5):
                    return True
            except OSError:  # an older GeekMcON without /api/app/show: open its page the old way
                server.open_window(port)
                return True
        time.sleep(0.25)
    return False


# ---------------------------------------------------------------- the shell

class NativeApi:
    """Exposed to the page as window.pywebview.api (only public methods; _shell is private)."""

    def __init__(self, shell: "Shell"):
        self._shell = shell

    def info(self) -> dict:
        return self._shell.info()

    def set_setting(self, name: str, value) -> dict:
        return self._shell.set_setting(name, value)

    def quick_done(self) -> None:
        self._shell.hide_quick()

    def show_main(self, url: str = "") -> None:
        threading.Thread(target=self._shell.show, args=("main", url), daemon=True).start()

    def companion(self, on: bool) -> dict:
        """Turn the floating Rollito on or off (also from its own hide button)."""
        return self._shell.set_setting("companion", bool(on))


class Shell:
    def __init__(self, app, hidden: bool = False, url: str = ""):
        self.app, self.hidden = app, hidden
        self.base = f"http://127.0.0.1:{app.port}/"
        self.main = self.quick = self.tray = self.hotkey = self.companion = None
        self.images: dict = {}
        self.quitting = False
        self.loaded = threading.Event()
        self.pending_urls = [url] if url else []
        self.geom = dict(paths.config().get("window") or {})
        self.minimized = False
        self.main_visible = not hidden
        self.main_hwnd = 0          # cached window handle, for the foreground check
        self.main_active = None     # last "window in front" state sent to the page
        self.quick_visible = False
        self.lock = threading.Lock()
        self._busy_until = 0.0

    # ---- settings
    @staticmethod
    def setting(name: str, default=None):
        return paths.config().get(name, default)

    @staticmethod
    def _save(name: str, value) -> None:
        cfg = paths.config()
        cfg[name] = value
        paths.save_config(cfg)

    def info(self) -> dict:
        spec = self.setting("hotkey", HOTKEY_DEFAULT)
        try:
            label = parse_hotkey(spec)[2]
        except ValueError:
            label = spec
        return {"native": True, "version": __version__, "platform": sys.platform,
                "webview": webview2_version() if IS_WIN else "",
                "autostart": autostart_enabled(), "close_to_tray": bool(self.setting("close_to_tray", True)) and bool(self.tray),
                "tray": bool(self.tray), "hotkey": spec, "hotkey_label": label,
                "hotkey_ok": bool(self.hotkey and self.hotkey.ok), "hotkey_supported": IS_WIN, "paused": self.app.paused,
                "companion": bool(self.setting("companion", True)), "companion_supported": IS_WIN}

    def set_setting(self, name: str, value) -> dict:
        if name == "autostart":
            set_autostart(bool(value))
        elif name == "close_to_tray":
            self._save("close_to_tray", bool(value))
        elif name == "paused":
            self.set_paused(bool(value))
        elif name == "companion":
            if self.companion:
                self.companion.set_enabled(bool(value))
            else:
                self._save("companion", bool(value))
        elif name == "hotkey" and IS_WIN:
            parse_hotkey(str(value))  # ValueError reaches the page as an error
            self._save("hotkey", str(value))
            self.start_hotkey()
            if not self.hotkey.ok:
                raise ValueError("Otra app ya usa ese atajo. Prueba otro.")
        else:
            raise ValueError(f"unknown setting {name}")
        if self.tray:
            self.tray.update_menu()
        return self.info()

    # ---- geometry
    def _geometry(self) -> dict:
        g = {"w": 1320, "h": 860, "x": None, "y": None, "max": False}
        saved = self.geom
        if isinstance(saved.get("w"), int) and isinstance(saved.get("h"), int):
            g.update(w=max(720, saved["w"]), h=max(480, saved["h"]), max=bool(saved.get("max")))
            x, y = saved.get("x"), saved.get("y")
            if isinstance(x, int) and isinstance(y, int) and self._on_screen(x, y, g["w"]):
                g.update(x=x, y=y)
        return g

    @staticmethod
    def _on_screen(x: int, y: int, w: int) -> bool:
        """The saved title bar must still be on a connected monitor (it may have been unplugged)."""
        try:
            import webview
            for s in webview.screens:
                if s.x - w + 120 <= x <= s.x + s.width - 120 and s.y <= y <= s.y + s.height - 60:
                    return True
            return False
        except Exception:
            return True

    def _on_resized(self, width, height):
        if not self.geom.get("max") and not self.minimized and width > 200:
            self.geom.update(w=int(width), h=int(height))

    def _on_moved(self, x, y):
        if not self.geom.get("max") and not self.minimized and x > -10000:
            self.geom.update(x=int(x), y=int(y))

    def _save_geometry(self) -> None:
        if self.main and not self.geom.get("max") and not self.minimized:
            try:
                w, h, x, y = self.main.width, self.main.height, self.main.x, self.main.y
                if w and h and x is not None and x > -10000:
                    self.geom.update(w=int(w), h=int(h), x=int(x), y=int(y))
            except Exception:
                pass
        if self.geom:
            self._save("window", self.geom)

    # ---- lifecycle
    def run(self) -> None:
        import webview
        if IS_WIN:
            try:
                ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(AUMID)  # own taskbar entry, not python's
            except Exception:
                pass
        g = self._geometry()
        self.dark = system_dark()
        self.bg = "#0b140f" if self.dark else "#f4f8f3"
        self.main = webview.create_window(SHORT_NAME, self.base, js_api=NativeApi(self), width=g["w"], height=g["h"],
                                          x=g["x"], y=g["y"], min_size=(720, 480), hidden=self.hidden, maximized=g["max"],
                                          background_color=self.bg, text_select=True)
        ev = self.main.events
        ev.closing += self._on_closing
        ev.closed += self._on_main_closed
        ev.resized += self._on_resized
        ev.moved += self._on_moved
        ev.maximized += lambda: self.geom.update(max=True)
        ev.minimized += self._on_minimized
        ev.restored += self._on_restored
        ev.shown += self._on_shown
        ev.loaded += self._on_loaded
        icon = UI_DIR / ("icon.ico" if IS_WIN else "icon.png")
        storage = paths.state_dir() / "webview"  # keeps the page's localStorage (theme, last view) between runs
        webview.start(self._started, private_mode=False, storage_path=str(storage), icon=str(icon))

    def _started(self) -> None:
        self._start_tray()
        if IS_WIN:
            self.start_hotkey()
        threading.Thread(target=self._watch_events, daemon=True, name="cekmecon-shell-events").start()
        self._start_companion()
        if self.hidden and not self.tray:  # nowhere to live hidden: show the window after all
            self.show("main")
        if self.setting("autostart_offered") is None and not self.hidden:
            self._save("autostart_offered", True)

    def _on_restored(self):
        self.minimized = False
        self.geom.update(max=False)
        self._page_sleep(False)

    def _on_minimized(self):
        self.minimized = True
        self._page_sleep(True)

    def _on_shown(self):
        self.main_visible = True
        self.main_hwnd = self.main_hwnd or self._hwnd(self.main)
        self._style_window(self.main)
        self._page_sleep(False)

    def _page_sleep(self, on: bool) -> None:
        """Out of sight (tray or minimised) the page stops every animation and repaint; it wakes when shown again.
        A hidden WebView2 keeps running its requestAnimationFrame loop, which cost ~1.5 CPU cores in 1.3.0."""
        if not self.loaded.is_set():
            return
        try:
            self.main.evaluate_js(f"window.GeekMcON && GeekMcON.sleep && GeekMcON.sleep({'true' if on else 'false'})")
        except Exception:
            pass

    def _on_loaded(self):
        self.loaded.set()
        self.main_active = None  # a (re)loaded page needs the foreground state again
        self.main_hwnd = self.main_hwnd or self._hwnd(self.main)
        if not self.main_visible:  # started hidden in the tray (--tray / start with the system): sleep from the first frame
            self._page_sleep(True)
        with self.lock:
            urls, self.pending_urls = self.pending_urls, []
        for u in urls:
            self._run_url(u)

    def _on_closing(self):
        if self.quitting:
            return True
        self._save_geometry()
        if self.tray and self.setting("close_to_tray", True):
            threading.Thread(target=self._close_to_tray, daemon=True).start()
            return False  # cancel the close: GeekMcON keeps running in the tray
        self.quitting = True
        self._shutdown_extras()
        return True

    def _on_main_closed(self):
        """The main window is gone for good: close the hidden quick-capture window too, or the process would linger."""
        self.quitting = True
        self._shutdown_extras()
        if self.quick:
            threading.Thread(target=self.quick.destroy, daemon=True).start()

    def _close_to_tray(self):
        self.main_visible = False
        self._page_sleep(True)
        self.main.hide()
        if not self.setting("told_tray"):
            self._save("told_tray", True)
            self.notify("GeekMcON sigue aquí",
                        f"Quedé en la bandeja para que Claude no pierda su memoria. {self.info()['hotkey_label']} abre la captura rápida; para salir: clic derecho en mi icono → Salir.")

    def quit(self) -> None:
        import webview
        self.quitting = True
        self._save_geometry()
        self._shutdown_extras()
        for w in list(webview.windows):
            try:
                w.destroy()
            except Exception:
                pass

    def _start_companion(self) -> None:
        try:
            from .companion import Companion
            if Companion.supported():
                self.companion = Companion(self, NativeApi(self))
                self.companion.start()
        except Exception:
            self.companion = None  # the companion is a nicety: never let it break the app

    def _shutdown_extras(self) -> None:
        if self.companion:
            self.companion.shutdown()
        if self.hotkey:
            self.hotkey.stop()
        if self.tray:
            try:
                self.tray.stop()
            except Exception:
                pass

    # ---- showing things
    def show(self, view: str = "main", url: str = "") -> None:
        if self.quitting or not self.main:
            return
        if view == "quick":
            return self.toggle_quick(force_show=True, text=url)
        self.main.show()
        if self.minimized:
            self.main.restore()
        self.main_visible = True
        self._page_sleep(False)   # pywebview's "shown" event fires only the first time, so wake the page here too
        self._front(self.main)
        if url:
            if self.loaded.is_set():
                self._run_url(url)
            else:
                with self.lock:
                    self.pending_urls.append(url)

    def _run_url(self, url: str) -> None:
        try:
            self.main.evaluate_js(f"window.GeekMcON && window.GeekMcON.handleUrl({json.dumps(url)})")
        except Exception:
            pass

    def toggle_quick(self, force_show: bool = False, text: str = "") -> None:
        import webview
        if self.quick_visible and not force_show:
            return self.hide_quick()
        x, y = None, None
        try:
            s = webview.screens[0]
            x, y = s.x + (s.width - QUICK_W) // 2, s.y + s.height // 4
        except Exception:
            pass
        if text.lower().startswith("geekmcon:"):
            text = urllib.parse.parse_qs(urllib.parse.urlparse(text).query).get("text", [""])[0]
        if self.quick is None:
            q = "?view=quick" + ("&text=" + urllib.parse.quote(text[:2000]) if text else "")
            self.quick = webview.create_window("Captura rápida · GeekMcON", self.base + q, js_api=NativeApi(self),
                                               width=QUICK_W, height=QUICK_H, x=x, y=y, resizable=False, frameless=True,
                                               easy_drag=False, on_top=True, background_color=self.bg, text_select=True)
            self.quick.events.shown += lambda: self._front(self.quick)
            self.quick.events.closing += self._quick_closing
        else:
            if x is not None:
                self.quick.move(x, y)
            self.quick.show()
            self._front(self.quick)
            try:
                self.quick.evaluate_js(f"window.GeekMcON && window.GeekMcON.quickFocus({json.dumps(text[:2000])})")
            except Exception:
                pass
        self.quick_visible = True

    def _quick_closing(self):
        if self.quitting:
            return True
        threading.Thread(target=self.hide_quick, daemon=True).start()
        return False

    def hide_quick(self) -> None:
        if self.quick:
            self.quick.hide()
        self.quick_visible = False

    def _hwnd(self, window) -> int:
        try:
            return int(window.native.Handle.ToInt64())
        except Exception:
            return 0

    def _style_window(self, window) -> None:
        """Windows 10/11: dark title bar when the system is dark, so the window does not flash a white frame."""
        hwnd = self._hwnd(window) if IS_WIN else 0
        if hwnd and self.dark:
            val = ctypes.c_int(1)
            for attr in (20, 19):  # DWMWA_USE_IMMERSIVE_DARK_MODE (new, old builds)
                if ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(val), 4) == 0:
                    break

    def _front(self, window) -> None:
        hwnd = self._hwnd(window) if IS_WIN else 0
        if not hwnd:
            return
        u = ctypes.windll.user32
        if u.IsIconic(hwnd):
            u.ShowWindow(hwnd, 9)  # SW_RESTORE
        if not u.SetForegroundWindow(hwnd):
            u.keybd_event(0x12, 0, 0, 0)  # a tap of Alt lifts Windows' foreground lock
            u.SetForegroundWindow(hwnd)
            u.keybd_event(0x12, 0, 2, 0)

    def _flash(self) -> None:
        hwnd = self._hwnd(self.main) if IS_WIN else 0
        if hwnd:
            class FLASHWINFO(ctypes.Structure):
                _fields_ = [("cbSize", ctypes.c_uint), ("hwnd", ctypes.c_void_p), ("dwFlags", ctypes.c_uint),
                            ("uCount", ctypes.c_uint), ("dwTimeout", ctypes.c_uint)]
            fi = FLASHWINFO(ctypes.sizeof(FLASHWINFO), hwnd, 0x3 | 0xC, 0, 0)  # FLASHW_ALL | FLASHW_TIMERNOFG
            ctypes.windll.user32.FlashWindowEx(ctypes.byref(fi))

    # ---- Claude
    def pair_requested(self, client: str) -> None:
        def go():
            self.show("main")
            self._flash()
            self.notify(f"{client} pide permiso", "Quiere abrir tu cajón de memoria. Respóndele en la ventana de GeekMcON.")
        threading.Thread(target=go, daemon=True).start()

    def set_paused(self, paused: bool) -> None:
        self.app.paused = paused
        self.app.emit("claude", "Pausaste el acceso de Claude" if paused else "Claude puede volver a usar tu memoria",
                      mood="sleep" if paused else "wave")
        self._update_tray_icon()

    def _watch_foreground(self) -> None:
        """Tell the page whether its window is the one in front (Windows knows; the page cannot tell reliably:
        WebView2 reports no focus whenever keyboard focus is outside the page). In front it animates at full
        quality, behind another app it slows down."""
        if not IS_WIN or not self.loaded.is_set() or not self.main_hwnd:
            return
        gfw = ctypes.windll.user32.GetForegroundWindow
        gfw.restype = ctypes.c_void_p  # the default c_int would truncate the handle on 64-bit
        active = (gfw() or 0) == self.main_hwnd
        if active != self.main_active:
            self.main_active = active
            try:
                self.main.evaluate_js(f"window.GeekMcON && GeekMcON.active && GeekMcON.active({'true' if active else 'false'})")
            except Exception:
                pass

    def _watch_events(self) -> None:
        q: queue.Queue = queue.Queue()
        with self.app.lock:
            self.app.listeners.append(q)
        while not self.quitting:
            self._watch_foreground()
            try:
                ev = q.get(timeout=0.5)
            except queue.Empty:
                if self._busy_until and time.time() > self._busy_until:
                    self._busy_until = 0.0
                    self._update_tray_icon()
                continue
            if ev.get("kind") == "claude" and not self.app.paused:
                self._busy_until = time.time() + 6
                self._update_tray_icon()

    # ---- tray
    def _start_tray(self) -> None:
        try:
            import pystray
            from PIL import Image, ImageDraw, ImageOps
        except Exception:
            return
        base = Image.open(UI_DIR / "icon.png").convert("RGBA").resize((64, 64), Image.LANCZOS)
        busy = base.copy()
        ImageDraw.Draw(busy).ellipse((38, 38, 63, 63), fill=(255, 178, 36, 255), outline=(11, 20, 15, 255), width=4)
        grey = ImageOps.grayscale(base).convert("RGBA")
        grey.putalpha(base.getchannel("A"))
        self.images = {"idle": base, "busy": busy, "paused": grey}
        M = pystray.MenuItem

        def hotkey_text(_item):
            return "Captura rápida" + (f"   ({self.info()['hotkey_label']})" if self.hotkey and self.hotkey.ok else "")

        menu = pystray.Menu(
            M("Abrir GeekMcON", lambda: self.show("main"), default=True),
            M(hotkey_text, lambda: self.toggle_quick(force_show=True)),
            M("Nota del día", lambda: self.show("main", "geekmcon://daily")),
            pystray.Menu.SEPARATOR,
            M("Pausar a Claude", lambda: self.set_paused(not self.app.paused), checked=lambda _i: self.app.paused),
            M("Rollito flotante sobre Claude", lambda: self.set_setting("companion", not self.setting("companion", True)),
              checked=lambda _i: bool(self.setting("companion", True)), visible=IS_WIN),
            M("Iniciar con el sistema", lambda: (set_autostart(not autostart_enabled()), self.tray.update_menu()),
              checked=lambda _i: autostart_enabled()),
            M("Al cerrar, seguir en la bandeja", lambda: self._save("close_to_tray", not self.setting("close_to_tray", True)),
              checked=lambda _i: bool(self.setting("close_to_tray", True))),
            pystray.Menu.SEPARATOR,
            M("Salir de GeekMcON", self.quit),
        )
        self.tray = pystray.Icon("GeekMcON", base, "GeekMcON", menu)
        try:
            self.tray.run_detached()
        except Exception:
            self.tray = None

    def _update_tray_icon(self) -> None:
        if not self.tray or not self.images:
            return
        if self.app.paused:
            img, title = self.images["paused"], "GeekMcON · Claude en pausa"
        elif self._busy_until:
            img, title = self.images["busy"], "GeekMcON · Claude está usando tu memoria"
        else:
            img, title = self.images["idle"], "GeekMcON"
        try:
            self.tray.icon, self.tray.title = img, title
        except Exception:
            pass

    def notify(self, title: str, text: str) -> None:
        if self.tray and getattr(self.tray, "HAS_NOTIFICATION", False):
            try:
                self.tray.notify(text[:250], title[:60])
            except Exception:
                pass

    def start_hotkey(self) -> None:
        if self.hotkey:
            self.hotkey.stop()
        self.hotkey = Hotkey(self.setting("hotkey", HOTKEY_DEFAULT), lambda: self.toggle_quick())
        self.hotkey.start()
        self.hotkey.ready.wait(2)
        if not self.hotkey.ok:
            self.app.emit("setup", f"No pude registrar el atajo global {self.setting('hotkey', HOTKEY_DEFAULT)}: otra app lo usa. Cámbialo en Ajustes.", mood="think")


# ---------------------------------------------------------------- entry point

def run(port: int = DEFAULT_PORT, hidden: bool = False, url: str = "", vault_root: str = "") -> int:
    """Open GeekMcON as a desktop app (or hand off to the one already running)."""
    if os.environ.get("CEKMECON_NO_WINDOW"):
        server.serve(port, window=False, vault_root=vault_root)
        return 0
    reason = unavailable_reason()
    if reason:
        print(f"{SHORT_NAME}: native window unavailable ({reason}); falling back to a browser window.", file=sys.stderr)
        server.serve(port, window=not hidden, vault_root=vault_root, notice=reason)
        return 0
    lock = single_instance_lock()
    if lock is None or server.already_running():
        if hand_off(url, hidden):
            return 0
        if lock is None:
            print(f"{SHORT_NAME} is already starting.", file=sys.stderr)
            return 1
    app, httpd = server.start(port, vault_root)
    shell = Shell(app, hidden=hidden, url=url)
    app.shell = shell
    try:
        shell.run()
    except Exception as exc:  # e.g. Linux without GTK/Qt bindings: keep the app alive in a browser window
        print(f"{SHORT_NAME}: native window failed ({exc}); falling back to a browser window.", file=sys.stderr)
        app.shell = None
        app.emit("setup", f"Modo de respaldo: no pude abrir la ventana propia ({exc.__class__.__name__}); te abrí GeekMcON en el navegador.", mood="think")
        if not hidden:
            server.open_window(app.port)
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            pass
    finally:
        shell.quitting = True
        server.stop(app, httpd)
    return 0
