# McRateMyTeachers

An independent McLean High School teacher and course review site. The production site uses Google sign-in and shared Firestore data. The local demo uses fictional data.

## Run

The local demo runs with Node.js 18 or newer and needs no dependencies. Use Node.js 22 for the Firebase build and backend.

Double-click **Start McRateMyTeachers.command**, or run:

```sh
cd /Users/jonathanleong/Desktop/McRateMyTeachers
npm start
```

Open http://127.0.0.1:4173 and choose **Enter student demo**. Keep the terminal open. Stop with Ctrl+C. If the port is in use, run `PORT=4174 npm start` and use that port in your browser.

## Firebase Hosting

The school pilot is hosted at [mcratemyteachers.web.app](https://mcratemyteachers.web.app/). To publish an update, run this from the repository root with the Firebase CLI signed in to the project.

```sh
firebase deploy --only hosting --project mcratemyteachers
```

Install frontend dependencies with `npm ci` before deploying from a fresh checkout. The Hosting predeploy hook runs `npm run build` and reads `site-mode.json` to choose the demo or pilot frontend.

## Try it

1. Browse teachers by department and last name, or search by teacher, subject, or course. Use the visible filters to narrow or sort the results.
2. Open a teacher and submit one overall rating. You can also add course feedback, difficulty, and a Yes/Maybe/No recommendation. In the pilot, a course submitted with a review is added to the teacher’s profile.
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

## Production access and moderation

Use a verified Google account ending in `@fcpsschools.net` to enter the pilot. The owner account `jonleong526@gmail.com` has moderator access.

To add a moderator, open [Firestore Data](https://console.firebase.google.com/project/mcratemyteachers/firestore) and add a document to `pilotMembers`. Use the complete lowercase Google email as the document ID. Set `enabled` to Boolean `true` and `role` to string `moderator`. This also grants access to moderators outside the school domain. Set `enabled` to Boolean `false` to remove that moderator access. A school account retains student access through the domain rule.

The initial production roster comes from the McLean Teachers sheet. The directory groups teachers into English, Math, History/Social Sciences, Science, World Language, and Other. It uses the roster’s surnames for sorting and shows specific subjects where supplied. It grows course assignments as students add course details to reviews. Reviews and edits publish immediately. The Course Directory shows the full supplied list by subject, including courses with no teachers listed. Filter by Course Level to find AP, HN, DE, or Regular courses. The review and suggestion forms include the supplied course list, a search field, and an option to enter a custom course. **Report a missing course** sends a separate catalogue report to Moderation. **Share course info** sends one or more suggestions for a teacher to **Moderation**, where a moderator can add each assignment and mark the suggestion resolved. Reported reviews can also be handled there.

In **Moderation → Manage all courses**, moderators can search the live course list, add courses, edit course names, and remove or restore courses and teacher assignments. Removing a course hides it from the active catalogue and preserves review history. Course links remain valid through name edits.

Each signed-in user gets a five-digit Student ID. **Your Account** shows the date joined and the number of saved reviews. Users can choose to display a graduation class and weighted GPA on their reviews. Clearing either field removes it from review displays. Review readers see the Student ID and shared profile details. Only the account owner sees their account details.

To update the backend and Hosting from the repository root:

```sh
npm ci
npm ci --prefix functions
firebase deploy --only firestore:rules,functions:pilotWrite,hosting --project mcratemyteachers
```

Keep `mode` set to `pilot` in `site-mode.json` for the shared site. The existing Firebase project uses its default Firestore database in `us-central1` and Google as the sign-in provider.

## Test the pilot locally

Use Node.js 22, a JDK supported by your Firebase CLI, and installed dependencies from step 3. Start the emulators in one terminal and the pilot frontend in another.

```sh
firebase emulators:start --only auth,firestore,functions --project demo-mcratemyteachers
npm run pilot:local
```

Open `http://127.0.0.1:4173`. The Google sign-in popup uses simulated accounts. Run `node tests/pilot-emulator.mjs` against the running emulators to verify permissions and the review lifecycle with fictional data. The production and demo builds never connect to these emulators.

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
