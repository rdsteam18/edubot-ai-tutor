# EduBot — System Architecture & Data Flow

## Overview

EduBot is a modular, zero-dependency offline educational web application built in vanilla HTML, CSS, and JavaScript. All assets load locally from `index.html` over `file://` or static Nginx HTTP (`:8080`).

---

## 1. Initialization & Module Loading

1. **Pre-render Guards ([index.html](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/index.html) `<head>`)**:
   - [error-monitor.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/error-monitor.js): Attaches `window` error/promise-rejection capture before application scripts run.
   - [theme-init.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/theme-init.js): Reads `edubot_settings_v1` early to prevent light/dark theme flashing.
   - [session-guard.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/session-guard.js): Multi-tab session coordination guard via `BroadcastChannel` / `localStorage` lock.
2. **Controlled Startup ([app-loader.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/app-loader.js))**:
   - Loads static curriculum (`data.js`, `quiz-data.js`).
   - Sequentially loads core storage & profile services (`db-schema.js` → `db-engine.js` → `profile-service.js` → `profile-progress.js` → `profile-progress-bootstrap.js`).
   - Awaits `EduBotProgressBridge.boot()` before loading feature UI modules cleanly without race conditions.

---

## 2. Storage & Profile Isolation (`IndexedDB` + `localStorage` Bridge)

- **Database Engine ([db-schema.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/db-schema.js), [db-engine.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/db-engine.js))**:
  - Single IndexedDB database `EduBotDB` (`version 1`) with `18` indexed object stores (`profiles`, `preferences`, `progress`, `quizHistory`, `quizSessions`, `documents`, `notes`, `bookmarks`, `flashcards`, `tasks`, `studySessions`, `achievements`, `xpHistory`, `competitions`, `competitionResults`, `certificates`, `metadata`, `annotations`).
- **Profile Isolation ([profile-service.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/profile-service.js), [profile-progress-bootstrap.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/profile-progress-bootstrap.js))**:
  - Core legacy modules (`app.js`, `quiz.js`, `progress.js`, `dashboard.js`) read/write `localStorage` keys (`edubot_progress_v1`, `edubot_dashboard_v1`).
  - `EduBotProgressBridge` intercepts storage writes, persists profile-specific snapshots to `IndexedDB` (`learningSnapshot:<profileId>`), flushes pending note/dashboard autosaves, and hydrates + reloads clean browser state when switching students.
  - Every IndexedDB record in feature modules carries `profileId` and is queried exclusively via the `profileId` index.

---

## 3. Core Learning, Search & Personalization

- **Navigation & Integration ([layout.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/layout.js), [mobile.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/mobile.js), [integration.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/integration.js))**:
  - Single-page `<section id="*-page" class="page">` visibility router synced across desktop sidebar, mobile bottom nav, mobile drawer, and dashboard quick actions, emitting lifecycle events (`edubot:pagechange`, `edubot:lessoncomplete`, `edubot:quizcomplete`).
- **Curriculum, Quiz & Progress ([data.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/data.js), [quiz-data.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/quiz-data.js), [app.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/app.js), [quiz.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/quiz.js), [progress.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/progress.js))**:
  - `9` subjects, `36` topics, `144` Hinglish lesson steps, `180` MCQs with shuffled options and instant explanation feedback.
- **Universal Search & Recommendations ([search-engine.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/search-engine.js), [search.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/search.js), [personalization-engine.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/personalization-engine.js))**:
  - Client-side inverted/fuzzy search index with Hinglish aliases (`Ctrl+K` / `Cmd+K`) indexing curriculum topics, saved PDFs, Photo Solver entries, personal notes, and Study Planner tasks per active profile.

---

## 4. Feature Modules

- **Smart Tutor ([smart-tutor-engine.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/smart-tutor-engine.js), [smart-tutor.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/smart-tutor.js))**: Recursive-descent arithmetic parser + domain math word-problem solvers + curriculum relevance matcher (`study` / `quiz` / `note` shortcuts).
- **Study Library & Flashcards ([study-library.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/study-library.js), [flashcards.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/flashcards.js))**: Formula/revision reader with bookmarks and 180 built-in + custom spaced-repetition flashcard decks.
- **Document Tools ([pdf-studio.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/pdf-studio.js), [photo-solver.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/photo-solver.js))**: Local Blob persistence (`documents` store) with magic-byte validation, native PDF/image preview (`blob:` URLs), and PDF annotations (`type: "pdf-note"`).
- **Compete & Grow ([gamification-engine.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/gamification-engine.js), [quiz-arena.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/quiz-arena.js), [leaderboard.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/leaderboard.js), [achievements.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/achievements.js))**: Date-seeded Daily/Weekly challenges, Quick/Subject/Same-Device battles, idempotent XP ledger across 7 levels, and 16 unlockable badges.
- **Productivity System ([study-planner.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/study-planner.js), [focus-tools.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/focus-tools.js), [my-notes.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/my-notes.js), [certificates.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/certificates.js))**: Calendar/task planner, timestamp-driven Pomodoro/Stopwatch/Break study timers, `type: "personal-note"` notebook (strictly separated from PDF notes), and threshold-gated printable completion records.

---

## 5. Portable Backup & Cloud Run Deployment

- **Backup & Restore ([backup-engine.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/backup-engine.js), [data-manager.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/data-manager.js))**: Exports and validates single-student or all-student `.json` archives (including base64 binary blobs) with non-destructive additive ID remapping on import and full multi-store deletion cleanup.
- **Static Cloud Run Container ([Dockerfile](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/Dockerfile), [nginx.conf](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/nginx.conf))**: Serves pure static HTML/CSS/JS via non-root `nginxinc/nginx-unprivileged:1.27-alpine` on port `8080` with strict CSP and security headers.
