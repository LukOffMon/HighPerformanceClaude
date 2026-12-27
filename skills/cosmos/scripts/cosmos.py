#!/usr/bin/env python3
"""Cosmos: install, check and switch the tools in catalog.json. Standard library only.

  cosmos.py list [floor]              what exists, by floor
  cosmos.py status                    what is installed, on or off
  cosmos.py path <tool>               SKILL.md files of a tool, even when it is off
  cosmos.py install <tool|floor|all>  install (add --dry-run to only print the plan)
  cosmos.py focus <floor...|all>      turn on the plugins of those floors, turn off the rest
  cosmos.py on|off <tool>             switch one tool's plugin
  cosmos.py uninstall <tool|floor|all>  remove only what Cosmos installed
  cosmos.py scan <folder>             SkillSpector static scan of a skill folder

Files: ~/.claude/skills (skills), ~/.cosmos (libraries, CLI tools, state). Existing files are never overwritten.
"""
import argparse
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
CATALOG = json.loads((HERE / "catalog.json").read_text(encoding="utf-8"))
TOOLS = {t["id"]: t for t in CATALOG["tools"]}
FLOORS = CATALOG["floors"]
CLAUDE_HOME = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
HOME = Path(os.environ.get("COSMOS_HOME") or Path.home() / ".cosmos")
STATE = HOME / "state.json"

ENV = dict(os.environ, GIT_TERMINAL_PROMPT="0", GIT_LFS_SKIP_SMUDGE="1", PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
# uv's default on Windows is %APPDATA%, which packaged apps see as a private copy.
ENV.setdefault("UV_TOOL_DIR", str(HOME / "uv-tools"))
ENV.setdefault("CLAUDE_CODE_PLUGIN_GIT_TIMEOUT_MS", "600000")


class Fail(Exception):
    pass


def run(cmd, cwd=None, timeout=900):
    exe = shutil.which(cmd[0], path=ENV.get("PATH"))
    if not exe:
        raise Fail(f"'{cmd[0]}' is not installed or not on PATH")
    try:
        res = subprocess.run([exe, *cmd[1:]], cwd=cwd, env=ENV, stdin=subprocess.DEVNULL, capture_output=True,
                             text=True, encoding="utf-8", errors="replace", timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Fail(f"timed out after {timeout}s: {' '.join(cmd)}")
    if res.returncode:
        tail = (res.stderr.strip() or res.stdout.strip())[-400:]
        raise Fail(f"{' '.join(cmd[:5])}: {tail}")
    return res.stdout


def load_state():
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_state(state):
    HOME.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(state, indent=2, sort_keys=True), encoding="utf-8")


def rmtree(path):
    def retry(func, name, _exc):  # git marks its objects read-only on Windows
        os.chmod(name, stat.S_IWRITE)
        func(name)
    if Path(path).exists():
        shutil.rmtree(path, **({"onexc": retry} if sys.version_info >= (3, 12) else {"onerror": retry}))


def plugin_id(step):
    return f"{step['plugin']}@{step['market']}"


def plugins():
    """Installed user-scope plugins: id -> {enabled, installPath}."""
    data = json.loads(run(["claude", "plugin", "list", "--json"], timeout=60) or "[]")
    return {p["id"]: p for p in data if p.get("scope") == "user"}


def fetch(tool, dest, paths=None):
    """Check out the reviewed commit of the tool's repo into dest."""
    dest.mkdir(parents=True, exist_ok=True)
    git = lambda *a: run(["git", "-c", "core.autocrlf=false", "-c", "core.longpaths=true", *a], cwd=dest)
    git("init", "-q")
    git("remote", "add", "origin", f"https://github.com/{tool['repo']}.git")
    git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", tool["commit"])
    if paths and paths != ["."]:
        git("sparse-checkout", "set", "--no-cone", *[f"/{p}/" for p in paths])
    git("checkout", "-q", "FETCH_HEAD")


def skill_names(step):
    return [(p, step.get("as") or p.rsplit("/", 1)[-1]) for p in step["paths"]]


def step_done(tool, step, installed):
    kind = step["kind"]
    if kind == "guide":
        return True
    if kind == "plugin":
        return plugin_id(step) in installed
    if kind == "skill":
        return all((CLAUDE_HOME / "skills" / n / "SKILL.md").exists() for _, n in skill_names(step))
    if kind == "library":
        return (HOME / "lib" / tool["id"] / ".git").exists()
    if kind == "uv":
        return shutil.which(step["bin"]) is not None or bool(list((Path(ENV["UV_TOOL_DIR"])).glob(f"*/*/{step['bin']}*")))
    if kind == "mcp":
        try:
            run(["claude", "mcp", "get", step["name"]], timeout=90)
            return True
        except Fail:
            return False
    raise Fail(f"unknown step {kind}")


def describe(tool, step):
    kind = step["kind"]
    if kind == "plugin":
        return f"plugin {plugin_id(step)} from {step.get('market_repo', tool['repo'])}" + (" (left off)" if step.get("off") else "")
    if kind == "skill":
        return f"skills {', '.join(n for _, n in skill_names(step))} from {tool['repo']}@{tool['commit'][:7]}"
    if kind == "library":
        return f"library {HOME / 'lib' / tool['id']} from {tool['repo']}@{tool['commit'][:7]}"
    if kind == "uv":
        return f"CLI {step['bin']} ({step['spec']})" + (f", then run {' '.join(step['post'])}" if step.get("post") else "")
    if kind == "mcp":
        return f"MCP server {step['name']}: {' '.join(step['command'])}"
    return f"guide {step['file']}"


def do_step(tool, step):
    """Run one step. Returns what was created, for the state file."""
    kind = step["kind"]
    if kind == "plugin":
        cmd = ["claude", "plugin", "marketplace", "add", step.get("market_repo", tool["repo"])]
        if step.get("sparse"):
            cmd += ["--sparse", *step["sparse"]]
        known = run(["claude", "plugin", "marketplace", "list", "--json"], timeout=60)
        if step["market"] not in {m.get("name") for m in json.loads(known or "[]")}:
            run(cmd)
        run(["claude", "plugin", "install", plugin_id(step), "--scope", "user"])
        if step.get("off"):
            run(["claude", "plugin", "disable", plugin_id(step), "--scope", "user"])
        return [["plugin", plugin_id(step)]]
    if kind == "skill":
        made = []
        with tempfile.TemporaryDirectory(prefix="cosmos-", ignore_cleanup_errors=True) as tmp:
            src = Path(tmp) / "src"
            fetch(tool, src, step["paths"])
            for path, name in skill_names(step):
                dst = CLAUDE_HOME / "skills" / name
                if dst.exists():
                    continue  # never overwrite the user's own skill
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copytree(src / path, dst, ignore=shutil.ignore_patterns(".git"))
                made.append(["dir", str(dst)])
            rmtree(src)
        return made
    if kind == "library":
        dst = HOME / "lib" / tool["id"]
        if dst.exists():
            raise Fail(f"{dst} exists but is incomplete; move it away and retry")
        try:
            fetch(tool, dst)
        except Fail:
            rmtree(dst)
            raise
        return [["dir", str(dst)]]
    if kind == "uv":
        run(["uv", "tool", "install", "--python", "3.12", step["spec"]])
        made = [["uv", step.get("name") or step["spec"].split("==")[0].split("[")[0]]]
        if step.get("post"):
            bin_dir = run(["uv", "tool", "dir", "--bin"]).strip()
            ENV["PATH"] = bin_dir + os.pathsep + ENV.get("PATH", "")
            run(step["post"])
        return made
    if kind == "mcp":
        run(["claude", "mcp", "add", "--scope", "user", step["name"], "--", *step["command"]])
        return [["mcp", step["name"]]]
    return []


def select(names):
    if not names or "all" in names:
        return list(TOOLS.values())
    picked = []
    for n in names:
        if n in FLOORS:
            picked += [t for t in TOOLS.values() if t["floor"] == n]
        elif n in TOOLS:
            picked.append(TOOLS[n])
        else:
            raise Fail(f"unknown tool or floor '{n}'. Floors: {', '.join(FLOORS)}. Tools: {', '.join(TOOLS)}")
    return list({t["id"]: t for t in picked}.values())


def cmd_list(args):
    for floor, title in FLOORS.items():
        if args.names and floor not in args.names:
            continue
        print(f"\n{floor} - {title}")
        for t in TOOLS.values():
            if t["floor"] == floor:
                print(f"  {t['id']:<22} {t['does']}")
    return 0


def cmd_status(_args):
    have = plugins()
    for floor in FLOORS:
        print(f"\n{floor}")
        for t in (t for t in TOOLS.values() if t["floor"] == floor):
            done = [step_done(t, s, have) for s in t["steps"]]
            state = "installed" if all(done) else "partial" if any(done) else "missing"
            ids = [plugin_id(s) for s in t["steps"] if s["kind"] == "plugin"]
            if state == "installed" and any(not have[i].get("enabled") for i in ids):
                state = "installed, off"
            print(f"  {t['id']:<22} {state}" + (f"  [{t['needs']}]" if t.get("needs") else ""))
    return 0


def cmd_install(args):
    tools = select(args.names)
    if args.dry_run:
        for t in tools:
            print(f"{t['id']}: " + "; ".join(describe(t, s) for s in t["steps"]))
            for key in ("always_on", "needs", "note"):
                if t.get(key):
                    print(f"    {key.replace('_', ' ')}: {t[key]}")
        return 0
    have, state, failed = plugins(), load_state(), []

    def work(t):
        made, lines, ok = [], [], True
        for s in t["steps"]:
            try:
                if step_done(t, s, have):
                    lines.append(f"already there: {describe(t, s)}")
                    continue
                made += do_step(t, s)
                lines.append(f"done: {describe(t, s)}")
            except (Fail, OSError) as exc:
                lines.append(f"FAILED: {describe(t, s)}\n      {exc}")
                ok = False
        return t, made, lines, ok

    def report(result):
        t, made, lines, ok = result
        state[t["id"]] = state.get(t["id"], []) + [m for m in made if m not in state.get(t["id"], [])]
        if not state[t["id"]]:
            del state[t["id"]]
        save_state(state)
        print(f"[{'ok' if ok else '!!'}] {t['name']}")
        for line in lines:
            print(f"    {line}")
        if not ok:
            failed.append(t["id"])
        sys.stdout.flush()

    # Only git downloads run side by side: claude, uv and post-install commands edit shared files.
    solo = [t for t in tools if any(s["kind"] not in ("skill", "library", "guide") for s in t["steps"])]
    with ThreadPoolExecutor(4) as pool:
        for result in pool.map(work, [t for t in tools if t not in solo]):
            report(result)
    for t in solo:
        report(work(t))
    print(f"\n{len(tools) - len(failed)} of {len(tools)} ready." + (f" Failed: {', '.join(failed)}" if failed else ""))
    todo = [t for t in tools if t.get("needs")]
    if todo:
        print("Still up to you:")
        for t in todo:
            print(f"  {t['name']}: {t['needs']}")
    print("Start a new Claude Code session to load the new skills.")
    return 1 if failed else 0


def switch(pid, on):
    run(["claude", "plugin", "enable" if on else "disable", pid, "--scope", "user"], timeout=120)
    print(f"{'on ' if on else 'off'} {pid}")


def cmd_switch(args):
    have = plugins()
    for t in select(args.names):
        for s in (s for s in t["steps"] if s["kind"] == "plugin"):
            if plugin_id(s) not in have:
                raise Fail(f"{t['id']} is not installed")
            if bool(have[plugin_id(s)].get("enabled")) != (args.cmd == "on"):
                switch(plugin_id(s), args.cmd == "on")
    return 0


def cmd_focus(args):
    unknown = [n for n in args.names if n not in FLOORS and n != "all"]
    if unknown:
        raise Fail(f"unknown floor {', '.join(unknown)}. Floors: {', '.join(FLOORS)}, all")
    have = plugins()
    for t in TOOLS.values():
        for s in (s for s in t["steps"] if s["kind"] == "plugin"):
            pid = plugin_id(s)
            if pid not in have or s.get("off"):
                continue  # recorders and proxies are only switched by name
            want = "all" in args.names or t["floor"] in args.names
            if bool(have[pid].get("enabled")) != want:
                switch(pid, want)
    print("Start a new session (or run /reload-plugins) to apply.")
    return 0


def cmd_path(args):
    have = plugins()
    for t in select(args.names):
        roots = []
        for s in t["steps"]:
            if s["kind"] == "plugin" and plugin_id(s) in have:
                roots.append(Path(have[plugin_id(s)]["installPath"]))
            elif s["kind"] == "skill":
                roots += [CLAUDE_HOME / "skills" / n for _, n in skill_names(s)]
            elif s["kind"] == "library":
                roots.append(HOME / "lib" / t["id"])
            elif s["kind"] == "guide":
                print(HERE.parent / s["file"])
        for root in roots:
            for md in sorted(root.rglob("SKILL.md")):
                if not any(part.startswith(".") for part in md.relative_to(root).parts):
                    print(md)
    return 0


def cmd_uninstall(args):
    if not args.names:
        raise Fail("name a tool, a floor or all")
    state, have = load_state(), plugins()
    for t in select(args.names):
        for kind, what in state.pop(t["id"], []):
            if kind == "plugin" and what in have:
                run(["claude", "plugin", "uninstall", what, "--scope", "user"])
            elif kind == "dir":
                rmtree(what)
            elif kind == "uv":
                run(["uv", "tool", "uninstall", what])
            elif kind == "mcp":
                run(["claude", "mcp", "remove", "--scope", "user", what])
            print(f"removed {what}")
        save_state(state)
    return 0


def cmd_scan(args):
    if len(args.names) != 1:
        raise Fail("scan needs one folder")
    ENV["PATH"] = run(["uv", "tool", "dir", "--bin"]).strip() + os.pathsep + ENV.get("PATH", "")
    exe = shutil.which("skillspector", path=ENV["PATH"])
    if not exe:
        raise Fail("SkillSpector is missing: cosmos.py install skillspector")
    return subprocess.run([exe, "scan", args.names[0], "--no-llm"], env=ENV).returncode


def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = {"list": cmd_list, "status": cmd_status, "install": cmd_install, "focus": cmd_focus, "on": cmd_switch,
                "off": cmd_switch, "path": cmd_path, "uninstall": cmd_uninstall, "scan": cmd_scan}
    ap.add_argument("cmd", choices=commands)
    ap.add_argument("names", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if args.cmd in ("install", "focus", "on", "off", "path") and not args.names:
        ap.error(f"{args.cmd} needs a tool, a floor or all")
    try:
        return commands[args.cmd](args)
    except Fail as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
