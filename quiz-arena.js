// ==========================================
// EDUBOT 2.0 - QUIZ ARENA (OFFLINE)
// ==========================================

(function () {
    "use strict";

    if (window.EduBotQuizArena) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;
    const gamification = window.EduBotGamification;

    if (!db || !integration || !gamification) {
        console.error("Quiz Arena dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("quiz-arena-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "quiz-arena-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    function buildQuestionPool() {
        const pool = [];
        integration.getTopics().forEach(topic => {
            const list = Array.isArray(quizData?.[topic.id]) ? quizData[topic.id] : [];
            list.forEach((q, idx) => {
                if (
                    !q ||
                    typeof q.question !== "string" || !q.question.trim() ||
                    !Array.isArray(q.options) || q.options.length !== 4 ||
                    q.options.some(o => typeof o !== "string" || !o.trim()) ||
                    !Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3 ||
                    typeof q.explanation !== "string" || !q.explanation.trim()
                ) {
                    return;
                }
                pool.push({
                    uid: `${topic.id}:q${idx}`,
                    topicId: topic.id,
                    topicTitle: topic.title,
                    subject: topic.subject,
                    level: topic.level,
                    question: q.question.trim(),
                    options: q.options.map(o => o.trim()),
                    correctText: q.options[q.answer].trim(),
                    explanation: q.explanation.trim()
                });
            });
        });
        return pool;
    }

    const QUESTION_POOL = buildQuestionPool();

    function fnv1aHash(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function createSeededRng(seedStr) {
        let a = fnv1aHash(seedStr) || 1;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function shuffleWithRng(items, rng = Math.random) {
        const arr = [...items];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    function prepareChallengeQuestions(rawQuestions, rng = Math.random) {
        const seen = new Set();
        const unique = [];
        for (const q of rawQuestions) {
            if (!q || seen.has(q.uid)) continue;
            seen.add(q.uid);
            const shuffledOptions = shuffleWithRng(q.options, rng);
            const correctIndex = shuffledOptions.indexOf(q.correctText);
            if (correctIndex < 0) continue;
            unique.push({
                uid: q.uid,
                topicId: q.topicId,
                topicTitle: q.topicTitle,
                subject: q.subject,
                level: q.level,
                question: q.question,
                options: shuffledOptions,
                correctIndex,
                correctText: q.correctText,
                explanation: q.explanation
            });
        }
        return unique;
    }

    function getAvailableSubjectQuestions(subject, difficulty) {
        return QUESTION_POOL.filter(q => {
            if (subject !== "All" && q.subject !== subject) return false;
            if (difficulty !== "Mixed" && q.level !== difficulty) return false;
            return true;
        });
    }

    function buildDeterministicChallenge(mode, periodKey, count, rng = createSeededRng(`${mode}:${periodKey}`)) {
        const ordered = shuffleWithRng(QUESTION_POOL, rng);
        return prepareChallengeQuestions(ordered.slice(0, Math.min(count, ordered.length)), rng);
    }

    const state = {
        view: "hub", // hub | active | handover | results | same-device-results
        results: [],
        allProfiles: [],
        gamSummary: null,
        subjectConfig: { subject: "All", difficulty: "Mixed", count: 10 },
        battleConfig: { p1: "", p2: "" },
        session: null,
        lastOutcome: null,
        reviewMistakesOnly: false,
        timerId: null,
        submitting: false,
        loadedProfileId: null,
        loadToken: 0
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function sessionRecordId(profileId) {
        return `arena_session:${profileId}`;
    }

    function formatDuration(ms) {
        const totalSec = Math.max(0, Math.round(ms / 1000));
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return m > 0 ? `${m}m ${s}s` : `${s}s`;
    }

    function formatClock(sec) {
        const clamped = Math.max(0, Math.floor(sec));
        const m = String(Math.floor(clamped / 60)).padStart(2, "0");
        const s = String(clamped % 60).padStart(2, "0");
        return `${m}:${s}`;
    }

    function stopTimer() {
        if (state.timerId) {
            clearInterval(state.timerId);
            state.timerId = null;
        }
    }

    async function persistActiveSession() {
        const s = state.session;
        const pid = getActiveProfile()?.id || null;
        if (!s || s.mode === "same-device" || !pid || s.ownerProfileId !== pid) return;
        try {
            await db.put("quizSessions", {
                id: sessionRecordId(pid),
                profileId: pid,
                topicId: "__arena_active__",
                session: {
                    id: s.id,
                    ownerProfileId: pid,
                    competitionId: s.competitionId,
                    mode: s.mode,
                    title: s.title,
                    subject: s.subject,
                    difficulty: s.difficulty,
                    challengePeriod: s.challengePeriod,
                    ranked: s.ranked,
                    durationSec: s.durationSec,
                    startedAtMs: s.startedAtMs,
                    deadlineMs: s.deadlineMs,
                    questions: s.questions,
                    answers: s.answers,
                    skipped: [...s.skipped],
                    currentIndex: s.currentIndex
                },
                updatedAt: new Date().toISOString()
            });
        } catch (error) {
            window.EduBotErrors?.record("Quiz Arena Session Save", error.message);
        }
    }

    async function clearPersistedSession(pid) {
        if (!pid) return;
        try {
            await db.remove("quizSessions", sessionRecordId(pid));
        } catch (_) {}
    }

    function hasOfficialAttempt(mode, periodKey, resultsList = state.results) {
        return resultsList.some(r =>
            r &&
            r.mode === mode &&
            r.challengePeriod === periodKey &&
            r.ranked === true &&
            ["completed", "expired", "abandoned"].includes(r.status)
        );
    }

    async function saveAbandonedOrExpired(savedSession, status) {
        const pid = savedSession.ownerProfileId;
        if (!pid || !savedSession.ranked) {
            await clearPersistedSession(pid);
            return null;
        }
        const total = savedSession.questions?.length || 0;
        const nowIso = new Date().toISOString();
        const record = {
            id: db.createId("compres"),
            profileId: pid,
            competitionId: savedSession.competitionId,
            mode: savedSession.mode,
            subject: savedSession.subject || "All",
            difficulty: savedSession.difficulty || "Mixed",
            challengePeriod: savedSession.challengePeriod,
            ranked: true,
            questionCount: total,
            correctCount: 0,
            incorrectCount: 0,
            unansweredCount: total,
            score: 0,
            accuracy: 0,
            durationMs: Math.min(savedSession.durationSec * 1000, Math.max(0, Date.now() - savedSession.startedAtMs)),
            answers: [],
            status,
            createdAt: new Date(savedSession.startedAtMs).toISOString(),
            completedAt: nowIso
        };

        await db.transaction(["competitions", "competitionResults", "quizSessions"], "readwrite", (stores, setResult) => {
            stores.competitions.put({
                id: savedSession.competitionId,
                type: savedSession.mode,
                startDate: savedSession.challengePeriod,
                title: savedSession.title,
                questionCount: total,
                durationSec: savedSession.durationSec
            });
            stores.competitionResults.put(record);
            stores.quizSessions.delete(sessionRecordId(pid));
            setResult(record);
        });

        return record;
    }

    async function loadArenaData(force = false) {
        const pid = getActiveProfile()?.id || null;
        const allProfs = (await profiles?.list()) || [];
        state.allProfiles = allProfs;
        if (!state.battleConfig.p1 && allProfs[0]) state.battleConfig.p1 = allProfs[0].id;
        if (!state.battleConfig.p2 && allProfs[1]) state.battleConfig.p2 = allProfs[1].id;

        if (!pid) {
            state.results = [];
            state.gamSummary = await gamification.getProfileSummary(null);
            state.loadedProfileId = null;
            render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const [resList, gamSum, savedSessionRec] = await Promise.all([
                db.getProfileRecords("competitionResults", pid),
                gamification.getProfileSummary(pid),
                db.get("quizSessions", sessionRecordId(pid))
            ]);
            if (token !== state.loadToken || getActiveProfile()?.id !== pid) return;

            let results = (resList || []).filter(r => r && r.profileId === pid);
            if (savedSessionRec?.session && savedSessionRec.profileId === pid) {
                const saved = savedSessionRec.session;
                if (Date.now() < saved.deadlineMs && !state.session) {
                    // Restore valid unfinished solo session with original deadline (never resets timer!)
                    state.session = {
                        ...saved,
                        skipped: new Set(saved.skipped || []),
                        restored: true
                    };
                    state.view = "active";
                    startTimerLoop();
                } else if (Date.now() >= saved.deadlineMs) {
                    if (saved.ranked) {
                        const expiredRec = await saveAbandonedOrExpired(saved, "expired");
                        if (expiredRec) results.push(expiredRec);
                        window.EduBotLayout?.showToast("Previous timed ranked challenge expired while away.");
                    } else {
                        await clearPersistedSession(pid);
                    }
                }
            }

            state.results = results.sort((a, b) => Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt));
            state.gamSummary = gamSum;
            state.loadedProfileId = pid;
        } catch (error) {
            window.EduBotErrors?.record("Quiz Arena Load", error.message);
        }

        if (token === state.loadToken && !page.hidden) render();
    }

    function computeRemainingSec() {
        if (!state.session) return 0;
        return Math.max(0, Math.ceil((state.session.deadlineMs - Date.now()) / 1000));
    }

    function updateTimerDOM() {
        const el = document.getElementById("qa-timer-value");
        const warn = document.getElementById("qa-timer-warning");
        if (!el || !state.session) return;
        const rem = computeRemainingSec();
        el.textContent = formatClock(rem);
        el.classList.toggle("is-urgent", rem <= 15);
        if (warn) warn.hidden = rem > 15;
    }

    function startTimerLoop() {
        stopTimer();
        state.timerId = setInterval(() => {
            if (!state.session || (state.view !== "active")) {
                stopTimer();
                return;
            }
            const rem = computeRemainingSec();
            updateTimerDOM();
            if (rem <= 0) {
                stopTimer();
                submitCurrentSession(true);
            }
        }, 400);
    }

    function startSoloCompetition({ mode, title, subject = "All", difficulty = "Mixed", questions, durationSec, challengePeriod, ranked }) {
        const pid = getActiveProfile()?.id || null;
        if (ranked && !pid) {
            window.EduBotLayout?.showToast("Create or select a student profile to enter ranked challenges.");
            window.EduBotProfileUI?.open();
            return false;
        }
        if (!questions.length) {
            window.EduBotLayout?.showToast("No questions available for the selected filter.");
            return false;
        }

        const nowMs = Date.now();
        const competitionId = mode === "daily" || mode === "weekly"
            ? `${mode}:${challengePeriod}`
            : db.createId("comp");

        state.session = {
            id: db.createId("arenarun"),
            ownerProfileId: pid || "guest",
            competitionId,
            mode,
            title,
            subject,
            difficulty,
            challengePeriod,
            ranked: Boolean(ranked),
            durationSec,
            startedAtMs: nowMs,
            deadlineMs: nowMs + durationSec * 1000,
            questions,
            answers: new Array(questions.length).fill(null),
            skipped: new Set(),
            currentIndex: 0
        };
        state.view = "active";
        state.reviewMistakesOnly = false;
        persistActiveSession();
        render();
        startTimerLoop();
        return true;
    }

    async function startMode(mode, config = {}) {
        await loadArenaData(false);
        const today = gamification.localDateKey();
        const week = gamification.localWeekKey();

        if (mode === "quick") {
            const qs = prepareChallengeQuestions(shuffleWithRng(QUESTION_POOL).slice(0, 10));
            return startSoloCompetition({
                mode: "quick",
                title: "Quick Battle",
                questions: qs,
                durationSec: 120,
                challengePeriod: today,
                ranked: false
            });
        }

        if (mode === "subject") {
            const subj = config.subject || state.subjectConfig.subject;
            const diff = config.difficulty || state.subjectConfig.difficulty;
            const requested = Number(config.count || state.subjectConfig.count) || 10;
            const pool = getAvailableSubjectQuestions(subj, diff);
            const actualCount = Math.min(requested, pool.length);
            const qs = prepareChallengeQuestions(shuffleWithRng(pool).slice(0, actualCount));
            return startSoloCompetition({
                mode: "subject",
                title: `${subj} Challenge (${diff})`,
                subject: subj,
                difficulty: diff,
                questions: qs,
                durationSec: actualCount * 12,
                challengePeriod: today,
                ranked: false
            });
        }

        if (mode === "daily") {
            const pid = getActiveProfile()?.id || null;
            if (!pid) {
                window.EduBotLayout?.showToast("Create or select a student profile first.");
                window.EduBotProfileUI?.open();
                return false;
            }
            const alreadyRanked = hasOfficialAttempt("daily", today);
            const qs = buildDeterministicChallenge("daily", today, 10);
            return startSoloCompetition({
                mode: "daily",
                title: alreadyRanked ? `Daily Challenge (${today} · Unranked Practice)` : `Daily Challenge (${today})`,
                questions: qs,
                durationSec: 120,
                challengePeriod: today,
                ranked: !alreadyRanked
            });
        }

        if (mode === "weekly") {
            const pid = getActiveProfile()?.id || null;
            if (!pid) {
                window.EduBotLayout?.showToast("Create or select a student profile first.");
                window.EduBotProfileUI?.open();
                return false;
            }
            const alreadyRanked = hasOfficialAttempt("weekly", week);
            const qs = buildDeterministicChallenge("weekly", week, 20);
            return startSoloCompetition({
                mode: "weekly",
                title: alreadyRanked ? `Weekly Challenge (Week of ${week} · Unranked)` : `Weekly Challenge (Week of ${week})`,
                questions: qs,
                durationSec: 300,
                challengePeriod: week,
                ranked: !alreadyRanked
            });
        }

        return false;
    }

    function startSameDeviceBattle(p1Id, p2Id) {
        const p1 = state.allProfiles.find(p => p.id === p1Id);
        const p2 = state.allProfiles.find(p => p.id === p2Id);
        if (!p1 || !p2 || p1.id === p2.id) {
            window.EduBotLayout?.showToast("Select two distinct local student profiles.");
            return false;
        }
        const sharedQuestions = prepareChallengeQuestions(shuffleWithRng(QUESTION_POOL).slice(0, 10));
        const nowMs = Date.now();
        state.session = {
            id: db.createId("sdb"),
            competitionId: db.createId("comp_sdb"),
            mode: "same-device",
            title: "Same-Device Battle",
            subject: "All",
            difficulty: "Mixed",
            challengePeriod: gamification.localDateKey(),
            ranked: false,
            durationSec: 120,
            turn: 1,
            p1,
            p2,
            p1Result: null,
            sharedQuestions,
            questions: sharedQuestions.map(q => ({ ...q })),
            answers: new Array(sharedQuestions.length).fill(null),
            skipped: new Set(),
            currentIndex: 0,
            startedAtMs: nowMs,
            deadlineMs: nowMs + 120 * 1000
        };
        state.view = "active";
        render();
        startTimerLoop();
        return true;
    }

    function evaluateAnswers(s, endMs) {
        let correctCount = 0;
        let incorrectCount = 0;
        let unansweredCount = 0;
        const bySubject = {};
        const weakMap = new Map();
        const details = [];

        s.questions.forEach((q, idx) => {
            const ansIdx = s.answers[idx];
            const answered = Number.isInteger(ansIdx) && ansIdx >= 0 && ansIdx < q.options.length;
            const isCorrect = answered && ansIdx === q.correctIndex;
            if (!bySubject[q.subject]) bySubject[q.subject] = { correct: 0, total: 0 };
            bySubject[q.subject].total++;

            if (!answered) {
                unansweredCount++;
            } else if (isCorrect) {
                correctCount++;
                bySubject[q.subject].correct++;
            } else {
                incorrectCount++;
            }

            if (!isCorrect) {
                const prev = weakMap.get(q.topicId) || { topicId: q.topicId, title: q.topicTitle, subject: q.subject, missed: 0 };
                prev.missed++;
                weakMap.set(q.topicId, prev);
            }

            details.push({
                uid: q.uid,
                topicId: q.topicId,
                topicTitle: q.topicTitle,
                subject: q.subject,
                question: q.question,
                options: q.options,
                selectedIndex: answered ? ansIdx : null,
                correctIndex: q.correctIndex,
                isCorrect,
                explanation: q.explanation
            });
        });

        const total = s.questions.length;
        const score = correctCount * 10;
        const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
        const durationMs = Math.min(s.durationSec * 1000, Math.max(200, endMs - s.startedAtMs));

        return {
            total,
            correctCount,
            incorrectCount,
            unansweredCount,
            score,
            accuracy,
            durationMs,
            bySubject,
            weakTopics: [...weakMap.values()].sort((a, b) => b.missed - a.missed).slice(0, 4),
            details
        };
    }

    async function submitCurrentSession(autoSubmitted = false) {
        if (!state.session || state.submitting) return null;
        state.submitting = true;
        stopTimer();

        try {
            const s = state.session;
            const endMs = autoSubmitted ? s.deadlineMs : Date.now();
            const evaluated = evaluateAnswers(s, endMs);

            // Handle Same-Device Battle turns
            if (s.mode === "same-device") {
                if (s.turn === 1) {
                    s.p1Result = evaluated;
                    s.turn = 2;
                    state.view = "handover";
                    render();
                    return evaluated;
                }
                // Player 2 finished: determine winner and persist under both profiles cleanly
                const r1 = s.p1Result;
                const r2 = evaluated;
                let winnerId = null;
                let winnerLabel = "It's a Draw!";
                if (r1.correctCount > r2.correctCount || (r1.correctCount === r2.correctCount && r1.durationMs < r2.durationMs)) {
                    winnerId = s.p1.id;
                    winnerLabel = `${s.p1.name} Wins!`;
                } else if (r2.correctCount > r1.correctCount || (r2.correctCount === r1.correctCount && r2.durationMs < r1.durationMs)) {
                    winnerId = s.p2.id;
                    winnerLabel = `${s.p2.name} Wins!`;
                }

                const nowIso = new Date().toISOString();
                const buildRec = (participant, evalRes) => ({
                    id: db.createId("compres"),
                    profileId: participant.id,
                    competitionId: s.competitionId,
                    mode: "same-device",
                    subject: "All",
                    difficulty: "Mixed",
                    challengePeriod: s.challengePeriod,
                    ranked: false,
                    won: winnerId === participant.id,
                    opponentName: participant.id === s.p1.id ? s.p2.name : s.p1.name,
                    questionCount: evalRes.total,
                    correctCount: evalRes.correctCount,
                    incorrectCount: evalRes.incorrectCount,
                    unansweredCount: evalRes.unansweredCount,
                    score: evalRes.score,
                    accuracy: evalRes.accuracy,
                    durationMs: evalRes.durationMs,
                    answers: evalRes.details,
                    status: "completed",
                    createdAt: new Date(s.startedAtMs).toISOString(),
                    completedAt: nowIso
                });

                const rec1 = buildRec(s.p1, r1);
                const rec2 = buildRec(s.p2, r2);

                await db.transaction(["competitions", "competitionResults"], "readwrite", (stores, setResult) => {
                    stores.competitions.put({
                        id: s.competitionId,
                        type: "same-device",
                        startDate: s.challengePeriod,
                        title: "Same-Device Battle",
                        questionCount: 10,
                        durationSec: s.durationSec
                    });
                    stores.competitionResults.put(rec1);
                    stores.competitionResults.put(rec2);
                    setResult(true);
                });

                const rw1 = await gamification.recordCompetitionReward(s.p1.id, rec1);
                const rw2 = await gamification.recordCompetitionReward(s.p2.id, rec2);

                state.lastOutcome = {
                    mode: "same-device",
                    p1: s.p1,
                    p2: s.p2,
                    r1,
                    r2,
                    xp1: rw1.awardedXp,
                    xp2: rw2.awardedXp,
                    winnerId,
                    winnerLabel,
                    details: r2.details
                };
                state.session = null;
                state.view = "same-device-results";
                await loadArenaData(true);
                render();
                return state.lastOutcome;
            }

            // Solo modes
            const pid = getActiveProfile()?.id || null;
            const prevBest = state.results
                .filter(r => r.mode === s.mode && r.status === "completed")
                .reduce((max, r) => Math.max(max, r.score || 0), 0);

            const nowIso = new Date().toISOString();
            const record = {
                id: db.createId("compres"),
                profileId: pid || "guest",
                competitionId: s.competitionId,
                mode: s.mode,
                subject: s.subject,
                difficulty: s.difficulty,
                challengePeriod: s.challengePeriod,
                ranked: Boolean(s.ranked && pid),
                questionCount: evaluated.total,
                correctCount: evaluated.correctCount,
                incorrectCount: evaluated.incorrectCount,
                unansweredCount: evaluated.unansweredCount,
                score: evaluated.score,
                accuracy: evaluated.accuracy,
                durationMs: evaluated.durationMs,
                answers: evaluated.details,
                status: "completed",
                createdAt: new Date(s.startedAtMs).toISOString(),
                completedAt: nowIso
            };

            let rewardRes = { awardedXp: 0, unlockedBadges: [] };

            if (pid && s.ownerProfileId === pid) {
                // Atomic check for ranked official duplicates inside the IDB transaction
                await db.transaction(["competitions", "competitionResults", "quizSessions"], "readwrite", (stores, setResult) => {
                    const compReq = stores.competitionResults.index("profileId").getAll(pid);
                    compReq.onsuccess = () => {
                        const existing = compReq.result || [];
                        if (
                            record.ranked &&
                            existing.some(r =>
                                r.mode === record.mode &&
                                r.challengePeriod === record.challengePeriod &&
                                r.ranked === true &&
                                ["completed", "expired", "abandoned"].includes(r.status)
                            )
                        ) {
                            record.ranked = false;
                        }
                        stores.competitions.put({
                            id: s.competitionId,
                            type: s.mode,
                            startDate: s.challengePeriod,
                            title: s.title,
                            questionCount: evaluated.total,
                            durationSec: s.durationSec
                        });
                        stores.competitionResults.put(record);
                        stores.quizSessions.delete(sessionRecordId(pid));
                        setResult(record);
                    };
                });

                rewardRes = await gamification.recordCompetitionReward(pid, record);
            }

            state.lastOutcome = {
                ...evaluated,
                mode: s.mode,
                title: s.title,
                ranked: record.ranked,
                autoSubmitted,
                previousBest: prevBest,
                isNewBest: evaluated.score > prevBest,
                xpEarned: rewardRes.awardedXp,
                unlockedBadges: rewardRes.unlockedBadges || []
            };
            state.session = null;
            state.view = "results";
            if (pid) await loadArenaData(true);
            render();
            return state.lastOutcome;
        } finally {
            state.submitting = false;
        }
    }

    async function abandonActiveSession() {
        const s = state.session;
        if (!s) return;
        stopTimer();
        if (s.mode !== "same-device" && s.ownerProfileId) {
            if (s.ranked) {
                await saveAbandonedOrExpired(s, "abandoned");
            } else {
                await clearPersistedSession(s.ownerProfileId);
            }
        }
        state.session = null;
        state.view = "hub";
        await loadArenaData(true);
        render();
    }

    function renderHub() {
        const profile = getActiveProfile();
        const today = gamification.localDateKey();
        const week = gamification.localWeekKey();
        const dailyUsed = profile ? hasOfficialAttempt("daily", today) : false;
        const weeklyUsed = profile ? hasOfficialAttempt("weekly", week) : false;

        const completed = state.results.filter(r => r.status === "completed");
        const bestScore = completed.reduce((m, r) => Math.max(m, r.score || 0), 0);
        const lvl = state.gamSummary?.levelInfo || gamification.getLevelInfo(0);
        const subjects = ["All", ...Object.keys(courseData || {})];
        const subjPoolCount = getAvailableSubjectQuestions(state.subjectConfig.subject, state.subjectConfig.difficulty).length;
        const canBattle = state.allProfiles.length >= 2;

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">OFFLINE KNOWLEDGE CHALLENGES</p>
                    <h2>⚔️ Quiz Arena</h2>
                    <p>Timed knowledge challenges powered by EduBot's verified ${QUESTION_POOL.length}-question curriculum bank.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill">Level ${lvl.level} · ${escape(lvl.title)} (${lvl.xp} XP)</span>
                    <span class="sl-badge sl-badge-neutral">Best Score: ${bestScore} pts</span>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>You can try Quick Battle and Subject Challenge as a guest. Create or select a student profile to enter ranked Daily/Weekly Challenges and earn XP.</span>
                    <button type="button" class="sl-btn-sm" id="qa-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="qa-mode-grid">
                <article class="qa-mode-card qa-card-daily">
                    <div class="qa-card-top">
                        <span class="sl-badge">📅 Daily Challenge</span>
                        <span class="sl-badge ${dailyUsed ? "sl-badge-neutral" : "sl-badge-math"}">${dailyUsed ? "Ranked Done Today" : "+50 XP Official"}</span>
                    </div>
                    <h3>Today's Challenge (${escape(today)})</h3>
                    <p>10 identical questions for all local profiles today · 120 seconds · 1 ranked attempt per day.</p>
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-start-daily">
                        ${dailyUsed ? "Play Unranked Practice" : "Start Official Daily Challenge"}
                    </button>
                </article>

                <article class="qa-mode-card qa-card-weekly">
                    <div class="qa-card-top">
                        <span class="sl-badge">🗓️ Weekly Challenge</span>
                        <span class="sl-badge ${weeklyUsed ? "sl-badge-neutral" : "sl-badge-math"}">${weeklyUsed ? "Ranked Done This Week" : "+100 XP Official"}</span>
                    </div>
                    <h3>Weekly Challenge (Mon ${escape(week)})</h3>
                    <p>20 deterministic questions for this week · 300 seconds · 1 ranked attempt per week.</p>
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-start-weekly">
                        ${weeklyUsed ? "Play Unranked Practice" : "Start Weekly Challenge"}
                    </button>
                </article>

                <article class="qa-mode-card">
                    <div class="qa-card-top">
                        <span class="sl-badge">⚡ Quick Battle</span>
                        <span class="sl-badge sl-badge-neutral">120s · 10 Qs</span>
                    </div>
                    <h3>Quick Battle</h3>
                    <p>10 random questions shuffled across all 9 subjects with instant review.</p>
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-start-quick">Start Quick Battle</button>
                </article>

                <article class="qa-mode-card">
                    <div class="qa-card-top">
                        <span class="sl-badge">🎯 Subject Challenge</span>
                        <span class="sl-badge sl-badge-neutral">${subjPoolCount} unique Qs available</span>
                    </div>
                    <h3>Custom Topic Challenge</h3>
                    <div class="qa-subject-controls">
                        <label class="sr-only" for="qa-subj-select">Select subject</label>
                        <select id="qa-subj-select" class="lib-select">
                            ${subjects.map(s => `<option value="${escape(s)}" ${state.subjectConfig.subject === s ? "selected" : ""}>${s === "All" ? "All Subjects" : escape(s)}</option>`).join("")}
                        </select>
                        <label class="sr-only" for="qa-diff-select">Select difficulty</label>
                        <select id="qa-diff-select" class="lib-select">
                            ${["Mixed", "Beginner", "Intermediate"].map(d => `<option value="${d}" ${state.subjectConfig.difficulty === d ? "selected" : ""}>${d}</option>`).join("")}
                        </select>
                        <label class="sr-only" for="qa-count-select">Number of questions</label>
                        <select id="qa-count-select" class="lib-select">
                            ${[5, 10, 20].map(n => `<option value="${n}" ${state.subjectConfig.count === n ? "selected" : ""}>${Math.min(n, subjPoolCount)} / ${n} Qs</option>`).join("")}
                        </select>
                    </div>
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-start-subject" ${subjPoolCount === 0 ? "disabled" : ""}>Start Subject Challenge</button>
                </article>

                <article class="qa-mode-card qa-card-battle">
                    <div class="qa-card-top">
                        <span class="sl-badge">👥 Same-Device Battle</span>
                        <span class="sl-badge sl-badge-neutral">Local 2-Player</span>
                    </div>
                    <h3>Pass &amp; Play Competition</h3>
                    <p>Local same-device duel — two profiles answer the same 10 questions sequentially with a private handover screen.</p>
                    ${canBattle ? `
                        <div class="qa-subject-controls">
                            <label class="sr-only" for="qa-p1-select">Player 1</label>
                            <select id="qa-p1-select" class="lib-select">
                                ${state.allProfiles.map(p => `<option value="${escape(p.id)}" ${state.battleConfig.p1 === p.id ? "selected" : ""}>P1: ${escape(p.name)}</option>`).join("")}
                            </select>
                            <label class="sr-only" for="qa-p2-select">Player 2</label>
                            <select id="qa-p2-select" class="lib-select">
                                ${state.allProfiles.map(p => `<option value="${escape(p.id)}" ${state.battleConfig.p2 === p.id ? "selected" : ""}>P2: ${escape(p.name)}</option>`).join("")}
                            </select>
                        </div>
                        <button type="button" class="sl-btn sl-btn-primary" id="qa-start-battle">Start Same-Device Battle</button>
                    ` : `
                        <p class="qa-muted-note">Create at least 2 student profiles to play Same-Device Battle.</p>
                    `}
                </article>
            </div>

            <section class="qa-history-section">
                <div class="fc-section-head">
                    <h3>Recent Competition History (${state.results.length})</h3>
                    <div class="sl-header-actions">
                        <button type="button" class="sl-btn-sm" data-qa-nav="leaderboard">🏆 Leaderboard</button>
                        <button type="button" class="sl-btn-sm" data-qa-nav="achievements">🎖️ Achievements</button>
                    </div>
                </div>
                ${!state.results.length ? `
                    <div class="sl-empty"><p>No competitions completed yet. Pick a challenge mode above to begin!</p></div>
                ` : `
                    <div class="mobile-table-scroll">
                        <table class="cg-table">
                            <thead>
                                <tr>
                                    <th>Mode</th>
                                    <th>Period / Subject</th>
                                    <th>Score</th>
                                    <th>Accuracy</th>
                                    <th>Time</th>
                                    <th>Type</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.results.slice(0, 12).map(r => `
                                    <tr>
                                        <td><strong>${escape(r.mode)}</strong></td>
                                        <td>${escape(r.subject !== "All" ? r.subject : (r.challengePeriod || "Mixed"))}</td>
                                        <td>${r.score} pts (${r.correctCount}/${r.questionCount})</td>
                                        <td>${r.accuracy}%</td>
                                        <td>${formatDuration(r.durationMs)}</td>
                                        <td>${r.status !== "completed" ? escape(r.status) : (r.ranked ? "Official Ranked" : "Practice")}</td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                `}
            </section>
        `;
    }

    function renderActive() {
        const s = state.session;
        if (!s) {
            state.view = "hub";
            renderHub();
            return;
        }
        const q = s.questions[s.currentIndex];
        const total = s.questions.length;
        const selected = s.answers[s.currentIndex];
        const rem = computeRemainingSec();
        const pct = Math.round(((s.currentIndex + 1) / total) * 100);
        const turnHeader = s.mode === "same-device"
            ? `Turn ${s.turn}/2: ${escape(s.turn === 1 ? s.p1.name : s.p2.name)}`
            : escape(s.title);

        page.innerHTML = `
            <div class="qa-active-wrap">
                <div class="qa-active-top">
                    <button type="button" class="back-button" id="qa-abandon-btn">← Leave</button>
                    <div class="qa-active-title">
                        <strong>${turnHeader}</strong>
                        <span>Question ${s.currentIndex + 1} of ${total} · ${escape(q.subject)}</span>
                    </div>
                    <div class="qa-timer-box">
                        <span id="qa-timer-value" class="qa-timer-value ${rem <= 15 ? "is-urgent" : ""}">${formatClock(rem)}</span>
                    </div>
                </div>

                <div id="qa-timer-warning" class="qa-urgent-banner" ${rem > 15 ? "hidden" : ""}>
                    Less than 15 seconds remaining — competition auto-submits at 00:00!
                </div>

                <div class="fc-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
                    <div class="fc-progress-fill" style="width:${pct}%"></div>
                </div>

                <article class="qa-question-card">
                    <div class="lib-card-top">
                        <span class="sl-badge">${escape(q.subject)}</span>
                        <span class="sl-badge sl-badge-neutral">${escape(q.level)}</span>
                    </div>
                    <h3 class="qa-question-text">${escape(q.question)}</h3>

                    <div class="qa-options-list" role="radiogroup" aria-label="Answer choices">
                        ${q.options.map((opt, idx) => `
                            <button
                                type="button"
                                class="qa-option-btn ${selected === idx ? "selected" : ""}"
                                data-qa-option="${idx}"
                                aria-pressed="${selected === idx}"
                            >
                                <span class="qa-opt-letter">${String.fromCharCode(65 + idx)}</span>
                                <span>${escape(opt)}</span>
                            </button>
                        `).join("")}
                    </div>
                </article>

                <div class="qa-controls-bar">
                    <button type="button" class="sl-btn" id="qa-prev-btn" ${s.currentIndex === 0 ? "disabled" : ""}>← Previous</button>
                    <button type="button" class="sl-btn" id="qa-skip-btn">Skip Question</button>
                    ${s.currentIndex + 1 < total
                        ? `<button type="button" class="sl-btn sl-btn-primary" id="qa-next-btn">Next →</button>`
                        : `<button type="button" class="sl-btn sl-btn-primary" id="qa-submit-btn">Submit Challenge ✓</button>`
                    }
                </div>

                <div class="qa-qgrid" aria-label="Question navigator">
                    ${s.questions.map((_, idx) => {
                        const isCur = idx === s.currentIndex;
                        const isAns = Number.isInteger(s.answers[idx]);
                        const isSkip = !isAns && s.skipped.has(idx);
                        const cls = isCur ? "is-current" : isAns ? "is-answered" : isSkip ? "is-skipped" : "";
                        return `<button type="button" class="qa-qnum ${cls}" data-qa-jump="${idx}">${idx + 1}</button>`;
                    }).join("")}
                </div>

                <div class="qa-submit-row">
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-submit-now">Submit Entire Challenge</button>
                </div>
            </div>
        `;
    }

    function renderHandover() {
        const s = state.session;
        if (!s || s.mode !== "same-device") {
            state.view = "hub";
            renderHub();
            return;
        }
        page.innerHTML = `
            <div class="qa-handover-card">
                <div class="tutor-welcome-avatar">${escape(s.p2.avatar || "👤")}</div>
                <span class="sl-badge">PLAYER 1 COMPLETE · HANDOVER SCREEN</span>
                <h2>Pass device to ${escape(s.p2.name)}</h2>
                <p>${escape(s.p1.name)}'s answers and score are hidden until ${escape(s.p2.name)} completes the same 10 questions.</p>
                <button type="button" class="btn-primary" id="qa-start-p2">Start ${escape(s.p2.name)}'s Turn →</button>
            </div>
        `;
    }

    function renderSameDeviceResults() {
        const o = state.lastOutcome;
        if (!o || o.mode !== "same-device") {
            state.view = "hub";
            renderHub();
            return;
        }
        page.innerHTML = `
            <div class="fc-results-card">
                <span class="lesson-step">SAME-DEVICE BATTLE RESULTS</span>
                <h2>🏆 ${escape(o.winnerLabel)}</h2>
                <div class="qa-duel-grid">
                    <article class="qa-duel-card ${o.winnerId === o.p1.id ? "is-winner" : ""}">
                        <h3>${escape(o.p1.avatar)} ${escape(o.p1.name)}</h3>
                        <strong>${o.r1.score} pts (${o.r1.correctCount}/${o.r1.total})</strong>
                        <p>Accuracy: ${o.r1.accuracy}% · Time: ${formatDuration(o.r1.durationMs)}</p>
                        <small>XP Earned: +${o.xp1}</small>
                    </article>
                    <article class="qa-duel-card ${o.winnerId === o.p2.id ? "is-winner" : ""}">
                        <h3>${escape(o.p2.avatar)} ${escape(o.p2.name)}</h3>
                        <strong>${o.r2.score} pts (${o.r2.correctCount}/${o.r2.total})</strong>
                        <p>Accuracy: ${o.r2.accuracy}% · Time: ${formatDuration(o.r2.durationMs)}</p>
                        <small>XP Earned: +${o.xp2}</small>
                    </article>
                </div>
                <div class="tutor-shortcut-row">
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-return-hub">Return to Quiz Arena</button>
                    <button type="button" class="sl-btn" data-qa-nav="leaderboard">🏆 Leaderboard</button>
                    <button type="button" class="sl-btn" data-qa-nav="achievements">🎖️ Achievements</button>
                </div>
            </div>
        `;
    }

    function renderResults() {
        const o = state.lastOutcome;
        if (!o) {
            state.view = "hub";
            renderHub();
            return;
        }
        const reviewList = state.reviewMistakesOnly
            ? o.details.filter(d => !d.isCorrect)
            : o.details;

        page.innerHTML = `
            <div class="fc-results-card">
                <span class="lesson-step">${o.autoSubmitted ? "TIME EXPIRED · SUBMITTED" : "COMPETITION COMPLETED"}</span>
                <h2>${escape(o.title)}</h2>
                <p class="fc-disclaimer">
                    ${o.ranked ? "Official Ranked Attempt recorded." : "Practice Attempt (does not change Daily/Weekly official ranking)."}
                    ${o.isNewBest ? " 🎉 New Personal Best!" : ` Personal Best: ${Math.max(o.previousBest, o.score)} pts`}
                </p>

                <div class="fc-stats-grid">
                    <article class="fc-stat-card"><span>Competition Points</span><strong>${o.score}</strong></article>
                    <article class="fc-stat-card"><span>Correct / Total</span><strong>${o.correctCount}/${o.total}</strong></article>
                    <article class="fc-stat-card"><span>Accuracy</span><strong>${o.accuracy}%</strong></article>
                    <article class="fc-stat-card"><span>Time · XP Earned</span><strong>${formatDuration(o.durationMs)} · +${o.xpEarned} XP</strong></article>
                </div>

                <div class="qa-breakdown-row">
                    <span>Correct: ${o.correctCount}</span>
                    <span>Incorrect: ${o.incorrectCount}</span>
                    <span>Unanswered: ${o.unansweredCount}</span>
                </div>

                ${o.unlockedBadges?.length ? `
                    <div class="qa-unlocked-box">
                        <strong>Newly Unlocked Achievements:</strong>
                        <div class="tutor-chip-row">
                            ${o.unlockedBadges.map(b => `<span class="sl-badge">${b.icon} ${escape(b.title)}</span>`).join("")}
                        </div>
                    </div>
                ` : ""}

                <div class="qa-subject-summary">
                    <h3>Subject Performance</h3>
                    <div class="qa-subj-pills">
                        ${Object.entries(o.bySubject).map(([subj, val]) => `
                            <span class="sl-badge sl-badge-neutral">${escape(subj)}: ${val.correct}/${val.total}</span>
                        `).join("")}
                    </div>
                </div>

                ${o.weakTopics?.length ? `
                    <div class="qa-weak-box">
                        <h3>Topics to Revise</h3>
                        <div class="tutor-shortcut-row">
                            ${o.weakTopics.map(w => `
                                <button type="button" class="sl-btn-sm" data-qa-lesson="${escape(w.topicId)}">📖 ${escape(w.title)}</button>
                            `).join("")}
                        </div>
                    </div>
                ` : ""}

                <div class="tutor-shortcut-row">
                    <button type="button" class="sl-btn sl-btn-primary" id="qa-play-again">Play Again</button>
                    <button type="button" class="sl-btn" id="qa-toggle-mistakes">
                        ${state.reviewMistakesOnly ? "Show All Questions" : `Review Mistakes (${o.total - o.correctCount})`}
                    </button>
                    <button type="button" class="sl-btn" data-qa-nav="leaderboard">🏆 View Leaderboard</button>
                    <button type="button" class="sl-btn" data-qa-nav="achievements">🎖️ View Achievements</button>
                    <button type="button" class="sl-btn" id="qa-return-hub">Return to Quiz Arena</button>
                </div>

                <section class="qa-answer-review">
                    <h3>Answer Review (${reviewList.length})</h3>
                    ${!reviewList.length ? `<div class="sl-empty"><p>Zero mistakes — perfect round!</p></div>` : reviewList.map((d, i) => `
                        <article class="qa-review-card ${d.isCorrect ? "is-correct" : "is-wrong"}">
                            <div class="lib-card-top">
                                <span class="sl-badge">${escape(d.subject)} · ${escape(d.topicTitle)}</span>
                                <span class="sl-badge ${d.isCorrect ? "sl-badge-math" : "sl-badge-neutral"}">${d.isCorrect ? "✓ Correct (+10 pts)" : "✗ Missed (0 pts)"}</span>
                            </div>
                            <p><strong>Q${i + 1}.</strong> ${escape(d.question)}</p>
                            <p class="qa-review-ans">
                                Your answer: <strong>${d.selectedIndex !== null ? escape(d.options[d.selectedIndex]) : "Skipped / Unanswered"}</strong> ·
                                Correct answer: <strong>${escape(d.options[d.correctIndex])}</strong>
                            </p>
                            <p class="qa-review-exp">${escape(d.explanation)}</p>
                            <div class="tutor-shortcut-row">
                                <button type="button" class="sl-btn-sm" data-qa-lesson="${escape(d.topicId)}">📖 Lesson</button>
                                <button type="button" class="sl-btn-sm" data-qa-flashcards="${escape(d.topicId)}">🗂️ Flashcards</button>
                            </div>
                        </article>
                    `).join("")}
                </section>
            </div>
        `;
    }

    function render() {
        if (state.view === "active") renderActive();
        else if (state.view === "handover") renderHandover();
        else if (state.view === "results") renderResults();
        else if (state.view === "same-device-results") renderSameDeviceResults();
        else renderHub();
    }

    // Event delegation
    page.addEventListener("change", event => {
        if (event.target.id === "qa-subj-select") {
            state.subjectConfig.subject = event.target.value;
            renderHub();
        } else if (event.target.id === "qa-diff-select") {
            state.subjectConfig.difficulty = event.target.value;
            renderHub();
        } else if (event.target.id === "qa-count-select") {
            state.subjectConfig.count = Number(event.target.value) || 10;
            renderHub();
        } else if (event.target.id === "qa-p1-select") {
            state.battleConfig.p1 = event.target.value;
        } else if (event.target.id === "qa-p2-select") {
            state.battleConfig.p2 = event.target.value;
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "qa-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }
        if (btn.id === "qa-start-quick") {
            await startMode("quick");
            return;
        }
        if (btn.id === "qa-start-subject") {
            await startMode("subject");
            return;
        }
        if (btn.id === "qa-start-daily") {
            await startMode("daily");
            return;
        }
        if (btn.id === "qa-start-weekly") {
            await startMode("weekly");
            return;
        }
        if (btn.id === "qa-start-battle") {
            startSameDeviceBattle(state.battleConfig.p1, state.battleConfig.p2);
            return;
        }

        if (btn.dataset.qaOption !== undefined && state.session) {
            const idx = Number(btn.dataset.qaOption);
            state.session.answers[state.session.currentIndex] = idx;
            state.session.skipped.delete(state.session.currentIndex);
            persistActiveSession();
            renderActive();
            return;
        }

        if (btn.id === "qa-prev-btn" && state.session && state.session.currentIndex > 0) {
            state.session.currentIndex--;
            persistActiveSession();
            renderActive();
            return;
        }

        if (btn.id === "qa-next-btn" && state.session && state.session.currentIndex + 1 < state.session.questions.length) {
            state.session.currentIndex++;
            persistActiveSession();
            renderActive();
            return;
        }

        if (btn.id === "qa-skip-btn" && state.session) {
            state.session.skipped.add(state.session.currentIndex);
            if (state.session.currentIndex + 1 < state.session.questions.length) {
                state.session.currentIndex++;
            }
            persistActiveSession();
            renderActive();
            return;
        }

        if (btn.dataset.qaJump !== undefined && state.session) {
            const target = Number(btn.dataset.qaJump);
            if (target >= 0 && target < state.session.questions.length) {
                state.session.currentIndex = target;
                persistActiveSession();
                renderActive();
            }
            return;
        }

        if (btn.id === "qa-submit-btn" || btn.id === "qa-submit-now") {
            await submitCurrentSession(false);
            return;
        }

        if (btn.id === "qa-abandon-btn") {
            const msg = state.session?.ranked
                ? "Abandon this ranked challenge? This will consume today's/week's ranked attempt with 0 XP."
                : "Leave this active competition?";
            if (window.confirm(msg)) {
                await abandonActiveSession();
            }
            return;
        }

        if (btn.id === "qa-start-p2" && state.session?.mode === "same-device") {
            const nowMs = Date.now();
            state.session.questions = state.session.sharedQuestions.map(q => ({ ...q }));
            state.session.answers = new Array(state.session.questions.length).fill(null);
            state.session.skipped = new Set();
            state.session.currentIndex = 0;
            state.session.startedAtMs = nowMs;
            state.session.deadlineMs = nowMs + state.session.durationSec * 1000;
            state.view = "active";
            render();
            startTimerLoop();
            return;
        }

        if (btn.id === "qa-play-again") {
            const mode = state.lastOutcome?.mode || "quick";
            await startMode(mode);
            return;
        }

        if (btn.id === "qa-toggle-mistakes") {
            state.reviewMistakesOnly = !state.reviewMistakesOnly;
            renderResults();
            return;
        }

        if (btn.id === "qa-return-hub") {
            state.view = "hub";
            render();
            return;
        }

        if (btn.dataset.qaNav) {
            integration.navigate(btn.dataset.qaNav);
            return;
        }

        if (btn.dataset.qaLesson) {
            const topic = integration.findTopic(btn.dataset.qaLesson);
            if (topic) openTopic(topic);
            return;
        }

        if (btn.dataset.qaFlashcards) {
            window.EduBotFlashcards?.practiceTopic(btn.dataset.qaFlashcards);
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.previousPage === "quiz-arena" && detail?.page !== "quiz-arena" && state.session) {
            stopTimer();
            window.EduBotLayout?.showToast("Quiz Arena timer keeps running against your original deadline.");
        }
        if (detail?.page === "quiz-arena") {
            loadArenaData(false).then(() => {
                if (state.session && state.view === "active") startTimerLoop();
                render();
            });
        }
    });

    integration.on("gamificationupdate", () => {
        if (!page.hidden && state.view === "hub") {
            loadArenaData(true);
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        stopTimer();
        state.loadedProfileId = null;
        state.session = null;
        state.view = "hub";
        if (integration.getCurrentPage() === "quiz-arena") {
            loadArenaData(true);
        }
    });

    window.EduBotQuizArena = Object.freeze({
        open: () => {
            integration.navigate("quiz-arena");
            return loadArenaData(false);
        },
        startMode,
        startSameDeviceBattle,
        submitCurrentSession,
        abandonActiveSession,
        getQuestionPool: () => [...QUESTION_POOL],
        buildDeterministicChallenge,
        getAvailableSubjectQuestions,
        getSession: () => state.session,
        getResults: () => [...state.results],
        sessionRecordId
    });

    console.log(`EduBot Quiz Arena loaded (${QUESTION_POOL.length} pool questions).`);
})();
