# Code

| Job | Tool | Call |
|---|---|---|
| The idea is vague | Grill Me | `/grill-me` - it asks, the user decides |
| Feature from idea to tested code | Superpowers | `brainstorming`, `writing-plans`, `test-driven-development` |
| A bug that resists | Superpowers | `systematic-debugging` |
| Review, QA and ship with evidence | gstack | `/gstack-setup` once, then its skills |
| Understand a large or unknown codebase | Graphify | `/graphify .`, then `/graphify query "<question>"` |
| Keep changes small and honest | Karpathy Skills | skill `karpathy-guidelines` |

## Choosing
- With the `hpc` plugin present, `/hpc:ship`, `/hpc:debug` and `/hpc:review` already cover the everyday loop. Bring in Superpowers for strict TDD or long multi-step plans.
- Superpowers and gstack are both full methods. Pick one per project.
- Graphify pays off on repos too big to read. On a small one, plain search is faster. Results live in `graphify-out/`: add it to `.gitignore` unless the team wants it.

## Setup that is not automatic
- **gstack**: the plugin is only an installer. `/gstack-setup` needs Bun, copies the tool to `~/.claude/skills/gstack`, and adds two hooks to `settings.json`. Windows support is basic. Anonymous usage counting turns off with `gstack-config set telemetry off`.
- **Graphify**: installed as a CLI and a skill on purpose. Its plugin adds a check before every Read, Grep and Bash call. Docs and images are read by the model, so a large folder costs tokens; code is parsed locally.
