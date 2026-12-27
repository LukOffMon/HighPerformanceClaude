"""Cosmos: catalog consistency and installer behaviour, with every external command faked (no network)."""
import contextlib
import importlib.util
import io
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SKILL = Path(__file__).resolve().parents[2] / "skills" / "cosmos"
spec = importlib.util.spec_from_file_location("cosmos", SKILL / "scripts" / "cosmos.py")
cosmos = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cosmos)


class Catalog(unittest.TestCase):
    def test_entries_are_complete(self):
        self.assertEqual(len(cosmos.TOOLS), len(cosmos.CATALOG["tools"]), "duplicate id")
        for t in cosmos.TOOLS.values():
            with self.subTest(t["id"]):
                self.assertIn(t["floor"], cosmos.FLOORS)
                self.assertTrue(t["steps"] and t["does"] and t["reels"])
                for s in t["steps"]:
                    self.assertTrue(cosmos.describe(t, s))
                    if s["kind"] in ("skill", "library"):
                        self.assertRegex(t["commit"], r"^[0-9a-f]{40}$")
                    if s["kind"] == "guide":
                        self.assertTrue((SKILL / s["file"]).exists())
                    if s.get("off"):
                        self.assertTrue(t.get("always_on"), "a tool left off must say why")

    def test_every_tool_is_in_its_floor_guide(self):
        for t in cosmos.TOOLS.values():
            guide = (SKILL / "references" / f"{t['floor']}.md").read_text(encoding="utf-8").lower()
            name = re.sub(r" (skills?|\(.*\)|for .*)$", "", t["name"]).lower()
            self.assertIn("six prompts" if t["id"] == "expensive-site" else name, guide)

    def test_site_lists_every_tool(self):
        page = (SKILL.parents[1] / "site" / "cosmos.html").read_text(encoding="utf-8")
        self.assertEqual(sorted(re.findall(r'data-tool="([\w-]+)"><', page)), sorted(cosmos.TOOLS))
        for t in cosmos.TOOLS.values():
            if t.get("repo"):
                self.assertIn(f'href="https://github.com/{t["repo"]}"', page)


class Installer(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.claude, self.home = root / "claude", root / "cosmos"
        self.installed, self.calls, self.broken = {}, [], set()
        env = dict(cosmos.ENV, UV_TOOL_DIR=str(self.home / "uv-tools"))
        for name, value in {"CLAUDE_HOME": self.claude, "HOME": self.home, "STATE": self.home / "state.json",
                            "ENV": env, "run": self.fake_run}.items():
            p = mock.patch.object(cosmos, name, value)
            p.start()
            self.addCleanup(p.stop)
        p = mock.patch.object(cosmos.shutil, "which", lambda *a, **k: None)
        p.start()
        self.addCleanup(p.stop)

    def fake_run(self, cmd, cwd=None, timeout=0):
        self.calls.append(cmd)
        if self.broken & set(cmd):
            raise cosmos.Fail("broken")
        if cmd[:3] == ["claude", "plugin", "list"]:
            return json.dumps([{"id": i, "scope": "user", "enabled": on, "installPath": str(self.claude / "p")}
                               for i, on in self.installed.items()])
        if cmd[:4] == ["claude", "plugin", "marketplace", "list"]:
            return "[]"
        if cmd[:2] == ["claude", "plugin"] and cmd[2] in ("install", "enable", "disable"):
            self.installed[cmd[3]] = cmd[2] != "disable"
        if cmd[:3] == ["claude", "plugin", "uninstall"]:
            del self.installed[cmd[3]]
        if cmd[:3] == ["claude", "mcp", "get"]:
            raise cosmos.Fail("no such server")
        if cmd[0] == "git" and "checkout" in cmd and "sparse-checkout" not in cmd:
            (Path(cwd) / "SKILL.md").write_text("root", encoding="utf-8")
            for t in cosmos.TOOLS.values():
                for s in t["steps"]:
                    for path in s.get("paths", []):
                        (Path(cwd) / path).mkdir(parents=True, exist_ok=True)
                        (Path(cwd) / path / "SKILL.md").write_text("new", encoding="utf-8")
        return ""

    def cli(self, *argv):
        out = io.StringIO()
        with mock.patch("sys.argv", ["cosmos.py", *argv]), contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = cosmos.main()
        return code, out.getvalue()

    def test_dry_run_changes_nothing(self):
        code, out = self.cli("install", "all", "--dry-run")
        self.assertEqual((code, self.calls), (0, []))
        self.assertFalse(self.home.exists() or self.claude.exists())
        self.assertIn("always on:", out)

    def test_install_all_then_again_then_uninstall(self):
        code, out = self.cli("install", "all")
        self.assertEqual(code, 0, out)
        self.assertFalse(self.installed["claude-mem@thedotmack"])
        self.assertFalse(self.installed["headroom@headroom-marketplace"])
        self.assertTrue(self.installed["ponytail@ponytail"])
        self.assertTrue((self.claude / "skills" / "grilling" / "SKILL.md").exists())
        before = len(self.calls)
        self.cli("install", "grill-me", "ponytail")
        self.assertFalse([c for c in self.calls[before:] if "install" in c or c[0] == "git"], "second run must do nothing")
        self.assertEqual(self.cli("uninstall", "all")[0], 0)
        self.assertEqual(self.installed, {})
        self.assertFalse((self.claude / "skills" / "grilling").exists())

    def test_keeps_what_the_user_already_had(self):
        mine = self.claude / "skills" / "grilling"
        mine.mkdir(parents=True)
        (mine / "SKILL.md").write_text("mine", encoding="utf-8")
        self.installed["ponytail@ponytail"] = True
        self.cli("install", "grill-me", "ponytail")
        self.cli("uninstall", "grill-me", "ponytail")
        self.assertEqual((mine / "SKILL.md").read_text(encoding="utf-8"), "mine")
        self.assertIn("ponytail@ponytail", self.installed)

    def test_one_failure_does_not_stop_the_rest(self):
        self.broken = {"caveman@caveman"}
        code, out = self.cli("install", "caveman", "ponytail")
        self.assertEqual(code, 1)
        self.assertIn("Failed: caveman", out)
        self.assertIn("ponytail@ponytail", self.installed)

    def test_focus_leaves_recorders_alone(self):
        self.installed = {"ponytail@ponytail": True, "hyperframes@hyperframes": False, "claude-mem@thedotmack": False}
        self.cli("focus", "video")
        self.assertEqual(self.installed, {"ponytail@ponytail": False, "hyperframes@hyperframes": True, "claude-mem@thedotmack": False})
        self.cli("focus", "all")
        self.assertEqual(self.installed, {"ponytail@ponytail": True, "hyperframes@hyperframes": True, "claude-mem@thedotmack": False})

    def test_unknown_names_fail(self):
        for argv in (("install", "nope"), ("focus", "nope"), ("uninstall",)):
            self.assertEqual(self.cli(*argv)[0], 1)


if __name__ == "__main__":
    unittest.main()
