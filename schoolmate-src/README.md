# 🎓 Schoolmate

A minimalist semester planner, deadline tracker and **80% attendance skip calculator** for uni students.
Everything runs in your browser: no account, no server, data saved in `localStorage`.

**Live:** https://lghost067.github.io/ghosts/schoolmate/ · Working on the code? Start with [DEVELOPMENT.md](DEVELOPMENT.md).

## Run it

```bash
cd schoolmate-src
npm install
npm run dev        # http://localhost:3000
```

## Accounts & cloud sync (Firebase)

Signed out, everything stays in the browser like before. Signed in, every change also saves to
your account in Firestore and syncs live to your other devices. It still works offline and catches up later.

- **Sign-in:** Google, or email + password (with password reset).
- **Privacy:** each account can only read and write its own document, `users/{uid}`, enforced by [`firebase/firestore.rules`](firebase/firestore.rules).
- **Conflicts:** if this device and your account both changed, you're asked which one to keep. Nothing is overwritten silently.
- **Signing out:** you can keep a copy on the device, or remove it (for shared/lab computers). You can also delete your account entirely.

### One-time Firebase setup (~5 minutes, free Spark plan)

1. Go to <https://console.firebase.google.com> → **Add project** (Google Analytics: off is fine).
2. **Build → Authentication → Get started**, then enable **Google** and **Email/Password**.
3. **Authentication → Settings → Authorized domains → Add domain:** `lghost067.github.io`.
4. **Build → Firestore Database → Create database** (production mode, any nearby location).
   Then open the **Rules** tab, paste the contents of `firebase/firestore.rules`, and click **Publish**.
5. **Project settings (⚙️) → Your apps → Web (`</>`)**, register an app, and copy `apiKey`, `authDomain`, `projectId`
   and `appId` into `.env.production`.
6. Run `npm run pages`, then commit and push.

The web config values are public by design (every visitor's browser receives them). The security rules are what protect the data.

### Testing locally with the Firebase emulators

```bash
npx firebase-tools emulators:start --project demo-schoolmate --only auth,firestore   # needs Java
NEXT_PUBLIC_FIREBASE_EMULATOR=1 npm run dev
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
| **Profile** | Optional, no account needed: your name (Today greets you by it), uni, course, year of study, and when your course started and how long it is, counted in **semesters, trimesters or years**. Saved on the device and synced if you sign in. |

### When the timetable gets chaotic

- **One-off changes:** tap any class on a date to **move** it, **cancel** it, or switch its **venue / online** status for that date only. **Back to normal** undoes it.
- **Extra classes:** add impromptu or make-up classes on a specific date (from Today or the week view). They count towards attendance, even during a break.
- **Online or physical:** every class has a type, and online classes can have a meeting link with a **Join** button.
- **Breaks:** Christmas, strikes, reading weeks (Setup → Semester & breaks). No regular classes happen on those days. Each break can **push the semester end back** (the time is made up) or not (the classes are lost, and your total and skip budget shrink).
- **Weeks:** a class can run in only some teaching weeks ("labs in weeks 3, 5, 7, 9, 11", "1-6, 8-12"). Off-weeks
  don't show on Today or the calendar and don't count towards the 80% total. Imports pick it up from a Weeks column,
  and you can edit it per class. Week 1 is the week the semester starts; breaks that push the semester back pause the count.
- **Take-home CATs:** CATs are either **sit-in** (venue and time) or **take-home** (handed out, then due by a date), with their own badge, countdown and filter.

### The skip maths

```
total classes = classes per week × teaching weeks      (or exact calendar dates: see Settings)
                − cancelled classes − classes lost to breaks that don't extend the semester
                − weeks a class doesn't run in
                + extra classes
max skips     = floor(total × 0.20)                    (for an 80% rule)
skips left    = max skips − skips logged
```

### Timetable import

Uni timetables are usually messy grids: hour rows like 7–8, 8–9, 9–10 with one class box merged across
them, unit names wrapping over two lines, lecturers with or without "Dr./Mr.", venue codes like `ADB202`
that look just like unit codes. The importer handles that in two steps, all in the browser (nothing is uploaded):

1. **Rebuild the table.** For PDFs (`pdfjs-dist`), the drawn borders are read back from the page, so
   merged boxes come out as one cell spanning their real rows/columns (7–10, not 7–8), with their lines in
   order and bold text kept. Word files (`mammoth`) give the same structure from their tables (rowspan/colspan).
2. **Read each box by line role.** `CODE: name` → (rest of the name) → lecturer → venue (often bold). A unit
   code only counts when it looks like one (`SCS113: …`, a known unit, or in a Unit/Code column), never from
   a Venue column, a bold venue line, or a lone code under a class. Lecturers are found by title or position,
   so names without a title work too.

Some timetables split one class over boxes stacked inside a day's band (code on top, name + venue in the
middle, lecturer below). Those boxes are merged back into one class before reading. Venues that don't look
like rooms ("OVB SHABA") are found by position, lecturers can be initials ("R Ombasa") printed above or below
the venue, and boxes with no unit code become their own unit ("Maisha Program 1" → `MAISHA 1`). Sports/clubs
are listed unticked, and lunch/break notes are ignored.

Also handled: bare-hour time labels ("8–9", "1–2", "12–1 pm"), list exports with Start/End/Activity/Weeks
columns, two groups sharing a slot ("GRP A: …", "Lab - Group B", "Ladies/Gents": the review asks which group
you're in and unticks the other's classes), several lecturers on one line, titles like Tech./Rev./Eng., staff
roles ("Tutorial Fellow", "TBA"), and room codes in brackets ("(SW101)") that look like unit codes.

Timetables without borders fall back to a line-based reader that handles list rows
(`Mon | 8:00-10:00 | CSC 3101 | LH 2`), "MONDAY" headings, and simple grids. You always review and edit the
rows before anything is saved.

```bash
npm run test:import                        # 14 timetable fixtures (made-up names) must read exactly right
npm run test:import -- path/to/your.pdf    # also show what your own timetable produces
npx tsx scripts/test-import.mts --save test/fixtures/new.pdf   # record a new fixture's answers (then check them!)
```

The pdf.js worker is copied to `public/` by `scripts/copy-pdf-worker.mjs` before every `dev`/`build`.

## Accounts & cloud sync (Firebase)

Signed out, everything stays in the browser like before. Signed in, every change also saves to
your account in Firestore and syncs live to your other devices. It still works offline and catches up later.

- **Sign-in:** Google, or email + password (with password reset).
- **Privacy:** each account can only read and write its own document, `users/{uid}`, enforced by [`firebase/firestore.rules`](firebase/firestore.rules).
- **Conflicts:** if this device and your account both changed, you're asked which one to keep. Nothing is overwritten silently.
- **Signing out:** you can keep a copy on the device, or remove it (for shared/lab computers). You can also delete your account entirely.

### One-time Firebase setup (~5 minutes, free Spark plan)

1. Go to <https://console.firebase.google.com> → **Add project** (Google Analytics: off is fine).
2. **Build → Authentication → Get started**, then enable **Google** and **Email/Password**.
3. **Authentication → Settings → Authorized domains → Add domain:** `lghost067.github.io`.
4. **Build → Firestore Database → Create database** (production mode, any nearby location).
   Then open the **Rules** tab, paste the contents of `firebase/firestore.rules`, and click **Publish**.
5. **Project settings (⚙️) → Your apps → Web (`</>`)**, register an app, and copy `apiKey`, `authDomain`, `projectId`
   and `appId` into `.env.production`.
6. Run `npm run pages`, then commit and push.

The web config values are public by design (every visitor's browser receives them). The security rules are what protect the data.

### Testing locally with the Firebase emulators

```bash
npx firebase-tools emulators:start --project demo-schoolmate --only auth,firestore   # needs Java
NEXT_PUBLIC_FIREBASE_EMULATOR=1 npm run dev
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
| **Profile** | Optional, no account needed: your name (Today greets you by it), uni, course, year of study, and when your course started and how long it is, counted in **semesters, trimesters or years**. Saved on the device and synced if you sign in. |

### When the timetable gets chaotic

- **One-off changes:** tap any class on a date to **move** it, **cancel** it, or switch its **venue / online** status for that date only. **Back to normal** undoes it.
- **Extra classes:** add impromptu or make-up classes on a specific date (from Today or the week view). They count towards attendance, even during a break.
- **Online or physical:** every class has a type, and online classes can have a meeting link with a **Join** button.
- **Breaks:** Christmas, strikes, reading weeks (Setup → Semester & breaks). No regular classes happen on those days. Each break can **push the semester end back** (the time is made up) or not (the classes are lost, and your total and skip budget shrink).
- **Take-home CATs:** CATs are either **sit-in** (venue and time) or **take-home** (handed out, then due by a date), with their own badge, countdown and filter.

### The skip maths

```
total classes = classes per week × teaching weeks      (or exact calendar dates: see Settings)
                − cancelled classes − classes lost to breaks that don't extend the semester
                − weeks a class doesn't run in
                + extra classes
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
