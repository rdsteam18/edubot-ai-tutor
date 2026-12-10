// ==========================================
// EDUBOT 2.0
// PERSONALIZED DASHBOARD ENGINE
// ==========================================


(function () {

    "use strict";

    const DASHBOARD_KEY = "edubot_dashboard_v1";

    const homePage =
        document.getElementById("home-page");

    const validGoals = [3, 5, 10];

    let storageWarningShown = false;


    // ======================================
    // LOCAL DATE UTILITIES
    // ======================================

    function localDateKey(date = new Date()) {

        const year = date.getFullYear();

        const month = String(
            date.getMonth() + 1
        ).padStart(2, "0");

        const day = String(
            date.getDate()
        ).padStart(2, "0");

        return `${year}-${month}-${day}`;

    }


    function getGreeting() {

        const hour = new Date().getHours();

        if (hour < 12) return "Good morning";

        if (hour < 17) return "Good afternoon";

        return "Good evening";

    }


    function formatActivityDate(value) {

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        if (localDateKey(date) === localDateKey()) {
            return "Today";
        }

        const yesterday = new Date();

        yesterday.setDate(
            yesterday.getDate() - 1
        );

        if (
            localDateKey(date) ===
            localDateKey(yesterday)
        ) {
            return "Yesterday";
        }

        return date.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short"
        });

    }


    // ======================================
    // SAFE HTML OUTPUT
    // ======================================

    function safeHTML(value) {

        return String(value).replace(
            /[&<>"']/g,
            function (character) {

                return {
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#39;"
                }[character];

            }
        );

    }


    // ======================================
    // DASHBOARD DATA
    // ======================================

    function defaultDashboard() {

        return {

            version: 1,

            studentName: "Student",

            dailyGoal: 5,

            lastLesson: null,

            activities: [],

            activeDates: [],

            dailyRecords: {}

        };

    }


    function loadDashboard() {

        const defaults = defaultDashboard();

        try {

            const raw =
                localStorage.getItem(DASHBOARD_KEY);

            if (!raw) return defaults;

            const saved = JSON.parse(raw);

            if (!saved || saved.version !== 1) {
                return defaults;
            }

            return {

                version: 1,

                studentName:
                    typeof saved.studentName === "string"
                        ? saved.studentName.trim().slice(0, 40)
                        || "Student"
                        : "Student",

                dailyGoal:
                    validGoals.includes(saved.dailyGoal)
                        ? saved.dailyGoal
                        : 5,

                lastLesson:
                    saved.lastLesson &&
                        typeof saved.lastLesson.topicId === "string"
                        ? saved.lastLesson
                        : null,

                activities:
                    Array.isArray(saved.activities)
                        ? saved.activities.filter(
                            item =>
                                item &&
                                typeof item.title === "string" &&
                                typeof item.date === "string"
                        ).slice(0, 50)
                        : [],

                activeDates:
                    Array.isArray(saved.activeDates)
                        ? saved.activeDates.filter(
                            date =>
                                typeof date === "string" &&
                                /^\d{4}-\d{2}-\d{2}$/.test(date)
                        )
                        : [],

                dailyRecords:
                    saved.dailyRecords &&
                        typeof saved.dailyRecords === "object" &&
                        !Array.isArray(saved.dailyRecords)
                        ? saved.dailyRecords
                        : {}

            };

        } catch (error) {

            console.warn(
                "Dashboard data could not be loaded.",
                error
            );

            return defaults;

        }

    }


    const dashboardState = loadDashboard();


    function saveDashboard() {

        try {

            localStorage.setItem(
                DASHBOARD_KEY,
                JSON.stringify(dashboardState)
            );

            return true;

        } catch (error) {

            console.warn(
                "Dashboard storage unavailable.",
                error
            );

            if (!storageWarningShown) {

                storageWarningShown = true;

                window.EduBotLayout.showToast(
                    "Local storage is unavailable. " +
                    "Dashboard changes may not be saved."
                );

            }

            return false;

        }

    }


    // ======================================
    // TOPIC UTILITIES
    // ======================================

    function availableTopics() {

        const topics = [];

        Object.entries(courseData).forEach(
            function ([subject, levels]) {

                Object.entries(levels).forEach(
                    function ([level, items]) {

                        items.forEach(function (topic) {

                            if (
                                Array.isArray(topic.steps) &&
                                topic.steps.length > 0
                            ) {

                                topics.push({
                                    ...topic,
                                    subject,
                                    level
                                });

                            }

                        });

                    }
                );

            }
        );

        return topics;

    }


    function findTopic(topicId) {

        return availableTopics().find(
            topic => topic.id === topicId
        ) || null;

    }


    // ======================================
    // ACTIVITY TRACKING
    // ======================================

    function recordActivity(type, topic, details = "") {

        if (!topic || !topic.id) return;

        const today = localDateKey();

        const recordKey = `${type}:${topic.id}`;

        if (
            !Array.isArray(
                dashboardState.dailyRecords[today]
            )
        ) {

            dashboardState.dailyRecords[today] = [];

        }

        const todayRecords =
            dashboardState.dailyRecords[today];

        // Prevent repeated completion of the
        // same activity from farming daily goals.

        if (todayRecords.includes(recordKey)) {
            return;
        }

        todayRecords.push(recordKey);

        if (!dashboardState.activeDates.includes(today)) {

            dashboardState.activeDates.push(today);

        }

        dashboardState.activities.unshift({

            type: type,

            topicId: topic.id,

            title: topic.title,

            subject: topic.subject || "",

            details: details,

            date: new Date().toISOString()

        });

        dashboardState.activities =
            dashboardState.activities.slice(0, 50);

        // Keep one year of daily activity records.

        const cutoff = new Date();

        cutoff.setDate(cutoff.getDate() - 365);

        const cutoffKey = localDateKey(cutoff);

        Object.keys(
            dashboardState.dailyRecords
        ).forEach(function (date) {

            if (date < cutoffKey) {

                delete dashboardState.dailyRecords[date];

            }

        });

        dashboardState.activeDates =
            dashboardState.activeDates.filter(
                date => date >= cutoffKey
            );

        saveDashboard();

    }


    function importExistingQuizActivity() {

        // Historical quizzes have dates, so their
        // daily activity can be restored accurately.

        quizHistory.forEach(function (result) {

            const date = new Date(result.date);

            if (Number.isNaN(date.getTime())) {
                return;
            }

            const day = localDateKey(date);

            const key = `quiz:${result.topicId}`;

            if (
                !Array.isArray(
                    dashboardState.dailyRecords[day]
                )
            ) {

                dashboardState.dailyRecords[day] = [];

            }

            if (
                !dashboardState.dailyRecords[day]
                    .includes(key)
            ) {

                dashboardState.dailyRecords[day].push(key);

            }

            if (!dashboardState.activeDates.includes(day)) {

                dashboardState.activeDates.push(day);

            }

        });

        saveDashboard();

    }


    // ======================================
    // DAILY LEARNING STREAK
    // ======================================

    function getStreak() {

        const dates = new Set(
            dashboardState.activeDates
        );

        const current = new Date();

        // Yesterday's streak remains active
        // until the current day ends.

        if (!dates.has(localDateKey(current))) {

            current.setDate(current.getDate() - 1);

        }

        let streak = 0;

        while (dates.has(localDateKey(current))) {

            streak++;

            current.setDate(current.getDate() - 1);

        }

        return streak;

    }


    function getDailyCount() {

        const records =
            dashboardState.dailyRecords[localDateKey()];

        return Array.isArray(records)
            ? new Set(records).size
            : 0;

    }


    // ======================================
    // CONTINUE LEARNING
    // ======================================

    function saveLessonPosition() {

        const topic = appState.selectedTopic;

        if (!topic || !topic.steps) return;

        const step = Math.max(
            0,
            Math.min(
                appState.currentStep,
                topic.steps.length - 1
            )
        );

        dashboardState.lastLesson = {

            topicId: topic.id,

            step: step,

            completed: false,

            updatedAt: new Date().toISOString()

        };

        saveDashboard();

    }


    function selectTopicContext(topic) {

        appState.subject = topic.subject;

        appState.level = topic.level;

        renderSubjects();

        levelButtons.forEach(function (button) {

            const selected =
                button.dataset.level === topic.level;

            button.classList.toggle(
                "selected", selected
            );

            button.setAttribute(
                "aria-pressed", String(selected)
            );

        });

    }


    function launchLesson(topic, step = 0) {

        if (!topic) return;

        selectTopicContext(topic);

        openTopic(topic);

        appState.currentStep = Math.max(
            0,
            Math.min(
                Number.isInteger(step) ? step : 0,
                topic.steps.length - 1
            )
        );

        renderLesson();

        saveLessonPosition();

    }


    function resumeLearning() {

        const last = dashboardState.lastLesson;

        if (last && !last.completed) {

            const topic = findTopic(last.topicId);

            if (topic) {

                launchLesson(topic, last.step);

                return;

            }

        }

        const topics = availableTopics();

        const next = topics.find(
            topic =>
                !appState.completedTopics.has(topic.id)
        ) || topics[0];

        if (next) {

            launchLesson(next);

        }

    }


    // ======================================
    // SMART RECOMMENDATIONS
    // ======================================

    function buildRecommendation() {

        const latestResults = new Map();

        quizHistory.forEach(function (result) {

            latestResults.set(
                result.topicId,
                result
            );

        });

        const weakTopics = [...latestResults.values()]
            .filter(result =>
                result.total > 0 &&
                result.score / result.total < 0.8 &&
                findTopic(result.topicId)
            )
            .sort(
                (a, b) =>
                    a.score / a.total -
                    b.score / b.total
            );

        if (weakTopics.length > 0) {

            const result = weakTopics[0];

            const topic = findTopic(result.topicId);

            return {

                type: "revise",

                topic: topic,

                title: `Revise ${topic.title}`,

                message:
                    `Your latest score was ` +
                    `${result.score}/${result.total}. ` +
                    `Review the lesson and try again.`,

                button: "Revise Lesson"

            };

        }

        const pendingQuiz = availableTopics().find(
            topic =>
                appState.completedTopics.has(topic.id) &&
                !latestResults.has(topic.id) &&
                hasQuiz(topic.id)
        );

        if (pendingQuiz) {

            return {

                type: "quiz",

                topic: pendingQuiz,

                title: `Test yourself: ${pendingQuiz.title}`,

                message:
                    "You completed this lesson. " +
                    "Take its quiz to check your understanding.",

                button: "Start Quiz"

            };

        }

        const nextTopic = availableTopics().find(
            topic =>
                !appState.completedTopics.has(topic.id)
        );

        if (nextTopic) {

            return {

                type: "learn",

                topic: nextTopic,

                title: `Learn ${nextTopic.title}`,

                message:
                    "Explore a new topic and continue " +
                    "building your knowledge.",

                button: "Start Learning"

            };

        }

        return {

            type: "progress",

            topic: null,

            title: "Core curriculum completed!",

            message:
                "Review your progress and keep practicing " +
                "to strengthen your knowledge.",

            button: "View Progress"

        };

    }


    function openRecommendation() {

        const recommendation =
            buildRecommendation();

        if (recommendation.type === "progress") {

            showPage("progress");

        } else if (recommendation.type === "quiz") {

            selectTopicContext(recommendation.topic);

            appState.selectedTopic =
                recommendation.topic;

            appState.currentStep = 0;

            startQuiz(recommendation.topic);

        } else {

            launchLesson(recommendation.topic);

        }

    }


    // ======================================
    // QUICK ACTIONS
    // ======================================

    function exploreSubjects() {

        showPage("home");

        document.getElementById("subject-section")
            .scrollIntoView({

                behavior:
                    window.matchMedia(
                        "(prefers-reduced-motion: reduce)"
                    ).matches
                        ? "auto"
                        : "smooth",

                block: "start"

            });

    }


    function quickQuiz() {

        const topics = availableTopics().filter(
            topic => hasQuiz(topic.id)
        );

        const last = dashboardState.lastLesson;

        const preferred = last
            ? topics.find(
                topic => topic.id === last.topicId
            )
            : null;

        const topic = preferred || topics.find(
            topic =>
                appState.completedTopics.has(topic.id)
        ) || topics[0];

        if (!topic) {

            window.EduBotLayout.showToast(
                "No quiz is available yet."
            );

            return;

        }

        selectTopicContext(topic);

        appState.selectedTopic = topic;

        appState.currentStep = 0;

        startQuiz(topic);

    }


    function randomTopic() {

        const topics = availableTopics();

        const incomplete = topics.filter(
            topic =>
                !appState.completedTopics.has(topic.id)
        );

        const pool = incomplete.length
            ? incomplete
            : topics;

        if (!pool.length) return;

        const topic = pool[
            Math.floor(Math.random() * pool.length)
        ];

        launchLesson(topic);

    }


    function reviseWeakTopic() {

        const recommendation = buildRecommendation();

        if (recommendation.type === "revise") {

            launchLesson(recommendation.topic);

            return;

        }

        const completed = availableTopics().filter(
            topic =>
                appState.completedTopics.has(topic.id)
        );

        if (completed.length) {

            const topic = completed[
                Math.floor(
                    Math.random() * completed.length
                )
            ];

            launchLesson(topic);

        } else {

            window.EduBotLayout.showToast(
                "Complete a lesson first to begin revision."
            );

            exploreSubjects();

        }

    }


    // ======================================
    // CREATE DASHBOARD CONTAINER
    // ======================================

    const dashboard = document.createElement("div");

    dashboard.id = "personal-dashboard";

    dashboard.className = "personal-dashboard";

    homePage.prepend(dashboard);


    // ======================================
    // STUDENT PREFERENCES DIALOG
    // ======================================

    const preferencesDialog =
        document.createElement("dialog");

    preferencesDialog.id = "dashboard-preferences";

    preferencesDialog.className = "dashboard-dialog";

    preferencesDialog.setAttribute(
        "aria-labelledby",
        "preferences-title"
    );

    preferencesDialog.innerHTML = `

        <form id="dashboard-preferences-form">

            <h2 id="preferences-title">
                Your Preferences
            </h2>

            <p>
                Personalize your learning workspace.
                Your settings stay on this device.
            </p>

            <div class="dashboard-field">

                <label for="dashboard-student-name">
                    Student name
                </label>

                <input
                    id="dashboard-student-name"
                    type="text"
                    maxlength="40"
                    placeholder="Enter your name"
                    autocomplete="given-name"
                    required
                >

            </div>

            <div class="dashboard-field">

                <label for="dashboard-daily-goal">
                    Daily learning goal
                </label>

                <select id="dashboard-daily-goal">

                    <option value="3">
                        3 activities per day
                    </option>

                    <option value="5">
                        5 activities per day
                    </option>

                    <option value="10">
                        10 activities per day
                    </option>

                </select>

            </div>

            <div class="dashboard-dialog-actions">

                <button
                    type="button"
                    id="cancel-dashboard-preferences"
                    class="btn-secondary"
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    class="btn-primary"
                >
                    Save Preferences
                </button>

            </div>

        </form>

    `;

    document.body.appendChild(preferencesDialog);


    function openPreferences() {

        if (
            window.EduBotProfiles?.hasProfile() &&
            window.EduBotProfileUI?.open
        ) {
            window.EduBotProfileUI.open();
            return;
        }

        document.getElementById(
            "dashboard-student-name"
        ).value = dashboardState.studentName;

        document.getElementById(
            "dashboard-daily-goal"
        ).value = dashboardState.dailyGoal;

        if (!preferencesDialog.open) {

            preferencesDialog.showModal();

        }

    }


    document.getElementById(
        "cancel-dashboard-preferences"
    ).addEventListener("click", function () {

        preferencesDialog.close();

    });


    document.getElementById(
        "dashboard-preferences-form"
    ).addEventListener("submit", function (event) {

        event.preventDefault();

        const name = document.getElementById(
            "dashboard-student-name"
        ).value.trim();

        const goal = Number(
            document.getElementById(
                "dashboard-daily-goal"
            ).value
        );

        dashboardState.studentName =
            name.slice(0, 40) || "Student";

        dashboardState.dailyGoal =
            validGoals.includes(goal) ? goal : 5;

        const saved = saveDashboard();

        preferencesDialog.close();

        renderDashboard();

        if (saved) {

            window.EduBotLayout.showToast(
                "Your preferences have been saved."
            );

        }

    });


    // ======================================
    // RENDER RESUME CARD
    // ======================================

    function resumeCardHTML() {

        const last = dashboardState.lastLesson;

        const topic = last && !last.completed
            ? findTopic(last.topicId)
            : null;

        if (!topic) {

            return `

                <article class="resume-card">

                    <span class="resume-label">
                        YOUR LEARNING JOURNEY
                    </span>

                    <h3>Learn without limits.</h3>

                    <p>
                        Explore new concepts, practice quizzes
                        and improve your skills at your own pace.
                    </p>

                    <button
                        class="resume-btn"
                        data-dashboard-action="resume"
                    >
                        Start Learning →
                    </button>

                </article>

            `;

        }

        const step = Math.max(
            0,
            Math.min(
                Number.isInteger(last.step)
                    ? last.step
                    : 0,
                topic.steps.length - 1
            )
        );

        const percentage = Math.round(
            step / topic.steps.length * 100
        );

        return `

            <article class="resume-card">

                <span class="resume-label">
                    CONTINUE LEARNING
                </span>

                <h3>${safeHTML(topic.title)}</h3>

                <p>
                    ${safeHTML(topic.subject)}
                    · ${safeHTML(topic.level)}
                    · Step ${step + 1}
                    of ${topic.steps.length}
                </p>

                <div
                    class="resume-progress-track"
                    role="progressbar"
                    aria-label="Lesson progress"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow="${percentage}"
                >

                    <div
                        class="resume-progress-fill"
                        style="width:${percentage}%"
                    ></div>

                </div>

                <div class="resume-progress-label">
                    ${percentage}% of steps passed
                </div>

                <button
                    class="resume-btn"
                    data-dashboard-action="resume"
                >
                    Resume Lesson →
                </button>

            </article>

        `;

    }


    // ======================================
    // RENDER RECENT ACTIVITY
    // ======================================

    function activityHTML() {

        const records = [
            ...dashboardState.activities
        ];

        // Include quiz history from the
        // original EduBot version.

        quizHistory.forEach(function (result) {

            const exists = records.some(
                activity =>
                    activity.type === "quiz" &&
                    activity.topicId === result.topicId &&
                    localDateKey(
                        new Date(activity.date)
                    ) === localDateKey(
                        new Date(result.date)
                    )
            );

            if (!exists) {

                records.push({

                    type: "quiz",

                    topicId: result.topicId,

                    title: result.topicTitle,

                    subject: result.subject,

                    details:
                        `Score: ${result.score}/${result.total}`,

                    date: result.date

                });

            }

        });

        records.sort(
            (a, b) =>
                new Date(b.date) - new Date(a.date)
        );

        if (!records.length) {

            return `

                <div class="activity-empty">
                    No recent activity yet.
                    Complete a lesson or quiz to get started.
                </div>

            `;

        }

        return records.slice(0, 5).map(
            function (activity) {

                const isQuiz = activity.type === "quiz";

                return `

                    <div class="activity-row">

                        <div class="activity-icon">
                            ${isQuiz ? "📝" : "📖"}
                        </div>

                        <div class="activity-info">

                            <strong>
                                ${safeHTML(activity.title)}
                            </strong>

                            <small>
                                ${safeHTML(
                    activity.subject || ""
                )}
                                · ${safeHTML(
                    activity.details ||
                    "Lesson completed"
                )}
                            </small>

                        </div>

                        <span class="activity-date">
                            ${safeHTML(
                    formatActivityDate(activity.date)
                )}
                        </span>

                    </div>

                `;

            }
        ).join("");

    }


    // ======================================
    // MAIN DASHBOARD RENDER
    // ======================================

    function renderDashboard() {

        const topics = availableTopics();

        const completed = topics.filter(
            topic =>
                appState.completedTopics.has(topic.id)
        ).length;

        const totalCorrect = quizHistory.reduce(
            (sum, result) => sum + result.score,
            0
        );

        const totalQuestions = quizHistory.reduce(
            (sum, result) => sum + result.total,
            0
        );

        const accuracy = totalQuestions
            ? Math.round(
                totalCorrect / totalQuestions * 100
            )
            : 0;

        const streak = getStreak();

        const dailyCount = getDailyCount();

        const dailyGoal = dashboardState.dailyGoal;

        const goalPercentage = Math.min(
            100,
            Math.round(dailyCount / dailyGoal * 100)
        );

        const recommendation =
            buildRecommendation();

        const stats = [

            {
                icon: "🔥",
                value: `${streak} ${streak === 1 ? "Day" : "Days"}`,
                label: "Learning streak"
            },

            {
                icon: "🎯",
                value: totalQuestions
                    ? `${accuracy}%`
                    : "—",
                label: "Quiz accuracy"
            },

            {
                icon: "📚",
                value: `${completed}/${topics.length}`,
                label: "Lessons completed"
            },

            {
                icon: "📝",
                value: quizHistory.length,
                label: "Quiz attempts"
            }

        ];

        const quickActions = [

            { icon: "📖", title: "Learn", action: "learn" },

            { icon: "📝", title: "Take Quiz", action: "quiz" },

            { icon: "🧠", title: "Revise", action: "revise" },

            { icon: "📊", title: "Progress", action: "progress" },

            { icon: "🎲", title: "Random Topic", action: "random" },

            { icon: "⚙️", title: "Preferences", action: "preferences" }

        ];


        dashboard.innerHTML = `

            <div class="personal-greeting">

                <div>

                    <span class="dashboard-eyebrow">
                        YOUR PERSONAL WORKSPACE
                    </span>

                    <h2>
                        ${getGreeting()},
                        ${safeHTML(dashboardState.studentName)}! 👋
                    </h2>

                    <p>
                        Small steps today. Bigger achievements tomorrow.
                    </p>

                </div>

                <button
                    class="personal-edit-btn"
                    data-dashboard-action="preferences"
                >
                    ✎ Edit Profile
                </button>

            </div>


            ${resumeCardHTML()}


            <div class="personal-stat-grid">

                ${stats.map(stat => `

                    <article class="personal-stat">

                        <div class="personal-stat-icon">
                            ${stat.icon}
                        </div>

                        <strong>${stat.value}</strong>

                        <span>${stat.label}</span>

                    </article>

                `).join("")}

            </div>


            <div class="personal-panel-grid">

                <section class="personal-panel">

                    <div class="goal-heading">

                        <h3>Daily Learning Goal</h3>

                        <span class="goal-percentage">
                            ${goalPercentage}%
                        </span>

                    </div>

                    <p class="personal-panel-description">

                        ${dailyCount} of ${dailyGoal}
                        learning activities completed.

                    </p>

                    <div
                        class="goal-track"
                        role="progressbar"
                        aria-label="Daily goal progress"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        aria-valuenow="${goalPercentage}"
                    >

                        <div
                            class="goal-fill"
                            style="width:${goalPercentage}%"
                        ></div>

                    </div>

                    <p class="goal-message">

                        ${dailyCount >= dailyGoal
                ? "🎉 Daily goal achieved! Keep it up."
                : `Complete ${dailyGoal - dailyCount} more activities to reach today's goal.`
            }

                    </p>

                    <div class="goal-options">

                        ${validGoals.map(goal => `

                            <button
                                class="goal-option ${goal === dailyGoal
                    ? "active"
                    : ""
                }"
                                data-dashboard-goal="${goal}"
                                aria-pressed="${goal === dailyGoal}"
                            >
                                ${goal} tasks
                            </button>

                        `).join("")}

                    </div>

                </section>


                <section class="personal-panel">

                    <h3>Recommended For You</h3>

                    <p class="personal-panel-description">
                        Based on your learning performance.
                    </p>

                    <div class="smart-recommendation">

                        <h4>
                            ${safeHTML(recommendation.title)}
                        </h4>

                        <p>
                            ${safeHTML(recommendation.message)}
                        </p>

                        <button
                            data-dashboard-action="recommendation"
                        >
                            ${safeHTML(recommendation.button)} →
                        </button>

                    </div>

                </section>

            </div>


            <section class="personal-panel">

                <h3>Quick Actions</h3>

                <p class="personal-panel-description">
                    Everything you need to keep learning.
                </p>

                <div class="quick-action-grid">

                    ${quickActions.map(action => `

                        <button
                            class="quick-action-card"
                            data-dashboard-action="${action.action}"
                        >

                            <span>${action.icon}</span>

                            <strong>${action.title}</strong>

                        </button>

                    `).join("")}

                </div>

            </section>


            <section class="personal-panel">

                <h3>Recent Learning Activity</h3>

                <p class="personal-panel-description">
                    Your latest lessons and quiz results.
                </p>

                <div class="activity-list">

                    ${activityHTML()}

                </div>

            </section>

        `;


        // Update the header avatar.

        const avatar =
            document.querySelector(".profile-avatar");

        if (avatar) {

            avatar.textContent =
                dashboardState.studentName
                    .charAt(0).toUpperCase();

            avatar.setAttribute(
                "aria-label",
                dashboardState.studentName
            );

            avatar.title =
                dashboardState.studentName;

        }

    }


    // ======================================
    // DASHBOARD EVENT DELEGATION
    // ======================================

    dashboard.addEventListener("click", function (event) {

        const goalButton = event.target.closest(
            "[data-dashboard-goal]"
        );

        if (goalButton) {

            const goal = Number(
                goalButton.dataset.dashboardGoal
            );

            if (validGoals.includes(goal)) {

                dashboardState.dailyGoal = goal;

                saveDashboard();

                renderDashboard();

                const updatedButton =
                    dashboard.querySelector(
                        `[data-dashboard-goal="${goal}"]`
                    );

                if (updatedButton) {

                    updatedButton.focus();

                }

            }

            return;

        }

        const button = event.target.closest(
            "[data-dashboard-action]"
        );

        if (!button) return;

        switch (button.dataset.dashboardAction) {

            case "resume":
                resumeLearning();
                break;

            case "learn":
                exploreSubjects();
                break;

            case "quiz":
                quickQuiz();
                break;

            case "revise":
                reviseWeakTopic();
                break;

            case "progress":
                showPage("progress");
                break;

            case "random":
                randomTopic();
                break;

            case "preferences":
                openPreferences();
                break;

            case "recommendation":
                openRecommendation();
                break;

        }

    });


    // ======================================
    // CORE SYSTEM INTEGRATION
    // ======================================

    const previousRenderLesson = renderLesson;

    renderLesson = function () {

        previousRenderLesson();

        if (appState.selectedTopic) {

            saveLessonPosition();

        }

    };


    const previousCompleteLesson = completeLesson;

    completeLesson = function () {

        const topic = appState.selectedTopic;

        previousCompleteLesson();

        if (topic) {

            dashboardState.lastLesson = {

                topicId: topic.id,

                step: topic.steps.length - 1,

                completed: true,

                updatedAt: new Date().toISOString()

            };

            recordActivity(
                "lesson",
                topic,
                "Lesson completed"
            );

            saveDashboard();

            renderDashboard();

        }

    };


    const previousFinishQuiz = finishQuiz;

    finishQuiz = function () {

        if (quizState.finished) return;

        const historyLength = quizHistory.length;

        previousFinishQuiz();

        if (quizHistory.length > historyLength) {

            recordActivity(

                "quiz",

                quizState.topic,

                `Score: ${quizState.score}/${quizState.questions.length}`

            );

            renderDashboard();

        }

    };


    const previousShowPage = showPage;

    showPage = function (pageName) {

        previousShowPage(pageName);

        if (pageName === "home") {

            renderDashboard();

        }

    };


    // ======================================
    // RESET PROGRESS INTEGRATION
    // ======================================

    const previousResetProgress = resetProgress;

    resetProgress = function () {

        const originalConfirm = window.confirm;

        let resetApproved = false;

        try {

            window.confirm = function (message) {

                resetApproved =
                    originalConfirm.call(window, message);

                return resetApproved;

            };

            previousResetProgress();

        } finally {

            window.confirm = originalConfirm;

        }

        if (
            resetApproved &&
            appState.completedTopics.size === 0 &&
            quizHistory.length === 0
        ) {

            dashboardState.lastLesson = null;

            dashboardState.activities = [];

            dashboardState.activeDates = [];

            dashboardState.dailyRecords = {};

            saveDashboard();

            renderDashboard();

        }

    };


    // ======================================
    // REFRESH ON RETURNING TO APP
    // ======================================

    document.addEventListener(
        "visibilitychange",
        function () {

            if (!document.hidden) {

                renderDashboard();

            }

        }
    );


    // ======================================
    // PUBLIC DASHBOARD API
    // ======================================

    window.EduBotDashboard = Object.freeze({

        refresh: renderDashboard,

        openPreferences: openPreferences,

        getStudentName: function () {

            return dashboardState.studentName;

        },

        getStreak: getStreak,

        getDailyCount: getDailyCount

    });


    // ======================================
    // INITIALIZATION
    // ======================================

    importExistingQuizActivity();

    renderDashboard();

    homePage.classList.add("dashboard-upgraded");

    console.log(
        "EduBot personalized dashboard initialized."
    );

})();
