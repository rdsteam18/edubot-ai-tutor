(function () {
    "use strict";

    if (window.EduBotWorkspace) return;

    const engine = window.EduBotPersonalization;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!engine || !profiles || !integration) {
        throw new Error(
            "Student workspace dependencies missing."
        );
    }

    const home = document.getElementById("home-page");

    if (!home) {
        throw new Error("Home workspace missing.");
    }

    const escape = integration.escapeHTML;

    const GOALS = [3, 5, 10];

    let recommendations = [];
    let goalBusy = false;
    let syncingGoal = false;
    let renderScheduled = false;
    let smartStats = {
        profileId: null,
        bookmarks: 0,
        due: 180,
        mastered: 0
    };
    let competeStats = {
        profileId: null,
        level: 1,
        levelTitle: "Beginner",
        xp: 0,
        progressPct: 0,
        remainingXp: 100,
        isMax: false,
        rank: null,
        latestBadge: "None yet",
        dailyStatus: "Available"
    };
    let prodStats = {
        profileId: null,
        todayPending: 0,
        todayCompleted: 0,
        focusMinutes: 0,
        noteCount: 0
    };

    const icons = {
        "Maths": "🧮",
        "Science": "🔬",
        "English": "📚",
        "Computer Science": "💻",
        "Social Science": "🌍",
        "Financial Literacy": "💰",
        "Logical Reasoning": "🧠",
        "AI & Technology": "🤖",
        "Communication Skills": "🗣️"
    };

    const workspace = document.createElement("div");

    workspace.id = "student-workspace";
    workspace.className = "student-workspace";

    const existingDashboard = document.getElementById(
        "personal-dashboard"
    );

    document.addEventListener("edubot:smartlearningupdate", refreshSmartLearningStats);
    document.addEventListener("edubot:productivityupdate", refreshProductivityStats);
    integration.on("gamificationupdate", refreshCompeteGrowStats);
    integration.on("pagechange", detail => {
        if (detail?.page === "home") {
            refreshSmartLearningStats();
            refreshCompeteGrowStats();
            refreshProductivityStats();
        }
    });

    if (existingDashboard) {
        existingDashboard.after(workspace);
    } else {
        home.prepend(workspace);
    }

    function toast(message) {

        window.EduBotLayout?.showToast(message);

    }

    function profileHTML(profile) {

        const subjects = engine.getPreferredSubjects(
            profile
        );

        const manualPreferences =
            Array.isArray(profile.preferredSubjects) &&
            profile.preferredSubjects.length > 0;

        return `
            <section class="sw-panel">

                <div class="sw-profile">

                    <div class="sw-avatar">
                        ${escape(profile.avatar || "👤")}
                    </div>

                    <div class="sw-profile-info">

                        <div class="sw-eyebrow">
                            ACTIVE STUDENT PROFILE
                        </div>

                        <h3>
                            ${escape(profile.name)}
                        </h3>

                        <p class="sw-description">
                            ${escape(
                                profile.educationLevel ||
                                "Student"
                            )}
                            ${profile.course
                                ? " · " + escape(profile.course)
                                : ""}
                        </p>

                        <p class="sw-description">
                            Preferred language:
                            ${escape(
                                profile.language || "Hinglish"
                            )}
                        </p>

                    </div>

                    <div class="sw-profile-actions">

                        <button
                            type="button"
                            class="sw-button"
                            data-sw-action="edit-profile"
                        >
                            Edit Profile
                        </button>

                        <button
                            type="button"
                            class="sw-button"
                            data-sw-action="switch-profile"
                        >
                            Switch Student
                        </button>

                    </div>

                </div>

                <div class="sw-preferences">

                    ${subjects.map(subject => `
                        <span class="sw-chip">
                            ${icons[subject] || "📘"}
                            ${escape(subject)}
                        </span>
                    `).join("")}

                </div>

                <p class="sw-note">
                    ${manualPreferences
                        ? "Based on your selected subjects."
                        : "Suggested subjects based on your education level."}
                </p>

            </section>
        `;

    }

    function recommendationHTML() {

        recommendations = engine.getRecommendations(6);

        return `
            <section class="sw-panel">

                <div class="sw-panel-heading">

                    <h3>Recommended for You</h3>

                    <p class="sw-description">
                        Your next learning activities,
                        based on progress and interests.
                    </p>

                </div>

                <div class="sw-recommendations">

                    ${recommendations.map(
                        (item, index) => `

                        <button
                            type="button"
                            class="sw-recommendation"
                            data-sw-recommendation="${index}"
                        >

                            <span class="sw-rec-icon">
                                ${icons[item.subject] || "📘"}
                            </span>

                            <span class="sw-rec-meta">
                                ${escape(item.subject)}
                                ·
                                ${escape(item.level)}
                            </span>

                            <strong>
                                ${escape(item.title)}
                            </strong>

                            <span class="sw-rec-reason">
                                ${escape(item.reason)}
                            </span>

                            <span class="sw-rec-action">
                                ${item.action === "quiz"
                                    ? "Start Quiz"
                                    : item.category === "revision"
                                        ? "Revise Topic"
                                        : item.category === "resume"
                                            ? "Continue Learning"
                                            : "Start Learning"}
                                →
                            </span>

                        </button>

                    `).join("")}

                </div>

                ${recommendations.length === 0
                    ? `
                        <div class="sw-empty">
                            No recommendations available.
                        </div>
                    `
                    : ""}

            </section>
        `;

    }

    function insightsHTML() {

        const insights = engine.getLearningInsights();

        return `
            <section class="sw-panel">

                <div class="sw-panel-heading">

                    <h3>Your Learning Insights</h3>

                    <p class="sw-description">
                        Understand your strengths and
                        areas that need improvement.
                    </p>

                </div>

                <div class="sw-insight-grid">

                    <div class="sw-insight">

                        <span>🏆 Strongest Subject</span>

                        <strong>
                            ${insights.strongestSubject
                                ? escape(
                                    insights.strongestSubject.subject
                                )
                                : "Not assessed"}
                        </strong>

                        <span>
                            ${insights.strongestSubject
                                ? insights.strongestSubject.mastery +
                                  "% estimated mastery"
                                : "Attempt a quiz to get insights."}
                        </span>

                    </div>

                    <div class="sw-insight">

                        <span>🎯 Lowest Assessed Mastery</span>

                        <strong>
                            ${insights.weakestSubject
                                ? escape(
                                    insights.weakestSubject.subject
                                )
                                : "Not assessed"}
                        </strong>

                        <span>
                            ${insights.weakestSubject
                                ? insights.weakestSubject.mastery +
                                  "% estimated mastery"
                                : "More learning data required."}
                        </span>

                    </div>

                    <div class="sw-insight">

                        <span>🔄 Revision Topics</span>

                        <strong>
                            ${insights.weakTopics} topics
                        </strong>

                        <span>
                            Latest quiz score below 80%.
                        </span>

                    </div>

                </div>

            </section>
        `;

    }

    function goalHTML(profile) {

        const goal = GOALS.includes(profile.dailyGoal)
            ? profile.dailyGoal
            : 5;

        const count =
            window.EduBotDashboard?.getDailyCount() || 0;

        const percentage = Math.min(
            100,
            Math.round(count / goal * 100)
        );

        return `
            <section class="sw-panel">

                <div class="sw-panel-heading">

                    <h3>Personal Daily Target</h3>

                    <p class="sw-description">
                        ${count} of ${goal}
                        learning activities completed today.
                    </p>

                </div>

                <div
                    class="sw-track"
                    role="progressbar"
                    aria-label="Daily learning target"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow="${percentage}"
                >

                    <div
                        class="sw-fill"
                        style="width:${percentage}%"
                    ></div>

                </div>

                <div class="sw-goal-options">

                    ${GOALS.map(value => `

                        <button
                            type="button"
                            class="sw-button sw-goal-option ${
                                value === goal ? "active" : ""
                            }"
                            data-sw-goal="${value}"
                            aria-pressed="${value === goal}"
                            ${goalBusy ? "disabled" : ""}
                        >
                            ${value} activities
                        </button>

                    `).join("")}

                </div>

                <p class="sw-note">
                    ${count >= goal
                        ? "Daily learning target achieved!"
                        : `${goal - count} more activities to reach your target.`}
                </p>

            </section>
        `;

    }

    function subjectHTML() {

        const subjects = engine.getSubjectAnalysis();

        return `
            <section class="sw-panel">

                <div class="sw-panel-heading">

                    <h3>Subject Performance</h3>

                    <p class="sw-description">
                        Track your learning and
                        estimated subject mastery.
                    </p>

                </div>

                <div class="sw-subject-list">

                    ${subjects.map(subject => {

                        const value =
                            subject.mastery === null
                                ? subject.completion
                                : subject.mastery;

                        return `

                            <div class="sw-subject-row">

                                <div class="sw-subject-info">

                                    <div class="sw-subject-title">

                                        <strong>
                                            ${icons[subject.subject] || "📘"}
                                            ${escape(subject.subject)}
                                        </strong>

                                        <span>
                                            ${subject.completed}/${subject.totalTopics}
                                            lessons
                                        </span>

                                    </div>

                                    <div
                                        class="sw-track"
                                        role="progressbar"
                                        aria-label="${escape(subject.subject)} ${
                                            subject.mastery === null
                                                ? "completion"
                                                : "estimated mastery"
                                        }"
                                        aria-valuemin="0"
                                        aria-valuemax="100"
                                        aria-valuenow="${value}"
                                    >

                                        <div
                                            class="sw-fill ${
                                                subject.mastery !== null &&
                                                subject.mastery < 60
                                                    ? "needs-practice"
                                                    : ""
                                            }"
                                            style="width:${value}%"
                                        ></div>

                                    </div>

                                </div>

                                <div class="sw-subject-score">

                                    ${subject.mastery === null
                                        ? `${subject.completion}%`
                                        : `${subject.mastery}%`}

                                    <small>
                                        ${subject.mastery === null
                                            ? "Completion"
                                            : escape(subject.status)}
                                    </small>

                                </div>

                            </div>

                        `;

                    }).join("")}

                </div>

                <p class="sw-note">
                    Estimated mastery combines 40%
                    lesson completion and 60% quiz accuracy.
                    Subjects without quiz attempts display
                    lesson completion instead.
                </p>

            </section>
        `;

    }

    function competeGrowHTML() {

        return `
            <section class="sw-panel sw-smart-learning">

                <div class="sw-panel-heading">

                    <h3>Compete &amp; Grow</h3>

                    <p class="sw-description">
                        Level ${competeStats.level} · ${escape(competeStats.levelTitle)} ·
                        ${competeStats.xp} XP
                        ${competeStats.isMax
                            ? "(Max level)"
                            : `(${competeStats.remainingXp} XP to next level)`}
                    </p>

                </div>

                <div
                    class="sw-track"
                    role="progressbar"
                    aria-label="Student XP level progress"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow="${competeStats.progressPct}"
                >
                    <div
                        class="sw-fill"
                        id="sw-cg-fill"
                        style="width:${competeStats.progressPct}%"
                    ></div>
                </div>

                <div class="sw-compete-grid">

                    <div class="sw-sl-stat">
                        <span>Current Level</span>
                        <strong id="sw-cg-level">Lv ${competeStats.level}</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Total XP · Rank</span>
                        <strong id="sw-cg-xp">${competeStats.xp} XP${competeStats.rank ? ` · #${competeStats.rank}` : ""}</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Latest Badge</span>
                        <strong id="sw-cg-badge">${escape(competeStats.latestBadge)}</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Daily Challenge</span>
                        <strong id="sw-cg-daily">${escape(competeStats.dailyStatus)}</strong>
                    </div>

                </div>

                <div class="sw-compete-actions">

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-daily-challenge="true"
                    >
                        <span class="sw-sl-icon">📅</span>
                        <span>
                            <strong>Daily Challenge</strong>
                            <small>${escape(competeStats.dailyStatus)}</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="quiz-arena"
                    >
                        <span class="sw-sl-icon">⚔️</span>
                        <span>
                            <strong>Open Quiz Arena</strong>
                            <small>Timed battles</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="leaderboard"
                    >
                        <span class="sw-sl-icon">🏆</span>
                        <span>
                            <strong>View Leaderboard</strong>
                            <small>Local rankings</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="achievements"
                    >
                        <span class="sw-sl-icon">🎖️</span>
                        <span>
                            <strong>View Achievements</strong>
                            <small>Badges &amp; XP history</small>
                        </span>
                    </button>

                </div>

            </section>
        `;

    }

    async function refreshCompeteGrowStats() {

        const pid = profiles.getActive()?.id || null;
        if (!pid || !window.EduBotGamification) return;

        try {

            const [sum, lb, compRecs] = await Promise.all([
                window.EduBotGamification.getProfileSummary(pid),
                window.EduBotLeaderboard?.getRankings("xp", "all"),
                window.EduBotDB?.getProfileRecords("competitionResults", pid)
            ]);

            if ((profiles.getActive()?.id || null) !== pid) return;

            const today = window.EduBotGamification.localDateKey();
            const dailyDone = (compRecs || []).some(r =>
                r && r.mode === "daily" && r.challengePeriod === today && r.ranked === true
            );

            const myRank = lb?.rows?.find(r => r.profileId === pid)?.rank || null;
            const latestUnlocked = (sum.badgeProgress || [])
                .filter(b => b.unlocked && b.unlockedAt)
                .sort((a, b) => Date.parse(b.unlockedAt) - Date.parse(a.unlockedAt))[0];

            competeStats = {
                profileId: pid,
                level: sum.levelInfo.level,
                levelTitle: sum.levelInfo.title,
                xp: sum.levelInfo.xp,
                progressPct: sum.levelInfo.progressPct,
                remainingXp: sum.levelInfo.remainingXp,
                isMax: sum.levelInfo.isMax,
                rank: myRank,
                latestBadge: latestUnlocked ? `${latestUnlocked.icon} ${latestUnlocked.title}` : "None yet",
                dailyStatus: dailyDone ? "Completed Today" : "Available"
            };

            const lvlEl = document.getElementById("sw-cg-level");
            const xpEl = document.getElementById("sw-cg-xp");
            const bEl = document.getElementById("sw-cg-badge");
            const dEl = document.getElementById("sw-cg-daily");
            const fEl = document.getElementById("sw-cg-fill");
            if (lvlEl) lvlEl.textContent = `Lv ${competeStats.level}`;
            if (xpEl) xpEl.textContent = `${competeStats.xp} XP${competeStats.rank ? ` · #${competeStats.rank}` : ""}`;
            if (bEl) bEl.textContent = competeStats.latestBadge;
            if (dEl) dEl.textContent = competeStats.dailyStatus;
            if (fEl) fEl.style.width = `${competeStats.progressPct}%`;

        } catch (_) {}

    }

    function smartLearningHTML() {

        return `
            <section class="sw-panel sw-smart-learning">

                <div class="sw-panel-heading">

                    <h3>Smart Learning Tools</h3>

                    <p class="sw-description">
                        Offline concept help, structured study notes,
                        and spaced-repetition flashcards.
                    </p>

                </div>

                <div class="sw-sl-stats">

                    <div class="sw-sl-stat">
                        <span>Bookmarked Resources</span>
                        <strong id="sw-stat-bookmarks">${smartStats.bookmarks}</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Flashcards Due</span>
                        <strong id="sw-stat-due">${smartStats.due}</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Mastered Flashcards</span>
                        <strong id="sw-stat-mastered">${smartStats.mastered}</strong>
                    </div>

                </div>

                <div class="sw-sl-actions">

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="tutor"
                    >
                        <span class="sw-sl-icon">🤖</span>
                        <span>
                            <strong>Ask Smart Tutor</strong>
                            <small>Concepts &amp; math solver</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="library"
                    >
                        <span class="sw-sl-icon">📚</span>
                        <span>
                            <strong>Explore Study Library</strong>
                            <small>Notes, formulas &amp; PDF print</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="flashcards"
                    >
                        <span class="sw-sl-icon">🗂️</span>
                        <span>
                            <strong>Review Flashcards</strong>
                            <small>Active recall &amp; custom decks</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="pdf-studio"
                    >
                        <span class="sw-sl-icon">📄</span>
                        <span>
                            <strong>Open PDF Studio</strong>
                            <small>Local PDFs &amp; linked notes</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="photo-solver"
                    >
                        <span class="sw-sl-icon">📷</span>
                        <span>
                            <strong>Open Photo Solver</strong>
                            <small>Image-assisted solver</small>
                        </span>
                    </button>

                </div>

            </section>
        `;

    }

    function productivityHTML() {

        return `
            <section class="sw-panel sw-smart-learning">

                <div class="sw-panel-heading">

                    <h3>Productivity</h3>

                    <p class="sw-description">
                        Plan today's tasks, stay focused offline, organize study notes, and earn completion certificates.
                    </p>

                </div>

                <div class="sw-compete-grid">

                    <div class="sw-sl-stat">
                        <span>Today's Tasks</span>
                        <strong id="sw-prod-tasks">${prodStats.todayPending} due · ${prodStats.todayCompleted} done</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Focused Today</span>
                        <strong id="sw-prod-focus">${prodStats.focusMinutes} min</strong>
                    </div>

                    <div class="sw-sl-stat">
                        <span>Personal Notes</span>
                        <strong id="sw-prod-notes">${prodStats.noteCount}</strong>
                    </div>

                </div>

                <div class="sw-compete-actions">

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="planner"
                    >
                        <span class="sw-sl-icon">📅</span>
                        <span>
                            <strong>Study Planner</strong>
                            <small>Tasks &amp; calendar</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="focus"
                    >
                        <span class="sw-sl-icon">⏱️</span>
                        <span>
                            <strong>Start Focus Timer</strong>
                            <small>Pomodoro &amp; analytics</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-prod-action="new-note"
                    >
                        <span class="sw-sl-icon">📝</span>
                        <span>
                            <strong>Create Note</strong>
                            <small>Personal study notebook</small>
                        </span>
                    </button>

                    <button
                        type="button"
                        class="sw-sl-card-btn"
                        data-sw-nav="certificates"
                    >
                        <span class="sw-sl-icon">🎓</span>
                        <span>
                            <strong>Certificates</strong>
                            <small>Verified local awards</small>
                        </span>
                    </button>

                </div>

            </section>
        `;

    }

    async function refreshProductivityStats() {

        const pid = profiles.getActive()?.id || null;
        if (!pid) return;

        try {

            const [taskCounts, focusMins, noteCount] = await Promise.all([
                window.EduBotPlanner?.getDashboardCounts
                    ? window.EduBotPlanner.getDashboardCounts(pid)
                    : { todayPending: 0, todayCompleted: 0 },
                window.EduBotFocus?.getTodayMinutes
                    ? window.EduBotFocus.getTodayMinutes(pid)
                    : 0,
                window.EduBotNotes?.getNoteCount
                    ? window.EduBotNotes.getNoteCount(pid)
                    : 0
            ]);

            if ((profiles.getActive()?.id || null) !== pid) return;

            prodStats = {
                profileId: pid,
                todayPending: taskCounts?.todayPending || 0,
                todayCompleted: taskCounts?.todayCompleted || 0,
                focusMinutes: focusMins || 0,
                noteCount: noteCount || 0
            };

            const tEl = document.getElementById("sw-prod-tasks");
            const fEl = document.getElementById("sw-prod-focus");
            const nEl = document.getElementById("sw-prod-notes");
            if (tEl) tEl.textContent = `${prodStats.todayPending} due · ${prodStats.todayCompleted} done`;
            if (fEl) fEl.textContent = `${prodStats.focusMinutes} min`;
            if (nEl) nEl.textContent = String(prodStats.noteCount);

        } catch (_) {}

    }

    async function refreshSmartLearningStats() {

        const profile = profiles.getActive();
        const pid = profile?.id || null;

        try {

            const bookmarks = pid && window.EduBotStudyLibrary?.getBookmarkCount
                ? await window.EduBotStudyLibrary.getBookmarkCount(pid)
                : 0;

            const fc = window.EduBotFlashcards?.getSummaryStats
                ? await window.EduBotFlashcards.getSummaryStats(pid)
                : { due: 180, mastered: 0 };

            if ((profiles.getActive()?.id || null) !== pid) return;

            smartStats = {
                profileId: pid,
                bookmarks,
                due: fc.due,
                mastered: fc.mastered
            };

            const bEl = document.getElementById("sw-stat-bookmarks");
            const dEl = document.getElementById("sw-stat-due");
            const mEl = document.getElementById("sw-stat-mastered");
            if (bEl) bEl.textContent = String(smartStats.bookmarks);
            if (dEl) dEl.textContent = String(smartStats.due);
            if (mEl) mEl.textContent = String(smartStats.mastered);

        } catch (_) {
            // Keep existing cached values on transient DB read failure.
        }

    }

    function render() {

        if (
            window.EduBotProgressBridge
                ?.getStatus().switching
        ) {
            return;
        }

        const profile = profiles.getActive();

        home.classList.toggle(
            "workspace-has-profile",
            Boolean(profile)
        );

        if (!profile) {

            workspace.innerHTML = `
                <section class="sw-panel">

                    <h3>Personalize Your Learning</h3>

                    <p class="sw-description">
                        Create a student profile to receive
                        personalized learning suggestions.
                    </p>

                    <button
                        type="button"
                        class="sw-button sw-button-primary"
                        data-sw-action="edit-profile"
                    >
                        Set Up Profile
                    </button>

                </section>
            `;

            return;

        }

        workspace.innerHTML = [

            profileHTML(profile),

            competeGrowHTML(),

            smartLearningHTML(),

            productivityHTML(),

            recommendationHTML(),

            insightsHTML(),

            goalHTML(profile),

            subjectHTML()

        ].join("");

        refreshSmartLearningStats();
        refreshCompeteGrowStats();
        refreshProductivityStats();

    }

    // Batch dashboard refreshes.

    function scheduleRender() {

        if (renderScheduled) return;

        renderScheduled = true;

        queueMicrotask(() => {

            renderScheduled = false;

            if (!home.hidden) {
                render();
            }

        });

    }

    // Synchronize the profile's daily goal with
    // the existing dashboard state.

    function syncDashboardGoal() {

        if (syncingGoal) return;

        if (
            window.EduBotProgressBridge
                ?.getStatus().switching
        ) return;

        const profile = profiles.getActive();

        if (!profile) return;

        const goal = GOALS.includes(profile.dailyGoal)
            ? profile.dailyGoal
            : 5;

        const button = document.querySelector(
            `#personal-dashboard [data-dashboard-goal="${goal}"]`
        );

        if (!button) return;

        if (button.classList.contains("active")) {
            return;
        }

        syncingGoal = true;

        try {

            button.click();

        } finally {

            syncingGoal = false;

        }

    }

    async function updateGoal(value) {

        const goal = Number(value);

        if (
            !GOALS.includes(goal) ||
            goalBusy ||
            !profiles.getActiveId() ||
            window.EduBotProgressBridge
                ?.getStatus().switching
        ) {
            return;
        }

        const ownerId = profiles.getActiveId();

        goalBusy = true;

        try {

            await profiles.update({
                dailyGoal: goal
            });

            if (
                profiles.getActiveId() !== ownerId
            ) return;

            syncDashboardGoal();

            await window.EduBotProgressBridge?.flush();

            await window.EduBotGamification?.checkLiveDailyGoalAndStreak(ownerId, { suppressToast: false });

            toast(
                `Daily target updated to ${goal} activities.`
            );

        } catch (error) {

            console.error(
                "Daily goal update failed.",
                error
            );

            toast(
                "Unable to synchronize your daily target."
            );

        } finally {

            goalBusy = false;

            scheduleRender();

        }

    }

    workspace.addEventListener("click", event => {

        const recommendation = event.target.closest(
            "[data-sw-recommendation]"
        );

        if (recommendation) {

            if (
                goalBusy ||
                window.EduBotProgressBridge
                    ?.getStatus().switching
            ) return;

            const index = Number(
                recommendation.dataset.swRecommendation
            );

            engine.openRecommendation(
                recommendations[index]
            );

            return;

        }

        const goalButton = event.target.closest(
            "[data-sw-goal]"
        );

        if (goalButton) {

            updateGoal(goalButton.dataset.swGoal);

            return;

        }

        const dailyBtn = event.target.closest(
            "[data-sw-daily-challenge]"
        );

        if (dailyBtn) {
            integration.navigate("quiz-arena");
            window.EduBotQuizArena?.startMode("daily");
            return;
        }

        const navBtn = event.target.closest(
            "[data-sw-nav]"
        );

        if (navBtn) {
            integration.navigate(navBtn.dataset.swNav);
            return;
        }

        const prodBtn = event.target.closest(
            "[data-sw-prod-action]"
        );

        if (prodBtn) {
            const action = prodBtn.dataset.swProdAction;
            if (action === "new-note") {
                window.EduBotNotes?.openNewNote();
            } else if (action === "new-task") {
                window.EduBotPlanner?.openNewTask();
            }
            return;
        }

        const action = event.target.closest(
            "[data-sw-action]"
        );

        if (!action || goalBusy) return;

        switch (action.dataset.swAction) {

            case "edit-profile":

                integration.navigate("profile");

                break;

            case "switch-profile":

                window.EduBotProfileManager?.open();

                break;

        }

    });

    // Existing dashboard goal buttons should
    // update the active profile as well.

    document.addEventListener("click", event => {

        const button = event.target.closest(
            "#personal-dashboard [data-dashboard-goal]"
        );

        if (!button || syncingGoal) return;

        updateGoal(button.dataset.dashboardGoal);

    }, true);

    // Observe dashboard changes without replacing
    // existing learning and quiz functions.

    document.addEventListener("edubot:smartlearningupdate", refreshSmartLearningStats);
    document.addEventListener("edubot:productivityupdate", refreshProductivityStats);
    integration.on("gamificationupdate", refreshCompeteGrowStats);
    integration.on("pagechange", detail => {
        if (detail?.page === "home") {
            refreshSmartLearningStats();
            refreshCompeteGrowStats();
            refreshProductivityStats();
        }
    });

    if (existingDashboard) {

        const observer = new MutationObserver(() => {

            scheduleRender();

        });

        observer.observe(existingDashboard, {
            childList: true,
            subtree: true
        });

    }

    integration.on("pagechange", event => {

        if (event.page === "home") {

            syncDashboardGoal();

            scheduleRender();

        }

    });

    document.addEventListener(
        "edubot:profilechange",
        () => {

            if (
                window.EduBotProgressBridge
                    ?.getStatus().switching
            ) return;

            syncDashboardGoal();

            scheduleRender();

        }
    );

    document.addEventListener(
        "visibilitychange",
        () => {

            if (!document.hidden) {
                scheduleRender();
            }

        }
    );

    window.EduBotWorkspace = Object.freeze({

        refresh: render,

        updateGoal,

        getRecommendations:
            engine.getRecommendations,

        getInsights:
            engine.getLearningInsights,

        getSubjectAnalysis:
            engine.getSubjectAnalysis

    });

    profiles.initialize()
        .then(() => {

            syncDashboardGoal();

            render();

        })
        .catch(error => {

            console.error(
                "Student workspace initialization failed.",
                error
            );

        });

    console.log(
        "EduBot Personalized Student Workspace loaded."
    );

})();
