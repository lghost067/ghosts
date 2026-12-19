# 🎓 Schoolmate

A minimalist semester planner, deadline tracker and **80% attendance skip calculator** for uni students.
Everything runs in your browser and your data is saved in `localStorage` (and synced to your account). It's **invite-only**: you sign in, ask for access, and the owner approves you.

**Invite-only 🔒** (sign in, ask for access, the owner approves) · Working on the code? Start with [DEVELOPMENT.md](DEVELOPMENT.md).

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
| **Today** | A ring showing how far through the semester you are, today's classes with one-tap *Skip / I went* toggles, the next 7 days of deadlines, and a skip-budget bar sorted by the units closest to dropping below 80%. |
| **Attendance & Skips** | One card per unit: current %, skips left (green → amber "tread carefully" → red "DANGER ZONE"), **Log a skip** and **Undo**, a skip log, and a breakdown of the maths. |
| **Calendar** | A weekly time-block grid (day-by-day on phones), a month view, and an agenda with countdown badges, done checkboxes and filters for All, Assignments, CATs and Exams. |
| **Setup** | 4 steps: semester dates and teaching weeks → units → timetable (**PDF/DOCX/text import** with a review table) → deadlines. |
| **Settings** | Attendance threshold, counting method, dark/light theme, **Export/Import JSON** backup, and clearing or reloading the sample data. |
| **Loading screen** | A boy with a backpack runs along the progress bar to school while something really takes time (first visit, signing in, reading a timetable), plus a short run on the first open of each day. Tap to skip. |
| **Exam timetable import** | Setup → Deadlines (and a prompt on Today when exams are near): drop the uni's exam timetable (Excel .xls/.xlsx, PDF or Word). Handles day blocks, days down the side, rooms down the side (class codes like "EB1B", sections A/B) and plain lists. It asks which course or class code you're in (guessed from your units), ticks the exams for your units (by code, or by name when codes differ), reads the hidden "bold print = 11:00–1:00" slot and "(11-1)" notes, and you review before saving. A newer draft updates your exams instead of duplicating them. |
| **Grades** | Pick how your uni grades (**mean mark** like most public unis, **GPA out of 4**, or your own: GPA out of 5, Distinction/Credit/Pass…) and edit every cut-off. Add each unit's final mark, coursework + exam (CATs, assignments and practicals in their own tabs: several marks are averaged, each can count or be N/A per unit, a 0 counts; the exam can be marked out of 70 even when it's worth 50), or just the grade, with optional credits. Supps can be capped at the pass mark, and a retake can replace the failed attempt or both can count. Optional per-semester labels like Dean's List or probation; units below the pass mark are flagged. See your mean or GPA, your **degree class** (First Class Honours, Second Class Upper/Lower, Pass) and how far you are from the next one. Past semesters can be typed in and count towards your overall. Shows on your profile too. **Targets:** pick a class (First Class…) or a mean/GPA, for this semester or overall, and see the exam mark each unfinished unit needs, using the coursework already in. Tell it your degree's total credits and an overall target counts the semesters still to come. Each unit shows the exam needed for every grade (A 47 · B 37…); a CAT that isn't out yet is left empty and counts as 0 until it's in. It says when you're locked in or when it's out of reach (and offers the next class down). **Progress graph:** each semester's mean or GPA and your overall, against the class lines, with each semester's target and whether you hit it (tap a semester for details, or switch to a table), plus your trend, best and lowest unit, and how many of each grade. No account needed. |
| **Study planner** | A weekly study timetable that fits around your classes. **Make me a draft** asks how many hours a week, how long a block is, when you like studying (around classes, morning, afternoon, evening), the hours you can study each day, a break before and after classes and the most per day, then spreads blocks over the week so each unit gets its share. You see the draft first (hours per unit, the whole week, and your current plan to compare) and choose **Keep it**, **Change settings** or **Discard**: nothing changes until you keep it. About a quarter are **Flex** blocks: each week they go to the unit with a CAT or exam in the next 2 weeks (the closer, the more; exams pull harder), otherwise to whoever has the least study that week. Then make it yours in **Edit plan**: drag a block to move it (to another day too), pull its bottom edge to make it longer, tap a free time to add one, and add **your own stuff** (gym, work, church…) that the draft plans around. Week by week, a class moved or added onto a block pushes it to the nearest free time that day (↷), breaks pause the plan, and you can skip one session or study another unit that day. Tick sessions off (on the plan or the **Study today** card on Today) to see this week's hours, per unit, and your 🔥 streak. Stopped early or went longer? Change how long you studied in the ticked session. Studied without a block (a free day, a break)? **Log a session** with its unit, day and minutes: it counts in your hours and streak. No account needed. |
| **Ask Schoolmate** | A glowing button opens a chat with Schoolmate, a study assistant (Gemini through Firebase AI Logic): ask how anything in the app works or for study tips. Sign-in needed, 30 messages a day. Turn on "Let Schoolmate see my timetable, skips and deadlines" for advice about *your* semester (a short summary goes with your questions: no lecturer names, venues, links or notes). Off by default; the chat stays on your device. |
| **Profile** | Optional, no account needed: your name (Today greets you by it), uni, course, year of study, and when your course started and how long it is, counted in **semesters, trimesters or years**. A **course progress ring** shows how far through your degree you are. Saved on the device and synced if you sign in. |

### When the timetable gets chaotic

- **One-off changes:** tap any class on a date to **move** it, **cancel** it, or switch its **venue / online** status for that date only. **Back to normal** undoes it.
- **Extra classes:** add impromptu or make-up classes on a specific date (from Today or the week view). They count towards attendance, even during a break.
- **Online or physical:** every class has a type, and online classes can have a meeting link with a **Join** button.
- **Breaks:** Christmas, strikes, reading weeks (Setup → Semester & breaks). No regular classes happen on those days. Each break says what happens to the semester: **your uni already moved the end date** (the default: no classes lost), **push the end date back for you**, or **the classes are lost** (your total and skip budget shrink).
- **Weeks:** a class can run in only some teaching weeks ("labs in weeks 3, 5, 7, 9, 11", "1-6, 8-12"). Off-weeks
  don't show on Today or the calendar and don't count towards the 80% total. Imports pick it up from a Weeks column,
  and you can edit it per class. Week 1 is the week the semester starts; breaks pause the count unless their classes are lost.
- **Exam period:** after the last teaching week, the rest of the semester (up to its end date) is exam time: no regular classes, and Today and the calendar say "Exam period".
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
(`Mon | 8:00-10:00 | CSC 3101 | LH 2`), "MONDAY" headings, and simple grids. Times like `8:00-10:00`, `0800-1000`,
`2-4pm` and `8.00am – 10.00am` all work. You always review and edit the rows before anything is saved.

```bash
npm run test:import                        # 14 timetable fixtures (made-up names) must read exactly right
npm run test:import -- path/to/your.pdf    # also show what your own timetable produces
npx tsx scripts/test-import.mts --save test/fixtures/new.pdf   # record a new fixture's answers (then check them!)
```

The pdf.js worker is copied to `public/` by `scripts/copy-pdf-worker.mjs` before every `dev`/`build`, so its version always matches the library.

## License

© 2026 lghost067. **All rights reserved.** Not open source: no copying, reuse, hosting or redistribution without permission. See [LICENSE](../LICENSE).
