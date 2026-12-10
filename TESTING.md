# EduBot — Testing Guide & Results

## Prerequisites

- **Application runtime**: None required (`index.html` opens directly in any modern browser over `file://`).
- **Automated unit & integration tests**: Node.js `>= 20` (uses built-in `node:test`, `node:assert/strict`, and `node:vm` — zero `npm install` packages).
- **Browser E2E tests (`test:e2e`)**: Local Google Chrome or Chromium binary (set `CHROME_PATH` if installed in a custom location).

---

## How to Run Tests

```bash
# 1. Verify JavaScript syntax across all 44 root JS files
npm run test:syntax

# 2. Run permanent unit & integration suites (19 automated tests across 5 files)
npm test

# 3. Run offline file:// browser E2E suite (requires local Chrome/Chromium)
npm run test:e2e
```

CI runs `npm run test:syntax`, `npm test`, and `npm run test:e2e` (offline headless Chrome over `file://`) automatically on every push/pull request to `main` via `.github/workflows/ci.yml`.

---

## What Is Tested (Actual Production Code)

1. **`tests/curriculum.test.js`** (`3` tests):
   - 9 subjects mapped in `subjectMeta` and `courseData`, `Beginner` & `Intermediate` levels, 36 unique topic IDs.
   - Exactly 4 steps per topic (`144` steps total) with non-empty titles, explanations, and practical examples.
   - 5 MCQs per topic (`180` MCQs total), 4 choices each, valid answer indices (`0–3`), non-empty explanations, zero orphan quizzes.
2. **`tests/quiz-tutor.test.js`** (`3` tests):
   - Production `quiz.js` scoring (`5/5` perfect, `0/5` zero), duplicate answer prevention on the same question, completion locking, and `quizHistory` persistence.
   - Production `smart-tutor-engine.js` deterministic math solvers: arithmetic/BODMAS, percentages, compound interest, simple interest, profit & loss, ratio division/simplification, linear equations.
   - Rejection of division by zero, empty/oversized (`> 300` char) queries, and malicious JS/script expressions.
3. **`tests/gamification-security.test.js`** (`4` tests):
   - `gamification-engine.js`: 7-level boundaries (`0`–`4000+` XP), idempotent `xpHistory` event keys (zero duplicate XP on repeated lesson/competition reconciliation), achievement badge unlocking (`first_step`).
   - `integration.js` security helpers: XSS escaping (`<script>`, `<img>`, quotes), prototype-pollution key rejection (`__proto__`, `constructor`, `prototype`), and download filename sanitization.
   - `backup-engine.js`: rejection of malformed payloads, ownership tampering, and JSON files carrying prototype-pollution keys.
   - `pdf-studio.js` & `photo-solver.js`: rejection of empty files, oversized files (`> 10 MB` PDF / `> 5 MB` image), wrong extensions, SVG/HTML uploads, and spoofed magic bytes.
4. **`tests/productivity-integration.test.js`** (`4` tests):
   - `study-planner.js`: leap-year calendar day calculation (`2024/2000 = 29`, `2023/1900 = 28`) and dynamic overdue detection (completed tasks never marked overdue).
   - `focus-tools.js`: daily focused study minute totals excluding break sessions (`isBreak: true`).
   - `certificates.js`: strict 100% completion + `>= 80%` best-quiz-average threshold (`75%` blocked, `85%` issued) and duplicate certificate prevention.
   - `my-notes.js` & `backup-engine.js`: strict `type: "personal-note"` vs `type: "pdf-note"` separation inside the shared `notes` store, cross-profile isolation, additive import cleanup on `deleteProfile()`.
5. **`tests/personalization-search.test.js`** (`5` tests):
   - `personalization-engine.js`: flagging quiz scores `< 80%` as weak topics ranked first for revision, clearing weak topics after a `100%` retake, and rejecting malformed quiz history records.
   - `search-engine.js`: curriculum search accuracy, empty/oversized query handling, regex metacharacter safety (`.*`, `(((`, `[a-`, `\`, `<script>`), and result limit clamping (`<= 100`).
   - `integration.js`: nested `__proto__` / `constructor` rejection in `safeJsonParse` and XSS attribute escaping in `escapeHTML`.
6. **`tests/browser-e2e.mjs`** (Headless Chrome over offline `file://`):
   - Zero inline `<script>` CSP verification.
   - Keyboard-only (`Enter` on focused controls) completion of **Home → Learn (4 steps) → Quiz (5 MCQs + live `aria-live` feedback) → Progress → Reload** on a fresh profile.
   - Responsive check across all **17 active pages × 5 viewports** (`360px`, `390px`, `768px`, `1024px`, `1440px`) in Light & Dark themes (`0` overflows).
   - All **56 built-in checks**: `EduBotDiagnostics.run()` (`15/15`), `EduBotDBTest.run()` (`16/16`), `EduBotIntegrity.run()` (`25/25`), `0` console/runtime errors, `0` external network requests.

---

## Executed Test Results

- `npm run test:syntax`: **Passed** (`All 44 root JavaScript files passed syntax validation`).
- `npm test`: **19 passed, 0 failed, 0 skipped**.
- `npm run test:e2e`: **Passed (`BROWSER_E2E_ALL_PASSED`)** (`0` overflows, `56/56` built-in checks passed, `0` console errors, `0` external requests).

---

## Manual Verification Items & Known Limitations

- **Physical camera capture** in Photo Solver (`capture="environment"`) must be verified manually on a device with camera hardware.
- **Native PDF inline rendering & OS Print Dialog** (`@page { size: landscape }` in Printable Certificates / Study Library) should be visually confirmed in target desktop browsers.
- Node unit tests run production scripts inside `node:vm` with in-memory storage/DOM stubs for speed and CI portability; full browser storage/rendering is verified by `npm run test:e2e`.
