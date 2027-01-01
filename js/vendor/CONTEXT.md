# CONTEXT — `js/vendor/`

Runtime-only static assets still referenced directly by the React app. Third-party JS libraries (React, AG Grid, Chart.js, SheetJS, jsPDF, jsPDF-AutoTable, pdfjs-dist) are installed from npm and bundled by Vite; legacy vendor JS bundles were removed during repo cleanup.

## Contents

| Path | Why it is here / who uses it |
| --- | --- |
| `pdf.worker.min.js` | PDF.js 3.11.174 worker; `src/views/UploadView.jsx` sets `GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js'` |
| `fonts/` | Poppins TTF files + base64-embedded font script (see `fonts/CONTEXT.md`) |

## Notes

- `server/app.mjs` serves `/js/**` from the repository root; Vite leaves `/js/vendor/**` URLs external.
- Do not add npm-bundled libraries here. Only keep files that must be fetched by URL at runtime (worker/fonts).
- `pdf.worker.min.js` must stay compatible with the `pdfjs-dist` version in `package.json` (`3.11.174` currently). Update both together if upgrading.

## Related docs

- `js/vendor/fonts/CONTEXT.md`
- `js/CONTEXT.md`
- `server/CONTEXT.md` (static serving)
