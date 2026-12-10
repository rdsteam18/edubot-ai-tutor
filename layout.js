// ==========================================
// EDUBOT 2.0 - APPLICATION LAYOUT ENGINE
// ==========================================

(function () {

    "use strict";

    const sidebar =
        document.getElementById("app-sidebar");

    const sidebarToggle =
        document.getElementById("sidebar-toggle");

    const sidebarOverlay =
        document.getElementById("sidebar-overlay");

    const mobileMore =
        document.getElementById("mobile-more");

    const brandHome =
        document.getElementById("brand-home");

    const toast =
        document.getElementById("app-toast");

    const mobileScreen =
        window.matchMedia("(max-width: 900px)");

    let toastTimeout;
    let previousFocus = null;


    // ======================================
    // SIDEBAR MANAGEMENT
    // ======================================

    function openSidebar() {

        if (!mobileScreen.matches) return;

        previousFocus = document.activeElement;

        sidebar.classList.add("is-open");

        sidebarOverlay.hidden = false;

        document.body.classList.add("sidebar-open");

        sidebarToggle.setAttribute(
            "aria-expanded", "true"
        );

        sidebarToggle.setAttribute(
            "aria-label", "Close navigation"
        );

        mobileMore.setAttribute(
            "aria-expanded", "true"
        );

        const firstLink =
            sidebar.querySelector("button");

        if (firstLink) firstLink.focus();

    }


    function closeSidebar(restoreFocus = true) {

        const wasOpen =
            sidebar.classList.contains("is-open");

        sidebar.classList.remove("is-open");

        sidebarOverlay.hidden = true;

        document.body.classList.remove("sidebar-open");

        sidebarToggle.setAttribute(
            "aria-expanded", "false"
        );

        sidebarToggle.setAttribute(
            "aria-label", "Open navigation"
        );

        mobileMore.setAttribute(
            "aria-expanded", "false"
        );

        if (
            wasOpen &&
            restoreFocus &&
            mobileScreen.matches &&
            previousFocus
        ) {
            previousFocus.focus();
        }

        previousFocus = null;

    }


    function toggleSidebar() {

        if (sidebar.classList.contains("is-open")) {

            closeSidebar();

        } else {

            openSidebar();

        }

    }


    sidebarToggle.addEventListener(
        "click", toggleSidebar
    );

    mobileMore.addEventListener(
        "click", toggleSidebar
    );

    sidebarOverlay.addEventListener(
        "click", () => closeSidebar()
    );


    document.addEventListener("keydown", function (event) {

        if (!sidebar.classList.contains("is-open")) {
            return;
        }

        if (event.key === "Escape") {

            closeSidebar();

        }

        if (event.key === "Tab") {

            const focusable = [
                ...sidebar.querySelectorAll(
                    "button:not([disabled]), a[href]"
                )
            ];

            const first = focusable[0];

            const last = focusable[focusable.length - 1];

            if (!first || !last) return;

            if (!sidebar.contains(document.activeElement)) {

                event.preventDefault();

                (event.shiftKey ? last : first).focus();

            } else if (
                event.shiftKey &&
                document.activeElement === first
            ) {

                event.preventDefault();

                last.focus();

            } else if (
                !event.shiftKey &&
                document.activeElement === last
            ) {

                event.preventDefault();

                first.focus();

            }

        }

    });


    function handleScreenChange(event) {

        if (!event.matches) {

            closeSidebar(false);

        }

    }

    if (mobileScreen.addEventListener) {

        mobileScreen.addEventListener(
            "change", handleScreenChange
        );

    } else {

        mobileScreen.addListener(handleScreenChange);

    }


    // ======================================
    // TOAST NOTIFICATIONS
    // ======================================

    function showToast(message, duration = 3500) {

        clearTimeout(toastTimeout);

        toast.textContent = message;

        toast.hidden = false;

        toastTimeout = setTimeout(function () {

            toast.hidden = true;

        }, duration);

    }


    // ======================================
    // FUTURE MODULE PLACEHOLDERS
    // ======================================

    document.querySelectorAll(".future-link")
        .forEach(function (button) {

            button.addEventListener("click", function () {

                const feature = button.dataset.feature;

                showToast(
                    feature +
                    " is coming in an upcoming development phase."
                );

            });

        });


    // ======================================
    // BRAND NAVIGATION
    // ======================================

    brandHome.addEventListener("click", function (event) {

        event.preventDefault();

        closeSidebar(false);

        showPage("home");

    });


    // ======================================
    // CURRENT DATE
    // ======================================

    function updateDashboardDate() {

        const dateElement =
            document.getElementById("dashboard-date");

        const today = new Date();

        dateElement.textContent =
            today.toLocaleDateString("en-IN", {

                weekday: "short",

                day: "numeric",

                month: "short",

                year: "numeric"

            });

    }


    // ======================================
    // LIVE DASHBOARD STATISTICS
    // ======================================

    function updateOverviewStats() {

        const subjects = Object.keys(courseData);

        const allTopics = subjects.flatMap(
            function (subject) {

                return Object.values(
                    courseData[subject]
                ).flat();

            }
        );

        const availableTopics = allTopics.filter(
            function (topic) {

                return Array.isArray(topic.steps) &&
                    topic.steps.length > 0;

            }
        );

        const questionCount = availableTopics.reduce(
            function (total, topic) {

                const questions = quizData[topic.id];

                return total + (
                    Array.isArray(questions)
                        ? questions.length
                        : 0
                );

            }, 0
        );

        const completedCount = availableTopics.filter(
            function (topic) {

                return appState.completedTopics.has(
                    topic.id
                );

            }
        ).length;


        document.getElementById(
            "overview-subjects"
        ).textContent = subjects.length;

        document.getElementById(
            "overview-lessons"
        ).textContent = availableTopics.length;

        document.getElementById(
            "overview-questions"
        ).textContent = questionCount;

        document.getElementById(
            "overview-completed"
        ).textContent = completedCount;


        document.getElementById(
            "subject-count"
        ).textContent =
            "✓ " + subjects.length + " Subjects";

        document.getElementById(
            "topic-count"
        ).textContent =
            "✓ " + availableTopics.length + " Lessons";

    }


    // ======================================
    // START LEARNING BUTTON
    // ======================================

    document.getElementById("explore-subjects")
        .addEventListener("click", function () {

            const reducedMotion =
                window.matchMedia(
                    "(prefers-reduced-motion: reduce)"
                ).matches;

            document.getElementById("subject-section")
                .scrollIntoView({

                    behavior: reducedMotion
                        ? "auto"
                        : "smooth",

                    block: "start"

                });

        });


    // Prevent fixed header from covering
    // the subject selection section.

    document.getElementById(
        "subject-section"
    ).style.scrollMarginTop = "90px";


    // ======================================
    // EXISTING NAVIGATION INTEGRATION
    // ======================================

    const coreShowPage = showPage;

    showPage = function (pageName) {

        coreShowPage(pageName);

        closeSidebar(false);

        if (pageName === "home") {

            updateOverviewStats();

            updateDashboardDate();

        }

    };


    // ======================================
    // LESSON COMPLETION INTEGRATION
    // ======================================

    const coreCompleteLesson = completeLesson;

    completeLesson = function () {

        coreCompleteLesson();

        updateOverviewStats();

    };


    // ======================================
    // FIX STALE QUIZ WHEN CHANGING TOPIC
    // ======================================

    const coreOpenTopic = openTopic;

    openTopic = function (topic) {

        if (
            topic &&
            Array.isArray(topic.steps) &&
            topic.steps.length > 0 &&
            quizState.topic &&
            quizState.topic.id !== topic.id
        ) {

            quizState.topic = null;

            quizState.questions = [];

            quizState.currentQuestion = 0;

            quizState.answers = [];

            quizState.score = 0;

            quizState.finished = false;

        }

        coreOpenTopic(topic);

    };


    // ======================================
    // PUBLIC LAYOUT UTILITIES
    // ======================================

    window.EduBotLayout = Object.freeze({

        showToast: showToast,

        refreshStats: updateOverviewStats,

        openSidebar: openSidebar,

        closeSidebar: closeSidebar

    });


    // ======================================
    // INITIALIZATION
    // ======================================

    updateDashboardDate();

    updateOverviewStats();

    console.log(
        "EduBot 2.0 layout initialized successfully."
    );

})();
