# Guided mobile redesign QA

## Findings

| Severity | Screen | Finding and verification |
| --- | --- | --- |
| P2, fixed | Active workout | The old set-number chip cramped the focused set heading. The new heading gets its own row above the weight and rep controls. The focused crop shows each label aligned to its input. |
| P2, fixed | Active workout and rest | The workout grid stretched rows vertically and the rest controls could wrap. The workout now starts at the top, and the three rest controls fit side by side at the tested phone widths. The Android rest screenshot shows the timer, next action, and overview control together. |
| P2, fixed | Finish workout | A set validation error could remain on a hidden exercise while saving from the overview. The workout now opens the exercise with the failing set. The browser flow entered an invalid rep count, corrected it there, and then saved. |
| P2, fixed | Guided setup | The exercise picker sat below the edit form. It now shows a focused exercise list with search, muscle filtering and a running count. Back closes the picker first, then returns to the previous step with the draft intact. The browser flow checked both Back actions and saved a repeated schedule afterward. |
| P2, fixed | Android system bars | Android’s light system bars interrupted the dark sign-in screen. The status and navigation bars now use light icons against the app’s dark background. The Android images show the corrected theme and the keyboard-open state. |
| P3, open | Guided setup and workout | A count of one can still read “1 exercises” or “1 planned sets.” |

The creation and training screens keep the mockups’ strong headings and lime primary actions. Text wraps at narrow widths with the app’s existing sans serif type stack. The implementation uses the same dark green surface across screens and pairs calendar colors with status symbols and labels. The welcome photo uses a WebP raster with a closer crop on taller phones. The Android Google control uses the existing multicolor logo. Copy and counts reflect the current account and workout. The calendar sits within Progress and keeps a separate entries tab, and the exercise picker keeps day tabs for changing the routine in place.

## Comparison evidence

The approved source images are under `C:/Users/user/.codex/generated_images/01a23158-ddfa-71f0-bb4b-64157ab7078a/`.

| State | Source file and crop size | Rendered image |
| --- | --- | --- |
| Welcome and sign-in | `exec-733c8489-de38-4944-a259-3ac0723a679e.png`, 466 × 1016 px each | `welcome.png`, `sign-in.png`, `android-sign-in.png` |
| Focused set and rest | `exec-8db26faf-68e2-475f-aa55-28e82d5fa671.png`, 411 × 839 px each | `active-set.png`, `rest-timer.png`, `android-rest-timer.png` |
| Repeated schedule review and muscle-filtered picker | `exec-9496760c-4e10-42ee-a43f-3d89c45c1058.png`, 357 × 601 and 357 × 617 px | `repeat-program-review.png`, `program-exercise-picker.png` |
| Calendar with a completed day | `exec-eae40fc6-ffc8-4a90-857b-9406706b3e7c.png`, 368 × 620 px | `calendar-completed.png` |
| Onboarding, week and program choices | `exec-966d4609-b55a-4b0f-b9ed-35806564eeae.png`, 373 × 627 px | `onboarding-review.png` |

Browser captures are `390 × 844` CSS pixels at 1× density and are saved under `backend/.venv/guided-ui-screens/`. Android captures are `720 × 1600` physical pixels at 2× density, including the system bars. The side-by-side comparisons preserve each screenshot’s proportions at a common 296 px column width. The Android keyboard capture shows the app scrolled to make Sign in fully reachable. The browser preview lacks Google configuration, so the native sign-in capture is the visual evidence for that button.

- [Welcome and workout comparison](/C:/Users/user/.codex/visualizations/2026/12/01/01a23158-ddfa-71f0-bb4b-64157ab7078a/prime-guided-redesign/welcome-and-workout.jpg)
- [Program and progress comparison](/C:/Users/user/.codex/visualizations/2026/12/01/01a23158-ddfa-71f0-bb4b-64157ab7078a/prime-guided-redesign/program-and-progress.jpg)
- [Focused workout controls](/C:/Users/user/.codex/visualizations/2026/12/01/01a23158-ddfa-71f0-bb4b-64157ab7078a/prime-guided-redesign/workout-controls.jpg)
- [Android sign-in](/C:/Users/user/.codex/visualizations/2026/12/01/01a23158-ddfa-71f0-bb4b-64157ab7078a/prime-guided-redesign/android-sign-in.png)
- [Android keyboard-open state](/C:/Users/user/.codex/visualizations/2026/12/01/01a23158-ddfa-71f0-bb4b-64157ab7078a/prime-guided-redesign/android-keyboard.png)
- [Android rest timer](/C:/Users/user/.codex/visualizations/2026/12/01/01a23158-ddfa-71f0-bb4b-64157ab7078a/prime-guided-redesign/android-rest-timer.png)

## Verification

- `npm run test:e2e` passed on Chromium through Microsoft Edge against an isolated, seeded Django database. It covered registration, onboarding retry, program setup, repeating and sharing, workout and rest, hidden-set validation, session recovery, history and records, calendar skip and completion, measurements, leaderboard, and returning sign-in. No uncaught page errors were recorded. Intentional API failure cases were checked through visible error and retry states.
- Ten pages fit `320 × 568`, `390 × 844`, `412 × 915` and `667 × 375` without horizontal scrolling or bottom navigation covering the last control.
- On an Android 16 emulator, the sign-in action was reachable with the keyboard open. Hardware Back dismissed the keyboard and returned from the workout overview to the timer. Force-stopping and reopening the app preserved the sign-in session and unsaved reps. The workout reminders page also opened on Android.
- `npm run lint`, `npm test` (21 passed), `npm run test:errors` (3 passed), `npm run build`, `npx cap sync android`, `gradlew.bat assembleDebug` and `apksigner verify` passed. Gradle reported its existing `flatDir` repository warning. The APK uses package `com.prime.workout` and debug signing.
- `python manage.py check`, `python manage.py makemigrations --check --dry-run` and `python manage.py test` passed. Django ran 102 tests with one skipped.

## Open checks

The signed-in Google account picker, reminder delivery, and physical device coverage were outside this run. Android checks used the emulator and isolated backend.

## final result

passed
