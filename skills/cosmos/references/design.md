# Design

| Job | Tool | Call |
|---|---|---|
| Design or improve an interface | Impeccable (default) | skill `impeccable` |
| Art direction for a landing page or portfolio | Taste | skill `design-taste-frontend` |
| Pick a style, palette, font pair or chart type | UI UX Pro Max | skill `ui-ux-pro-max` |
| Last check against a generic AI look | Anti UI Slop | skill `anti-ui-slop` |
| Code review against interface rules | Web Design Guidelines | skill `web-design-guidelines` with the files |
| Poster, cover, static art | Canvas Design | skill `canvas-design` |
| Document to an editable PowerPoint | PPT Master | skill `ppt-master` |
| A page that looks expensive | The six prompts below | - |

## Choosing
Use one tool to direct and one to check: for example Taste to direct, then Web Design Guidelines to check. Two directors give a muddled page. The product's existing design system beats all of them.

PPT Master needs its Python packages once: `pip install -r requirements.txt` in its skill folder, best inside a venv. Anti UI Slop works without its optional paid reference service.

## Six prompts for an expensive-looking site
"Make it look better" gives white cards and purple gradients. Ask for these, in this order, and look at the page after each one:
1. **Display type** - one large, characterful headline face that gives the page a voice, with a quiet text face.
2. **One dominant color** - it owns most of the screen; one accent, no gradients by default.
3. **A 3D model** - the real product as a GLB (Three.js or model-viewer) instead of a flat picture.
4. **Studio lighting** - an environment map, a key light and a rim light, so metal and glass read as real.
5. **Scroll animation** - the object turns or moves with the scroll and stops when the scroll stops.
6. **Layered depth** - type behind the object, small elements in front of it, different speeds.

Guard rails: a static image when WebGL fails or `prefers-reduced-motion` is set, model under about 2 MB, text contrast 4.5:1, and a real phone-width check. Skip 3-5 for dashboards, forms and docs.
