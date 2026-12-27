# Video

| Job | Tool | Call |
|---|---|---|
| Promo, launch film, captions, motion graphics | HyperFrames (default) | skill `hyperframes`; then `hyperframes-cli`, `media-use` |
| Animated piece with a strong art style, no video model | Lemo-Opuscar | skill `lemo-opuscar`, name one of its 99 styles |
| Video inside a React codebase, or templated renders | Remotion | skill `remotion-best-practices`, `remotion-create` |
| Cut raw footage: silences, takes, subtitles | Video Use | skill `video-use` in the footage folder |
| Whole production: research, script, voice, real footage | OpenMontage | library, own project |
| AI-generated shots from one sentence, open models | Open Higgsfield | library, `video-director` |
| "What happens in this video?" | Claude Video | `/watch <url or path> <question>` |
| Written summary page of a YouTube video | Video Lens | skill `video-lens` with the link |

## Choosing
- HyperFrames and Remotion overlap. Use Remotion only if the project already uses it or the user wants React.
- Generated footage is slow and heavy. Offer code animation first when it can tell the same story.
- Rendering tools need ffmpeg and Node. Check them before planning.

## Setup that is not automatic
- **OpenMontage** is a full project, not a skill. `cosmos.py path openmontage` finds the library. Work in a copy for each project, follow its README setup (Python venv, `npm install` in `remotion-composer`), and keep its AGPL license in mind for anything you distribute.
- **Open Higgsfield** needs a ComfyUI server (`COMFY_URL`) with 16 GB+ of video memory for its main routes, or its Google Colab runner. Run its `comfyui-preflight` first. Keep the skills together: `video-director` calls its siblings. Model weights have their own licenses, some non-commercial.
- **Video Use**: `uv sync` in `~/.claude/skills/video-use`, and the user puts `ELEVENLABS_API_KEY` in its `.env`. It uploads the audio to ElevenLabs: say so before the first run.
- **Lemo-Opuscar** downloads its library to `~/lemo-opuscar` on first use and packages with `setup.sh deps`.
- **Remotion** is free for individuals and small companies; larger ones need a paid license (`remotion-license`).

## Finish
Watch the result before calling it done: extract frames or run `/watch` on the output, and check length, sound, legible text and black frames.
