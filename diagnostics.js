// ==========================================
// EDUBOT 2.0 - SYSTEM DIAGNOSTICS
// ==========================================

(function () {

    "use strict";

    if (window.EduBotDiagnostics) return;

    const EXPECTED = {
        subjects: 9,
        topics: 36,
        questions: 180,
        steps: 144
    };

    let lastReport = null;

    function result(name, status, message) {

        return {
            name,
            status,
            message: String(message)
        };

    }

    function safeHTML(value) {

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

    function getTopics() {

        return window.EduBotIntegration.getTopics();

    }

    // ======================================
    // CHECK 1 - BROWSER COMPATIBILITY
    // ======================================

    function checkBrowser() {

        const required = {

            "Local Storage":
                typeof window.localStorage !== "undefined",

            "Custom Events":
                typeof CustomEvent === "function",

            "Dialog API":
                typeof HTMLDialogElement !== "undefined" &&
                typeof HTMLDialogElement.prototype
                    .showModal === "function",

            "Media Queries":
                typeof window.matchMedia === "function",

            "Blob API":
                typeof Blob === "function",

            "URL API":
                typeof URL.createObjectURL === "function"

        };

        const missing = Object.keys(required).filter(
            key => !required[key]
        );

        return result(

            "Browser compatibility",

            missing.length ? "fail" : "pass",

            missing.length
                ? `Missing APIs: ${missing.join(", ")}`
                : "All required browser APIs available."

        );

    }

    // ======================================
    // CHECK 2 - CURRICULUM
    // ======================================

    function checkCurriculum() {

        const topics = getTopics();

        const ids = new Set();

        const problems = [];

        let stepCount = 0;

        const validText = value =>

            typeof value === "string" &&
            value.trim().length > 0;

        topics.forEach(topic => {

            if (!validText(topic.id)) {

                problems.push("Missing topic ID.");

            } else if (ids.has(topic.id)) {

                problems.push(
                    `Duplicate ID: ${topic.id}`
                );

            }

            ids.add(topic.id);

            if (!validText(topic.title)) {

                problems.push(
                    `Missing title: ${topic.id}`
                );

            }

            if (

                !Array.isArray(topic.steps) ||
                topic.steps.length === 0

            ) {

                problems.push(
                    `Missing steps: ${topic.id}`
                );

                return;

            }

            stepCount += topic.steps.length;

            topic.steps.forEach((step, index) => {

                if (

                    !validText(step?.title) ||
                    !validText(step?.explanation) ||
                    !validText(step?.example)

                ) {

                    problems.push(
                        `Invalid step ${index + 1}: ` +
                        topic.id
                    );

                }

            });

        });

        if (problems.length) {

            return result(
                "Curriculum integrity",
                "fail",
                problems.slice(0, 10).join("; ")
            );

        }

        const subjects = Object.keys(courseData).length;

        const expected =

            subjects === EXPECTED.subjects &&
            topics.length === EXPECTED.topics &&
            stepCount === EXPECTED.steps;

        return result(

            "Curriculum integrity",

            expected ? "pass" : "warning",

            `${subjects} subjects, ` +
            `${topics.length} lessons, ` +
            `${stepCount} valid lesson steps.` +
            (expected
                ? ""
                : " Counts differ from Phase 1 baseline.")

        );

    }

    // ======================================
    // CHECK 3 - QUIZ DATA
    // ======================================

    function checkQuizzes() {

        const topics = getTopics();

        const problems = [];

        let count = 0;

        topics.forEach(topic => {

            const questions = quizData[topic.id];

            if (

                !Array.isArray(questions) ||
                questions.length !== 5

            ) {

                problems.push(
                    `Expected 5 questions: ${topic.id}`
                );

                return;

            }

            questions.forEach((question, index) => {

                count++;

                const valid =

                    question &&
                    typeof question.question === "string" &&
                    question.question.trim() &&
                    Array.isArray(question.options) &&
                    question.options.length === 4 &&
                    question.options.every(option =>

                        typeof option === "string" &&
                        option.trim().length > 0

                    ) &&
                    new Set(

                        question.options.map(
                            option =>
                                option.trim().toLowerCase()
                        )

                    ).size === 4 &&
                    Number.isInteger(question.answer) &&
                    question.answer >= 0 &&
                    question.answer < 4 &&
                    typeof question.explanation === "string" &&
                    question.explanation.trim();

                if (!valid) {

                    problems.push(

                        `${topic.id}: Question ${index + 1}`

                    );

                }

            });

        });

        const validIds = new Set(
            topics.map(topic => topic.id)
        );

        Object.keys(quizData).forEach(id => {

            if (!validIds.has(id)) {

                problems.push(
                    `Orphan quiz: ${id}`
                );

            }

        });

        if (problems.length) {

            return result(

                "Quiz data integrity",

                "fail",

                problems.slice(0, 10).join("; ")

            );

        }

        return result(

            "Quiz data integrity",

            count === EXPECTED.questions
                ? "pass"
                : "warning",

            `${count} structurally valid MCQs. ` +
            "Answer indexes and options validated."

        );

    }

    // ======================================
    // CHECK 4 - QUIZ SHUFFLE ENGINE
    // ======================================

    function checkQuizEngine() {

        let tested = 0;

        for (const questions of Object.values(quizData)) {

            for (const question of questions) {

                const before = JSON.stringify(question);

                const correct =
                    question.options[question.answer];

                for (let i = 0; i < 5; i++) {

                    const shuffled =
                        shuffleOptions(question);

                    if (

                        shuffled.options[
                            shuffled.answer
                        ] !== correct ||

                        JSON.stringify(question) !== before ||

                        shuffled.options.length !==
                            question.options.length ||

                        JSON.stringify(
                            [...shuffled.options].sort()
                        ) !== JSON.stringify(
                            [...question.options].sort()
                        )

                    ) {

                        return result(

                            "Quiz shuffle engine",

                            "fail",

                            `Shuffle failed: ${question.question}`

                        );

                    }

                    tested++;

                }

            }

        }

        return result(

            "Quiz shuffle engine",

            "pass",

            `${tested} shuffle operations passed. ` +
            "Correct answers preserved."

        );

    }

    // ======================================
    // CHECK 5 - SEARCH INDEX
    // ======================================

    function checkSearch() {

        const engine = window.EduBotSearchEngine;

        if (!engine) {

            return result(

                "Universal Search",

                "fail",

                "Search engine not initialized."

            );

        }

        const topics = getTopics();

        const steps = topics.reduce(
            (sum, topic) =>
                sum + (topic.steps?.length || 0),
            0
        );

        const questions = topics.reduce(
            (sum, topic) =>
                sum + (quizData[topic.id]?.length || 0),
            0
        );

        const stats = engine.getStats();

        const expected =

            Object.keys(courseData).length +
            topics.length +
            steps +
            questions;

        const missing = topics.filter(topic =>

            !engine.getRecord(`lesson:${topic.id}`)

        );

        const validCounts =

            stats.subject === Object.keys(courseData).length &&
            stats.lesson === topics.length &&
            stats.step === steps &&
            stats.question === questions;

        if (

            stats.total < expected ||
            missing.length ||
            !validCounts

        ) {

            return result(

                "Universal Search",

                "fail",

                `${stats.total} indexed; ` +
                `expected at least ${expected}. ` +
                `Missing lessons: ${missing.length}.`

            );

        }

        const sample = topics[0];

        if (sample) {

            const response = engine.search(

                sample.title,

                { filter: "lessons", limit: 100 }

            );

            if (!response.results.some(item =>

                item.id === `lesson:${sample.id}`

            )) {

                return result(

                    "Universal Search",

                    "fail",

                    "Exact lesson search failed."

                );

            }

        }

        return result(

            "Universal Search",

            "pass",

            `${stats.total} records indexed. ` +
            "Sample exact search passed."

        );

    }

    // ======================================
    // CHECK 6 - LOCAL STORAGE
    // ======================================

    function checkStorage() {

        const key =

            "__edubot_diagnostic_" +
            Date.now() +
            "_" +
            Math.random().toString(36).slice(2);

        try {

            localStorage.setItem(key, "test");

            const valid =
                localStorage.getItem(key) === "test";

            return result(

                "Local storage",

                valid ? "pass" : "fail",

                valid
                    ? "Read/write test passed."
                    : "Storage read/write mismatch."

            );

        } catch (error) {

            return result(

                "Local storage",

                "fail",

                error.message

            );

        } finally {

            try {
                localStorage.removeItem(key);
            } catch (_) {
                // Storage may be unavailable.
            }

        }

    }

    // ======================================
    // CHECK 7 - PROGRESS DATA
    // ======================================

    function checkProgress() {

        const ids = new Set(

            getTopics().map(topic => topic.id)

        );

        if (!(appState.completedTopics instanceof Set)) {

            return result(

                "Progress integrity",

                "fail",

                "Completed topics is not a Set."

            );

        }

        const invalidTopics = [

            ...appState.completedTopics

        ].filter(id => !ids.has(id));

        const invalidScores = quizHistory.filter(

            item =>

                !item ||
                !ids.has(item.topicId) ||
                !Number.isInteger(item.score) ||
                item.score < 0 ||
                item.total !== 5 ||
                item.score > item.total

        );

        if (

            invalidTopics.length ||
            invalidScores.length

        ) {

            return result(

                "Progress integrity",

                "fail",

                `${invalidTopics.length} invalid topics; ` +
                `${invalidScores.length} invalid scores.`

            );

        }

        const saved = localStorage.getItem(
            "edubot_progress_v1"
        );

        if (saved) {

            const parsed = JSON.parse(saved);

            if (

                parsed.version !== 1 ||
                !Array.isArray(parsed.completedTopics) ||
                !Array.isArray(parsed.quizHistory)

            ) {

                return result(

                    "Progress integrity",

                    "fail",

                    "Invalid saved progress structure."

                );

            }

            const invalidSavedTopics =
                parsed.completedTopics.some(
                    id => !ids.has(id)
                );

            const invalidSavedScores =
                parsed.quizHistory.some(item =>

                    !item ||
                    !ids.has(item.topicId) ||
                    !Number.isInteger(item.score) ||
                    item.score < 0 ||
                    item.total !== 5 ||
                    item.score > item.total

                );

            if (

                invalidSavedTopics ||
                invalidSavedScores

            ) {

                return result(

                    "Progress integrity",

                    "warning",

                    "Invalid entries exist in saved progress."

                );

            }

        }

        return result(

            "Progress integrity",

            "pass",

            `${appState.completedTopics.size} completed topics; ` +
            `${quizHistory.length} valid quiz attempts.`

        );

    }

    // ======================================
    // CHECK 8 - APPLICATION ROUTER
    // ======================================

    function checkRouter() {

        const pages = [

            "home",
            "learn",
            "quiz",
            "progress",
            "settings"

        ];

        const missing = pages.filter(page =>

            !document.getElementById(`${page}-page`)

        );

        const visible = Array.from(

            document.querySelectorAll(".page")

        ).filter(page =>

            !page.hidden &&
            getComputedStyle(page).display !== "none"

        );

        if (

            missing.length ||
            typeof showPage !== "function" ||
            visible.length !== 1

        ) {

            return result(

                "Application router",

                "fail",

                `Missing pages: ${missing.join(", ") || "None"}. ` +
                `Visible pages: ${visible.length}.`

            );

        }

        return result(

            "Application router",

            "pass",

            "All required pages available. " +
            "Exactly one page visible."

        );

    }

    // ======================================
    // CHECK 9 - DOM INTEGRITY
    // ======================================

    function checkDOM() {

        const ids = new Set();

        const duplicates = new Set();

        document.querySelectorAll("[id]").forEach(

            element => {

                if (ids.has(element.id)) {

                    duplicates.add(element.id);

                }

                ids.add(element.id);

            }

        );

        return result(

            "HTML element integrity",

            duplicates.size ? "fail" : "pass",

            duplicates.size

                ? `Duplicate IDs: ${[...duplicates].join(", ")}`

                : `${ids.size} unique element IDs.`

        );

    }

    // ======================================
    // CHECK 10 - MOBILE INTERFACE
    // ======================================

    function checkMobile() {

        const available =

            Boolean(window.EduBotMobile) &&
            Boolean(document.querySelector(
                ".edubot-mobile-nav"
            )) &&
            Boolean(document.getElementById(
                "edubot-mobile-drawer"
            ));

        return result(

            "Mobile interface",

            available ? "pass" : "fail",

            available

                ? "Mobile navigation and drawer initialized."

                : "Mobile components missing."

        );

    }

    // ======================================
    // CHECK 11 - THEME VARIABLES
    // ======================================

    function checkTheme() {

        const styles = getComputedStyle(
            document.documentElement
        );

        const required = [

            "--theme-surface",
            "--theme-text",
            "--theme-border",
            "--theme-accent",
            "--theme-muted"

        ];

        const missing = required.filter(

            property =>

                !styles.getPropertyValue(
                    property
                ).trim()

        );

        return result(

            "Theme engine",

            missing.length ? "warning" : "pass",

            missing.length

                ? `Missing root variables: ${missing.join(", ")}`

                : "Required root theme variables available."

        );

    }

    // ======================================
    // CHECK 12 - HORIZONTAL OVERFLOW
    // ======================================

    function checkOverflow() {

        const width =
            document.documentElement.clientWidth;

        const scrollWidth =
            document.documentElement.scrollWidth;

        const overflow = scrollWidth - width;

        return result(

            "Responsive layout",

            overflow > 2 ? "warning" : "pass",

            overflow > 2

                ? `Horizontal overflow: ${overflow}px.`

                : `No document overflow at ${width}px.`

        );

    }

    // ======================================
    // CHECK 13 - EXTERNAL RESOURCES
    // ======================================

    function checkExternalResources() {

        const external = [];

        document.querySelectorAll(

            "script[src], " +
            "link[rel='stylesheet'][href], " +
            "img[src], iframe[src]"

        ).forEach(element => {

            const source =

                element.getAttribute("src") ||
                element.getAttribute("href");

            try {

                const url = new URL(
                    source,
                    document.baseURI
                );

                if (

                    ["http:", "https:"]
                        .includes(url.protocol) &&

                    url.origin !== location.origin

                ) {

                    external.push(source);

                }

            } catch (_) {
                // Invalid URLs are handled by the browser.
            }

        });

        return result(

            "Offline resource audit",

            external.length ? "warning" : "pass",

            external.length

                ? `External resources detected: ${external.length}.`

                : "No external URLs in inspected resource elements."

        );

    }

    // ======================================
    // CHECK 14 - INTEGRATION LAYER
    // ======================================

    function checkIntegration() {

        const ready =

            window.EduBotIntegration?.isReady();

        return result(

            "Integration layer",

            ready ? "pass" : "fail",

            ready

                ? "Application integration API initialized."

                : "Integration layer unavailable."

        );

    }

    // ======================================
    // CHECK 15 - RUNTIME ERRORS
    // ======================================

    function checkErrors() {

        if (!window.EduBotErrors) {

            return result(

                "Runtime error monitor",

                "fail",

                "Error monitor unavailable."

            );

        }

        const errors = window.EduBotErrors.getAll();

        return result(

            "Runtime errors",

            errors.length ? "warning" : "pass",

            errors.length

                ? `${errors.length} captured errors. ` +
                  errors.slice(-3).map(
                      error => error.message
                  ).join("; ")

                : "No errors captured in this session."

        );

    }

    // ======================================
    // RUN ALL CHECKS
    // ======================================

    function run() {

        const start = performance.now();

        const checks = [

            ["Browser", checkBrowser],
            ["Curriculum", checkCurriculum],
            ["Quiz data", checkQuizzes],
            ["Quiz engine", checkQuizEngine],
            ["Search", checkSearch],
            ["Storage", checkStorage],
            ["Progress", checkProgress],
            ["Router", checkRouter],
            ["DOM", checkDOM],
            ["Mobile", checkMobile],
            ["Theme", checkTheme],
            ["Responsive layout", checkOverflow],
            ["Offline resources", checkExternalResources],
            ["Integration", checkIntegration],
            ["Runtime errors", checkErrors]

        ];

        const results = checks.map(

            ([name, check]) => {

                try {

                    return check();

                } catch (error) {

                    return result(

                        name,

                        "fail",

                        error.message

                    );

                }

            }

        );

        lastReport = {

            application: "EduBot 2.0",

            version: "Phase 1.6",

            timestamp: new Date().toISOString(),

            durationMs: Math.round(
                performance.now() - start
            ),

            summary: {

                total: results.length,

                passed: results.filter(
                    item => item.status === "pass"
                ).length,

                warnings: results.filter(
                    item => item.status === "warning"
                ).length,

                failed: results.filter(
                    item => item.status === "fail"
                ).length

            },

            results

        };

        console.table(results);

        console.log(

            "EduBot Diagnostics:",

            lastReport.summary

        );

        return lastReport;

    }

    // ======================================
    // DIAGNOSTICS USER INTERFACE
    // ======================================

    const dialog = document.createElement("dialog");

    dialog.id = "edubot-diagnostics";

    dialog.className = "diagnostics-dialog";

    dialog.setAttribute("aria-modal", "true");

    dialog.setAttribute(
        "aria-label",
        "EduBot System Diagnostics"
    );

    dialog.innerHTML = `

        <div class="diagnostics-inner">

            <div class="diagnostics-header">

                <div class="diagnostics-logo">🛡️</div>

                <div class="diagnostics-heading">

                    <h2>System Diagnostics</h2>

                    <p>EduBot 2.0 · Developer Tools</p>

                </div>

                <button
                    type="button"
                    class="diagnostics-close"
                    aria-label="Close diagnostics"
                >×</button>

            </div>

            <div
                class="diagnostics-body"
                id="diagnostics-results"
                aria-live="polite"
            >

                <div class="diagnostics-empty">

                    <h3>Ready to check your system</h3>

                    <p>
                        Run diagnostics to validate
                        application data, modules
                        and browser compatibility.
                    </p>

                </div>

            </div>

            <div class="diagnostics-footer">

                <button
                    type="button"
                    class="diagnostics-run"
                    id="run-diagnostics"
                >
                    Run Diagnostics
                </button>

                <button
                    type="button"
                    class="diagnostics-secondary"
                    id="export-diagnostics"
                    disabled
                >
                    Export Report
                </button>

                <button
                    type="button"
                    class="diagnostics-secondary"
                    id="close-diagnostics"
                >
                    Close
                </button>

            </div>

        </div>

    `;

    document.body.appendChild(dialog);

    function renderReport(report) {

        const container = dialog.querySelector(
            "#diagnostics-results"
        );

        container.innerHTML = `

            <div class="diagnostics-stats">

                <div class="diagnostics-stat">

                    <strong class="diagnostics-pass">
                        ${report.summary.passed}
                    </strong>

                    <small>Passed</small>

                </div>

                <div class="diagnostics-stat">

                    <strong class="diagnostics-warning">
                        ${report.summary.warnings}
                    </strong>

                    <small>Warnings</small>

                </div>

                <div class="diagnostics-stat">

                    <strong class="diagnostics-fail">
                        ${report.summary.failed}
                    </strong>

                    <small>Failed</small>

                </div>

            </div>

            <div class="diagnostics-list">

                ${report.results.map(item => `

                    <div class="diagnostics-item">

                        <span class="diagnostics-item-icon">

                            ${item.status === "pass"
                                ? "✓"
                                : item.status === "warning"
                                    ? "⚠"
                                    : "✕"}

                        </span>

                        <div class="diagnostics-item-info">

                            <strong>
                                ${safeHTML(item.name)}
                            </strong>

                            <p>
                                ${safeHTML(item.message)}
                            </p>

                        </div>

                        <span class="
                            diagnostics-status
                            diagnostics-${item.status}
                        ">
                            ${item.status.toUpperCase()}
                        </span>

                    </div>

                `).join("")}

            </div>

            <p style="
                font-size:12px;
                color:var(--theme-muted);
                margin-top:15px;
            ">
                Completed in ${report.durationMs} ms.
                Automated checks do not replace
                manual functionality testing.
            </p>

        `;

        dialog.querySelector(
            "#export-diagnostics"
        ).disabled = false;

    }

    function open() {

        if (!dialog.open) {

            dialog.showModal();

        }

    }

    function close() {

        if (dialog.open) {

            dialog.close();

        }

    }

    function exportReport() {

        if (!lastReport) return;

        const blob = new Blob(

            [JSON.stringify(lastReport, null, 2)],

            { type: "application/json" }

        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;

        link.download =

            "edubot-diagnostics-" +
            new Date().toISOString().slice(0, 10) +
            ".json";

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(
            () => URL.revokeObjectURL(url),
            1000
        );

    }

    dialog.querySelector(
        "#run-diagnostics"
    ).addEventListener("click", function () {

        renderReport(run());

    });

    dialog.querySelector(
        "#export-diagnostics"
    ).addEventListener("click", exportReport);

    dialog.querySelector(
        ".diagnostics-close"
    ).addEventListener("click", close);

    dialog.querySelector(
        "#close-diagnostics"
    ).addEventListener("click", close);

    // ======================================
    // ADD DEVELOPER TOOLS TO SETTINGS
    // ======================================

    function mountSettingsPanel() {

        const settingsPage = document.getElementById(
            "settings-page"
        );

        if (!settingsPage) return;

        if (document.getElementById(
            "diagnostics-settings-panel"
        )) return;

        const panel = document.createElement("section");

        panel.id = "diagnostics-settings-panel";

        panel.className =
            "diagnostics-settings-panel";

        panel.innerHTML = `

            <h3>Developer Tools</h3>

            <p>
                Check application health,
                curriculum integrity,
                storage and browser compatibility.
                Diagnostics do not reset your progress.
            </p>

            <button
                type="button"
                class="diagnostics-launch"
            >
                🛡️ Open System Diagnostics
            </button>

        `;

        panel.querySelector(
            "button"
        ).addEventListener("click", open);

        settingsPage.appendChild(panel);

    }

    // RESTORE PANEL IF SETTINGS IS RE-RENDERED

    window.EduBotIntegration?.on(

        "pagechange",

        event => {

            if (event.page === "settings") {

                mountSettingsPanel();

            }

        }

    );

    window.addEventListener("edubot:settingschange", mountSettingsPanel);
    window.addEventListener("edubot:themechange", mountSettingsPanel);

    // KEYBOARD SHORTCUT

    document.addEventListener(

        "keydown",

        function (event) {

            if (

                (event.ctrlKey || event.metaKey) &&
                event.altKey &&
                event.key.toLowerCase() === "d" &&
                !document.querySelector("dialog[open]")

            ) {

                event.preventDefault();

                open();

            }

        }

    );

    // PUBLIC DIAGNOSTICS API

    window.EduBotDiagnostics = Object.freeze({

        run,

        open,

        close,

        exportReport,

        getLastReport: () => lastReport

    });

    mountSettingsPanel();

    console.log(
        "EduBot System Diagnostics initialized."
    );

})();
