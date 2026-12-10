// ==========================================
// EDUBOT 2.0 - ACHIEVEMENTS & XP HISTORY
// ==========================================

(function () {
    "use strict";

    if (window.EduBotAchievements) return;

    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;
    const gamification = window.EduBotGamification;

    if (!profiles || !integration || !gamification) {
        console.error("Achievements dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("achievements-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "achievements-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    const state = {
        filter: "all", // all | unlocked | locked
        summary: null,
        loading: false,
        loadToken: 0
    };

    function formatDate(iso) {
        if (!iso) return "";
        const d = new Date(iso);
        return Number.isFinite(d.getTime()) ? d.toLocaleDateString() : "";
    }

    async function refresh() {
        const pid = profiles.getActiveId();
        const token = ++state.loadToken;
        state.loading = true;
        if (!page.hidden) render();

        try {
            if (pid) await gamification.reconcileProfile(pid, { suppressToast: true });
            const summary = await gamification.getProfileSummary(pid);
            if (token !== state.loadToken) return;
            state.summary = summary;
        } catch (error) {
            window.EduBotErrors?.record("Achievements Load", error.message);
        } finally {
            if (token === state.loadToken) {
                state.loading = false;
                if (!page.hidden) render();
            }
        }
    }

    function render() {
        const profile = profiles.getActive();
        const s = state.summary || {
            totalXp: 0,
            levelInfo: gamification.getLevelInfo(0),
            xpRecords: [],
            badgeProgress: [],
            streak: 0,
            unlockedCount: 0,
            totalBadges: gamification.BADGES.length
        };
        const lvl = s.levelInfo;
        const badges = s.badgeProgress.filter(b => {
            if (state.filter === "unlocked") return b.unlocked;
            if (state.filter === "locked") return !b.unlocked;
            return true;
        });

        const recentUnlocks = [...s.badgeProgress]
            .filter(b => b.unlocked && b.unlockedAt)
            .sort((a, b) => Date.parse(b.unlockedAt) - Date.parse(a.unlockedAt))
            .slice(0, 3);

        const nextMilestone = s.badgeProgress
            .filter(b => !b.unlocked)
            .sort((a, b) => (b.current / b.required) - (a.current / a.required))[0] || null;

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">GAMIFICATION &amp; MILESTONES</p>
                    <h2>🎖️ Achievements &amp; XP</h2>
                    <p>Earn XP from lessons, quiz improvements, flashcard sessions, daily study goals, and Quiz Arena challenges.</p>
                </div>
                <div class="sl-header-actions">
                    <button type="button" class="sl-btn" data-ach-nav="quiz-arena">⚔️ Quiz Arena</button>
                    <button type="button" class="sl-btn" data-ach-nav="leaderboard">🏆 Leaderboard</button>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>Create or select a student profile to track your personal level, XP rewards, and unlocked badges.</span>
                    <button type="button" class="sl-btn-sm" id="ach-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <section class="ach-hero-card">
                <div class="ach-student-row">
                    <div class="sw-avatar">${escape(profile?.avatar || "👤")}</div>
                    <div class="ach-level-meta">
                        <strong>${escape(profile?.name || "Student")} · Level ${lvl.level} — ${escape(lvl.title)}</strong>
                        <p>
                            ${lvl.isMax
                                ? `${lvl.xp} XP · Maximum level reached!`
                                : `${lvl.xp} XP · ${lvl.remainingXp} XP needed for Level ${lvl.level + 1} (${lvl.nextXp} XP)`
                            }
                        </p>
                        <div class="fc-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${lvl.progressPct}">
                            <div class="fc-progress-fill" style="width:${lvl.progressPct}%"></div>
                        </div>
                    </div>
                </div>
            </section>

            <div class="fc-stats-grid">
                <article class="fc-stat-card"><span>Total XP</span><strong>${s.totalXp}</strong></article>
                <article class="fc-stat-card"><span>Unlocked Badges</span><strong>${s.unlockedCount} / ${s.totalBadges}</strong></article>
                <article class="fc-stat-card"><span>Learning Streak</span><strong>${s.streak} day${s.streak === 1 ? "" : "s"}</strong></article>
                <article class="fc-stat-card">
                    <span>Next Milestone</span>
                    <strong>${nextMilestone ? `${escape(nextMilestone.icon)} ${escape(nextMilestone.title)}` : "All Unlocked!"}</strong>
                </article>
            </div>

            ${recentUnlocks.length ? `
                <section class="ach-recent-bar">
                    <strong>Recent Unlocks:</strong>
                    <div class="tutor-chip-row">
                        ${recentUnlocks.map(b => `<span class="sl-badge">${b.icon} ${escape(b.title)} (${formatDate(b.unlockedAt)})</span>`).join("")}
                    </div>
                </section>
            ` : ""}

            <div class="fc-mode-bar" role="group" aria-label="Badge filter">
                <span>Filter Badges:</span>
                ${[
                    { id: "all", label: `All (${s.badgeProgress.length})` },
                    { id: "unlocked", label: `Unlocked (${s.unlockedCount})` },
                    { id: "locked", label: `Locked (${s.totalBadges - s.unlockedCount})` }
                ].map(f => `
                    <button type="button" class="sl-chip-btn ${state.filter === f.id ? "active" : ""}" data-ach-filter="${f.id}" aria-pressed="${state.filter === f.id}">${f.label}</button>
                `).join("")}
            </div>

            ${!badges.length ? `
                <div class="sl-empty"><p>No badges match this filter.</p></div>
            ` : `
                <div class="ach-badge-grid">
                    ${badges.map(b => {
                        const pct = Math.min(100, Math.round((b.current / b.required) * 100));
                        return `
                            <article class="ach-badge-card ${b.unlocked ? "is-unlocked" : "is-locked"}">
                                <div class="ach-badge-top">
                                    <span class="ach-badge-icon">${b.icon}</span>
                                    <span class="sl-badge ${b.unlocked ? "sl-badge-math" : "sl-badge-neutral"}">
                                        ${b.unlocked ? `✓ Unlocked${b.unlockedAt ? ` · ${formatDate(b.unlockedAt)}` : ""}` : "🔒 Locked"}
                                    </span>
                                </div>
                                <h3>${escape(b.title)}</h3>
                                <p class="ach-badge-desc">${escape(b.description)}</p>
                                <p class="ach-badge-cond">Condition: ${escape(b.condition)}</p>
                                <div class="fc-progress-track">
                                    <div class="fc-progress-fill" style="width:${pct}%"></div>
                                </div>
                                <small class="ach-badge-prog">${b.current} / ${b.required}</small>
                            </article>
                        `;
                    }).join("")}
                </div>
            `}

            <section class="ach-history-section">
                <h3>XP Activity History (${s.xpRecords.length})</h3>
                ${!s.xpRecords.length ? `
                    <div class="sl-empty"><p>No XP rewards recorded yet. Complete a lesson or quiz to earn your first XP!</p></div>
                ` : `
                    <div class="mobile-table-scroll">
                        <table class="cg-table">
                            <thead>
                                <tr>
                                    <th>Activity</th>
                                    <th>Type</th>
                                    <th>XP</th>
                                    <th>Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${s.xpRecords.slice(0, 25).map(r => `
                                    <tr>
                                        <td>${escape(r.description)}</td>
                                        <td>${escape(r.eventType)}</td>
                                        <td><strong>+${r.amount} XP</strong></td>
                                        <td>${formatDate(r.date)}</td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                `}
            </section>
        `;
    }

    page.addEventListener("click", event => {
        const btn = event.target.closest("button");
        if (!btn) return;
        if (btn.id === "ach-open-profile") {
            window.EduBotProfileUI?.open();
        } else if (btn.dataset.achFilter) {
            state.filter = btn.dataset.achFilter;
            render();
        } else if (btn.dataset.achNav) {
            integration.navigate(btn.dataset.achNav);
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "achievements") refresh();
    });

    integration.on("gamificationupdate", () => {
        if (!page.hidden) refresh();
    });

    document.addEventListener("edubot:profilechange", () => {
        if (!page.hidden) refresh();
    });

    window.EduBotAchievements = Object.freeze({
        open: () => {
            integration.navigate("achievements");
            return refresh();
        },
        refresh
    });

    console.log("EduBot Achievements module loaded.");
})();
