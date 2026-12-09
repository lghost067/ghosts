# 🎓 Schoolmate

A minimalist semester planner, deadline tracker and **80% attendance skip calculator** for uni students.
Everything runs in your browser: no account, no server, data saved in `localStorage`.

**Live:** https://lghost067.github.io/ghosts/schoolmate/

## Run it

```bash
cd schoolmate-src
npm install
npm run dev        # http://localhost:3000
```

## Deploy to GitHub Pages

The repo's Pages site serves GhostCut from the root. Schoolmate's built files live in `../schoolmate/`
(this folder, `schoolmate-src/`, is the source). After changing the app:

```bash
cd schoolmate-src
npm run pages      # builds with base path /ghosts/schoolmate and copies it to ../schoolmate
cd .. && git add schoolmate schoolmate-src && git commit -m "Update Schoolmate" && git push
```

`.nojekyll` at the repo root matters: without it GitHub Pages hides Next.js's `_next/` folder.

## What's inside

| Screen | What it does |
| --- | --- |
| **Today** | Today's classes with one-tap *Skip / I went* toggles, the next 7 days of deadlines, and a skip-budget bar sorted by the units closest to dropping below 80%. |
| **Attendance & Skips** | One card per unit: current %, skips left (green → amber "tread carefully" → red "DANGER ZONE"), **Log a skip** and **Undo**, a skip log, and a breakdown of the maths. |
| **Calendar** | A weekly time-block grid (day-by-day on phones), a month view, and an agenda with countdown badges, done checkboxes and filters for All, Assignments, CATs and Exams. |
| **Setup** | 4 steps: semester dates and teaching weeks → units → timetable (**PDF/DOCX/text import** with a review table) → deadlines. |
| **Settings** | Attendance threshold, counting method, dark/light theme, **Export/Import JSON** backup, and clearing or reloading the sample data. |

### The skip maths

```
total classes = classes per week × teaching weeks      (or exact calendar dates: see Settings)
max skips     = floor(total × 0.20)                    (for an 80% rule)
skips left    = max skips − skips logged
```

### Timetable import

PDFs are read with `pdfjs-dist` (using text positions, so grid timetables keep their columns), and DOCX files with `mammoth` (tables included).
Both run client-side, and nothing is uploaded. The parser handles:

- list rows: `Mon | 8:00-10:00 | CSC 3101 | LH 2`
- "MONDAY" headings followed by rows
- grids with days down the side and time slots across the top, or the other way round
- multi-line cells (unit code on one line, venue on the next)
- times like `8:00-10:00`, `0800-1000`, `2-4pm` and `8.00am – 10.00am`

You always review and edit the rows before anything is saved.
The pdf.js worker is copied to `public/` by `scripts/copy-pdf-worker.mjs` before every `dev`/`build`, so its version always matches the library.
