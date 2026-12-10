// EDUBOT PROGRESS SYSTEM

const STORAGE_KEY = "edubot_progress_v1";

let storageAvailable = true;

const progressContent =
    document.getElementById("progress-content");

// ESCAPE HTML FOR SAFE RENDERING

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[char]));
}

// GET ALL TOPICS

function getAllTopics() {
    const allTopics = [];

    Object.entries(courseData).forEach(([subject, levels]) => {
        Object.entries(levels).forEach(([level, topics]) => {
            topics.forEach(topic => {
                allTopics.push({
                    ...topic,
                    subject,
                    level
                });
            });
        });
    });

    return allTopics;
}

function getTopicById(topicId) {
    return getAllTopics().find(
        topic => topic.id === topicId
    );
}

// SAVE PROGRESS

function saveProgress() {
    const data = {
        version: 1,
        completedTopics: [...appState.completedTopics],
        quizHistory: quizHistory,
        lastUpdated: new Date().toISOString()
    };

    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(data)
        );

        storageAvailable = true;

    } catch (error) {
        storageAvailable = false;

        console.warn(
            "EduBot could not save progress.",
            error
        );
    }
}

// LOAD PROGRESS

function loadProgress() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);

        if (!raw) return;

        const saved = JSON.parse(raw);

        if (!saved || saved.version !== 1) return;

        const validIds = new Set(
            getAllTopics().map(topic => topic.id)
        );

        const completed = Array.isArray(saved.completedTopics)
            ? saved.completedTopics.filter(id => validIds.has(id))
            : [];

        appState.completedTopics = new Set(completed);

        quizHistory.length = 0;

        if (Array.isArray(saved.quizHistory)) {
            saved.quizHistory.forEach(result => {
                if (
                    result &&
                    validIds.has(result.topicId) &&
                    Number.isInteger(result.score) &&
                    result.total === 5 &&
                    result.score >= 0 &&
                    result.score <= result.total
                ) {
                    const topic = getTopicById(result.topicId);

                    quizHistory.push({
                        topicId: topic.id,
                        topicTitle: topic.title,
                        subject: topic.subject,
                        level: topic.level,
                        score: result.score,
                        total: result.total,
                        date: typeof result.date === "string"
                            ? result.date
                            : ""
                    });
                }
            });
        }

    } catch (error) {
        storageAvailable = false;

        console.warn(
            "EduBot could not load saved progress.",
            error
        );
    }
}

// CALCULATE DASHBOARD STATISTICS

function getProgressStats() {
    const topics = getAllTopics();

    const completed = topics.filter(topic =>
        appState.completedTopics.has(topic.id)
    ).length;

    const attempts = quizHistory.length;

    const correctAnswers = quizHistory.reduce(
        (sum, result) => sum + result.score,
        0
    );

    const totalAnswers = quizHistory.reduce(
        (sum, result) => sum + result.total,
        0
    );

    const accuracy = totalAnswers
        ? Math.round(correctAnswers / totalAnswers * 100)
        : 0;

    const completion = topics.length
        ? Math.round(completed / topics.length * 100)
        : 0;

    return {
        totalTopics: topics.length,
        completed,
        attempts,
        accuracy,
        completion,
        correctAnswers,
        totalAnswers
    };
}

// GET BEST SCORE

function getBestScore(topicId) {
    const attempts = quizHistory.filter(
        result => result.topicId === topicId
    );

    return attempts.length
        ? Math.max(...attempts.map(result => result.score))
        : null;
}

// PERSONALIZED RECOMMENDATION ENGINE

function getRecommendation() {
    const topics = getAllTopics().filter(topic =>
        Array.isArray(topic.steps) &&
        topic.steps.length > 0
    );

    const latestResults = new Map();

    quizHistory.forEach(result => {
        latestResults.set(result.topicId, result);
    });

    // Priority 1: Revise weak topics

    const weakTopics = [...latestResults.values()]
        .filter(result =>
            result.score / result.total < 0.8 &&
            topics.some(topic => topic.id === result.topicId)
        )
        .sort((a, b) =>
            a.score / a.total - b.score / b.total
        );

    if (weakTopics.length) {
        const result = weakTopics[0];

        return {
            type: "revise",
            topicId: result.topicId,
            title: `Revise: ${result.topicTitle}`,
            message:
                `Tumhara latest score ${result.score}/${result.total} hai. Lesson revise karo aur quiz dobara try karo.`,
            button: "Revise Lesson"
        };
    }

    // Priority 2: Complete pending quizzes

    const pendingQuiz = topics.find(topic =>
        appState.completedTopics.has(topic.id) &&
        hasQuiz(topic.id) &&
        !latestResults.has(topic.id)
    );

    if (pendingQuiz) {
        return {
            type: "quiz",
            topicId: pendingQuiz.id,
            title: `Take Quiz: ${pendingQuiz.title}`,
            message:
                "Tumne lesson complete kar liya hai. Ab apni understanding test karo.",
            button: "Start Quiz"
        };
    }

    // Priority 3: Learn a new topic

    const nextTopic = topics.find(topic =>
        !appState.completedTopics.has(topic.id)
    );

    if (nextTopic) {
        return {
            type: "learn",
            topicId: nextTopic.id,
            title: nextTopic.title,
            message:
                `${nextTopic.subject} ka ${nextTopic.level} lesson tumhare liye ready hai.`,
            button: "Continue Learning"
        };
    }

    // All available lessons completed

    return {
        type: "home",
        topicId: null,
        title: "You're making progress!",
        message:
            "Available lessons complete ho gaye hain. Revision karo aur apne scores improve karo.",
        button: "Explore Topics"
    };
}

// OPEN RECOMMENDED TOPIC

function openRecommendedTopic(recommendation) {
    const topic = getTopicById(recommendation.topicId);

    if (!topic) {
        showPage("home");
        return;
    }

    appState.subject = topic.subject;
    appState.level = topic.level;

    renderSubjects();

    levelButtons.forEach(button => {
        const selected =
            button.dataset.level === topic.level;

        button.classList.toggle("selected", selected);

        button.setAttribute(
            "aria-pressed",
            String(selected)
        );
    });

    appState.selectedTopic = topic;
    appState.currentStep = 0;

    if (recommendation.type === "quiz") {
        startQuiz(topic);
    } else {
        openTopic(topic);
    }
}

// RENDER DASHBOARD

function renderProgress() {
    const stats = getProgressStats();
    const recommendation = getRecommendation();

    progressContent.innerHTML = `
        <div class="lesson-header">
            <span class="lesson-category">
                YOUR LEARNING JOURNEY
            </span>

            <h2>My Progress</h2>

            <p>
                Har chhota step tumhe aage le jaata hai.
            </p>
        </div>

        <div class="dashboard-stats">

            <div class="dashboard-stat">
                <span class="stat-icon">📚</span>
                <strong>
                    ${stats.completed}/${stats.totalTopics}
                </strong>
                <small>Lessons Completed</small>
            </div>

            <div class="dashboard-stat">
                <span class="stat-icon">📝</span>
                <strong>${stats.attempts}</strong>
                <small>Quiz Attempts</small>
            </div>

            <div class="dashboard-stat">
                <span class="stat-icon">🎯</span>
                <strong>
                    ${stats.attempts ? stats.accuracy + "%" : "—"}
                </strong>
                <small>Average Accuracy</small>
            </div>

            <div class="dashboard-stat">
                <span class="stat-icon">📈</span>
                <strong>${stats.completion}%</strong>
                <small>Course Progress</small>
            </div>

        </div>

        <div class="section">

            <h2>Overall Learning Progress</h2>

            <p class="section-description">
                ${stats.completed} of ${stats.totalTopics}
                lessons completed.
            </p>

            <div class="progress-track"
                 role="progressbar"
                 aria-label="Overall learning progress"
                 aria-valuemin="0"
                 aria-valuemax="100"
                 aria-valuenow="${stats.completion}">

                <div class="progress-fill"
                     style="width: ${stats.completion}%">
                </div>

            </div>

            <p class="overall-progress-text">
                ${stats.completion}% Completed
            </p>

        </div>

        <div class="section">

            <h2>Subject-wise Progress</h2>

            <p class="section-description">
                Track your performance in every subject.
            </p>

            <div id="subject-progress-list"></div>

        </div>

        <div class="section recommendation-section">

            <span class="lesson-step">
                PERSONALIZED FOR YOU
            </span>

            <h2>💡 Recommended Next Step</h2>

            <h3>
                ${escapeHTML(recommendation.title)}
            </h3>

            <p>
                ${escapeHTML(recommendation.message)}
            </p>

            <button id="continue-learning"
                    class="btn-primary">

                ${escapeHTML(recommendation.button)} →

            </button>

        </div>

        <div class="section">

            <h2>🏆 Best Quiz Scores</h2>

            <p class="section-description">
                Your personal best for each topic.
            </p>

            <div id="best-scores-list"></div>

        </div>

        <div class="section">

            <h2>Recent Quiz Activity</h2>

            <p class="section-description">
                Your latest 10 quiz attempts.
            </p>

            <div id="quiz-history-list"></div>

        </div>

        <div class="section data-settings">

            <h2>Learning Data</h2>

            <p class="section-description">
                Your progress is stored locally on this device.
                No account or server required.
            </p>

            <div class="storage-status
                ${storageAvailable ? "" : "storage-error"}">

                ${storageAvailable
                    ? "✓ Local progress storage available"
                    : "⚠ Progress storage unavailable. Data may reset after refresh."}

            </div>

            <button id="reset-progress"
                    class="btn-danger"
                    ${stats.completed === 0 && stats.attempts === 0
                        ? "disabled"
                        : ""}>

                Reset All Progress

            </button>

        </div>
    `;

    renderSubjectProgress();
    renderBestScores();
    renderQuizHistory();

    document.getElementById("continue-learning")
        .addEventListener("click", () => {
            openRecommendedTopic(recommendation);
        });

    document.getElementById("reset-progress")
        .addEventListener("click", resetProgress);
}

// SUBJECT-WISE ANALYTICS

function renderSubjectProgress() {
    const container =
        document.getElementById("subject-progress-list");

    container.innerHTML = "";

    Object.entries(courseData).forEach(([subject, levels]) => {
        const topics = Object.values(levels).flat();

        const completed = topics.filter(topic =>
            appState.completedTopics.has(topic.id)
        ).length;

        const percentage = topics.length
            ? Math.round(completed / topics.length * 100)
            : 0;

        const results = quizHistory.filter(
            result => result.subject === subject
        );

        const correct = results.reduce(
            (sum, result) => sum + result.score,
            0
        );

        const total = results.reduce(
            (sum, result) => sum + result.total,
            0
        );

        const accuracy = total
            ? Math.round(correct / total * 100)
            : null;

        const item = document.createElement("div");

        item.className = "subject-progress-item";

        item.innerHTML = `
            <div class="subject-progress-heading">

                <strong>
                    ${subjectMeta[subject].icon}
                    ${escapeHTML(subject)}
                </strong>

                <span>
                    ${completed}/${topics.length}
                </span>

            </div>

            <div class="progress-track"
                 role="progressbar"
                 aria-label="${escapeHTML(subject)} progress"
                 aria-valuemin="0"
                 aria-valuemax="100"
                 aria-valuenow="${percentage}">

                <div class="progress-fill"
                     style="width: ${percentage}%">
                </div>

            </div>

            <div class="subject-progress-details">

                <small>${percentage}% completed</small>

                <small>
                    ${accuracy === null
                        ? "No quiz attempts"
                        : `Quiz accuracy: ${accuracy}%`}
                </small>

            </div>
        `;

        container.appendChild(item);
    });
}

// BEST SCORES

function renderBestScores() {
    const container =
        document.getElementById("best-scores-list");

    const scores = getAllTopics()
        .map(topic => ({
            ...topic,
            score: getBestScore(topic.id)
        }))
        .filter(topic => topic.score !== null)
        .sort((a, b) => b.score - a.score);

    if (!scores.length) {
        container.innerHTML = `
            <div class="dashboard-empty">
                <span>🏆</span>
                <p>Complete your first quiz to see your best score.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = scores.map(topic => `
        <div class="history-item">

            <div>
                <strong>${escapeHTML(topic.title)}</strong>

                <small>
                    ${escapeHTML(topic.subject)} ·
                    ${escapeHTML(topic.level)}
                </small>
            </div>

            <span class="history-score
                ${topic.score >= 4
                    ? "score-good"
                    : topic.score === 3
                        ? "score-average"
                        : "score-low"}">

                ${topic.score}/5

            </span>

        </div>
    `).join("");
}

// FORMAT DATE

function formatQuizDate(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

// RECENT QUIZ HISTORY

function renderQuizHistory() {
    const container =
        document.getElementById("quiz-history-list");

    if (!quizHistory.length) {
        container.innerHTML = `
            <div class="dashboard-empty">
                <span>📝</span>
                <p>No quiz attempts yet. Start learning!</p>
            </div>
        `;
        return;
    }

    const recent = [...quizHistory]
        .reverse()
        .slice(0, 10);

    container.innerHTML = recent.map(result => `
        <div class="history-item">

            <div>
                <strong>
                    ${escapeHTML(result.topicTitle)}
                </strong>

                <small>
                    ${escapeHTML(result.subject)} ·
                    ${escapeHTML(formatQuizDate(result.date))}
                </small>
            </div>

            <span class="history-score
                ${result.score >= 4
                    ? "score-good"
                    : result.score === 3
                        ? "score-average"
                        : "score-low"}">

                ${result.score}/${result.total}

            </span>

        </div>
    `).join("");
}

// RESET PROGRESS

function resetProgress() {
    const confirmed = window.confirm(
        "Are you sure? All completed lessons and quiz scores will be deleted. This cannot be undone."
    );

    if (!confirmed) return;

    try {
        localStorage.removeItem(STORAGE_KEY);
        storageAvailable = true;

    } catch (error) {
        storageAvailable = false;

        window.alert(
            "Saved progress could not be deleted. Please check your browser storage settings."
        );

        return;
    }

    appState.completedTopics.clear();
    appState.selectedTopic = null;
    appState.currentStep = 0;

    quizHistory.length = 0;

    quizState.topic = null;
    quizState.questions = [];
    quizState.currentQuestion = 0;
    quizState.answers = [];
    quizState.score = 0;
    quizState.finished = false;

    saveProgress();
    renderTopics();
    renderProgress();
}

// CONNECT EXISTING APPLICATION

const originalCompleteLesson = completeLesson;

completeLesson = function () {
    originalCompleteLesson();
    saveProgress();
};

const originalFinishQuiz = finishQuiz;

finishQuiz = function () {
    if (quizState.finished) return;

    originalFinishQuiz();
    saveProgress();
};

const originalShowPage = showPage;

showPage = function (pageName) {
    originalShowPage(pageName);

    if (pageName === "progress") {
        renderProgress();
    }
};

// INITIALIZE PROGRESS SYSTEM

loadProgress();
renderTopics();
