// ==========================================
// EDUBOT 2.0 - GAMIFICATION & ACHIEVEMENTS ENGINE
// ==========================================

(function () {
    "use strict";

    if (window.EduBotGamification) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!db || !integration) {
        console.error("Gamification engine dependencies missing.");
        return;
    }

    const LEVELS = Object.freeze([
        { level: 1, title: "Beginner", minXp: 0, maxXp: 99 },
        { level: 2, title: "Explorer", minXp: 100, maxXp: 249 },
        { level: 3, title: "Learner", minXp: 250, maxXp: 499 },
        { level: 4, title: "Scholar", minXp: 500, maxXp: 999 },
        { level: 5, title: "Expert", minXp: 1000, maxXp: 1999 },
        { level: 6, title: "Master", minXp: 2000, maxXp: 3999 },
        { level: 7, title: "Champion", minXp: 4000, maxXp: Infinity }
    ]);

    const BADGE_DEFINITIONS = Object.freeze([
        {
            id: "first_step",
            icon: "🥾",
            title: "First Step",
            description: "Complete your very first lesson.",
            condition: "Complete 1 lesson",
            required: 1,
            progress: ctx => ctx.completedLessons
        },
        {
            id: "curious_mind",
            icon: "🔍",
            title: "Curious Mind",
            description: "Build momentum across multiple topics.",
            condition: "Complete 5 unique lessons",
            required: 5,
            progress: ctx => ctx.completedLessons
        },
        {
            id: "bookworm",
            icon: "📚",
            title: "Bookworm",
            description: "Finish ten structured curriculum lessons.",
            condition: "Complete 10 unique lessons",
            required: 10,
            progress: ctx => ctx.completedLessons
        },
        {
            id: "knowledge_master",
            icon: "🎓",
            title: "Knowledge Master",
            description: "Finish every topic in the EduBot curriculum.",
            condition: "Complete all 36 topics",
            required: 36,
            progress: ctx => ctx.completedLessons
        },
        {
            id: "first_quiz",
            icon: "📝",
            title: "First Quiz",
            description: "Test your understanding in a lesson quiz.",
            condition: "Complete 1 lesson quiz",
            required: 1,
            progress: ctx => ctx.distinctQuizTopics
        },
        {
            id: "perfect_score",
            icon: "💯",
            title: "Perfect Score",
            description: "Achieve 5/5 in any topic quiz.",
            condition: "Score 5/5 in a lesson quiz",
            required: 1,
            progress: ctx => ctx.perfectQuizTopics
        },
        {
            id: "quiz_master",
            icon: "🧠",
            title: "Quiz Master",
            description: "Prove mastery across ten distinct topics.",
            condition: "Complete quizzes for 10 distinct topics",
            required: 10,
            progress: ctx => ctx.distinctQuizTopics
        },
        {
            id: "subject_expert",
            icon: "🏅",
            title: "Subject Expert",
            description: "Complete every available lesson in any one subject.",
            condition: "Complete all lessons in 1 subject",
            required: 1,
            progress: ctx => ctx.completedFullSubjects
        },
        {
            id: "revision_starter",
            icon: "🗂️",
            title: "Revision Starter",
            description: "Begin spaced-repetition flashcard practice.",
            condition: "Review 5 distinct flashcards",
            required: 5,
            progress: ctx => ctx.reviewedFlashcards
        },
        {
            id: "memory_master",
            icon: "⚡",
            title: "Memory Master",
            description: "Build lasting recall across twenty-five cards.",
            condition: "Master 25 flashcards (3+ streak)",
            required: 25,
            progress: ctx => ctx.masteredFlashcards
        },
        {
            id: "on_fire",
            icon: "🔥",
            title: "On Fire",
            description: "Study consistently across consecutive days.",
            condition: "Maintain a 3-day learning streak",
            required: 3,
            progress: ctx => ctx.streak
        },
        {
            id: "unstoppable",
            icon: "🚀",
            title: "Unstoppable",
            description: "Build an entire week of daily study.",
            condition: "Maintain a 7-day learning streak",
            required: 7,
            progress: ctx => ctx.streak
        },
        {
            id: "arena_rookie",
            icon: "⚔️",
            title: "Arena Rookie",
            description: "Enter the Quiz Arena and finish a competition.",
            condition: "Complete 1 valid Quiz Arena competition",
            required: 1,
            progress: ctx => ctx.validCompetitions
        },
        {
            id: "daily_challenger",
            icon: "📅",
            title: "Daily Challenger",
            description: "Show up for official daily challenges.",
            condition: "Complete 3 official daily challenges on distinct dates",
            required: 3,
            progress: ctx => ctx.distinctDailyChallenges
        },
        {
            id: "scholar",
            icon: "📖",
            title: "Scholar",
            description: "Accumulate significant verified learning XP.",
            condition: "Reach 500 XP",
            required: 500,
            progress: ctx => ctx.totalXp
        },
        {
            id: "champion",
            icon: "👑",
            title: "Champion",
            description: "Join EduBot's highest XP achievers.",
            condition: "Reach 1000 XP",
            required: 1000,
            progress: ctx => ctx.totalXp
        }
    ]);

    const profileQueues = new Map();

    function enqueueForProfile(profileId, operation) {
        const prev = profileQueues.get(profileId) || Promise.resolve();
        const next = prev.then(operation, operation);
        profileQueues.set(profileId, next.catch(() => {}));
        return next;
    }

    function localDateKey(date = new Date()) {
        const d = date instanceof Date ? date : new Date(date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
    }

    function localWeekKey(date = new Date()) {
        const d = date instanceof Date ? new Date(date) : new Date(date);
        d.setHours(0, 0, 0, 0);
        const diffToMonday = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - diffToMonday);
        return localDateKey(d);
    }

    function getLevelInfo(rawXp) {
        const xp = Math.max(0, Math.floor(Number(rawXp) || 0));
        let current = LEVELS[0];
        for (const lvl of LEVELS) {
            if (xp >= lvl.minXp) current = lvl;
        }
        const next = LEVELS.find(l => l.level === current.level + 1) || null;
        if (!next) {
            return {
                level: current.level,
                title: current.title,
                xp,
                nextXp: null,
                remainingXp: 0,
                progressPct: 100,
                isMax: true
            };
        }
        const span = next.minXp - current.minXp;
        const gained = xp - current.minXp;
        const progressPct = Math.max(0, Math.min(100, Math.round((gained / span) * 100)));
        return {
            level: current.level,
            title: current.title,
            xp,
            nextXp: next.minXp,
            remainingXp: Math.max(0, next.minXp - xp),
            progressPct,
            isMax: false
        };
    }

    async function readSnapshotAndState(profileId) {
        const bridgeStatus = window.EduBotProgressBridge?.getStatus();
        const isActive =
            Boolean(bridgeStatus?.ready) &&
            !bridgeStatus?.switching &&
            bridgeStatus?.ownerId === profileId;
        let completedTopics = [];
        let quizList = [];
        let streak = 0;
        let dailyGoal = 5;
        let dailyCount = 0;

        if (isActive && typeof appState !== "undefined" && Array.isArray(quizHistory)) {
            completedTopics = [...appState.completedTopics];
            quizList = [...quizHistory];
            streak = window.EduBotDashboard?.getStreak ? window.EduBotDashboard.getStreak() : 0;
            dailyCount = window.EduBotDashboard?.getDailyCount ? window.EduBotDashboard.getDailyCount() : 0;
            dailyGoal = profiles?.getActive()?.dailyGoal || 5;
        } else if (window.EduBotProfileProgress?.getSnapshot) {
            const snap = await window.EduBotProfileProgress.getSnapshot(profileId);
            completedTopics = snap?.progress?.completedTopics || [];
            quizList = snap?.progress?.quizHistory || [];
            dailyGoal = snap?.dashboard?.dailyGoal || 5;
            const today = localDateKey();
            dailyCount = Array.isArray(snap?.dashboard?.dailyRecords?.[today])
                ? snap.dashboard.dailyRecords[today].length
                : 0;
            const activeDates = new Set(snap?.dashboard?.activeDates || []);
            const cursor = new Date();
            cursor.setHours(0, 0, 0, 0);
            if (!activeDates.has(localDateKey(cursor))) {
                cursor.setDate(cursor.getDate() - 1);
            }
            while (activeDates.has(localDateKey(cursor))) {
                streak++;
                cursor.setDate(cursor.getDate() - 1);
            }
        }

        const [xpRecords, achRecords, compResults, flashcardRecs] = await Promise.all([
            db.getProfileRecords("xpHistory", profileId),
            db.getProfileRecords("achievements", profileId),
            db.getProfileRecords("competitionResults", profileId),
            db.getProfileRecords("flashcards", profileId)
        ]);

        return {
            isActive,
            completedTopics,
            quizList,
            streak,
            dailyGoal,
            dailyCount,
            xpRecords: xpRecords || [],
            achRecords: achRecords || [],
            compResults: compResults || [],
            flashcardRecs: flashcardRecs || []
        };
    }

    // Atomic award of one or more deterministic XP events + achievement checks
    async function grantEventsAndCheckBadges(profileId, candidateEvents, options = {}) {
        const suppressToast = Boolean(options.suppressToast);
        if (!profileId) return { awardedXp: 0, newEvents: [], unlockedBadges: [], totalXp: 0 };

        return enqueueForProfile(profileId, async () => {
            const state = await readSnapshotAndState(profileId);
            const existingEventIds = new Set(state.xpRecords.map(r => r.eventId));
            const existingBadgeIds = new Set(state.achRecords.map(r => r.achievementId));

            const nowIso = new Date().toISOString();
            const toInsertXp = [];

            for (const ev of (candidateEvents || [])) {
                if (!ev || !ev.eventId || !Number.isInteger(ev.amount) || ev.amount <= 0) continue;
                if (existingEventIds.has(ev.eventId)) continue;
                existingEventIds.add(ev.eventId);
                const rec = {
                    id: `${profileId}::xp::${ev.eventId}`,
                    profileId,
                    eventId: ev.eventId,
                    eventType: ev.eventType || "activity",
                    amount: ev.amount,
                    description: String(ev.description || "Learning reward").slice(0, 140),
                    date: typeof ev.date === "string" ? ev.date : nowIso,
                    sourceId: ev.sourceId || ev.eventId
                };
                toInsertXp.push(rec);
            }

            if (toInsertXp.length > 0) {
                await db.transaction(["xpHistory"], "readwrite", (stores, setResult) => {
                    const store = stores.xpHistory;
                    const idx = store.index("profileEvent");
                    toInsertXp.forEach(item => {
                        const checkReq = idx.get([profileId, item.eventId]);
                        checkReq.onsuccess = () => {
                            if (!checkReq.result) {
                                store.put(item);
                            }
                        };
                    });
                    setResult(toInsertXp.length);
                });
            }

            const updatedXpRecords = [...state.xpRecords, ...toInsertXp];
            const totalXp = updatedXpRecords.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

            // Recompute context accurately for all 16 achievement checks
            const completedSet = new Set(state.completedTopics);
            let completedFullSubjects = 0;
            Object.entries(courseData || {}).forEach(([, levels]) => {
                const topicIds = Object.values(levels).flat().map(t => t.id);
                if (topicIds.length > 0 && topicIds.every(id => completedSet.has(id))) {
                    completedFullSubjects++;
                }
            });

            const bestQuizByTopic = new Map();
            let perfectQuizTopics = 0;
            state.quizList.forEach(item => {
                if (!item || !item.topicId || !Number.isFinite(item.score)) return;
                const prev = bestQuizByTopic.get(item.topicId) || 0;
                if (item.score > prev) bestQuizByTopic.set(item.topicId, item.score);
            });
            bestQuizByTopic.forEach(score => {
                if (score === 5) perfectQuizTopics++;
            });

            const reviewedCards = new Set();
            let masteredFlashcards = 0;
            state.flashcardRecs.forEach(rec => {
                if (rec?.kind === "review" && rec.cardId) {
                    reviewedCards.add(rec.cardId);
                    if (rec.mastered) masteredFlashcards++;
                }
            });

            const validComps = state.compResults.filter(r => r && r.status === "completed");
            const dailyDates = new Set(
                validComps
                    .filter(r => r.mode === "daily" && r.ranked && r.challengePeriod)
                    .map(r => r.challengePeriod)
            );

            const ctx = {
                completedLessons: completedSet.size,
                distinctQuizTopics: bestQuizByTopic.size,
                perfectQuizTopics,
                completedFullSubjects,
                reviewedFlashcards: reviewedCards.size,
                masteredFlashcards,
                streak: state.streak,
                validCompetitions: validComps.length,
                distinctDailyChallenges: dailyDates.size,
                totalXp
            };

            const newlyUnlocked = [];
            for (const badge of BADGE_DEFINITIONS) {
                if (existingBadgeIds.has(badge.id)) continue;
                const cur = badge.progress(ctx);
                if (cur >= badge.required) {
                    existingBadgeIds.add(badge.id);
                    newlyUnlocked.push({
                        id: `${profileId}::ach::${badge.id}`,
                        profileId,
                        achievementId: badge.id,
                        unlockedAt: nowIso,
                        sourceId: toInsertXp[0]?.eventId || "milestone",
                        badge
                    });
                }
            }

            if (newlyUnlocked.length > 0) {
                await db.transaction(["achievements"], "readwrite", (stores, setResult) => {
                    const store = stores.achievements;
                    const idx = store.index("profileAchievement");
                    newlyUnlocked.forEach(u => {
                        const checkReq = idx.get([profileId, u.achievementId]);
                        checkReq.onsuccess = () => {
                            if (!checkReq.result) {
                                store.put({
                                    id: u.id,
                                    profileId: u.profileId,
                                    achievementId: u.achievementId,
                                    unlockedAt: u.unlockedAt,
                                    sourceId: u.sourceId
                                });
                            }
                        };
                    });
                    setResult(newlyUnlocked.length);
                });
            }

            const awardedXp = toInsertXp.reduce((sum, r) => sum + r.amount, 0);

            if (!suppressToast && profiles?.getActiveId() === profileId) {
                if (newlyUnlocked.length > 0) {
                    const first = newlyUnlocked[0].badge;
                    window.EduBotLayout?.showToast(
                        `${first.icon} Achievement Unlocked: ${first.title}` +
                        (newlyUnlocked.length > 1 ? ` (+${newlyUnlocked.length - 1} more)` : "")
                    );
                } else if (awardedXp > 0) {
                    window.EduBotLayout?.showToast(`+${awardedXp} XP earned!`);
                }
            }

            integration.emit("gamificationupdate", {
                profileId,
                totalXp,
                awardedXp,
                unlockedCount: newlyUnlocked.length
            });

            return {
                awardedXp,
                newEvents: toInsertXp,
                unlockedBadges: newlyUnlocked.map(u => u.badge),
                totalXp,
                levelInfo: getLevelInfo(totalXp)
            };
        });
    }

    function buildDeterministicHistoricalEvents(state) {
        const events = [];

        // 1. Unique completed lessons (+20 XP each)
        [...new Set(state.completedTopics)].forEach(topicId => {
            const topic = integration.findTopic(topicId);
            if (!topic) return;
            events.push({
                eventId: `lesson:${topic.id}`,
                eventType: "lesson",
                amount: 20,
                description: `Completed lesson: ${topic.title}`,
                sourceId: topic.id
            });
        });

        // 2. Best score per topic quiz (+10 XP per correct answer) + first 5/5 (+25 XP bonus)
        const bestByTopic = new Map();
        state.quizList.forEach(item => {
            if (!item || !item.topicId || !Number.isInteger(item.score) || item.total !== 5) return;
            const prev = bestByTopic.get(item.topicId);
            if (!prev || item.score > prev.score) {
                bestByTopic.set(item.topicId, item);
            }
        });

        bestByTopic.forEach((item, topicId) => {
            const topic = integration.findTopic(topicId);
            const title = topic?.title || item.topicTitle || topicId;
            for (let k = 1; k <= Math.min(5, item.score); k++) {
                events.push({
                    eventId: `quiz_score:${topicId}:${k}`,
                    eventType: "quiz",
                    amount: 10,
                    description: `Quiz mastery (${k}/5): ${title}`,
                    date: item.date || new Date().toISOString(),
                    sourceId: topicId
                });
            }
            if (item.score === 5) {
                events.push({
                    eventId: `quiz_perfect:${topicId}`,
                    eventType: "quiz-perfect",
                    amount: 25,
                    description: `Perfect quiz score (5/5): ${title}`,
                    date: item.date || new Date().toISOString(),
                    sourceId: topicId
                });
            }
        });

        // 3. Valid completed competition events
        state.compResults.forEach(res => {
            if (!res || res.status !== "completed") return;
            if (res.mode === "daily" && res.ranked && res.challengePeriod) {
                events.push({
                    eventId: `daily_challenge:${res.challengePeriod}`,
                    eventType: "daily-challenge",
                    amount: 50,
                    description: `Completed Daily Challenge (${res.challengePeriod})`,
                    date: res.completedAt || res.createdAt,
                    sourceId: res.id
                });
            } else if (res.mode === "weekly" && res.ranked && res.challengePeriod) {
                events.push({
                    eventId: `weekly_challenge:${res.challengePeriod}`,
                    eventType: "weekly-challenge",
                    amount: 100,
                    description: `Completed Weekly Challenge (week of ${res.challengePeriod})`,
                    date: res.completedAt || res.createdAt,
                    sourceId: res.id
                });
            } else if (res.mode === "same-device" && res.won === true && res.challengePeriod) {
                events.push({
                    eventId: `same_device_win:${res.challengePeriod}`,
                    eventType: "same-device-win",
                    amount: 50,
                    description: `Won Same-Device Battle (${res.challengePeriod})`,
                    date: res.completedAt || res.createdAt,
                    sourceId: res.id
                });
            }
        });

        // 4. First 7-day learning streak (+100 XP, only if reliably verified >= 7)
        if (state.streak >= 7) {
            events.push({
                eventId: "streak_7_days",
                eventType: "streak",
                amount: 100,
                description: "Achieved first 7-day learning streak",
                sourceId: "streak_7"
            });
        }

        return events;
    }

    async function checkLiveDailyGoalAndStreak(profileId, options = {}) {
        if (window.EduBotProgressBridge?.getStatus().switching) return null;
        const state = await readSnapshotAndState(profileId);
        const events = buildDeterministicHistoricalEvents(state);
        const today = localDateKey();
        if (state.dailyCount >= state.dailyGoal && state.dailyGoal > 0) {
            events.push({
                eventId: `daily_goal:${today}`,
                eventType: "daily-goal",
                amount: 30,
                description: `Completed daily study goal (${today})`,
                sourceId: today
            });
        }
        return grantEventsAndCheckBadges(profileId, events, options);
    }

    async function reconcileProfile(profileId, options = { suppressToast: true }) {
        if (!profileId || window.EduBotProgressBridge?.getStatus().switching) return null;
        const state = await readSnapshotAndState(profileId);
        const events = buildDeterministicHistoricalEvents(state);
        return grantEventsAndCheckBadges(profileId, events, { suppressToast: options?.suppressToast !== false });
    }

    async function recordFlashcardSessionReward(profileId, distinctCardsCount) {
        if (!profileId || distinctCardsCount < 5) {
            return grantEventsAndCheckBadges(profileId, [], { suppressToast: false });
        }
        const today = localDateKey();
        return grantEventsAndCheckBadges(profileId, [{
            eventId: `flashcard_session:${today}`,
            eventType: "flashcards",
            amount: 10,
            description: `Completed flashcard revision (${today})`,
            sourceId: today
        }], { suppressToast: false });
    }

    async function recordCompetitionReward(profileId, result) {
        if (!profileId || !result || result.status !== "completed") {
            return grantEventsAndCheckBadges(profileId, [], { suppressToast: false });
        }
        const events = [];
        if (result.mode === "daily" && result.ranked && result.challengePeriod) {
            events.push({
                eventId: `daily_challenge:${result.challengePeriod}`,
                eventType: "daily-challenge",
                amount: 50,
                description: `Completed Daily Challenge (${result.challengePeriod})`,
                sourceId: result.id
            });
        } else if (result.mode === "weekly" && result.ranked && result.challengePeriod) {
            events.push({
                eventId: `weekly_challenge:${result.challengePeriod}`,
                eventType: "weekly-challenge",
                amount: 100,
                description: `Completed Weekly Challenge (week of ${result.challengePeriod})`,
                sourceId: result.id
            });
        } else if (result.mode === "same-device" && result.won === true && result.challengePeriod) {
            events.push({
                eventId: `same_device_win:${result.challengePeriod}`,
                eventType: "same-device-win",
                amount: 50,
                description: `Won Same-Device Battle (${result.challengePeriod})`,
                sourceId: result.id
            });
        }
        return grantEventsAndCheckBadges(profileId, events, { suppressToast: false });
    }

    async function getProfileSummary(profileId) {
        const pid = profileId || profiles?.getActiveId();
        if (!pid) {
            return {
                totalXp: 0,
                levelInfo: getLevelInfo(0),
                xpRecords: [],
                achievements: [],
                badgeProgress: BADGE_DEFINITIONS.map(b => ({
                    ...b,
                    current: 0,
                    unlocked: false,
                    unlockedAt: null
                })),
                streak: 0,
                unlockedCount: 0,
                totalBadges: BADGE_DEFINITIONS.length
            };
        }

        const state = await readSnapshotAndState(pid);
        const totalXp = state.xpRecords.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
        const achMap = new Map(state.achRecords.map(a => [a.achievementId, a]));

        const completedSet = new Set(state.completedTopics);
        let completedFullSubjects = 0;
        Object.entries(courseData || {}).forEach(([, levels]) => {
            const ids = Object.values(levels).flat().map(t => t.id);
            if (ids.length > 0 && ids.every(id => completedSet.has(id))) completedFullSubjects++;
        });

        const bestQuizByTopic = new Map();
        let perfectQuizTopics = 0;
        state.quizList.forEach(item => {
            if (!item?.topicId) return;
            const prev = bestQuizByTopic.get(item.topicId) || 0;
            if (item.score > prev) bestQuizByTopic.set(item.topicId, item.score);
        });
        bestQuizByTopic.forEach(s => {
            if (s === 5) perfectQuizTopics++;
        });

        const reviewedCards = new Set();
        let masteredFlashcards = 0;
        state.flashcardRecs.forEach(r => {
            if (r?.kind === "review" && r.cardId) {
                reviewedCards.add(r.cardId);
                if (r.mastered) masteredFlashcards++;
            }
        });

        const validComps = state.compResults.filter(r => r && r.status === "completed");
        const dailyDates = new Set(
            validComps
                .filter(r => r.mode === "daily" && r.ranked && r.challengePeriod)
                .map(r => r.challengePeriod)
        );

        const ctx = {
            completedLessons: completedSet.size,
            distinctQuizTopics: bestQuizByTopic.size,
            perfectQuizTopics,
            completedFullSubjects,
            reviewedFlashcards: reviewedCards.size,
            masteredFlashcards,
            streak: state.streak,
            validCompetitions: validComps.length,
            distinctDailyChallenges: dailyDates.size,
            totalXp
        };

        const badgeProgress = BADGE_DEFINITIONS.map(b => {
            const unlockedRec = achMap.get(b.id) || null;
            const current = Math.min(b.required, Math.max(0, b.progress(ctx)));
            return {
                id: b.id,
                icon: b.icon,
                title: b.title,
                description: b.description,
                condition: b.condition,
                required: b.required,
                current: unlockedRec ? b.required : current,
                unlocked: Boolean(unlockedRec),
                unlockedAt: unlockedRec?.unlockedAt || null
            };
        });

        return {
            totalXp,
            levelInfo: getLevelInfo(totalXp),
            xpRecords: [...state.xpRecords].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
            achievements: [...state.achRecords],
            badgeProgress,
            streak: state.streak,
            unlockedCount: badgeProgress.filter(b => b.unlocked).length,
            totalBadges: BADGE_DEFINITIONS.length
        };
    }

    // Event wiring without wrapping existing functions
    integration.on("lessoncomplete", () => {
        const bridgeStatus = window.EduBotProgressBridge?.getStatus();
        if (bridgeStatus?.switching) return;
        const pid = bridgeStatus?.ownerId || profiles?.getActiveId();
        if (pid) checkLiveDailyGoalAndStreak(pid, { suppressToast: false });
    });

    integration.on("quizcomplete", () => {
        const bridgeStatus = window.EduBotProgressBridge?.getStatus();
        if (bridgeStatus?.switching) return;
        const pid = bridgeStatus?.ownerId || profiles?.getActiveId();
        if (pid) checkLiveDailyGoalAndStreak(pid, { suppressToast: false });
    });

    integration.on("flashcardscomplete", detail => {
        const bridgeStatus = window.EduBotProgressBridge?.getStatus();
        if (bridgeStatus?.switching) return;
        const pid = detail?.profileId || bridgeStatus?.ownerId || profiles?.getActiveId();
        if (pid) recordFlashcardSessionReward(pid, detail?.distinctCount || 0);
    });

    integration.on("smartlearningupdate", detail => {
        const bridgeStatus = window.EduBotProgressBridge?.getStatus();
        if (bridgeStatus?.switching) return;
        if (detail?.source === "flashcards") {
            const pid = bridgeStatus?.ownerId || profiles?.getActiveId();
            if (pid) grantEventsAndCheckBadges(pid, [], { suppressToast: false });
        }
    });

    // Reconcile existing profile(s) safely on startup without spam toasts
    (async function initReconcile() {
        try {
            const all = await profiles?.list();
            if (Array.isArray(all)) {
                for (const student of all) {
                    if (student?.id) {
                        await reconcileProfile(student.id, { suppressToast: true });
                    }
                }
            }
        } catch (error) {
            window.EduBotErrors?.record("Gamification Reconcile", error.message);
        }
    })();

    window.EduBotGamification = Object.freeze({
        LEVELS,
        BADGES: BADGE_DEFINITIONS,
        localDateKey,
        localWeekKey,
        getLevelInfo,
        reconcileProfile,
        checkLiveDailyGoalAndStreak,
        recordFlashcardSessionReward,
        recordCompetitionReward,
        getProfileSummary
    });

    console.log("EduBot Gamification Engine loaded.");
})();
