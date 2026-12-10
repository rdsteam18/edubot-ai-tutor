# EduBot — Offline Learning Assistant

**Padho. Samjho. Aage Badho.**  
An offline-first personal learning web application built in plain HTML, CSS, and JavaScript for **Prompt Wars × 7Blocks 2026**.

---

## Problem Statement

Millions of students in Tier-2/3 cities and rural regions face unreliable internet connectivity, expensive subscriptions, and English-heavy study materials that make self-paced learning difficult. **EduBot** addresses this barrier by delivering a lightweight, zero-cost learning companion that runs directly from `index.html` over `file://` without servers, API keys, or an active internet connection.

---

## Core Hackathon Features (Mandatory)

1. **🏠 Home — Curriculum Discovery & Personalized Dashboard**
   - Subject selection across **9 subjects**, difficulty filtering (**Beginner** and **Intermediate**), and **36 structured learning topics**.
   - Personalized dashboard workspace with greeting, daily learning target, streak summary, resume-learning card, and weak-topic recommendations.
2. **📖 Learn — Step-by-Step Hinglish Explanations**
   - **144 short learning steps** (4 steps per topic) written in accessible Hinglish with practical everyday examples, progress indicators, and one-click note saving.
3. **📝 Quiz — Interactive Assessments with Instant Feedback**
   - **180 multiple-choice questions** (5 MCQs per topic) with randomized option order, immediate correct/incorrect feedback, Hinglish explanations, and motivational scoring summaries.
4. **📊 Progress — Persistent Local Tracking**
   - Tracks completed lessons, quiz accuracy, subject progress, quiz history, and revision recommendations offline via `IndexedDB` and `localStorage` fallback.

---

## Additional Implemented Features

- **Smart Learning Tools**:
  - **🤖 Smart Tutor**: Offline rule-based educational assistant with Hinglish/English curriculum lookup and a deterministic math expression/word-problem solver (arithmetic, percentages, profit & loss, simple & compound interest, averages, ratios, and single-variable linear equations).
  - **📚 Study Library**: 36 offline topic revision summaries with formula sheets, practice Q&A, bookmarks, copy, TXT download, and print view.
  - **🗂️ Flashcards**: 180 built-in spaced-repetition flashcards plus custom user-created decks and cards with CRUD management.
- **Local Document Tools**:
  - **📄 PDF Studio**: Client-side PDF storage in `IndexedDB` (`Blob`, max `10 MB`, magic-byte/MIME validation), native browser viewer with fallback open/download, and isolated document-linked notes.
  - **📷 Photo Solver**: Local image viewer (rotate/zoom/crop controls) paired with manual question transcription into the deterministic math solver and saved question history.
- **Compete & Grow**:
  - **⚔️ Quiz Arena**: Timed Quick Battle, Subject Challenge, date-seeded Daily & Weekly Challenges (ranked once per period per profile), and pass-and-play Same-Device Battle with persistent session recovery.
  - **🏆 Local Leaderboard & 🎖️ Achievements**: Multi-profile local rankings across **7 levels**, XP history, and **16 unlockable badges**.
- **Productivity Suite**:
  - **📅 Study Planner**: Task manager with priorities, deadlines, dynamic overdue calculation, native monthly calendar view, personalized task recommendations, and task search.
  - **⏱️ Focus Tools**: Pomodoro (customizable durations), Custom Timer (`1–180` min), Stopwatch, Break Timer (excluded from focused study totals), reload recovery, and 7-day study analytics.
  - **🗒️ My Notes**: Personal plain-text study notebook isolated from PDF Studio annotations, debounced autosave across navigation and profile switches, pin/duplicate/delete, and TXT export.
  - **📜 Printable Certificates**: Local Subject Mastery and Full Curriculum completion records gated on 100% completion and `>= 80%` best-quiz average, formatted for Landscape A4 print.
- **Platform Architecture**:
  - **Multiple Local Profiles** (`IndexedDB` isolation per student), **Universal Offline Search** (`Ctrl+K` / `Cmd+K` with fuzzy/Hinglish aliases), **Light / Dark / System Theme Engine** with 5 accent palettes, **Portable JSON Backup & Restore** (including binary attachments), **Responsive Desktop / Tablet / Mobile UI**, and built-in **Diagnostics & Integrity Checks**.

---

## Technologies Used

- **Frontend**: HTML5, CSS3 (Custom Properties, Grid, Flexbox, `@media print`), Vanilla JavaScript (`ES2020+`)
- **Offline Storage**: Browser `IndexedDB` (`EduBotDB` with 18 object stores) + `localStorage` compatibility/preferences
- **Browser APIs**: `File` / `Blob` / `URL.createObjectURL`, `Web Audio API` (optional timer chime)
- **External Runtime Dependencies**: None (`0` npm packages, `0` CDNs, `0` backend APIs)

---

## How to Run (Offline Ready)

1. Download or clone the `edubot-ai-tutor` folder.
2. Double-click **`index.html`** (or open it directly in Chrome, Edge, or Firefox via `file://`).
3. No build step, development server, `npm install`, or internet connection is required.

---

## Automated Tests & Technical Documentation

- Run syntax validation across all 44 root JavaScript files: `npm run test:syntax`
- Run unit & integration test suite (`node:test`, 19 tests across 5 files): `npm test`
- Run headless offline Chrome end-to-end suite (`file://`, also run in GitHub Actions CI): `npm run test:e2e`
- Documentation:
  - [Testing Guide & Executed Results](TESTING.md)
  - [Security Architecture & Limitations](SECURITY.md)
  - [System Architecture & Data Flow](ARCHITECTURE.md)

---

## Honest Technical Limitations

- **Rule-Based Smart Tutor**: Smart Tutor matches indexed curriculum content and executes deterministic math solvers; it is not a generative LLM and will decline open-ended questions outside its local curriculum and math patterns.
- **Manual Transcription in Photo Solver**: No OCR or cloud vision API is used; students crop/zoom an uploaded image locally and type or edit the question text into the solver.
- **Local-Only Rankings & Profiles**: Multi-student profiles, Quiz Arena battles, Leaderboard rankings, and progress sync operate strictly on the local browser profile rather than an online server or authenticated account system.
- **Self-Study Certificates**: Generated certificates document local self-study progress inside EduBot and are not accredited academic or institutional credentials.

---

## Prompts I Used

The application was built iteratively across structured steps using clear implementation and audit prompts such as:

1. **Project Setup & Core UI (`Step 1–3`)**:
   - *"Create `edubot-ai-tutor` with `index.html`, `style.css`, `app.js`, and `data.js`... Padho. Samjho. Aage Badho. Simple Hinglish mein step-by-step explanations with practical examples, 5 MCQs per topic, instant feedback, and localStorage progress."*
2. **UI Polish & Modular Architecture (`EduBot 2.0 Phase 1 & 2`)**:
   - *"Phase 1: Modern application layout & sidebar, personalized dashboard & quick actions, dark mode & theme settings, universal search system (`Ctrl + K`), mobile navigation & responsive design, and system diagnostics."*
   - *"Phase 2: IndexedDB storage engine, multiple offline student profiles with data isolation, personalized student workspace, and portable JSON backup and restore."*
3. **Smart Learning & Document Tools (`Step 3 & 4`)**:
   - *"Implement three complete, interconnected and functional offline modules inside the existing EduBot project: 1. Smart Tutor (rule-based + deterministic math solver) 2. Study Library 3. Flashcards."*
   - *"Implement PDF Studio (IndexedDB `Blob` storage, native browser preview, linked notes) and Photo Question Assistant with local image viewer and manual question transcription."*
4. **Gamification, Productivity & Code Freeze (`Step 5–7`)**:
   - *"Implement Quiz Arena (5 local competition modes), Local Leaderboard, and Achievements."*
   - *"Implement Study Planner, Focus Tools, My Notes, and Lightweight Printable Certificates."*
   - *"EduBot — Step 7: Final Production Audit and Code Freeze. Verify offline functionality over `file://`, profile isolation, responsive layouts across 360px–1440px, security, README documentation, and repository size below 10 MB."*
