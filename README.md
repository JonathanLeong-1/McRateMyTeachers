# McRateMyTeachers

A local, interactive prototype for an independent high-school teacher and course review site. Charcoal surfaces, muted red accents, silver details, and an editorial serif heading style. All initial teachers, courses, and reviews are fictional.

## Run

Requires Node.js 18 or newer. No package installation, account, network connection, or build step is required.

Double-click **Start McRateMyTeachers.command**, or run:

```sh
cd /Users/jonathanleong/Desktop/McRateMyTeachers
npm start
```

Open http://127.0.0.1:4173 and choose **Enter student demo**. Keep the terminal open. Stop with Ctrl+C. If the port is in use, run `PORT=4174 npm start` and use that port in your browser.

## Try it

1. Search Teachers by name, course, or department. Filter by rating, difficulty, and recommendation percentage; sort by those measures or response count.
2. Open a teacher and submit one overall rating plus separate feedback, difficulty, and a Yes/Maybe/No recommendation for each selected course.
3. Visit My reviews to edit or delete. Editing retains the original review ID and submission school year; course-taking years are separate.
4. Open Courses to see aggregate difficulty, then a course to compare teacher-specific difficulty and read that course's feedback.
5. Report a sample review or suggest a catalogue change. Open Moderation to process it, add teachers/courses, edit teacher names, or manage assignments.
6. Archive a teacher or course assignment. History moves to Archive and is excluded from current course aggregates. Teacher 9 starts archived as an example.

## Data and calculations

- One overall teacher rating per demo student per teacher: 1 Awful, 2 OK, 3 Good, 4 Great, 5 Awesome.
- Each selected course has independent difficulty (1–5), would-take-again response, written feedback (optional, 1,500 characters), and school year taken.
- Teacher overall averages give each student one vote, regardless of number of courses reviewed.
- Course difficulty averages weight each student/course response equally across current assignments, rather than averaging teacher averages.
- Would-take-again percentages count Yes divided by all responses, including Maybe and No.
- Submission school years run August–July. Original submission year remains on edits. Grade refers to the grade reported at submission, not a live current grade.
- Current aggregates combine all submitted years for current assignments. Teacher pages can filter individual reviews by submission year; the overall score explicitly remains all years.
- Archived teacher/course records remain stored and can be restored. Editing an active teacher review preserves its archived course feedback.
- Empty averages display a dash. Counts accompany scores; no minimum count threshold is applied in this prototype.

Demo data is stored under `mcratemyteachers-prototype-v1` in this browser's localStorage. The demo session uses sessionStorage. Data is not shared between browsers or computers. Browser data persists across server restarts; clearing site data resets it to the fictional seed dataset. Server files contain no submitted reviews. Avoid using real student or teacher information during this demo.

## Deliberately deferred

There is no real authentication, school-domain validation, server database, access control, or live deployment. The demo session is a UI gate only. Anyone using the prototype can access its simulated moderator screen; this is not a secure school site. Reviewer identities are omitted from moderator views, pending a final policy decision. No names or emails are collected.

Before a real launch, replace demo identity and localStorage with authenticated server-side storage, enforce one review per user/teacher and moderator permissions on the server, connect Google sign-in, and confirm the domain: the planning conversation contains both `fcpsschools.net` and `fcpschools.net`. An allowed district account does not establish enrollment at a particular school; course enrollment remains self-reported by design. Public accessibility is a future decision.

No external fonts, analytics, image services, or remote APIs are loaded. The local server binds only to 127.0.0.1 and serves an explicit allowlist of application files.

## Files

- `index.html` — application shell
- `styles.css` — responsive design
- `app.js` — routes, views, forms, demo session, and browser persistence
- `model.js` — placeholder catalogue, seed reviews, calculations, and review validation
- `server.mjs` — dependency-free local development server
- `tests/model.test.mjs` — meaningful model and archive behavior tests

## Verify

```sh
npm test
npm run check
```

Verified on December 7, 2026: all nine model tests and JavaScript syntax checks pass. Browser checks covered submitting two courses under one teacher, editing without duplicate votes, persistence after reload, teacher search by course, filters/sorting, course comparison, reporting/dismissing, catalogue suggestions/resolution, archiving/restoring an assignment, and keyboard skip navigation. Desktop and 390px phone layouts were inspected; course and moderation pages had no page-wide horizontal overflow. No browser console warnings or errors were observed. The in-app preview may contain one clearly labeled test review; other browsers start with the original seed data.
