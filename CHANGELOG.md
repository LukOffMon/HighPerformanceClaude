# Changelog

## [Unreleased]
### Added
- **Cosmos site** (`site/cosmos.html`, published at `/cosmos/`): an interactive star chart of the 33 tools, the full catalog in Spanish, how Cosmos chooses, and how to install it. Linked from the Iceberg page and the README.

## [1.6.0] - 2026-12-27
### Added
- **Cosmos.** A skill (`cosmos`) and command (`/hpc:cosmos`) that route a job to the right third-party skill, plugin or CLI, with one short guide per floor: video, design, marketing, tokens, code, research. `scripts/catalog.json` lists 33 tools and one design technique, with source repo, install steps and warnings.
- `scripts/cosmos.py` (standard library only): `list`, `status`, `install`, `focus`, `on`, `off`, `path`, `uninstall`, `scan`. Copied skills and libraries are pinned to a reviewed commit; plugins follow their marketplace. Nothing the user already has is overwritten; uninstall removes only what Cosmos installed. claude-mem and Headroom are installed switched off.
- `install-cosmos.sh` and `install-cosmos.ps1`: one command for everything, or by floor or tool, with a dry run.

### Changed
- **GeekMcON 1.3.5 — sharper memory.** Search drops Spanish and English stopwords, ranks notes with every word first and uses prefixes only for words of 4+ letters ("como se instala" no longer matched *comodín*). Results from Decisions, Lessons and Log carry the matching lines with their numbers. The memory pack puts what matches the task first, so old relevant lessons are no longer cut, and lists decisions and lessons newest first. Map.md gains a Git section (branch, uncommitted changes, recent commits) and lists pyproject and root scripts as commands; file counts skip `.venv` and `node_modules`, so opening a project is faster. Claude scratch folders no longer create permanent drawers. `cekmecon_read` with an unknown title gives a clear error. The web version uses the same search rules.
- **GeekMcON 1.3.4 — themes that behave.** The theme studio changes the state at once and only animates the painting: it no longer marks the previous theme after a click, and quick clicks are no longer dropped. Keyboard focus stays put. Text on accent buttons picks black or white by contrast (white on light pinks, oranges and lilacs was 2:1), and accent-coloured text is adjusted to 4.5:1 for any accent; checked on 12 presets × light/dark × 6 accents. Site on phones: Rollito's bubble hides after a few seconds instead of covering the text, the sideways index fades at the edge, bigger touch targets.
- **GeekMcON 1.3.3 — full quality in front.** The desktop app now asks Windows which window is in front (every 0.5 s) and tells the page (`GeekMcON.active`). With GeekMcON in front everything animates as in 1.3.0: ASCII background, Rollito and logotype at 30 fps, Neuronas at 60. Behind another app it slows down at once (background 4 fps, other views 10 at most, Neuronas 5); in the tray or minimised nothing animates. 1.3.2 guessed attention from page focus and recent input, which dropped the background to 3–8 fps while you were looking at it. The web version keeps that fallback.
- **GeekMcON 1.3.2 — light and smooth.** Measuring 1.3.1 on an installed copy showed two more always-on costs; the first caps for them made the window lag, which 1.3.2 also fixes.
  - The live Neuronas preview on the home screen (up to 5,000 particles) ran at the display's refresh rate whether or not anyone looked: now 30 fps (60 in the full view or while dragging/hovering), 5 after 30 s in another app, nothing while the window sleeps.
  - The connection dot's "breathe" animated `box-shadow`, which repainted every frame forever (GPU process 0.39 → 0.08 cores); its halo now animates opacity/transform only and pauses, with the aurora, while you are in another app.
  - "In another app" means no window focus and no pointer or key input for 30 s (`Ascii.attentive`): WebView2 reports no focus whenever keyboard focus is outside the page, which throttled the window you were looking at.
  - Neuronas no longer runs in slow motion at low frame rates (its time step was capped at 64 ms).
  - Rollito 30 fps when acting, 20 idle, 10 asleep; the ASCII logotype 20 after its reveal; the background 20 with the pointer, 8 at rest; nothing above 10 fps while you work elsewhere (except the floating Rollito). Every ASCII view has `contain: layout paint`, so a frame never re-lays out the page.
- **GeekMcON 1.3.1 — much lighter on the system.** Measured on 1.3.0: the WebView2 window used ~1.6 CPU cores all the time, even hidden in the tray, because the ASCII engine ran a permanent 30 fps `requestAnimationFrame` loop.
  - The animation loop now stops completely when nothing visible can move (window in the tray or minimised, page hidden, motion off, views off screen) and wakes on the matching event. The native shell tells the page (`GeekMcON.sleep`), CSS animations pause too, and SSE-driven reloads wait until the window is back.
  - Each view has its own frame rate, and unchanged frames skip the DOM write (no layout, no repaint of the glass blur behind the panels).
  - The ASCII background computes ~98 % less per frame (only the cells near each node, separable wave term): 4.5 ms → 0.3 ms at 275×72 cells.
  - Floating Rollito: `SetWindowPos` only when the position or stacking actually changes (it ran every 0.3 s), slower polling while Claude is closed, and his page sleeps while he is hidden.
  - The every-4-second vault watcher walks the folder with `os.scandir` (prunes `.git`, `.obsidian`, `node_modules`… instead of walking into them; free `stat` on Windows) and only commits SQLite when something changed.
  - The request spinner timer only runs while a request is in flight.
- Site: the bamboo grove canvas draws at 30 fps (it ran at the screen's refresh rate) with a 1.5× pixel-ratio cap, the WebGL aurora at 20 fps, and both loops stop while the tab is hidden.
### Fixed
- After the live connection to the app dropped and came back, the window kept saying it had lost the connection; it now says it reconnected and refreshes.
- Site: with reduced motion, resizing the window left the background blank.
### Added
- **GeekMcON 1.3 — a real desktop app.** The window is GeekMcON's own (pywebview: WebView2 on Windows, WKWebView on macOS, GTK/Qt on Linux) instead of `msedge --app`: own title, icon and taskbar entry (AppUserModelID), remembered size/position, dark title bar; one instance (a second launch, the CLI or a `geekmcon://` link focuses it); tray icon (open, quick capture, today's note, pause Claude, start with the system, close-to-tray, quit) that shows when Claude is working; global `Ctrl+Alt+Space` quick-capture window; start with the system hidden in the tray (`--tray`); Claude's pairing requests bring the hidden window back; native-only Ajustes dialog; drop `.md`/`.txt` files to import them. Without a usable webview it falls back to the browser window and says so.
- Windows build is one PyInstaller folder (no unpacking on every start; the CLI starts in ~0.35 s instead of ~0.7 s) with a "GeekMcON" version resource. The installer registers `geekmcon://`, offers start with Windows and installs WebView2 when missing. Releases publish `SHA256SUMS.txt` and `cekmecon update` verifies the download. Optional code signing in CI.
### Fixed
- GeekMcON config files with a UTF-8 BOM (saved by PowerShell or Notepad) were silently ignored.

## [1.5.1] — 2026-11-25
### Fixed
- **GeekMcON downloads were stuck on 1.0.0** while the web app was already on 1.2: the release run on `main` failed because no macOS runner was assigned, so no release was published. The macOS build no longer blocks the release (`continue-on-error`, 30 min timeout); when it is missing, the release reuses the previous `Cekmecon-macOS.dmg`. Version 1.2.1 republishes the downloads.
### Added
- **`cekmecon update`** (`--check`, `--force`): updates the local app to the latest GitHub Release — runs the Windows installer silently (it closes and reopens the app), opens the macOS DMG, runs `install-linux.sh`, or upgrades a pip install.
- **`apps/cekmecon/update.ps1`**: one-line updater for Windows that works for every installed version, including 1.0: `irm https://raw.githubusercontent.com/LukOffMon/HighPerformanceClaude/main/apps/cekmecon/update.ps1 | iex`.
- The in-app "new version" notice and the site's download sheet now show the update command.

## [1.5.0] — 2026-11-24
### Changed
- **Çekmecón is now GeekMcON** everywhere you see it: window, web app, site, installers (Start Menu/Desktop shortcut, macOS app and DMG name, Linux menu entry), README and skill (which still triggers on the old name). Technical identifiers stay the same so nothing breaks: the `cekmecon` command, the `cekmecon_*` MCP tools and their saved permissions, `~/Cekmecon`, `~/.cekmecon`, download file names and site URLs. Installers remove the old "Çekmecón" shortcuts/app; new `geekmcon` command alias.
### Added
- **GeekMcON 1.2 — master tool:**
  - Neuronas gains three forms (nine in total): **Neurona** (one dendrite per space with notes as spines, oldest near the soma; an axon whose terminals are the notes with open tasks), **Calendario** (day-by-day heatmap, weeks × weekdays, with counts) and **Matriz** (space × space link counts). Graph nodes now carry `open` (open tasks).
  - **Quick capture** bar under every view (`Alt+C`): writes `- HH:MM text` under `## Notas` of today's note (`/api/capture`, `Vault.capture`); 🎙 dictation through the browser's speech recognition when available.
  - **Pendientes**: every open `- [ ]` across the vault (archive skipped) on the home screen and the right panel; tick it in place (`/api/tasks`, `/api/task/toggle`, guarded against stale lines).
  - **Repasar**: notes from a week, a month and a year ago, and a random note (`Alt+R`).
  - 🔊 Read the open note aloud; command palette with `>` in `Ctrl+K` (or `Ctrl+Shift+P`), including every Neuronas form; `?` opens the shortcuts sheet.
  - The web version implements all of the above in the browser.
- Site: name story, Neuronas demo with the new forms, 1.2 news sheet, comparison rows and FAQ.

## [1.4.0] — 2026-11-24
### Added
- **Çekmecón 1.1 — Neuronas** (`apps/cekmecon/cekmecon/ui/neurons.js`): the vault as a living particle network. Six forms that morph into each other (3D brain, force network with orbiting particles, galaxy, clusters, time wheel, stream), synapse pulses along `[[links]]`, colour by project/folder/kind/age, search highlight, isolate a space, zoom/rotate, click a neuron to open the note. Replaces the old graph overlay; live preview on the home screen. Pauses when off-screen; honours reduced motion.
- **Çekmecón Web** (`docs/cekmecon/app/`): the desktop window running in the browser on `ui/webstore.js` (IndexedDB store implementing the local API: notes, search, backlinks, graph, daily note, organize), with folder import and `.zip` export. Offline-capable, installable PWA (service worker + manifest in `site/cekmecon-app/`).
- Daily note (`/api/daily`, `Vault.daily`, `Alt+D`), recent notes, light/dark/auto theme, mobile layout with a slide-in drawer panel, online/offline indicator, once-a-day update notice when online.
- `/api/graph` nodes now carry `folder`, `mtime`, `size` and `tags`.
- Site (`#leer`): new sheets Neuronas (interactive 600-note demo with all forms and colourings), En el navegador and Novedades; "Abrir en el navegador" hero button; sticky sheet index; neuron fireflies in the grove; `#hash` links unroll the sheet; FAQ on internet use.
### Changed
- The window loads its assets with relative paths so the same files serve the desktop app and the web build. `tools/build_site.py` also builds and `--check`s the web app; the validator requires `neurons.js` and `webstore.js`.

## [1.3.0] — 2026-11-21
### Added
- **Toilet Bamboo Paper Çekmecón** (`apps/cekmecon/`): installable desktop memory app for Claude. Markdown vault (Obsidian-compatible) with SQLite FTS5 index, one drawer per project created automatically (brief, auto map, decisions, lessons, tasks, log), token-budgeted context packs, inbox organizer, lesson de-duplication, backlinks and graph. Localhost UI with Rollito, an original pixel-art assistant that narrates every step.
- MCP bridge (`cekmecon mcp`, 8 tools) with one-time pairing: the app asks you to allow Claude once ("always" or "this session"); afterwards connections are automatic. The bridge starts the app if it is closed.
- Downloadable program (no Python needed): `.github/workflows/cekmecon-release.yml` builds `Cekmecon-Setup-Windows.exe` (Inno Setup), `Cekmecon-macOS.dmg` and `Cekmecon-Linux-x86_64.tar.gz` with PyInstaller and publishes them to GitHub Releases; the site's download buttons point there. On first launch the program registers itself with Claude Code.
- Script installers for Windows (`install.ps1`, Start Menu + Desktop shortcuts), macOS (`.app` in ~/Applications) and Linux (`.desktop`), plus `cekmecon connect` to register with Claude Code.
- `skills/cekmecon`: how Claude uses the app (local sessions only, ask once, then automatic).
- `site/cekmecon.html` → `docs/cekmecon/`: spinning 3D bamboo roll that unrolls into the explainer.
- End-to-end tests for the app (`apps/cekmecon/tests`), run in CI.
### Changed
- `tools/build_site.py` builds every page under `site/` and supports `/*@include*/`.

## [1.2.0] — 2026-11-17
### Added
- Obsidian memory: `skills/iceberg/scripts/vault.py` (init a `Claude/` workspace with profile, projects, briefs, lessons and templates; capped `context`; keyword `recall`; `save`, `lesson`, `project`). New `/hpc:obsidian` command.
- Toolbelt: `skills/iceberg/scripts/toolbelt.py` detects the stack and installed MCP servers/plugins, recommends only missing tools with install commands, and merges a safe permission allowlist/denylist into `.claude/settings.json` on request. New `/hpc:setup` command and `references/toolbelt.md`.
- `tools/token_report.py`: always-on / on-trigger / on-demand token cost, with budgets enforced by the validator.
- Eval scenarios 13–17 for Iceberg; CI smoke tests for the new scripts; installer check for the iceberg skill; CI uploads every claude.ai zip.
### Changed
- Iceberg skill rewritten: depth now matches the task (no brief for trivial work, 3-line brief for standard, full brief for deep), memory and toolbelt steps, no duplication of the high-performance skill. ~18% shorter.
- Descriptions trimmed: always-on cost down from ~810 to ~660 tokens despite two new commands.
- The validator runs `--help` on every script and resolves command references against every skill.

## [1.1.0] — 2026-11-17
### Added
- `iceberg` skill: say "Iceberg" and Claude maps the hidden part of a task (surface → waterline → depths → bedrock), rewrites the request into a ≤15-line ICEBERG BRIEF with acceptance checks and a token budget, then executes in verified slices.
- `/hpc:iceberg` command and `references/depth-probes.md` (probe checklists per task type + brief template).
- `site/iceberg.html`: animated Antarctic iceberg explainer site (source of the published page).
### Changed
- `tools/package.py` builds one claude.ai zip per skill (`dist/iceberg.zip` added); `install.sh` installs both skills.

## [1.0.0] — 2026-11-14
### Added
- `high-performance` skill: triage tiers (T0/T1/T2), orient → define → decide → build → verify → report loop, token-economy rules, failure-mode countermeasures, circuit breakers, final self-check.
- References loaded on demand: token economy, decisions, verification, debugging, vibecoding, failure modes, stack traps, review, delegation, context & memory, communication.
- Scripts: `repo_brief.py` (one-call repo orientation) and `checks.py` (detect and run the verification ladder with compact output).
- Agents: `hpc-scout` (cheap read-only reconnaissance) and `hpc-critic` (adversarial reviewer).
- Commands: brief, plan, options, ship, debug, review, vibe, handoff, memory.
- Plugin + marketplace manifests, manual installer, deterministic claude.ai zip, validator and CI.
