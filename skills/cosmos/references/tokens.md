# Tokens and memory

| Problem | Tool | Call |
|---|---|---|
| Claude writes too much code | Ponytail | on in every session; `/ponytail-review`, `/ponytail-audit` |
| Answers are too long | Caveman | `/caveman`, stop with `/caveman off` |
| CLAUDE.md is too long | Caveman | `/caveman-compress <file>` (keeps a backup) |
| Claude forgets past sessions | claude-mem (off by default) | `cosmos.py on claude-mem` |
| Huge logs and tool output | Headroom (off by default) | `headroom wrap claude` |

## Choosing
- Start with Ponytail alone. Caveman changes the tone of every answer: turn it off when the text itself is the deliverable (docs, copy, teaching).
- The authors' savings figures come from their own benchmarks. Measure on your work before trusting them.
- Unused skills also cost tokens. `cosmos.py focus <floor>` is often the cheapest win.
- One memory system at a time. If `cekmecon_*` tools or an Obsidian vault are in use, claude-mem duplicates them.

## Before turning on the two that are off
- **claude-mem** stores what every tool call does in `~/.claude-mem`, runs a local worker that uses model tokens, updates itself, and sends anonymous analytics unless you run `npx claude-mem telemetry disable`. Text inside `<private>` tags is not stored. Cloud sync is optional and paid.
- **Headroom** puts a local proxy between Claude Code and Anthropic. Undo it with `headroom unwrap claude`; check it with `headroom doctor`. If answers miss details from a long output, turn it off first.
