# Schoolmate: development handoff

Everything a new session (or person) needs to keep working on Schoolmate without the old chat.
User-facing docs live in [README.md](README.md).

**Live:** on the repo's GitHub Pages site, under `/schoolmate/`. **Invite-only**, and the link is left out of the docs on
purpose (the owner asked): don't add it back to a README.

## Repo layout

```
ghosts/                      ← repo root; GitHub Pages serves this root
├── index.html, app.js…      ← GhostCut (separate video-editor app, don't touch)
├── .nojekyll                ← required, or Pages hides Next's _next/ folder
├── schoolmate/              ← BUILT static site (generated: never edit by hand)
└── schoolmate-src/          ← Schoolmate source (this folder)
```

- **Deploying = pushing the built `schoolmate/` folder to the default branch `claude/hopeful-lamport-4obbou`.**
  The cloud environment allows `lghost067.github.io`, so the live site can be loaded (Playwright) after a deploy.
  Pages deploys from that branch's root, and a run takes about a minute (watch the "pages build and deployment" action).
- Work happens on a session branch, which is then pushed to the default branch to go live. Only do that when the work is
  tested and the user wants it live.

## Stack

Next.js 16 (App Router, `output: "export"`, base path `/ghosts/schoolmate`) · React 19 · Tailwind v4 · lucide-react ·
date-fns · pdfjs-dist 6 · mammoth · Firebase 13 (Auth + Firestore) · geist fonts.
Everything runs in the browser. There is no server: data lives in localStorage, and optionally in Firestore when signed in.

## Commands (run in `schoolmate-src/`)

```bash
npm install
npm run dev               # http://localhost:3000 (local-only: no Firebase in dev)
npm run typecheck         # tsc --noEmit
npm run lint
npm run test:import       # timetable reader: 14 fixtures must read exactly right
npm run test:exams        # exam timetable reader: 10 made-up fixtures (.xls/.xlsx/.pdf/.docx), 6 of them messy
npm run test:bot          # what the bot is told when sharing is on (and that nothing private is), the guide's key rules
npm run test:attendance   # skip maths: a CAT/exam taking its unit's class slot, both counting modes, skips on taken classes
npm run test:study        # study planner engine (draft, Flex, shifting, stats, streak) + the Kevin study mock (every expected value)
npm run test:grades       # grade maths + the 3 mocks in test/fixtures/grades (every expected value must match), targets, progress
npm run test:import -- some.pdf                       # also print what any file produces
npx tsx scripts/test-import.mts --save test/fixtures/x.pdf   # record answers for a new fixture (then CHECK them)
npm run pages             # production build → copies to ../schoolmate (then commit + push to deploy)
```

Deploy checklist: typecheck + lint + `test:import`, `test:exams`, `test:grades` and `test:study` green, then `npm run pages`, commit
(source and `../schoolmate`), push the session branch, then (only after the user says **"put it live"**)
`git push origin HEAD:claude/hopeful-lamport-4obbou`, and wait for the Pages action.

**Browser tests** (`scripts/e2e/*.cjs`, plain Node + Playwright, Chromium is preinstalled in the cloud container). They
need the built site served at the base path; serving the repo folder itself is blocked in the cloud sandbox, so copy it:
```bash
npm run pages
S=/tmp/sm-site && rm -rf $S && mkdir -p $S/ghosts && cp -r ../schoolmate $S/ghosts/schoolmate
(python3 -m http.server 8765 --directory $S >/dev/null 2>&1 &)
node scripts/e2e/kevin.cjs        # prints PASS/FAIL lines; screenshots go to $OUT (default /tmp/schoolmate-e2e)
```
`grades` (basics), `coursework` (tabs, exam out of 70), `targets`, `progress` (graph), `mockgrades` (Brian/Daniel),
`faith` and `kevin` (the 3rd-year mocks typed in unit by unit), `examimport` + `exams` (exam timetable flow,
fake clock), `study` (draft, Flex for a CAT, tick/streak, skip/swap, Gym, drag + resize on a phone, drag to another
day on desktop, Today card; the semester is built around today), `cat-slot` (issue #7: a CAT added through Quick add
takes SCS 113's class slot: Today, the class sheet, the calendar, the totals 26 → 25, and back when deleted), `kevin-study` (the study mock typed in on a phone with
the clock at 21 Jan 2027: settings, 15 blocks, skip/swaps, ticks; then `test-study-mock.mts --data` checks what the
screens saved). Each seeds localStorage itself and skips the daily intro (`schoolmate:intro-day`). When a check fails,
look at the screenshot before blaming the app: most failures so far were the test (uppercase CSS text, flex items
joined without spaces, an element below the fold for `touchscreen.tap`).

**Firebase emulators** (to test accounts/sync locally; needs Java):
```bash
npx firebase-tools emulators:start --project demo-schoolmate --only auth,firestore
NEXT_PUBLIC_FIREBASE_EMULATOR=1 npm run dev
```

## Code map

| File | What it does |
|---|---|
| `lib/types.ts` | Data model: `AppData` (semester, units, timetable slots, exceptions, extras, breaks, absences, events, settings, optional `profile`). |
| `lib/store.ts` | localStorage store (`useData`, `update`, `setData`). `normalize()` fills defaults for old data and **keeps unknown fields** (so data from a newer version survives older clients). `onLocalChange` feeds sync. |
| `lib/schedule.ts` | **The schedule engine.** `occurrencesBetween()` turns the timetable + one-off changes + extras + breaks + "runs in weeks" into real classes with a status (`regular/changed/moved/extra/cancelled/break/offweek/exams/replaced`). `replaced` (issue #7): a sit-in CAT or exam of the **same unit** on at the class's time (`replacingTest`: it starts during the class, or with an end time overlaps it; no time = replaces nothing; take-home CATs and assignments never) takes its slot: not counted, like a cancelled class, shown faded with "CAT instead". Also `teachingWeekOf()` (the only week counter: use it everywhere), `parseWeeks/formatWeeks`, `effectiveEndDate()`. |
| `lib/attendance.ts` | The 80% maths per unit (`unitStats`): total, held, max skips = `floor(total × (1 − threshold))`, levels. |
| `lib/actions.ts` | All mutations (skips, exceptions, extras, breaks, units, slots, events, profile). |
| `lib/loader.ts`, `components/LoadingScreen.tsx` | The loading screen (a boy with a backpack running along the bar into a school; original SVG, CSS in `globals.css` under `sm-`). Shows only for real waits: `boot` (in the prerendered HTML, fades in after 0.4s, so fast opens never see it), sign-in (first sync after a sign-in, via a sessionStorage flag in `account.ts`), timetable import (`showLoader`/`hideLoader`), plus a ~1.5s `daily` run on the first open of each day (`schoolmate:intro-day`, tap to skip). Visible at least ~1s. Reduce motion: he stands still. |
| `lib/sheet.ts`, `lib/xls.ts`, `lib/xlsx.ts` | Excel → grid of `{text, bold}` cells. `xls.ts` is our own reader for old .xls (compound file + BIFF8: shared strings with CONTINUE, fonts/XF for bold, number/date formats, formulas, merges); checked cell-by-cell against Python's xlrd on a real 6,850-cell exam timetable (0 differences). `xlsx.ts` uses JSZip + regex XML. No DOM, so it runs in Node tests. |
| `lib/exams.ts`, `lib/examFile.ts` | Exam timetable reader. Three layouts, each grid tried with all three (the one finding most exams wins): day blocks (day heading → sessions side by side → COURSE/SUBJECT/ROOM header → one row per course), days down the side with sessions across (several exams per cell, "BBIT 1.1:" labels, rooms in brackets or after a dash), rooms down the side ("MONDAY 11/01/2027" heading → ROOM | 8:30 AM→10:30AM | … → one row per room; cells like "EDCI 203-A-AB5 (80)" = unit, section, class code, head count; `classSuffix` reads the suffix, a repeated header after a page break keeps the day; the same exam in several rooms merges into one, rooms grouped by section "A: LH 001 · B: LH 002"), and lists (Date/Time/Unit/Venue; merged dates carry down, "Session 2" looked up in a legend). File-wide notes ("units in bold print are 11–1", session legends) are found anywhere, PDF loose text included. `splitSubjects`: adjacent codes = one cross-listed exam, codes each with a name = separate exams. `matchUnit` (code first; then name, strictly: numbers must agree ("Calculus I" ≠ "II", "1" = "I"), every word of the shorter name must be in the longer (words starting alike count: "Maths found" ~ "Math foundation"), at least half the longer name must match, and a tie between two units picks neither), `guessCourse` (the course covering most of your units). PDF/Word tables come in via `tablesToGrids`. |
| `components/ExamImport.tsx` | Import → "Which course are you?" (or "What's your class code?" when every course is a code like EB1B; guessed) → review (your units ticked, unit picker per row; exams listed for no class are shown when they're your units; code-only rows borrow your unit's name) → `importExams` (updates an existing exam for that unit instead of duplicating) → suggests teaching weeks = first exam's week − 1. Opened from Setup → Deadlines and the Today prompt (2 weeks before the exam period until you have exams; "Not now" per semester). |
| `lib/progress.ts` | Progress rings: `semesterProgress()` (calendar days from start to `effectiveEndDate`) and `courseProgress()` (start month → end of the last month), `pct()` never shows 100% while still going. Drawn by `components/ProgressRing.tsx`. |
| `lib/grades.ts`, `components/grades.tsx`, `app/grades/` | Grades (issue #6, step 1). One engine, any grading system: a `GradingSystem` is the basis (`mark` = mean mark, `points` = GPA out of `scaleMax`), grade bands (from mark, points), classes on the average, pass mark, the usual coursework split for a new unit (`catOutOf` = CATs worth, `assignmentWeight`/`practicalWeight`, null = N/A; the exam gets the rest) and `capSupp`. `PRESETS`: `mean` (A 70/B 60/C 50/D 40/E, First/Upper/Lower/Pass at 70/60/50/40) and `gpa4` (example cut-offs, no classes: unis differ, people add theirs); any edit makes it `custom` (`matchPreset`). `AppData.grades = { system, terms }`: each `GradeTerm` holds `Result`s with the code and name copied in, so they outlive the semester. This semester's term is linked by `semesterStart` (or by holding results for current units, if the start date was edited) and made on the first mark; old ones show as past semesters. `retake` ("replace": a graded result ticked supp/retake drops earlier attempts of the same code from the overall, not from that semester's own GPA; "both": all attempts count) and `termFlags` (per-semester labels: Dean's List from 3.5, probation below 2.0). A `Result` has a typed `mark`, or `coursework` (`cats`/`assignments`/`practicals`, each null = N/A or `{weight, marks: [{score, outOf}]}`: the average of its marks as fractions × weight; a 0 counts; `score: null` = not out yet (an empty box): 0 for now (`partScore`), full marks at most (`partMax`), and the final mark waits for it) plus `exam`: worth `examOutOf` (100 − the weights), marked out of `examOf` (null = its worth; a paper out of 70 worth 50 is scaled: `examPoints`). Targets give the exam need in the paper's own marks. Old results with a single `cat` number are read as one CAT. `finalMark` (mark, else coursework + exam once every part that counts has a mark), `gradeOf`, `failedResults` (below the pass mark, not replaced), `average` (credit-weighted; no credits = the typical unit's), `classOf`, `nextClass`. Grades survive "Erase everything" and the sample reset, like the profile. Tests: `npm run test:grades` (maths, then `test/fixtures/grades/mock-grades.json`: four made-up students with the expected totals, means, classes, GPAs, Dean's List/probation and both retake policies). |
| `lib/targets.ts`, `components/targets.tsx` | Targets (issue #6, step 2). `grades.target = { value, scope: "semester" | "overall" }` (a class is its cut-off). `planTarget`: graded results in scope plus the units left (this semester's units without a final mark; overall also any other result still waiting). Each unit left can end between `floor` (coursework + exam already in; 0 for the rest) and `max` (+ every missing part and the exam at full marks; supps capped). The need is shared evenly: the lowest common level (a mark, or grade points through the bands) found by bisection, each unit clamped to its floor/max (`atMax`, `covered`), so units that can't make it are carried by the others. With `grades.degreeCredits` (Target modal, overall) a "Later semesters" pool (`LATER`) of the credits not in the app yet shares the need. Exam needs with coursework not out yet count it as 0 (`assumesZero`, shown with *). `examNeedsByGrade`: the exam each grade needs, in the result editor. States: `plan`, `secured` (0s still make it), `out-of-reach` (best possible shown, next class offered), `made`/`missed` (nothing left). Needs show on the Target card and on each unit row (`needText`: "exam 48/70", "70 total", GPA "B · 60+"). Tests: `scripts/test-targets.mts` (in `npm run test:grades`). |
| `lib/gradeProgress.ts`, `components/ProgressChart.tsx` | Progress graph (issue #6, item 7). `progressSeries`: one point per semester with marks, oldest first (`orderedTerms`: typed-in past semesters, then the app's semesters by start date), with that semester's mean/GPA, the overall up to it (retakes only replace once they've happened), `partial` for this semester while units are left, and its `goal` (`GradeTerm.goal`: set by a semester target, or per past semester in Edit semester) with `hit`. Hand-drawn SVG at the container's real width (ResizeObserver): 2 series (`--series-1` accent, `--series-2` orange; the pair passes the dataviz validator in both themes, light orange < 3:1 so the legend shows values and there's a table view), class cut-offs as dashed reference lines with name + number (moved to the left end when a point is in the way), solid target ticks, crosshair + tooltip on tap/hover/arrow keys, Graph/Table toggle, "Targets hit: n of m". `progressInsights`: best/lowest unit, grade counts, trend (up/down every semester, else the last change); tooltip shows the change on the semester before and that semester's class. Needs 2 semesters with marks. Tests: `scripts/test-progress.mts` (in `npm run test:grades`). |
| `lib/study.ts`, `components/study.tsx`, `app/study/` | **Study planner** (issue #6, item 5). `AppData.study = { prefs, blocks, activities, changes, done }`. A `StudyBlock` is a weekly block (day, start, end) of kind `unit` (one unit), `flex` (the app picks the unit each week) or `activity` (your own stuff: Gym, Work…, not counted as study). `draftPlan`: keeps activity blocks, places `round(hours × 60 / blockMins)` blocks in the free time of the regular timetable (classes ± `gapMins`, activities ± 15, 15 min between study blocks) inside each day's window, greedily: spread over the week first (−100 per block already that day, at most `maxPerDay`), then lighter class days, then the time preference (`any` = close to your classes, else morning 9 / afternoon 14 / evening 19), tidy :00/:30; then ~¼ become Flex (only with 2+ units, leaving each unit a fixed block) and the rest go round-robin (fewest first, not twice a day, a unit right after its class). `studyBetween` (cached per data object and week, like the week numbers): within the semester, breaks pause it (`pauseOnBreaks`), per-date `changes` skip a session or swap its unit; a block hit by a **moved/extra** class is `shifted` to the nearest free time that day (same length), one on a **regular** class is a `clash` (a plan problem, shown red); Flex is resolved week by week (`resolveFlex`): CATs/exams not done within `BOOST_DAYS` = 14 (take-home ones only once handed out) pull with `(exam 1.5 / CAT 1) × (15 − days)`, divided by 1 + Flex already given to that unit this week; none → `catchup` (least study that week, then least done ever). Ticks are `done` entries (`blockId@date`, with unit and minutes copied in so stats survive edits); the minutes can be changed after ticking (`setDoneMinutes`, `StudyOcc.doneMins`, the sheet's "How long you studied"). **Logged sessions** ("Log a session", on the Study page and the Today card) are `done` entries keyed `log:<id>` with a unit (or none), date and minutes, no block (`isLog`, `logsBetween`): they count as done in `weekSummary` and the streak, not as planned, and show as chips under their day (tap to edit/delete). `weekSummary` (Mon–Sun planned vs done, per unit), `studyStreak` (days in a row with a tick; days with nothing planned don't break it, today doesn't until it's over). UI: Study page (stats card, This week / Edit plan, phone = one day at a time); drag/resize use window pointer listeners (a block moved to another day remounts in that column) and `touch-none` on blocks so the page still scrolls elsewhere; `StudyToday` card on Today. Deleting a unit turns its blocks into Flex. Erase everything / sample reset keep prefs, activities and their blocks (`keepOnReset`); the sample has a drafted plan with Gym and some ticks. Older cloud data without `study` keeps this device's plan (`fromCloud`). A block drawn on a class it clashes with takes the right half and the class the left, so both stay readable. Tests: `scripts/test-study.mts`, `scripts/test-study-mock.mts` (`test/fixtures/study/mock-kevin.json`, in the mock's own format: `mockToData` converts it; `--seed` / `--data` for the browser run), `scripts/e2e/study.cjs`, `scripts/e2e/kevin-study.cjs`. |
| `lib/bot.ts`, `lib/botGuide.ts`, `lib/botContext.ts`, `components/bot.tsx` | **Ask Schoolmate** (issue #8): Gemini (`BOT_MODEL` = `gemini-3.5-flash-lite`: ~5–6s answers live, after App Check was fixed; `?botdebug=1` shows step timings, `&botmodel=<id>` tries another model) through **Firebase AI Logic** with the Gemini Developer API (Spark plan, no billing): the Gemini key stays in Firebase. **App Check** with **reCAPTCHA Enterprise** (`ReCaptchaEnterpriseProvider`; a score-based Web key for lghost067.github.io, its key ID in `.env.production` as `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`, public; classic reCAPTCHA v3 is deprecated) and `useLimitedUseAppCheckTokens` (replay protection can be turned on later). `firebase/ai` + `firebase/app-check` load on the first message (`firebaseApp()` from `account.ts`). `BOT_INSTRUCTIONS` = who it is + a guide to every feature (keep it in step with the app!). `botContext` (only when "Let Schoolmate see my timetable, skips and deadlines" is on, per device, off by default): semester week, skips per unit, today's classes, overdue + next 14 days + later exams, study week, grades; never lecturer names, venues, links, notes or the profile; sent with that question only. Sign-in required (the user's choice), `DAILY_LIMIT` 30 per account per day (on the device), chat history per account on the device (last 40, 20 sent as memory). `RichText`: bold/italic/code/lists without HTML. Tests use `window.__SCHOOLMATE_FAKE_BOT__` (also skips sign-in): `scripts/e2e/bot.cjs`. The real Gemini path can only be tried on the live site (reCAPTCHA is tied to lghost067.github.io). |
| `lib/access.ts`, `components/gate.tsx`, `components/signin.tsx`, `firebase/firestore.rules` | **Invite-only** (the owner's choice, after it was finished). `access/{uid}` = a request `{ email, name, note, status: pending/approved/denied, requestedAt, decidedAt }`; `admins/{uid}` = the owner, **made by hand in the Firebase console** (so no email or uid of theirs is in this public repo). The **rules are the real lock**: only approved accounts (or admins) can read/write `users/{uid}`; you can only create your own request, as pending, with those fields (note ≤ 280); only an admin can list requests or change `status`/`decidedAt`; you can delete your own request (to ask again). `initAccess` follows the signed-in account (admins doc once, then a live listener on the request), remembers the answer on the device (`schoolmate:access`, so approved people open offline) and holds cloud sync until approved (`allowSync` in `account.ts`). `AppShell` shows `GateScreen` instead of the app for signed-out / not asked / waiting / turned down (sign in, "Who are you?" note, cancel, ask again; it opens by itself on approval). The owner gets "Who can use Schoolmate" in Settings (`OwnerAccessCard`: Waiting / Approved / Not approved, Approve / Deny / Revoke / Delete). The gate is **off** when Firebase isn't set up, with the emulators, and under browser automation (`navigator.webdriver`, so every older e2e script runs as before); `window.__SCHOOLMATE_FAKE_ACCESS__` drives it in `scripts/e2e/gate.cjs`. The screens are a client-side gate (the code is public), the rules protect the cloud and the bot sits behind sign-in + approval. Tests: `npm run test:rules` (35 checks on the emulator; needs Java and `npm install --no-save --legacy-peer-deps @firebase/rules-unit-testing`; the CLI is pinned to firebase-tools@14, newer needs Java 25), `scripts/e2e/gate.cjs` (also the real gate with `navigator.webdriver` faked: a stranger must see the gate within 3s; a remembered approval only counts for the same account). An approval remembered on the device opens the app at once; if sign-in never starts up, the gate shows after 8s instead of loading forever. **Changing `firestore.rules` means publishing it by hand** in the console. |
| `lib/profile.ts` | Profile helpers: `normalizeProfile`, course length conversion between semesters/trimesters/years (`MONTHS_PER`: 6/4/12), `courseEnd()`, initials and first name. |
| `lib/account.ts` | Firebase auth + Firestore sync (`users/{uid}` doc, `{json, updatedAt, deviceId, schema}`). |
| `lib/firebase-config.ts` | Reads `.env.production` (committed; web config is public by design). |
| `lib/table.ts` | **Table rebuilder:** PDF border lines (stroked or thin filled rects) → real cells incl. merged ones, with lines in order and bold kept. Word tables via rowspan/colspan. |
| `lib/extract.ts` | PDF (pdf.js) / DOCX (mammoth) → `{ tables, grid, text }`. `extractPdfDocument`/`extractDocxHtml` also run in Node for tests. |
| `lib/parser.ts` | Timetable reader. `parseTables()` (rebuilt tables: time-major, day-major, list exports) with `readCell()` reading each box by line role; `parseGrid()`/`parseText()` = older line-based fallback for borderless/pasted text. |
| `lib/sample.ts` | Sample semester (relative to today) + empty data. |
| `components/` | `AppShell` (nav, account chip), `WeekView`/`MonthView`/`AgendaView`, `classes.tsx` (class sheet: skip, move/cancel/venue-online, meeting link, extra class form), `events.tsx`, `EventEditor`, `account.tsx`, `setup/*` (semester, breaks, units, timetable editor, **TimetableImport** review screen with group picker). |
| `app/` | Routes: `/` Today, `/attendance`, `/calendar`, `/study`, `/grades`, `/setup`, `/settings`, `/account`, `/profile`. |
| `firebase/firestore.rules` | Each user reads/writes only their own doc. **Publish manually** in the Firebase console when changed. |
| `scripts/test-import.mts`, `test/fixtures/` | Import tests. Fixtures use made-up names; answers are in `expected.json`, `*.expected.json` and inline cases. |

## Rules and decisions already agreed with the user

**Attendance maths**
- Total classes = classes/week × teaching weeks (or exact calendar dates, chosen in Settings) − cancelled classes −
  classes lost to breaks that don't extend the semester − weeks a class doesn't run in + extra classes.
- Max skips = `floor(total × 20%)` for the 80% rule (the threshold is configurable).
- **A CAT or exam in the class's slot** (issue #7, the user's choices): a sit-in CAT or exam of the same unit that
  overlaps a class takes its place. The class is out of the total (like cancelled; weeks mode counts it as lost, an
  extra class taken over isn't added), "held" skips it, a skip logged on it stops counting (comes back if the CAT is
  deleted), and it shows faded with "CAT instead" / "Exam instead" and no Skip button. Other units' classes at that
  time stay. A cancelled class stays cancelled. The study planner still treats that time as taken.
- **Things that don't count:** chapel, tea/lunch, free periods, CATs/make-up slots, exams and revision notes are never classes.
  Sports/clubs are imported **unticked** (the user can tick them if a uni actually grades them).
- **Breaks:** each break has an `effect` (3-way choice in the break form):
  - `"moved"` (**default for new breaks**): "My uni already moved the end date". The entered end date already makes
    room for it: no classes lost, the teaching-week count pauses.
  - `"extend"`: "Push the end date back for me". `effectiveEndDate()` adds its length; no classes lost, the count pauses.
  - `"lost"`: "These classes are lost". Weeks mode subtracts its classes from each unit's total; the count keeps going.
  - `teachingWeeks` = the uni's number of teaching weeks (leave out exams and holidays). The "dates span" suggestion
    subtracts `"moved"` breaks. (The old checkbox treated every unticked break as lost, which double-counted breaks the
    uni had already made room for: 14 weeks minus the strike again.)
  - Old data had only `extendSemester`: unticked → `"lost"`, ticked → `"extend"` (`normalizeBreak` in `store.ts`).
    `extendSemester` is kept in step for older app versions; if one changes it, the flag wins.
- **Weeks:** `Slot.weeks` (blank = every week). Off-weeks are hidden and not counted.
- **Week numbers** (`teachingWeekOf`) count whole Mon–Sun weeks: week 1 is the week the semester starts in, the
  number only changes on Mondays, a week with any teaching day counts, and weeks entirely inside a pausing break
  (`moved`/`extend`) are skipped. (It used to count days, so a 45-day strike made the number change mid-week.)
- **Exam period:** semesters officially end after the final exams. After the last teaching week, up to the end date,
  regular classes get status `"exams"` (hidden, not counted; `inExamPeriod()`). Today and the calendar say
  "Exam period", never "week 12 of 11". Extra/moved classes there still count. Setup says "then N weeks of exams"
  and only offers a fix when the teaching weeks don't fit inside the dates.

**Timetable import**
- The user reviews everything before saving.
- Classes with only a start time default to **3 hours** (there's a picker in review).
- **Unit codes** only count when they look like one (`SCS113:`, a known unit, or a Unit/Code column). Never from a venue/lecturer
  column, a bold venue line, a lone code under a class, or a room in brackets `(SW101)`. Headings never match units by name.
- **Groups** ("GRP A:", "Lab - Group B", "Ladies/Gents") become separate tagged classes. Review asks "Which group are you in?"
  (Not sure / each group / Other group) and unticks the classes that aren't yours.
- **Setup order:** Semester & breaks → **Timetable** → Units → Deadlines (units are created from the timetable).
- **Supported:** digital PDFs and Word files. **Out of scope:** images/OCR (rejected on purpose), and event schedules like welcome weeks.
  Borderless *grids* with merged boxes are only partly supported. Borderless *lists* work.

**Classes and deadlines**
- One-off changes per date: move / cancel / venue-online / back to normal. Extra classes count even during breaks.
- Online classes: **no Join link unless one was pasted** (paste the lecturer's whole message and the link is pulled out). Links are per class date.
- CATs are sit-in or take-home (take-home has a due-date countdown and overdue state).

**Accounts / sync**
- Signed in: Google or email. Firebase project `schoolmate-6aee4`. Authorized domain `lghost067.github.io` is already added.
- Sync rules: local edits mark the device "dirty". On sign-in, if both this device and the cloud changed, the user is asked
  which to keep. Otherwise the newer copy wins. An older app version writing old-format data can't wipe
  breaks/exceptions/extras (see `fromCloud`).
- Sign out offers "remove my data from this device" for shared computers. Delete account removes the cloud doc too.

**Profiles** (issue #6 has the full plan for 1–7; build them one at a time)
- `profile: Profile | null`. null = no profile. Every field is optional and **no account is needed** (it syncs like everything else when signed in).
- Course length is counted in the uni's own terms: semesters, trimesters or years (years can be x.5). Switching converts the length.
- "Erase everything" and "Load sample data" keep the profile (like settings). "Sign out and remove my data from this device" removes it. Remove it from its own page.
- Rings (#2, #3): the semester ring on Today is for everyone with a semester. The course ring is on Profile and needs
  the course start and length.
- Found from the phone top bar (initials circle), the desktop sidebar and Settings. Today greets you by first name.

**Exams**
- `SchoolEvent.endTime` (optional) for sit-in exams/CATs; rows show "8:30am–10:30am".
- Exam timetables are whole-school blocks: always ask the course (guess it), tick only units you have, review before saving.
- Photos/scans are refused (no OCR), with "add by hand" offered instead.

**Grades** (issue #6 item 6, plus targets; all no-account, synced if signed in)
- `AppData.grades = { system, target, degreeCredits, terms }`. Like the profile, grades survive "Erase everything" and
  the sample reset; a new semester moves this semester's results to "Past semesters" (results copy the unit's code/name).
- **Grading system:** presets `mean` (the user's uni: A 70 / B 60 / C 50 / D 40 / E, First/Upper/Lower/Pass at
  70/60/50/40) and `gpa4` (example cut-offs, no classes: private unis differ, people add theirs). Anything else is
  "custom": GPA out of 5, Distinction/Credit/Pass, KNEC-style bands all fit. TVET "competent / not yet" doesn't (nothing
  to average). Plus: the usual coursework split (CATs 30, or CATs 20 + assignments 10…), pass mark, supp cap, retake
  policy (`replace` the failed attempt, or `both` count), per-semester labels (Dean's List from 3.5, probation below 2.0).
- **A unit's mark:** "Final mark" (= the unit's **total** out of 100; the user once read it as the final *exam*, a rename to
  "Total mark" was offered and declined), "Coursework + exam", or (GPA systems) "Just the grade".
  - Coursework has 3 tabs: **CATs, Assignments, Practicals**. Each counts (worth N of the 100) or is **N/A** (not counted).
    Several marks in a tab are **averaged**, each with its own "out of". **A 0 counts** (did it, got nothing).
    **An empty box = not out yet**: 0 for now, full marks at most, and the final mark waits for it.
  - The exam is worth what's left (100 − coursework), and its paper can be **marked out of something else** (worth 50,
    marked out of 70 → scaled).
  - **Supp** ("Supp / retake" tick) is capped at the pass mark (40). A **special** (missed exam for a valid reason) is
    just a normal exam: not capped, don't tick supp.
  - Credits are optional. No credits anywhere = every unit counts the same; a unit without credits among others with
    them counts as the typical (median) unit. The overall is the mean of **all units**, never the mean of semester means.
- **Targets:** a class or a number, for this semester or overall. Shared **evenly** over the units without a final mark
  (the lowest common level, each unit held between what its coursework guarantees and the most it can reach; units
  that can't make it are carried by the others). Shown as the exam mark needed on the paper ("exam 48/70"), "*" when
  it counts coursework not out yet as 0. With the degree's total credits/units set (overall targets), "Later
  semesters" share the need. Also "Locked in", "Out of reach" (+ next class down), made/missed. The result editor
  shows the exam needed for every grade (A 47 · B 37…).
- **Progress graph** (item 7): each semester's mean/GPA + the overall, class lines, each semester's target (a semester
  target is saved on the term as `goal`; past semesters set theirs in Edit semester), "Targets hit: n of m", trend,
  best/lowest unit, grade counts, Graph/Table. Shows from 2 semesters with marks.
- Mock JSON files the user sends are **test data to type in** (engine test + browser run), never an import feature.

**Study planner** (issue #6 item 5; the user picked these)
- The app **drafts, you edit**: "Make me a draft" from preferences, then drag/resize/add/delete freely. "I'll build it
  myself" starts from one block. A draft is **previewed first** (the user asked: "you should decide if you wanna keep
  it"): hours per unit + Flex, the week read-only (`StudyGrid readOnly`), Draft / Current plan toggle when redoing;
  Keep it (`keepDraft`: replaces unit + Flex blocks, ticks stay), Change settings (opens with the draft's settings,
  "New draft"), Discard (nothing saved, not even the settings).
- Extra study time goes to **CATs/exams coming up** (Flex blocks), not to heavier units or weaker marks.
- **"My own stuff"** (custom activities with an emoji) can go on the plan; the draft plans around them; not study.
- **Tracking:** tick done + stats (hours this week, per unit) + 🔥 streak. Not tracked: activities.
- The study mock (Kevin, Y3S2) matched everything. Its ticks with no block and a 45-min tick on a 60-min block led to
  "Log a session" and editable tick minutes (asked for by the user); now the whole mock is typed in through the screens. The user generates mocks with a "rules" prompt (in the chat history):
  the exact shifting, Flex pull, stats and streak rules above.
- Not built (ideas): assignment-linked blocks, per-date topic notes (a block has one note for every week), study
  blocks in the Calendar week view, per-unit weighting, reminders.

**Privacy**
- **Never commit real timetables** (they contain real names). Test them locally only. Fixtures must use made-up names.
- The repo is public.

## Testing approach

- The `test:import` fixtures cover: a messy merged grid (PDF ×2, DOCX), days down the side, a list, a borderless list, the
  Strathmore-style 3-row stacked layout, and 5 mocks (chapel/tea/lunch rows, bare-hour labels "8–9", a list export with
  Start/End/Weeks, two groups sharing slots, Ladies/Gents).
- Browser end-to-end checks were done with ad-hoc Playwright scripts (Chromium is preinstalled in the cloud container) and
  **aren't committed yet**. A good next step is to turn the key flows into a committed Playwright suite: import, skips,
  one-off changes, breaks, weeks, the group picker, sync with the emulators.
- When adding a timetable layout: reproduce it as a made-up-names fixture, `--save` its answers, **check them against the
  file by hand**, and keep all other fixtures green.

## Status and ideas

- GitHub issues: #1 (breaks), #5 (timetable import) and #6 (features) are done and closed; the user closes issues
  themselves after testing. #7 (inaccuracies): item 1, a CAT/exam taking its unit's class slot, is built (more items may
  get added there). #8 ("ghost bot") hasn't been looked at.
  **Don't auto-close issues** (reference them in commits without "closes").
- Everything above is deployed and tested by the user on their phone and PC (Emmanuel Hills, Nyiro Valley, Kilimani,
  Mount Elgon and Riverside mocks all passed, as did their own uni's timetable and Strathmore's).
- Issue #6 (new features, one at a time): 1 profiles ✅, 2 semester ring ✅, 3 course ring ✅, 4 loading screen ✅,
  6 GPA calculator + targets ✅, 7 progress graph ✅, 5 study planner ✅ (with Log a session and editable tick minutes) (all live).
  Issue #6 is complete; the user closes it after testing. Decisions are written in the issue (its GPA "still to decide" list was settled
  as described under Grades above, but the issue text itself wasn't updated).
- The exam timetable importer is live too: own .xls/.xlsx reader, PDF/Word, day blocks / days down / rooms down the
  side (Chuka-style class codes like EB1B) / lists, course or class-code picker, "time from bold print" notes.
  The user's own uni timetable is "Bsc (Comp) Y1 S1". Friends from other unis (Strathmore etc.) may send more.
- The user is in **Y1 S1 with no marks yet**, so grades are tested with their mock JSON files
  (`test/fixtures/grades/`: `mock-grades.json` Brian/Daniel, `mock-3rd-year.json` Faith, `mock-realistic.json` Kevin).
  Every expected value in them is checked by `npm run test:grades`; known rounding quirks in the files (changes
  computed from rounded means, 5.16 vs 5.154) are allowed for in the test.
- Grade ideas not built: **unit categories** (Programming / Systems / Maths… averages; both 3rd-year mocks have
  them), classification that only counts certain years or weights later years more.
- Ask Schoolmate (issue #8) setup done by the user: Firebase console → AI Services → AI Logic (Gemini Developer API);
  App Check web app registered with reCAPTCHA Enterprise (classic v3 is deprecated; domain lghost067.github.io); App Check enforced for AI Logic
  (Firebase auto-enforced it on 2 Nov 2026). To do later: lower the per-user rate limit (default 100 requests/min,
  Google Cloud console quotas for the Firebase AI Logic API) and turn on replay protection. Gemini's free-tier terms
  (aistudio.google.com, blocked from the sandbox) weren't read: free-tier prompts may be used by Google to improve its
  products, which is why sharing data is opt-in.
- Ask Schoolmate's App Check story: the first reCAPTCHA key was made on the classic google.com/recaptcha page (site
  key + secret); App Check's token exchange answered **400** and the AI SDK went on without a pass (slow, then
  `appCheck/initial-throttle`). A key made with **Create key** in Google Cloud → Security → reCAPTCHA (one key ID, no
  secret) fixed it. The classic "reCAPTCHA" section left in App Check → Apps is harmless (deprecated, unused). A failed
  question used to break the next ones (`invalid-content`: two user turns in a row): only complete pairs are sent now.
- **Privacy extras:** "Sign out and remove my data from this device" also clears every other `schoolmate:` entry
  (bot chats of every account, bot settings, the remembered approval, flags: `lib/deviceKeys.ts`, `npm run
  test:device`); deleting an account clears its bot chat/count and the remembered approval. Every page has
  `noindex, nofollow` (layout metadata) so search engines leave it out. The owner set GitHub to keep their email
  private; 3 early commits still carry it (hidden once the repo goes private: planned with GitHub Pro via the
  Student Developer Pack). LICENSE: all rights reserved, in the name "Ghost".
- **Invite-only setup (owner, once):** Firebase console → Authentication → Users → copy their User UID → Firestore → start
  collection `admins` → document ID = that UID (field `role: "owner"`) → publish `firebase/firestore.rules`. The
  Schoolmate links were taken out of the READMEs on purpose; GitHub's repo sidebar "Deployments" can be hidden in
  the repo's About settings. Code can still be copied (public repo, no license = all rights reserved by default).
- Other ideas mentioned but not started: reminders before CATs/deadlines, "import as one-off events" for
  orientation/welcome-week schedules, a committed browser test suite, an offline-install service worker.

## Working with the user

- Casual, Gen Z tone. They test on their phone and send screenshots. Ask for screenshots plus "what you expected".
- **Only push live when they say "put it live"** (a push to the default branch without it gets blocked). Before that,
  build, test, commit and push the session branch, and send screenshots of the new thing (they like seeing it first).
- When they send a mock, run it twice: through the engine (a test script comparing every expected value) and typed
  in through the real screens (a Playwright script), then report a table of what matched, what was fixed, and any
  mistake in the mock itself.
- A PDF they share from their phone can arrive as pasted text: work from the text (and a made-up mock of the layout).
- When they say "don't change anything, let me show you", **only investigate**. Propose, then wait for "go".
- Explain findings plainly, with tables of what's right and wrong. Be honest when a mock or file itself is wrong.
