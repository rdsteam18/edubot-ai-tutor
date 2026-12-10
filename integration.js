// ==========================================
// EDUBOT 2.0 - INTEGRATION LAYER
// ==========================================

(function () {

    "use strict";

    if (window.EduBotIntegration) return;

    const state = {
        initialized: false,
        navigating: false,
        currentPage: "home"
    };

    // APPLICATION EVENTS

    function emit(name, detail = {}) {

        document.dispatchEvent(
            new CustomEvent(`edubot:${name}`, {
                detail
            })
        );

    }

    function subscribe(name, callback) {

        if (typeof callback !== "function") {
            throw new TypeError(
                "Callback must be a function."
            );
        }

        const handler = event => {
            callback(event.detail);
        };

        document.addEventListener(
            `edubot:${name}`,
            handler
        );

        return function unsubscribe() {

            document.removeEventListener(
                `edubot:${name}`,
                handler
            );

        };

    }

    // CURRICULUM HELPERS

    function getTopics() {

        const topics = [];

        Object.entries(courseData).forEach(
            ([subject, levels]) => {

                Object.entries(levels).forEach(
                    ([level, entries]) => {

                        entries.forEach(topic => {

                            topics.push({
                                ...topic,
                                subject,
                                level
                            });

                        });

                    }
                );

            }
        );

        return topics;

    }

    function findTopic(id) {

        return getTopics().find(
            topic => topic.id === id
        ) || null;

    }

    function pageExists(page) {

        return Boolean(
            document.getElementById(
                `${page}-page`
            )
        );

    }

    function getVisiblePage() {

        const page = Array.from(
            document.querySelectorAll(".page")
        ).find(item =>

            !item.hidden &&
            getComputedStyle(item).display !== "none"

        );

        return page
            ? page.id.replace(/-page$/, "")
            : null;

    }

    // QUIZ SESSION MANAGEMENT

    function hasUnfinishedQuiz() {

        return Boolean(

            quizState.topic &&
            !quizState.finished &&
            quizState.answers.length > 0

        );

    }

    function resetQuizSession() {

        quizState.topic = null;
        quizState.questions = [];
        quizState.currentQuestion = 0;
        quizState.answers = [];
        quizState.score = 0;
        quizState.finished = false;

    }

    // PRESERVE EXISTING ROUTER

    const originalShowPage = showPage;

    showPage = function (pageName) {

        if (
            typeof pageName !== "string" ||
            !pageExists(pageName)
        ) {

            console.warn(
                "EduBot: Invalid page.",
                pageName
            );

            return false;

        }

        if (state.navigating) return false;

        state.navigating = true;

        const previousPage = state.currentPage;

        try {

            // PREVENT OLD QUIZ FROM APPEARING
            // FOR A DIFFERENT SELECTED LESSON

            if (

                pageName === "quiz" &&
                appState.selectedTopic &&
                quizState.topic &&
                quizState.topic.id !==
                    appState.selectedTopic.id

            ) {

                if (hasUnfinishedQuiz()) {

                    const approved = window.confirm(
                        "You have an unfinished quiz " +
                        "for another topic. Discard it " +
                        "and continue?"
                    );

                    if (!approved) return false;

                }

                resetQuizSession();

            }

            originalShowPage(pageName);

            state.currentPage =
                getVisiblePage() || pageName;

            emit("pagechange", {

                previousPage,

                page: state.currentPage

            });

            return true;

        } catch (error) {

            window.EduBotErrors?.record(
                "Navigation Error",
                error.message,
                { page: pageName }
            );

            console.error(error);

            return false;

        } finally {

            state.navigating = false;

        }

    };

    // SAFE LESSON OPENING

    const originalOpenTopic = openTopic;

    openTopic = function (topic) {

        const validTopic = findTopic(topic?.id);

        if (

            !validTopic ||
            !Array.isArray(validTopic.steps) ||
            !validTopic.steps.length

        ) {

            console.warn(
                "EduBot: Invalid lesson selected."
            );

            return false;

        }

        appState.subject = validTopic.subject;
        appState.level = validTopic.level;

        renderSubjects();

        document.querySelectorAll(
            ".level-card"
        ).forEach(button => {

            const active =
                button.dataset.level ===
                validTopic.level;

            button.classList.toggle(
                "selected",
                active
            );

            button.setAttribute(
                "aria-pressed",
                String(active)
            );

        });

        originalOpenTopic(validTopic);

        emit("lessonopen", {

            topicId: validTopic.id,

            subject: validTopic.subject,

            level: validTopic.level

        });

        return true;

    };

    // VALIDATE LESSON STEP

    const originalRenderLesson = renderLesson;

    renderLesson = function () {

        const topic = appState.selectedTopic;

        if (topic) {

            if (

                !Array.isArray(topic.steps) ||
                topic.steps.length === 0

            ) {

                appState.selectedTopic = null;
                appState.currentStep = 0;

            } else {

                const step = Number.isInteger(
                    appState.currentStep
                )
                    ? appState.currentStep
                    : 0;

                appState.currentStep = Math.max(

                    0,

                    Math.min(
                        step,
                        topic.steps.length - 1
                    )

                );

            }

        }

        originalRenderLesson();

    };

    // SAFE QUIZ START

    const originalStartQuiz = startQuiz;

    startQuiz = function (topic) {

        const validTopic = findTopic(topic?.id);

        if (

            !validTopic ||
            !hasQuiz(validTopic.id)

        ) {

            console.warn(
                "EduBot: Quiz unavailable."
            );

            return false;

        }

        // Resume the same unfinished quiz.

        if (

            quizState.topic?.id === validTopic.id &&
            !quizState.finished &&
            quizState.questions.length > 0

        ) {

            appState.selectedTopic = validTopic;

            showPage("quiz");

            return true;

        }

        // Protect a different unfinished quiz.

        if (hasUnfinishedQuiz()) {

            const approved = window.confirm(

                "Starting a new quiz will replace " +
                "your unfinished attempt. Continue?"

            );

            if (!approved) return false;

        }

        appState.selectedTopic = validTopic;

        appState.subject = validTopic.subject;

        appState.level = validTopic.level;

        appState.currentStep = 0;

        originalStartQuiz(validTopic);

        emit("quizstart", {

            topicId: validTopic.id,

            subject: validTopic.subject

        });

        return true;

    };

    // LESSON COMPLETION EVENTS

    const originalCompleteLesson = completeLesson;

    completeLesson = function () {

        const topic = appState.selectedTopic;

        if (!topic) return;

        const wasCompleted =
            appState.completedTopics.has(topic.id);

        originalCompleteLesson();

        if (

            !wasCompleted &&
            appState.completedTopics.has(topic.id)

        ) {

            emit("lessoncomplete", {

                topicId: topic.id,

                subject: topic.subject

            });

        }

    };

    // QUIZ COMPLETION EVENTS

    const originalFinishQuiz = finishQuiz;

    finishQuiz = function () {

        if (

            quizState.finished ||
            !quizState.topic ||
            !quizState.questions.length ||
            quizState.answers.length !==
                quizState.questions.length

        ) {

            return;

        }

        const previousCount = quizHistory.length;

        originalFinishQuiz();

        if (quizHistory.length > previousCount) {

            const result =
                quizHistory[quizHistory.length - 1];

            emit("quizcomplete", {
                ...result
            });

        }

    };

    // SAFE TEXT UTILITY

    function escapeHTML(value) {

        return String(value ?? "").replace(

            /[&<>"']/g,

            char => ({

                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"

            })[char]

        );

    }

    // PUBLIC APPLICATION API

    window.EduBotIntegration = Object.freeze({

        version: "2.0-phase1",

        getTopics,

        findTopic,

        pageExists,

        getCurrentPage: () =>
            getVisiblePage() || state.currentPage,

        navigate: page => showPage(page),

        hasUnfinishedQuiz,

        escapeHTML,

        emit,

        on: subscribe,

        isReady: () => state.initialized

    });

    // INITIALIZE

    state.currentPage =
        getVisiblePage() || "home";

    state.initialized = true;

    emit("ready", {

        version: "2.0-phase1",

        topics: getTopics().length

    });

    console.log(
        "EduBot Integration Layer initialized."
    );

})();
