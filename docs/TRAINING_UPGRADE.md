# PRime training upgrade

## Defects and repairs

| Severity | Symptom | Cause and repair |
| --- | --- | --- |
| High | A returning user could enter the app with an incomplete profile. | A legacy migration set the completion flag without checking the required fields. The profile API now validates saved details whenever it reports completion. Sign-in and session restoration wait for that API before routing. Repeat Google sign-in preserves saved profile data. |
| Medium | Setup offered no choice of training program and gave users limited review. | The four-step form saved directly after training details. Setup is now five steps with optional target weight, program choice and review. A failed profile save leaves setup incomplete and retryable. |
| High | Progress could overlook real improvement or show a misleading trend. | The old strength chart used saved PRs as its data series and weight change used only the two most recent entries. The training calculation reads completed sets. Body progress uses a stable baseline and records the user's actual measurements. |
| High | Older workouts lost their filterable program or exercise identity after an item was deleted. | Historical foreign keys intentionally allow deletion of a plan or custom exercise. Workouts now retain identifiers and the logging mode alongside the stored names and actual sets. |
| Medium | Volume/records could confuse barbell, assisted and bodyweight sessions. | The same numeric weight field carried different meanings. Exercises now record their load type. Weighted volume, bodyweight repetitions and assistance each use their own interpretation. |
| Medium | The dashboard hid the active plan during an active workout and offered the same next action with or without saved plans. | The resume call to action took the place of the plan card. The dashboard keeps both visible, distinguishes creating and choosing a program, and uses the user's goal, records and latest workout. |
| Medium | Small-screen controls could overlap or cut off labels. | Fixed widths, a horizontal tab strip, absolutely positioned builder checkmarks and stacked overlays competed for space. Progress filters stack at narrow widths, long titles and workout-day tabs wrap, checkmarks stay within tappable step controls, set actions stay in the row layout, and shortened viewports let setup actions scroll. Dialogs trap and return focus. |
| High | An empty completion could earn workout XP. | Completion previously awarded points without requiring any recorded working set. The backend now requires a completed positive-rep set for rewards and limits eligible sessions per day. All completed sessions remain in history. |

The existing program builder keeps stable day and exercise IDs. Its exercise picker continues to distinguish loading, API failure, empty library and search results. The starter-library migration provides system exercises on a new database. The seed command is safe to run again.

## Profile and goal progress

The saved completion flag and required fields must both be valid. The API requires a name, height from 80 to 250 cm, body weight from 20 to 500 kg, valid goal, experience, training split and weight unit, and a whole weekly target from 1 to 14. A custom split requires a name. Target weight and program selection are optional. PRime stores kilograms and converts at the display and input boundaries.

Starting weight is captured when setup completes. Existing profiles use the earliest valid measurement or their saved current weight. The latest valid measurement takes precedence over the saved profile weight. Body-weight change is latest minus starting weight. For muscle-gain and fat-loss goals with a target, target progress is the percentage of the change from starting weight to target, bounded to 0–100%. If the baseline and target are equal, the API reports 100% while the latest weight equals that target. The body-weight graph shows logged measurements. Strength goals surface training performance and records. General fitness goals surface the weekly workout count and streak.

## Training calculations

- Only positive-rep sets marked complete in completed workouts count. Extra working sets contribute to actual totals and records. PRime has no warm-up classification in its current workout model.
- Weighted training volume is the sum of recorded kg multiplied by reps for each completed set. Working weight is the highest positive logged load. Estimated one-rep max uses the actual weight for one rep and Epley's formula `weight × (1 + reps / 30)` for 2–12 reps. Missing load leaves the estimate unavailable.
- For bodyweight exercises, show working sets, reps, and explicitly logged added load when present. For assisted exercises, show reps and the least assistance used, including zero assistance. Changed load types are flagged. Weight and volume charts are limited to the latest logging type.
- Compare the latest two matching sessions within the program, workout day, exercise and date filters. Same-load repetition changes match on set number and planned/extra status. Higher load, less assistance, more reps, more sets, volume and estimated strength have separate signals. Recent records use recorded performance. Historical sessions retain the actual weight and rep entries even when plans are edited.
- Double progression uses the applicable current prescription, or the workout's recorded rep prescription and original planned set count if the plan is unavailable. Finish the planned working sets first. Keep the setup and build repetitions toward the top of the rep range. When all planned sets hit the upper bound at the same load, consider the smallest suitable weight increase, small reduction in assistance, or a harder bodyweight variation. Mixed loads are tracked individually. PRime leaves the decision and any changes to the athlete.

## Training XP and leaderboard

| Achievement | XP | Eligibility |
| --- | ---: | --- |
| Complete a workout | 50 | At least one completed positive-rep set. At most three eligible workouts per UTC day. |
| Complete every planned set | 20 | The eligible workout has planned sets and every planned set is complete with positive reps. |
| Personal record | 20 per new record, up to 100 per workout | Generated server-side from completed working sets in an eligible workout. |
| Meet the weekly target | 75 | Once per ISO week when the saved target is reached by eligible workouts in that week. |
| Seven-day streak | 100 | Once per account for a seven-day run of eligible training. |
| Record a body measurement | 5 personal XP | Once per date. Only the private profile XP includes these points. |

Workout completion locks the account and session within a database transaction. The unique reward reference per user keeps retries and concurrent requests from issuing a second reward. Program edits and measurement edits do not re-award workout XP. Existing ledger entries are preserved.

Weekly rankings begin at Monday 00:00 UTC. Monthly rankings begin at 00:00 UTC on day one. All-time rankings use the full training XP ledger. Equal XP shares the same rank, and subsequent ranks skip the occupied positions. The API returns the first 50 athletes plus the requesting athlete's position. The public level uses lifetime training XP, with threshold `50 × (level − 1)² + 200 × (level − 1)`. Private levels may differ because they include measurement XP.

Participation starts off and can be disabled immediately. Rankings show only a display name or chosen public name, rank, XP, level and the requesting user's own-row indicator. Email-like names fall back to a generic label. Profile information and workout details remain private.

## Database and release compatibility

- `accounts.0004_training_upgrade` adds baseline and target weight plus leaderboard preferences, backfills starting weight, and repairs incompatible legacy completion flags.
- `exercises.0003_training_upgrade` adds the load classification and identifies bodyweight equipment. New custom exercises can specify weighted, bodyweight or assisted logging.
- `workouts.0003_training_upgrade` stores program, day and exercise identities and load classification, backfilling still-linked history. For legacy rows whose links were removed before this migration, PRime retains the old names and sets. It cannot recover their original IDs or infer their recording mode.
- `tracking.0003_training_upgrade` adds record types for bodyweight and assisted exercises. No historical workout, user, OAuth mapping, PR or XP ledger data is deleted.

The new screens require the upgraded Django API. Apply and verify these migrations in a staging database before distributing an APK built against Railway. Android keeps application ID `com.prime.workout` and the existing v2 release signing configuration.

## Reproduce the browser verification

Use a disposable local SQLite or PostgreSQL database. Migrate it and run Django on port 8000, then start Vite on port 5190 with its default API proxy. From the frontend, run `npm ci`, `npx playwright install chromium` if needed, and `npm run test:e2e`. Set `PRIME_E2E_CHROMIUM` to use a locally installed Chrome or Chromium executable instead. The script creates its own local account and exercises registration, onboarding, program building, workout logging, progress and rankings at a mobile viewport. It expects a fresh leaderboard and restricts the browser origin to loopback.

## Verification results

| Check | Result |
| --- | --- |
| `python manage.py check` and `python manage.py makemigrations --check --dry-run` | Pass. No issues and no unrecorded model changes. |
| `python manage.py test` on SQLite | 95 passed, 1 PostgreSQL-only concurrency test skipped. |
| `python manage.py test` on isolated PostgreSQL 18.7 | 96 passed, including concurrent start and completion. Clean migrations succeeded. The seed rerun found all 41 system exercises and created zero duplicates. |
| `npm ci`, `npm run lint`, `npm run build` | Pass. |
| `npm test` and `npm run test:errors` | 18 frontend tests passed. The 3 API error tests also passed when run separately. |
| `npm run test:e2e` | 9 mobile Chromium checkpoints passed. |
| Responsive route matrix | 168 page-and-size checks with zero page-level horizontal overflows at 320×640, 360×800, 375×667, 390×844, 412×915, 430×932, 768×1024 and 1280×900. |
| `npx cap sync android` and `gradlew.bat tasks assembleDebug` | Pass with Java 21. Debug package is `com.prime.workout` and targets Android 16 (API 36). |

The browser walkthrough passed sign-in and restart, profile validation and failed-save recovery, setting up with an existing program, custom exercises and exercise-library failure recovery, multiple exercises per day, rest days, program edit and activation, workout logging and resumption, dashboard, history, records, goal charts, and leaderboard visibility and period changes.

`npm audit --omit=dev` reported zero vulnerabilities. The full dependency audit reported one high-severity finding in `tar` through the Capacitor build CLI. Gradle reported its existing flat-directory repository and unchecked Java operation warnings. The production settings check reported the existing HSTS subdomain and preload warnings.
