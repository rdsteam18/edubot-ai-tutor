// ==========================================
// EDUBOT 2.0 - UNIVERSAL SEARCH INTERFACE
// ==========================================

(function () {
    "use strict";

    const engine = window.EduBotSearchEngine;

    if (!engine) {
        console.error("Search engine not loaded.");
        return;
    }

    const HISTORY_KEY = "edubot_search_history_v1";

    const searchIcon = `
        <svg
            class="search-icon-svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
        >
            <circle cx="11" cy="11" r="7"></circle>
            <path d="m20 20-4-4"></path>
        </svg>
    `;

    const state = {

        query: "",

        filter: "all",

        limit: 20,

        activeIndex: -1,

        results: [],

        history: loadHistory()

    };

    let searchTimer = null;

    let previousFocus = null;

    // SAFE HTML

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

    function highlight(value, query) {

        const text = String(value ?? "");

        const terms = String(query)
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .sort((a, b) => b.length - a.length);

        if (!terms.length) {
            return safeHTML(text);
        }

        const pattern = terms.map(term =>

            term.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            )

        ).join("|");

        const regex = new RegExp(
            `(${pattern})`,
            "giu"
        );

        return text.split(regex).map(

            (part, index) => index % 2

                ? `<mark>${safeHTML(part)}</mark>`

                : safeHTML(part)

        ).join("");

    }

    // RECENT SEARCH HISTORY

    function loadHistory() {

        try {

            const saved = JSON.parse(
                localStorage.getItem(HISTORY_KEY) || "[]"
            );

            if (!Array.isArray(saved)) return [];

            return saved.filter(

                item =>
                    typeof item === "string" &&
                    item.trim().length > 0

            ).map(item => item.slice(0, 120))
                .slice(0, 8);

        } catch (error) {

            return [];

        }

    }

    function saveHistory() {

        try {

            localStorage.setItem(

                HISTORY_KEY,

                JSON.stringify(state.history)

            );

        } catch (error) {

            console.warn(
                "Search history could not be saved."
            );

        }

    }

    function rememberQuery(query) {

        const value = query.trim().slice(0, 120);

        if (!value) return;

        state.history = [

            value,

            ...state.history.filter(
                item =>
                    item.toLowerCase() !==
                    value.toLowerCase()
            )

        ].slice(0, 8);

        saveHistory();

    }

    function clearHistory() {

        state.history = [];

        saveHistory();

        renderSuggestions();

    }

    // HEADER SEARCH BUTTON

    const trigger = document.createElement("button");

    trigger.type = "button";

    trigger.className = "universal-search-trigger";

    trigger.setAttribute(
        "aria-label",
        "Open universal search"
    );

    trigger.setAttribute(
        "aria-haspopup",
        "dialog"
    );

    const isMac = /Mac|iPhone|iPad/.test(
        navigator.platform || ""
    );

    trigger.innerHTML = `

        ${searchIcon}

        <span class="search-trigger-label">
            Search anything...
        </span>

        <kbd class="search-shortcut">
            ${isMac ? "⌘ K" : "Ctrl K"}
        </kbd>

    `;

    const themeToggle =
        document.getElementById("theme-toggle");

    const avatar =
        document.querySelector(".profile-avatar");

    if (themeToggle) {

        themeToggle.before(trigger);

    } else if (avatar) {

        avatar.before(trigger);

    } else {

        const header =
            document.querySelector(".app-header");

        if (header) header.appendChild(trigger);

    }

    // CREATE SEARCH DIALOG

    const dialog = document.createElement("dialog");

    dialog.id = "universal-search-dialog";

    dialog.className = "universal-search-dialog";

    dialog.setAttribute("aria-modal", "true");

    dialog.setAttribute(
        "aria-label",
        "Universal learning search"
    );

    dialog.innerHTML = `

        <div class="search-dialog-inner">

            <div class="search-input-wrapper">

                ${searchIcon}

                <input
                    id="universal-search-input"
                    type="search"
                    maxlength="120"
                    placeholder="Search subjects, lessons, questions..."
                    aria-label="Search learning content"
                    autocomplete="off"
                    spellcheck="false"
                >

                <button
                    type="button"
                    class="search-control-btn"
                    id="clear-search-query"
                    aria-label="Clear search"
                >
                    ×
                </button>

                <button
                    type="button"
                    class="search-control-btn"
                    id="close-search-dialog"
                    aria-label="Close search"
                >
                    Esc
                </button>

            </div>

            <div
                class="search-filters"
                aria-label="Search categories"
            >

                <button
                    class="search-filter active"
                    data-search-filter="all"
                    aria-pressed="true"
                >
                    All
                </button>

                <button
                    class="search-filter"
                    data-search-filter="subjects"
                    aria-pressed="false"
                >
                    Subjects
                </button>

                <button
                    class="search-filter"
                    data-search-filter="lessons"
                    aria-pressed="false"
                >
                    Lessons
                </button>

                <button
                    class="search-filter"
                    data-search-filter="questions"
                    aria-pressed="false"
                >
                    Questions
                </button>

            </div>

            <div
                class="search-scroll-area"
                id="search-scroll-area"
            >

                <div
                    id="search-result-count"
                    class="search-result-count"
                    role="status"
                    aria-live="polite"
                ></div>

                <div id="universal-search-results"></div>

            </div>

            <div class="search-dialog-footer">

                <span id="search-index-status"></span>

                <div class="search-keyboard-hints">

                    <span><kbd>↑ ↓</kbd> Navigate</span>

                    <span><kbd>Enter</kbd> Open</span>

                    <span><kbd>Esc</kbd> Close</span>

                </div>

            </div>

        </div>

    `;

    document.body.appendChild(dialog);

    const input = dialog.querySelector(
        "#universal-search-input"
    );

    const resultsContainer = dialog.querySelector(
        "#universal-search-results"
    );

    const countContainer = dialog.querySelector(
        "#search-result-count"
    );

    const scrollArea = dialog.querySelector(
        "#search-scroll-area"
    );

    const filterButtons = dialog.querySelectorAll(
        "[data-search-filter]"
    );

    // SEARCH SUGGESTIONS

    function renderSuggestions() {

        state.results = [];

        state.activeIndex = -1;

        countContainer.textContent = "";

        const suggestions = [

            "Percentages",
            "Python",
            "Artificial Intelligence",
            "English Grammar",
            "Simple Interest",
            "Force",
            "Digital Safety"

        ];

        const suggestionHTML = values => values.map(

            value => `

                <button
                    type="button"
                    class="search-suggestion"
                    data-search-suggestion="${safeHTML(value)}"
                >
                    ${safeHTML(value)}
                </button>

            `

        ).join("");

        resultsContainer.innerHTML = `

            ${state.history.length ? `

                <div class="search-suggestion-heading">

                    <h3>Recent Searches</h3>

                    <button
                        type="button"
                        class="search-clear-history"
                        data-search-action="clear-history"
                    >
                        Clear history
                    </button>

                </div>

                <div class="search-suggestions">

                    ${suggestionHTML(state.history)}

                </div>

            ` : ""}

            <div class="search-suggestion-heading">

                <h3>Suggested Topics</h3>

            </div>

            <div class="search-suggestions">

                ${suggestionHTML(suggestions)}

            </div>

            <div class="search-empty">

                <div class="search-empty-icon">🔎</div>

                <h3>Find anything to learn</h3>

                <p>
                    Search by subject, topic,
                    concept or practice question.
                    Everything works offline.
                </p>

            </div>

        `;

    }

    // RESULT TYPE LABELS

    function typeLabel(type) {

        return {

            subject: "Subject",

            lesson: "Lesson",

            step: "Lesson step",

            question: "Practice question",

            resource: "Study resource",

            "pdf-document": "Uploaded PDF",

            "solved-question": "Saved question",

            "personal-note": "Personal note",

            "planner-task": "Study task"

        }[type] || "Resource";

    }

    // RENDER SEARCH RESULTS

    function renderResults(preserveScroll = false) {

        const oldScroll = scrollArea.scrollTop;

        const query = state.query.trim();

        if (!query) {

            renderSuggestions();

            return;

        }

        const response = engine.search(query, {

            filter: state.filter,

            limit: state.limit

        });

        state.results = response.results;

        state.activeIndex = -1;

        countContainer.textContent =

            `${response.total} matching ` +
            `${response.total === 1 ? "result" : "results"}`;

        if (!state.results.length) {

            resultsContainer.innerHTML = `

                <div class="search-empty">

                    <div class="search-empty-icon">🔍</div>

                    <h3>No results found</h3>

                    <p>
                        Try a shorter keyword,
                        a different spelling,
                        or select another category.
                    </p>

                    <button
                        class="search-more-btn"
                        data-search-action="all"
                    >
                        Search all categories
                    </button>

                </div>

            `;

            return;

        }

        resultsContainer.innerHTML = `

            <div class="search-result-list">

                ${state.results.map((item, index) => `

                    <button
                        type="button"
                        class="search-result"
                        data-search-result="${index}"
                    >

                        <span class="search-result-icon">

                            ${safeHTML(item.icon || "📚")}

                        </span>

                        <span class="search-result-info">

                            <strong>

                                ${highlight(item.title, query)}

                            </strong>

                            <span class="search-result-meta">

                                ${safeHTML(typeLabel(item.type))}

                                ${item.subject
                                    ? ` · ${safeHTML(item.subject)}`
                                    : ""}

                                ${item.level
                                    ? ` · ${safeHTML(item.level)}`
                                    : ""}

                            </span>

                            <span class="search-result-description">

                                ${highlight(
                                    item.description,
                                    query
                                )}

                            </span>

                        </span>

                        <span
                            class="search-result-arrow"
                            aria-hidden="true"
                        >
                            ↗
                        </span>

                    </button>

                `).join("")}

            </div>

            ${response.total > state.results.length &&
              state.limit < 100 ? `

                <button
                    type="button"
                    class="search-more-btn"
                    data-search-action="more"
                >
                    Show more results
                </button>

            ` : ""}

            ${response.total > 100 &&
              state.limit >= 100 ? `

                <p class="search-result-count">
                    Showing the top 100 results.
                    Refine your search to see other matches.
                </p>

            ` : ""}

        `;

        scrollArea.scrollTop =
            preserveScroll ? oldScroll : 0;

    }

    // FILTER MANAGEMENT

    function setFilter(filter) {

        state.filter = filter;

        state.limit = 20;

        filterButtons.forEach(button => {

            const active =
                button.dataset.searchFilter === filter;

            button.classList.toggle("active", active);

            button.setAttribute(
                "aria-pressed",
                String(active)
            );

        });

        renderResults();

    }

    function setQuery(query) {

        clearTimeout(searchTimer);

        state.query = String(query).slice(0, 120);

        input.value = state.query;

        state.limit = 20;

        renderResults();

    }

    // OPEN AND CLOSE SEARCH

    function openSearch(query = "") {

        if (dialog.open) {

            input.focus();

            return;

        }

        previousFocus = document.activeElement;

        const stats = engine.getStats();

        dialog.querySelector(
            "#search-index-status"
        ).textContent =

            `● Offline · ${stats.total} indexed items`;

        setFilter("all");

        setQuery(query);

        dialog.showModal();

        input.focus();

    }

    function closeSearch() {

        clearTimeout(searchTimer);

        if (dialog.open) dialog.close();

    }

    dialog.addEventListener("close", function () {

        clearTimeout(searchTimer);

        if (
            previousFocus &&
            previousFocus.isConnected &&
            previousFocus.getClientRects().length
        ) {

            previousFocus.focus();

        }

    });

    // FIND TOPIC IN CURRICULUM

    function findTopic(topicId) {

        for (
            const [subject, levels]
            of Object.entries(courseData)
        ) {

            for (
                const [level, topics]
                of Object.entries(levels)
            ) {

                const topic = topics.find(
                    item => item.id === topicId
                );

                if (topic) {

                    return {
                        ...topic,
                        subject,
                        level
                    };

                }

            }

        }

        return null;

    }

    // SYNCHRONIZE SUBJECT AND LEVEL

    function selectContext(subject, level) {

        appState.subject = subject;

        appState.level = level;

        renderSubjects();

        levelButtons.forEach(button => {

            const selected =
                button.dataset.level === level;

            button.classList.toggle(
                "selected",
                selected
            );

            button.setAttribute(
                "aria-pressed",
                String(selected)
            );

        });

        renderTopics();

    }

    // NAVIGATE TO SEARCH RESULT

    function openResult(index) {

        const result = state.results[index];

        if (!result) return;

        rememberQuery(state.query);

        closeSearch();

        if (result.type === "subject") {

            const levels = Object.keys(
                courseData[result.subject] || {}
            );

            if (!levels.length) return;

            selectContext(
                result.subject,
                levels.includes("Beginner")
                    ? "Beginner"
                    : levels[0]
            );

            showPage("home");

            document.getElementById("subject-section")
                ?.scrollIntoView({
                    block: "start"
                });

            return;

        }

        if (result.type === "pdf-document") {

            if (window.EduBotPDFStudio?.openDocument && result.docId) {
                window.EduBotPDFStudio.openDocument(result.docId);
                return;
            }

        }

        if (result.type === "solved-question") {

            if (window.EduBotPhotoSolver?.openSavedQuestion && result.solvedId) {
                window.EduBotPhotoSolver.openSavedQuestion(result.solvedId);
                return;
            }

        }

        if (result.type === "personal-note") {

            if (window.EduBotNotes?.openNoteById && result.noteId) {
                window.EduBotNotes.openNoteById(result.noteId);
                return;
            }

        }

        if (result.type === "planner-task") {

            if (window.EduBotPlanner?.openTaskById && result.taskId) {
                window.EduBotPlanner.openTaskById(result.taskId);
                return;
            }

        }

        const topic = findTopic(result.topicId);

        if (!topic) {

            window.EduBotLayout?.showToast(
                "This learning resource is unavailable."
            );

            return;

        }

        selectContext(topic.subject, topic.level);

        if (result.type === "resource") {

            if (window.EduBotStudyLibrary?.openResource) {
                window.EduBotStudyLibrary.openResource(topic.id);
                return;
            }

        }

        if (result.type === "question") {

            if (!hasQuiz(topic.id)) return;

            if (
                quizState.topic &&
                !quizState.finished &&
                quizState.answers.length > 0
            ) {

                const approved = window.confirm(

                    "Starting this quiz will replace " +
                    "your unfinished quiz attempt. Continue?"

                );

                if (!approved) return;

            }

            appState.selectedTopic = topic;

            appState.currentStep = 0;

            startQuiz(topic);

            return;

        }

        openTopic(topic);

        if (result.type === "step") {

            appState.currentStep = Math.max(

                0,

                Math.min(

                    result.stepIndex,

                    topic.steps.length - 1

                )

            );

            renderLesson();

        }

    }

    // KEYBOARD NAVIGATION

    function moveSelection(direction) {

        if (!state.results.length) return;

        if (state.activeIndex === -1) {

            state.activeIndex = direction > 0

                ? 0

                : state.results.length - 1;

        } else {

            state.activeIndex = (

                state.activeIndex +

                direction +

                state.results.length

            ) % state.results.length;

        }

        const buttons = resultsContainer.querySelectorAll(
            "[data-search-result]"
        );

        buttons.forEach((button, index) => {

            const active = index === state.activeIndex;

            button.classList.toggle(
                "keyboard-active",
                active
            );

        });

        const activeButton =
            buttons[state.activeIndex];

        if (activeButton) {

            activeButton.focus({
                preventScroll: true
            });

            activeButton.scrollIntoView({
                block: "nearest"
            });

        }

    }

    // EVENT LISTENERS

    trigger.addEventListener(
        "click",
        () => openSearch()
    );

    dialog.querySelector(
        "#close-search-dialog"
    ).addEventListener("click", function (event) {

        event.preventDefault();
        event.stopPropagation();

        closeSearch();

    });

    dialog.querySelector(
        "#clear-search-query"
    ).addEventListener("click", function () {

        if (!state.query.trim()) {
            closeSearch();
            return;
        }

        setQuery("");

        input.focus();

    });

    dialog.addEventListener("cancel", function (event) {

        event.preventDefault();

        closeSearch();

    });

    input.addEventListener("input", function () {

        state.query = input.value;

        state.limit = 20;

        clearTimeout(searchTimer);

        searchTimer = setTimeout(
            renderResults,
            120
        );

    });

    filterButtons.forEach(button => {

        button.addEventListener("click", function () {

            setFilter(button.dataset.searchFilter);

        });

    });

    resultsContainer.addEventListener(
        "click",
        function (event) {

            const resultButton = event.target.closest(
                "[data-search-result]"
            );

            if (resultButton) {

                openResult(
                    Number(resultButton.dataset.searchResult)
                );

                return;

            }

            const suggestion = event.target.closest(
                "[data-search-suggestion]"
            );

            if (suggestion) {

                setFilter("all");

                setQuery(
                    suggestion.dataset.searchSuggestion
                );

                input.focus();

                return;

            }

            const action = event.target.closest(
                "[data-search-action]"
            );

            if (!action) return;

            switch (action.dataset.searchAction) {

                case "clear-history":

                    clearHistory();

                    input.focus();

                    break;

                case "all":

                    setFilter("all");

                    break;

                case "more":

                    state.limit = Math.min(
                        state.limit + 20,
                        100
                    );

                    renderResults(true);

                    break;

            }

        }
    );

    dialog.addEventListener("keydown", function (event) {

        if (event.key === "Escape") {

            event.preventDefault();
            event.stopPropagation();

            closeSearch();

            return;

        }

        const onInput = event.target === input;

        const onResult = event.target.matches(
            "[data-search-result]"
        );

        if (!onInput && !onResult) return;

        if (event.key === "ArrowDown") {

            event.preventDefault();

            moveSelection(1);

        } else if (event.key === "ArrowUp") {

            event.preventDefault();

            moveSelection(-1);

        } else if (event.key === "Enter" && onInput) {

            event.preventDefault();

            clearTimeout(searchTimer);

            renderResults();

            if (state.results.length) {

                openResult(0);

            }

        }

    });

    // GLOBAL KEYBOARD SHORTCUT

    document.addEventListener("keydown", function (event) {

        if (

            (event.ctrlKey || event.metaKey) &&

            event.key.toLowerCase() === "k"

        ) {

            const otherDialog = document.querySelector(
                "dialog[open]:not(#universal-search-dialog)"
            );

            if (otherDialog) return;

            event.preventDefault();

            if (dialog.open) {
                closeSearch();
            } else {
                openSearch();
            }

        }

    });

    // CLOSE WHEN CLICKING BACKDROP

    dialog.addEventListener("click", function (event) {

        if (
            event.target === dialog ||
            !event.target.closest(".search-dialog-inner")
        ) {

            closeSearch();

        }

    });

    // ACTIVATE OPTIONAL SIDEBAR SEARCH LINK

    const oldSearchLink = document.querySelector(

        '[data-feature="Search"],' +
        '[data-feature="Universal Search"]'

    );

    if (oldSearchLink) {

        const newLink = oldSearchLink.cloneNode(true);

        newLink.classList.remove(
            "future-link",
            "nav-btn"
        );

        delete newLink.dataset.feature;

        delete newLink.dataset.page;

        newLink.querySelector("small")?.remove();

        oldSearchLink.replaceWith(newLink);

        newLink.addEventListener(
            "click",
            () => openSearch()
        );

    }

    // PUBLIC SEARCH INTERFACE

    window.EduBotSearch = Object.freeze({

        open: openSearch,

        close: closeSearch,

        search: engine.search,

        rebuild: engine.rebuild,

        getStats: engine.getStats,

        clearHistory

    });

    renderSuggestions();

    console.log(
        "EduBot Universal Search initialized."
    );

})();
