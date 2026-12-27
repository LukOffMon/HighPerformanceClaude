---
description: Pick the right skill for a job, or manage the toolkit
argument-hint: "[job | status | install <tool|floor|all> | focus <floor>]"
---
Use the `cosmos` skill for: $ARGUMENTS

- A job: route it, name the tool you chose in one sentence, and do it.
- `status`, `list`, `focus`, `on`, `off`, `path`, `scan`: run `python3 <cosmos-skill-dir>/scripts/cosmos.py` with those arguments and summarize the output.
- `install` or `uninstall`: run it with `--dry-run` first for install, show the plan and its warnings, and wait for my yes unless I already named exactly what to install.
- Nothing: run `status` and suggest one floor for this project.
