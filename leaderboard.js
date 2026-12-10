// ==========================================
// EDUBOT 2.0 - LOCAL LEADERBOARD
// ==========================================

(function () {
    "use strict";

    if (window.EduBotLeaderboard) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;
    const gamification = window.EduBotGamification;

    if (!db || !profiles || !integration || !gamification) {
        console.error("Leaderboard dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("leaderboard-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "leaderboard-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    const state = {
        mode: "xp", // xp | daily | weekly | points
        period: "all", // today | week | all
        data: null,
        loading: false,
        loadToken: 0
    };

    function formatDuration(ms) {
        if (!Number.isFinite(ms)) return "—";
        const sec = Math.max(0, Math.round(ms / 1000));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return m > 0 ? `${m}m ${s}s` : `${s}s`;
    }

    function matchesDateFilter(isoOrDate, period) {
        if (period === "all") return true;
        if (!isoOrDate) return false;
        const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
            ? new Date(`${isoOrDate}T12:00:00`)
            : new Date(isoOrDate);
        if (!Number.isFinite(d.getTime())) return false;
        const dateKey = gamification.localDateKey(d);
        if (period === "today") return dateKey === gamification.localDateKey();
        if (period === "week") {
            const weekStart = gamification.localWeekKey();
            return dateKey >= weekStart;
        }
        return true;
    }

    function assignSharedRanks(rows, isEqualFn) {
        let currentRank = 1;
        return rows.map((row, idx) => {
            if (idx > 0 && !isEqualFn(rows[idx - 1], row)) {
                currentRank = idx + 1;
            }
            return { ...row, rank: currentRank };
        });
    }

    async function computeRankings(mode = state.mode, period = state.period) {
        const allProfiles = (await profiles.list()) || [];
        const [allXp, allCompResults] = await Promise.all([
            db.getAll("xpHistory"),
            db.getAll("competitionResults")
        ]);

        const xpByProfile = new Map();
        const totalXpByProfile = new Map();
        (allXp || []).forEach(ev => {
            if (!ev || !ev.profileId || !Number.isFinite(ev.amount)) return;
            totalXpByProfile.set(ev.profileId, (totalXpByProfile.get(ev.profileId) || 0) + ev.amount);
            if (matchesDateFilter(ev.date, period)) {
                xpByProfile.set(ev.profileId, (xpByProfile.get(ev.profileId) || 0) + ev.amount);
            }
        });

        const completedByProfile = new Map();
        const unrankedPractice = [];
        (allCompResults || []).forEach(res => {
            if (!res || !res.profileId || res.status !== "completed") return;
            if (!completedByProfile.has(res.profileId)) completedByProfile.set(res.profileId, []);
            completedByProfile.get(res.profileId).push(res);

            if ((mode === "daily" || mode === "weekly") && res.mode === mode && !res.ranked) {
                const matchPeriod = mode === "daily"
                    ? (period === "today" ? res.challengePeriod === gamification.localDateKey() : matchesDateFilter(res.challengePeriod, period))
                    : (period === "week" ? res.challengePeriod === gamification.localWeekKey() : matchesDateFilter(res.challengePeriod, period));
                if (matchPeriod) {
                    const prof = allProfiles.find(p => p.id === res.profileId);
                    unrankedPractice.push({
                        name: prof?.name || "Student",
                        avatar: prof?.avatar || "👤",
                        correctCount: res.correctCount,
                        questionCount: res.questionCount,
                        durationMs: res.durationMs,
                        challengePeriod: res.challengePeriod
                    });
                }
            }
        });

        let rankedRows = [];

        if (mode === "xp") {
            const raw = allProfiles.map(p => {
                const totalXp = totalXpByProfile.get(p.id) || 0;
                const periodXp = xpByProfile.get(p.id) || 0;
                const comps = (completedByProfile.get(p.id) || []).filter(c => matchesDateFilter(c.completedAt || c.createdAt, period));
                const compPts = comps.reduce((s, c) => s + (c.score || 0), 0);
                const totC = comps.reduce((s, c) => s + (c.correctCount || 0), 0);
                const totQ = comps.reduce((s, c) => s + (c.questionCount || 0), 0);
                return {
                    profileId: p.id,
                    name: p.name,
                    avatar: p.avatar || "👤",
                    levelInfo: gamification.getLevelInfo(totalXp),
                    xp: periodXp,
                    totalXp,
                    competitionPoints: compPts,
                    accuracy: totQ > 0 ? Math.round((totC / totQ) * 100) : null,
                    challenges: comps.length
                };
            });
            raw.sort((a, b) => b.xp - a.xp || b.totalXp - a.totalXp || a.name.localeCompare(b.name));
            rankedRows = assignSharedRanks(raw, (a, b) => a.xp === b.xp);
        } else if (mode === "points") {
            const raw = allProfiles.map(p => {
                const totalXp = totalXpByProfile.get(p.id) || 0;
                const comps = (completedByProfile.get(p.id) || []).filter(c => matchesDateFilter(c.completedAt || c.createdAt, period));
                const compPts = comps.reduce((s, c) => s + (c.score || 0), 0);
                const totC = comps.reduce((s, c) => s + (c.correctCount || 0), 0);
                const totQ = comps.reduce((s, c) => s + (c.questionCount || 0), 0);
                return {
                    profileId: p.id,
                    name: p.name,
                    avatar: p.avatar || "👤",
                    levelInfo: gamification.getLevelInfo(totalXp),
                    xp: totalXp,
                    competitionPoints: compPts,
                    accuracy: totQ > 0 ? Math.round((totC / totQ) * 100) : null,
                    challenges: comps.length
                };
            }).filter(r => r.challenges > 0 || allProfiles.length === 1);
            raw.sort((a, b) => b.competitionPoints - a.competitionPoints || (b.accuracy || 0) - (a.accuracy || 0) || a.name.localeCompare(b.name));
            rankedRows = assignSharedRanks(raw, (a, b) => a.competitionPoints === b.competitionPoints);
        } else {
            // Daily or Weekly official ranked challenge attempts ONLY
            const todayKey = gamification.localDateKey();
            const weekKey = gamification.localWeekKey();

            const raw = allProfiles.map(p => {
                const totalXp = totalXpByProfile.get(p.id) || 0;
                const allComps = completedByProfile.get(p.id) || [];
                const official = allComps.filter(c => {
                    if (c.mode !== mode || !c.ranked) return false;
                    if (mode === "daily") {
                        if (period === "today") return c.challengePeriod === todayKey;
                        if (period === "week") return c.challengePeriod >= weekKey;
                        return true;
                    }
                    // weekly
                    if (period === "week") return c.challengePeriod === weekKey;
                    if (period === "today") return matchesDateFilter(c.completedAt || c.createdAt, "today");
                    return true;
                });

                if (!official.length) return null;
                // Pick best official attempt (higher correctCount, then lower durationMs)
                const best = [...official].sort((a, b) =>
                    b.correctCount - a.correctCount || a.durationMs - b.durationMs
                )[0];

                return {
                    profileId: p.id,
                    name: p.name,
                    avatar: p.avatar || "👤",
                    levelInfo: gamification.getLevelInfo(totalXp),
                    xp: totalXp,
                    competitionPoints: best.score,
                    correctCount: best.correctCount,
                    questionCount: best.questionCount,
                    durationMs: best.durationMs,
                    accuracy: best.accuracy,
                    challenges: official.length,
                    challengePeriod: best.challengePeriod
                };
            }).filter(Boolean);

            raw.sort((a, b) =>
                b.correctCount - a.correctCount ||
                a.durationMs - b.durationMs ||
                a.name.localeCompare(b.name)
            );
            rankedRows = assignSharedRanks(raw, (a, b) => a.correctCount === b.correctCount && a.durationMs === b.durationMs);
        }

        return {
            profilesCount: allProfiles.length,
            rows: rankedRows,
            unrankedPractice: unrankedPractice.sort((a, b) => b.correctCount - a.correctCount || a.durationMs - b.durationMs).slice(0, 10)
        };
    }

    async function refresh() {
        const token = ++state.loadToken;
        state.loading = true;
        if (!page.hidden) render();

        try {
            const data = await computeRankings(state.mode, state.period);
            if (token !== state.loadToken) return;
            state.data = data;
        } catch (error) {
            window.EduBotErrors?.record("Leaderboard Load", error.message);
        } finally {
            if (token === state.loadToken) {
                state.loading = false;
                if (!page.hidden) render();
            }
        }
    }

    function render() {
        const activeId = profiles.getActiveId();
        const data = state.data || { profilesCount: 0, rows: [], unrankedPractice: [] };
        const rows = data.rows || [];
        const myRow = activeId ? rows.find(r => r.profileId === activeId) : null;
        const topThree = rows.slice(0, 3);
        const isChallengeMode = state.mode === "daily" || state.mode === "weekly";

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">DEVICE RANKINGS</p>
                    <h2>🏆 Leaderboard</h2>
                    <p>Local Leaderboard — students on this device. Aggregated from verified local learning XP and completed challenges.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill">● Local Leaderboard — students on this device</span>
                </div>
            </div>

            <div class="lb-rank-banner">
                ${myRow ? `
                    <strong>${escape(myRow.avatar)} Your Rank: #${myRow.rank} of ${rows.length}</strong>
                    <span>${isChallengeMode
                        ? `${myRow.correctCount}/${myRow.questionCount} correct · ${formatDuration(myRow.durationMs)}`
                        : state.mode === "xp"
                            ? `${myRow.xp} XP · Level ${myRow.levelInfo.level} (${escape(myRow.levelInfo.title)})`
                            : `${myRow.competitionPoints} pts · ${myRow.challenges} challenge(s)`
                    }</span>
                ` : `
                    <strong>${activeId ? "Not ranked for this filter yet" : "No active student selected"}</strong>
                    <span>${activeId ? "Complete an eligible activity or official challenge to appear in this ranking." : "Create or switch to a student profile to track your rank."}</span>
                `}
            </div>

            <div class="lb-filters-panel">
                <div class="lb-filter-group" role="group" aria-label="Ranking mode">
                    ${[
                        { id: "xp", label: "Overall XP" },
                        { id: "daily", label: "Daily Challenge" },
                        { id: "weekly", label: "Weekly Challenge" },
                        { id: "points", label: "Competition Points" }
                    ].map(m => `
                        <button type="button" class="sl-chip-btn ${state.mode === m.id ? "active" : ""}" data-lb-mode="${m.id}" aria-pressed="${state.mode === m.id}">${m.label}</button>
                    `).join("")}
                </div>

                <div class="lb-filter-group" role="group" aria-label="Time period">
                    ${[
                        { id: "today", label: "Today" },
                        { id: "week", label: "This Week" },
                        { id: "all", label: "All Time" }
                    ].map(p => `
                        <button type="button" class="sl-chip-btn ${state.period === p.id ? "active" : ""}" data-lb-period="${p.id}" aria-pressed="${state.period === p.id}">${p.label}</button>
                    `).join("")}
                </div>
            </div>

            ${data.profilesCount <= 1 ? `
                <div class="sl-notice-banner">
                    <span>Only ${data.profilesCount} local student profile exists on this device. Add another student profile in Switch Student to compare rankings!</span>
                </div>
            ` : ""}

            ${state.loading ? `<div class="sl-empty"><p>Calculating local rankings...</p></div>` : ""}

            ${!state.loading && !rows.length ? `
                <div class="sl-empty">
                    <h3>No rankings recorded for this filter</h3>
                    <p>${isChallengeMode ? "No official ranked attempts match this challenge and time period yet." : "Complete lessons, quizzes, or challenges to earn XP and points."}</p>
                    <button type="button" class="sl-btn sl-btn-primary" id="lb-go-arena">Open Quiz Arena</button>
                </div>
            ` : ""}

            ${!state.loading && topThree.length ? `
                <section class="lb-podium-grid" aria-label="Top three students">
                    ${topThree.map(r => `
                        <article class="lb-podium-card ${r.profileId === activeId ? "is-current-student" : ""}">
                            <span class="lb-rank-medal">${r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : "🥉"} Rank #${r.rank}</span>
                            <div class="lb-podium-avatar">${escape(r.avatar)}</div>
                            <h3>${escape(r.name)}</h3>
                            <small>Level ${r.levelInfo.level} · ${escape(r.levelInfo.title)}</small>
                            <strong>${isChallengeMode
                                ? `${r.correctCount}/${r.questionCount} (${formatDuration(r.durationMs)})`
                                : state.mode === "xp"
                                    ? `${r.xp} XP`
                                    : `${r.competitionPoints} pts`
                            }</strong>
                        </article>
                    `).join("")}
                </section>

                <div class="lb-table-card mobile-table-scroll">
                    <table class="cg-table">
                        <thead>
                            <tr>
                                <th>Rank</th>
                                <th>Student</th>
                                <th>Level</th>
                                <th>${isChallengeMode ? "Score" : "XP"}</th>
                                <th>Comp. Points</th>
                                <th>${isChallengeMode ? "Time" : "Accuracy"}</th>
                                <th>Challenges</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rows.map(r => `
                                <tr class="${r.profileId === activeId ? "is-current-student" : ""}">
                                    <td><strong>#${r.rank}</strong></td>
                                    <td>${escape(r.avatar)} ${escape(r.name)} ${r.profileId === activeId ? `<span class="sl-badge">You</span>` : ""}</td>
                                    <td>Lv ${r.levelInfo.level} · ${escape(r.levelInfo.title)}</td>
                                    <td><strong>${isChallengeMode ? `${r.correctCount}/${r.questionCount}` : `${r.xp} XP`}</strong></td>
                                    <td>${r.competitionPoints} pts</td>
                                    <td>${isChallengeMode ? formatDuration(r.durationMs) : (r.accuracy !== null ? `${r.accuracy}%` : "—")}</td>
                                    <td>${r.challenges}</td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            ` : ""}

            ${!state.loading && isChallengeMode && data.unrankedPractice.length ? `
                <section class="lb-unranked-section">
                    <h3>Unranked Practice Attempts (Separate from Official Rank)</h3>
                    <div class="mobile-table-scroll">
                        <table class="cg-table">
                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Period</th>
                                    <th>Score</th>
                                    <th>Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${data.unrankedPractice.map(u => `
                                    <tr>
                                        <td>${escape(u.avatar)} ${escape(u.name)}</td>
                                        <td>${escape(u.challengePeriod)}</td>
                                        <td>${u.correctCount}/${u.questionCount}</td>
                                        <td>${formatDuration(u.durationMs)}</td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                </section>
            ` : ""}
        `;
    }

    page.addEventListener("click", event => {
        const btn = event.target.closest("button");
        if (!btn) return;
        if (btn.dataset.lbMode) {
            state.mode = btn.dataset.lbMode;
            if (state.mode === "daily" && state.period === "all") state.period = "today";
            if (state.mode === "weekly" && state.period === "today") state.period = "week";
            refresh();
        } else if (btn.dataset.lbPeriod) {
            state.period = btn.dataset.lbPeriod;
            refresh();
        } else if (btn.id === "lb-go-arena") {
            integration.navigate("quiz-arena");
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "leaderboard") refresh();
    });

    integration.on("gamificationupdate", () => {
        if (!page.hidden) refresh();
    });

    document.addEventListener("edubot:profilechange", () => {
        if (!page.hidden) refresh();
    });

    window.EduBotLeaderboard = Object.freeze({
        open: () => {
            integration.navigate("leaderboard");
            return refresh();
        },
        getRankings: (mode = "xp", period = "all") => computeRankings(mode, period)
    });

    console.log("EduBot Leaderboard module loaded.");
})();
