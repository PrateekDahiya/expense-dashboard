# CONTEXT — `js/vendor/fonts/`

Font assets used by the UI and by generated PDF reports. Loaded directly by URL (CSS `@font-face`) and by classic script (PDF font embedding).

## Contents

| File | What it does |
| --- | --- |
| `Poppins-Regular.ttf`, `Poppins-Medium.ttf`, `Poppins-SemiBold.ttf`, `Poppins-Bold.ttf` | UI webfonts referenced in `src/theme.css` via `@font-face` (`/js/vendor/fonts/Poppins-*.ttf`) |
| `poppins-embed.js` | Base64 font bundle that defines `window.FinLensFonts`; loaded as a classic script by `index.html` and by `tests/helpers/load-core.mjs`; passed to `FinLens.exports.buildPdfReport` so jsPDF reports embed Poppins without network access |

## Notes

- Keep the TTF weights and `poppins-embed.js` in sync when adding/removing a weight.
- Fonts are served with `Cache-Control: no-cache` by `server/app.mjs`; no external font CDN is used.
- PDF export expects the `window.FinLensFonts` shape; if the embed script changes, update PDF unit tests/exports.

## Related docs

- `js/vendor/CONTEXT.md`
- `js/CONTEXT.md` (`exports.js`)
- `src/theme.css` (font-face declarations)
