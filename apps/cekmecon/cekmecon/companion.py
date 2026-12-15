"""Rollito, the floating companion: a small transparent window docked to the Claude desktop window.

It follows Claude's window (Windows only), stays just above it in the z-order without stealing focus,
hides when Claude is minimised or closed, and acts out what Claude does with the memory drawer:
every App.emit() event is pushed to the page as Companion.event({...}).

The user can drag it anywhere over Claude; the offset from Claude's bottom-right corner is remembered.
"""
from __future__ import annotations

import ctypes
import json
import os
import queue
import sys
import threading
import time
from ctypes import wintypes

IS_WIN = sys.platform == "win32"
W, H = 230, 272                       # logical size of the companion window
CLAUDE_EXES = {"claude.exe"}          # the Claude desktop app
TICK = 0.3


class _Win:
    """Thin ctypes layer: find Claude's top-level window and place ours relative to it."""

    def __init__(self):
        self.u = ctypes.windll.user32
        self.k = ctypes.windll.kernel32
        self.dwm = ctypes.windll.dwmapi
        self._names: dict = {}
        self.u.GetWindow.restype = wintypes.HWND
        self.u.GetForegroundWindow.restype = wintypes.HWND
        self.u.GetWindowLongPtrW.restype = ctypes.c_ssize_t
        self.u.SetWindowLongPtrW.argtypes = (wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t)
        self.u.SetWindowPos.argtypes = (wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint)
        self.u.GetWindow.argtypes = (wintypes.HWND, ctypes.c_uint)

    def exe(self, hwnd) -> str:
        pid = wintypes.DWORD()
        self.u.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        name = self._names.get(pid.value)
        if name is None:
            name = ""
            h = self.k.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
            if h:
                buf = ctypes.create_unicode_buffer(1024)
                n = wintypes.DWORD(1024)
                if self.k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
                    name = os.path.basename(buf.value).lower()
                self.k.CloseHandle(h)
            if len(self._names) > 512:
                self._names.clear()
            self._names[pid.value] = name
        return name

    def rect(self, hwnd):
        r = wintypes.RECT()
        if self.dwm.DwmGetWindowAttribute(hwnd, 9, ctypes.byref(r), ctypes.sizeof(r)) != 0:  # DWMWA_EXTENDED_FRAME_BOUNDS
            self.u.GetWindowRect(hwnd, ctypes.byref(r))
        return r.left, r.top, r.right, r.bottom

    def raw_rect(self, hwnd):
        r = wintypes.RECT()
        self.u.GetWindowRect(hwnd, ctypes.byref(r))
        return r.left, r.top, r.right, r.bottom

    def cloaked(self, hwnd) -> bool:
        v = ctypes.c_int(0)
        self.dwm.DwmGetWindowAttribute(hwnd, 14, ctypes.byref(v), ctypes.sizeof(v))  # DWMWA_CLOAKED
        return bool(v.value)

    def find_claude(self, skip=()):
        """The top-most visible Claude window (EnumWindows walks the z-order from the top)."""
        found = []

        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def cb(hwnd, _):
            if hwnd in skip or not self.u.IsWindowVisible(hwnd) or self.u.GetWindow(hwnd, 4):  # GW_OWNER: skip popups
                return True
            if self.exe(hwnd) in CLAUDE_EXES and not self.cloaked(hwnd):
                l, t, r, b = self.rect(hwnd)
                if r - l > 420 and b - t > 300 or self.u.IsIconic(hwnd):
                    found.append(hwnd)
                    return False
            return True

        self.u.EnumWindows(cb, 0)
        return found[0] if found else None

    def tool_window(self, hwnd) -> None:
        """Keep it out of the taskbar and Alt+Tab, and never take focus."""
        ex = self.u.GetWindowLongPtrW(hwnd, -20)  # GWL_EXSTYLE
        ex = (ex | 0x80 | 0x08000000) & ~0x40000  # +TOOLWINDOW +NOACTIVATE -APPWINDOW
        self.u.SetWindowLongPtrW(hwnd, -20, ex)

    def size(self, hwnd, w, h) -> None:
        """Exact client size: pywebview shrinks frameless windows by the frame it does not draw."""
        try:
            dpi = self.u.GetDpiForWindow(hwnd) or 96
        except Exception:
            dpi = 96
        self.u.SetWindowPos(hwnd, None, 0, 0, round(w * dpi / 96), round(h * dpi / 96), 0x2 | 0x4 | 0x10)  # NOMOVE|NOZORDER|NOACTIVATE

    def place(self, hwnd, x, y, after) -> None:
        # SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER (+ SWP_NOZORDER when after is None)
        flags = 0x1 | 0x10 | 0x200 | (0x4 if after is None else 0)
        self.u.SetWindowPos(hwnd, after, int(x), int(y), 0, 0, flags)


class Companion:
    def __init__(self, shell, api):
        self.shell, self.api = shell, api
        self.window = None
        self.hwnd = 0
        self.visible = False
        self.ready = threading.Event()
        self.placed = None          # (x, y) where we last put the window
        self.offset = self._load_offset()
        self.stop = threading.Event()
        self.w = _Win() if IS_WIN else None

    # ---- settings
    def _load_offset(self):
        o = self.shell.setting("companion_offset")
        if isinstance(o, list) and len(o) == 2 and all(isinstance(v, int) for v in o):
            return o
        return [0, 0]

    @staticmethod
    def supported() -> bool:
        return IS_WIN

    def enabled(self) -> bool:
        return bool(self.shell.setting("companion", True))

    # ---- lifecycle
    def start(self) -> None:
        if not IS_WIN or self.window or not self.enabled():
            return
        import webview
        self.stop.clear()
        self.window = webview.create_window(
            "Rollito · GeekMcON", self.shell.base + "ui/companion.html", js_api=self.api,
            width=W, height=H, frameless=True, transparent=True, focus=False, resizable=False,
            shadow=False, easy_drag=False, hidden=True, on_top=False, background_color="#000000")
        self.window.events.loaded += self._loaded
        self.window.events.closed += self._closed

    def _loaded(self) -> None:
        self.hwnd = self.shell._hwnd(self.window)
        if self.hwnd:
            self.w.tool_window(self.hwnd)
            self.w.size(self.hwnd, W, H)
        if not self.ready.is_set():
            self.ready.set()
            threading.Thread(target=self._follow, daemon=True, name="cekmecon-companion").start()
            threading.Thread(target=self._events, daemon=True, name="cekmecon-companion-events").start()

    def _closed(self) -> None:
        self.stop.set()
        self.window, self.hwnd, self.visible = None, 0, False
        self.ready.clear()

    def shutdown(self) -> None:
        self.stop.set()
        if self.window:
            try:
                self.window.destroy()
            except Exception:
                pass

    def set_enabled(self, on: bool) -> None:
        self.shell._save("companion", bool(on))
        if on:
            self.start()
        else:
            self.shutdown()

    # ---- follow Claude's window
    def _show(self, on: bool) -> None:
        if on == self.visible or not self.window:
            return
        self.visible = on
        if not on:
            self._sleep(True)   # stop his animation before hiding: a hidden WebView2 may keep rendering
        try:
            self.window.show() if on else self.window.hide()
        except Exception:
            pass
        if on:
            if self.hwnd:
                self.w.tool_window(self.hwnd)  # show() can re-add the taskbar button
            self._sleep(False)

    def _sleep(self, on: bool) -> None:
        try:
            self.window.evaluate_js(f"window.Ascii && Ascii.sleep({'true' if on else 'false'})")
        except Exception:
            pass

    def _follow(self) -> None:
        w, last_save = self.w, 0.0
        last_pos = None       # (x, y, after, topmost) we last applied: SetWindowPos only when it changes
        idle = 0              # ticks with Claude gone: poll slower then (1.2 s instead of 0.3 s)
        while not self.stop.wait(TICK if idle < 10 else TICK * 4):
            if not self.hwnd or self.shell.quitting:
                continue
            claude = w.find_claude(skip=(self.hwnd,))
            if not claude or w.u.IsIconic(claude):
                self._show(False)
                self.placed = last_pos = None
                idle += 1
                continue
            idle = 0
            cl, ct, cr, cb = w.rect(claude)
            ml, mt, mr, mb = w.raw_rect(self.hwnd)
            cw, ch = mr - ml, mb - mt
            # the user dragged it: keep the new spot relative to Claude's corner
            if self.placed and self.visible and (abs(ml - self.placed[0]) > 3 or abs(mt - self.placed[1]) > 3):
                self.offset = [ml - (cr - cw - 18), mt - (cb - ch - 64)]
                last_save = time.time()
            x = cr - cw - 18 + self.offset[0]
            y = cb - ch - 64 + self.offset[1]
            x = max(cl - cw // 2, min(x, cr - cw // 2))   # never wander far from Claude
            y = max(ct, min(y, cb - ch // 3))
            fg = w.u.GetForegroundWindow()
            topmost = fg in (claude, self.hwnd)
            if topmost:
                after = -1                                  # HWND_TOPMOST while Claude is active
            else:
                prev = w.u.GetWindow(claude, 3)             # GW_HWNDPREV: slot just above Claude
                after = prev if prev and prev != self.hwnd else None
            pos = (x, y, after, topmost)
            if pos != last_pos or not self.visible:
                # each SetWindowPos makes DWM recompose the desktop: only move or restack when something changed
                if not topmost and self.visible and (last_pos is None or last_pos[3]):
                    w.u.SetWindowPos(self.hwnd, -2, 0, 0, 0, 0, 0x1 | 0x2 | 0x10)  # drop TOPMOST once
                w.place(self.hwnd, x, y, after)
                last_pos = pos
            self.placed = (x, y)
            self._show(True)
            if last_save and time.time() - last_save > 1.5:
                last_save = 0.0
                self.shell._save("companion_offset", [int(v) for v in self.offset])

    # ---- events from the drawer
    def _events(self) -> None:
        q: queue.Queue = queue.Queue()
        app = self.shell.app
        with app.lock:
            app.listeners.append(q)
        try:
            while not self.stop.is_set():
                try:
                    ev = q.get(timeout=1)
                except queue.Empty:
                    continue
                self.push(ev)
        finally:
            with app.lock:
                if q in app.listeners:
                    app.listeners.remove(q)

    def push(self, ev: dict) -> None:
        if not self.window:
            return
        payload = {k: ev.get(k) for k in ("kind", "text", "mood", "t")}
        payload["paused"] = bool(self.shell.app.paused)
        try:
            self.window.evaluate_js(f"window.Companion && Companion.event({json.dumps(payload)})")
        except Exception:
            pass
