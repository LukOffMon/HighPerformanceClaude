---
description: Iceberg mode - map the hidden part of a task, write a self-brief, then build and verify
argument-hint: "[--brief | --deep] <task>"
---
Use the `iceberg` skill. Task: $ARGUMENTS

Pick the depth from the task, show the brief, then build slice by slice with verification and finish with the done gate.
- `--brief`: stop after the brief (no edits); end by asking whether to build it.
- `--deep`: force the full descent (memory, pre-mortem, toolbelt) even if the task looks standard.
If the task is empty, ask for it in one line.
