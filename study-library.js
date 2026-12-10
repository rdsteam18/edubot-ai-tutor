// ==========================================
// EDUBOT 2.0 - STUDY LIBRARY & READER
// ==========================================

(function () {
    "use strict";

    if (window.EduBotStudyLibrary) return;

    const integration = window.EduBotIntegration;
    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const tutorEngine = window.EduBotTutorEngine;

    if (!integration || !db) {
        console.error("Study Library dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;
    const MAX_RECENT = 8;

    const CATEGORIES = [
        { id: "all", label: "All Resources" },
        { id: "notes", label: "Study Notes" },
        { id: "summaries", label: "Chapter Summaries" },
        { id: "concepts", label: "Important Concepts" },
        { id: "formulas", label: "Formula Sheets" },
        { id: "examples", label: "Solved Examples" },
        { id: "practice", label: "Practice Questions" },
        { id: "bookmarks", label: "Bookmarks" }
    ];

    const SUBJECT_ICONS = {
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

    const main = document.querySelector(".app-main");
    let page = document.getElementById("library-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "library-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    const state = {
        search: "",
        subject: "All",
        level: "All",
        category: "all",
        activeTopicId: null,
        bookmarkMap: new Map(), // resourceId -> bookmark record
        recentIds: [],
        loadedProfileId: null,
        loadToken: 0,
        revealedAnswers: new Set(),
        busyIds: new Set()
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function recentKey(profileId) {
        return `libraryRecent:${profileId}`;
    }

    function buildResources() {
        return integration.getTopics().map(topic => {
            const formulas = tutorEngine?.getVerifiedFormulas
                ? tutorEngine.getVerifiedFormulas(topic.id)
                : [];
            const questions = Array.isArray(quizData?.[topic.id]) ? quizData[topic.id] : [];
            const steps = Array.isArray(topic.steps) ? topic.steps : [];

            const categoryTags = ["notes", "summaries", "concepts", "examples"];
            if (formulas.length > 0) categoryTags.push("formulas");
            if (questions.length > 0) categoryTags.push("practice");

            const primaryType = formulas.length
                ? "Notes & Formula Sheet"
                : questions.length
                    ? "Study Notes & Practice"
                    : "Study Notes";

            const searchCorpus = [
                topic.title,
                topic.subject,
                topic.level,
                ...steps.map(s => `${s.title} ${s.explanation} ${s.example}`),
                ...formulas,
                ...questions.map(q => `${q.question} ${q.explanation}`)
            ].join(" ").toLowerCase();

            return {
                id: `lib_${topic.id}`,
                topicId: topic.id,
                title: topic.title,
                subject: topic.subject,
                level: topic.level,
                icon: SUBJECT_ICONS[topic.subject] || "📘",
                primaryType,
                categoryTags,
                introduction: `${topic.title} (${topic.subject} · ${topic.level}) covers ${steps.length} core concepts in simple Hinglish with everyday examples${questions.length ? ` and ${questions.length} verified practice questions` : ""}.`,
                steps,
                formulas,
                questions,
                revisionPoints: steps.map(s => `${s.title}: ${s.explanation}`),
                searchCorpus
            };
        });
    }

    const resources = buildResources();
    const resourceByTopic = new Map(resources.map(r => [r.topicId, r]));

    function registerSearchRecords() {
        const searchEngine = window.EduBotSearchEngine;
        if (!searchEngine?.register) return;

        resources.forEach(res => {
            const recordId = `resource:${res.topicId}`;
            searchEngine.register({
                id: recordId,
                type: "resource",
                title: `${res.title} — Study Guide`,
                subject: res.subject,
                level: res.level,
                topicId: res.topicId,
                resourceId: res.id,
                description: `${res.subject} · ${res.level} · ${res.primaryType}`,
                keywords: res.steps.map(s => `${s.title} ${s.explanation} ${s.example}`).concat(res.formulas).join(" ")
            });
        });
    }

    async function loadProfileLibraryState(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            state.bookmarkMap = new Map();
            state.recentIds = [];
            state.loadedProfileId = null;
            render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const [bookmarks, recentRec] = await Promise.all([
                db.getProfileRecords("bookmarks", pid),
                db.get("metadata", recentKey(pid))
            ]);
            if (token !== state.loadToken || (getActiveProfile()?.id || null) !== pid) return;

            const map = new Map();
            (bookmarks || []).forEach(b => {
                if (b && b.targetId && !map.has(b.targetId)) {
                    map.set(b.targetId, b);
                }
            });
            state.bookmarkMap = map;
            state.recentIds = Array.isArray(recentRec?.value)
                ? recentRec.value.filter(id => resourceByTopic.has(id)).slice(0, MAX_RECENT)
                : [];
            state.loadedProfileId = pid;
        } catch (error) {
            window.EduBotErrors?.record("Study Library Load", error.message);
        }
        if (token === state.loadToken) render();
    }

    async function recordRecentView(topicId) {
        const pid = getActiveProfile()?.id || null;
        const next = [topicId, ...state.recentIds.filter(id => id !== topicId)].slice(0, MAX_RECENT);
        state.recentIds = next;
        if (!pid) return;

        try {
            await db.put("metadata", {
                key: recentKey(pid),
                value: next,
                updatedAt: new Date().toISOString()
            });
        } catch (error) {
            window.EduBotErrors?.record("Study Library Recent Save", error.message);
        }
    }

    async function toggleBookmark(topicId) {
        const res = resourceByTopic.get(topicId);
        if (!res) return;

        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile to save bookmarks.");
            window.EduBotProfileUI?.open();
            return;
        }

        if (state.busyIds.has(res.id)) return;
        state.busyIds.add(res.id);

        try {
            const existing = state.bookmarkMap.get(res.id);
            const bookmarkId = existing?.id || `${pid}::${res.id}`;

            if (existing) {
                await db.remove("bookmarks", bookmarkId);
                if ((getActiveProfile()?.id || null) === pid) {
                    state.bookmarkMap.delete(res.id);
                    window.EduBotLayout?.showToast("Bookmark removed.");
                }
            } else {
                // Prevent duplicate bookmarks by checking existing by index/ID
                const currentForProfile = await db.getProfileRecords("bookmarks", pid);
                const dup = currentForProfile.find(b => b.targetId === res.id);
                if (dup) {
                    if ((getActiveProfile()?.id || null) === pid) {
                        state.bookmarkMap.set(res.id, dup);
                    }
                } else {
                    const entry = {
                        id: bookmarkId,
                        profileId: pid,
                        targetId: res.id,
                        topicId: res.topicId,
                        title: res.title,
                        subject: res.subject,
                        level: res.level,
                        createdAt: new Date().toISOString()
                    };
                    await db.put("bookmarks", entry);
                    if ((getActiveProfile()?.id || null) === pid) {
                        state.bookmarkMap.set(res.id, entry);
                        window.EduBotLayout?.showToast("Resource bookmarked.");
                    }
                }
            }
            integration.emit("smartlearningupdate", { source: "library" });
            render();
        } catch (error) {
            window.EduBotErrors?.record("Study Library Bookmark", error.message);
            window.EduBotLayout?.showToast("Could not update bookmark.");
        } finally {
            state.busyIds.delete(res.id);
        }
    }

    function filteredResources() {
        const query = state.search.trim().toLowerCase();
        return resources.filter(res => {
            if (state.subject !== "All" && res.subject !== state.subject) return false;
            if (state.level !== "All" && res.level !== state.level) return false;
            if (state.category === "bookmarks" && !state.bookmarkMap.has(res.id)) return false;
            if (
                state.category !== "all" &&
                state.category !== "bookmarks" &&
                !res.categoryTags.includes(state.category)
            ) {
                return false;
            }
            if (query && !res.searchCorpus.includes(query)) return false;
            return true;
        });
    }

    function formatResourceAsText(res) {
        const lines = [
            `EDUBOT STUDY RESOURCE`,
            `Title: ${res.title}`,
            `Subject: ${res.subject} | Level: ${res.level}`,
            ``,
            `INTRODUCTION`,
            res.introduction,
            ``,
            `IMPORTANT CONCEPTS & EXPLANATIONS`
        ];

        res.steps.forEach((step, idx) => {
            lines.push(`${idx + 1}. ${step.title}`);
            lines.push(`   Explanation: ${step.explanation}`);
            lines.push(`   Example: ${step.example}`);
        });

        if (res.formulas.length) {
            lines.push(``, `VERIFIED FORMULAS`);
            res.formulas.forEach(f => lines.push(`- ${f}`));
        }

        lines.push(``, `QUICK REVISION POINTS`);
        res.revisionPoints.forEach(p => lines.push(`* ${p}`));

        if (res.questions.length) {
            lines.push(``, `PRACTICE QUESTIONS`);
            res.questions.forEach((q, idx) => {
                lines.push(`Q${idx + 1}. ${q.question}`);
                lines.push(`Answer: ${q.options[q.answer]} (${q.explanation})`);
            });
        }

        return lines.join("\n");
    }

    function downloadTxt(res) {
        const content = formatResourceAsText(res);
        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${res.topicId}-study-notes.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        window.EduBotLayout?.showToast("Study notes downloaded as TXT.");
    }

    function renderReader(res) {
        const bookmarked = state.bookmarkMap.has(res.id);
        const showFormulas = res.formulas.length > 0 && (state.category !== "practice");
        const showQuestions = res.questions.length > 0;

        page.innerHTML = `
            <div class="lib-reader-toolbar no-print">
                <button type="button" class="back-button" id="lib-back-to-list">← Back to Study Library</button>
                <div class="lib-reader-actions">
                    <button type="button" class="sl-btn ${bookmarked ? "sl-btn-active" : ""}" id="lib-reader-bookmark" aria-pressed="${bookmarked}">
                        ${bookmarked ? "★ Bookmarked" : "☆ Bookmark"}
                    </button>
                    <button type="button" class="sl-btn" id="lib-reader-copy">📋 Copy</button>
                    <button type="button" class="sl-btn" id="lib-reader-save-note">🗒️ Save Note</button>
                    <button type="button" class="sl-btn" id="lib-reader-download">⬇ Download TXT</button>
                    <button type="button" class="sl-btn" id="lib-reader-print">🖨 Print / Save PDF</button>
                </div>
            </div>

            <article class="lib-reader-article">
                <header class="lib-reader-header">
                    <div class="lib-reader-meta">
                        <span class="sl-badge">${res.icon} ${escape(res.subject)}</span>
                        <span class="sl-badge sl-badge-neutral">${escape(res.level)}</span>
                        <span class="sl-badge sl-badge-neutral">${escape(res.primaryType)}</span>
                    </div>
                    <h2>${escape(res.title)}</h2>
                    <p>${escape(res.introduction)}</p>
                </header>

                <section class="lib-section">
                    <h3>Important Concepts &amp; Step-by-Step Notes</h3>
                    <div class="lib-concepts-list">
                        ${res.steps.map((step, idx) => `
                            <div class="lib-concept-card">
                                <h4>${idx + 1}. ${escape(step.title)}</h4>
                                <p>${escape(step.explanation)}</p>
                                <div class="lib-example-pill">
                                    <strong>Example:</strong> ${escape(step.example)}
                                </div>
                            </div>
                        `).join("")}
                    </div>
                </section>

                ${showFormulas ? `
                    <section class="lib-section lib-formula-section">
                        <h3>Verified Formula Sheet</h3>
                        <ul class="lib-formula-list">
                            ${res.formulas.map(f => `<li><code>${escape(f)}</code></li>`).join("")}
                        </ul>
                    </section>
                ` : ""}

                <section class="lib-section">
                    <h3>Quick Revision Points</h3>
                    <ul class="lib-revision-list">
                        ${res.revisionPoints.map(pt => `<li>${escape(pt)}</li>`).join("")}
                    </ul>
                </section>

                ${showQuestions ? `
                    <section class="lib-section">
                        <h3>Related Practice Questions (${res.questions.length})</h3>
                        <div class="lib-practice-list">
                            ${res.questions.map((q, idx) => {
                                const key = `${res.topicId}:${idx}`;
                                const revealed = state.revealedAnswers.has(key);
                                return `
                                    <div class="lib-practice-card">
                                        <p><strong>Q${idx + 1}.</strong> ${escape(q.question)}</p>
                                        ${revealed ? `
                                            <div class="lib-practice-answer">
                                                <strong>Answer:</strong> ${escape(q.options[q.answer])}<br>
                                                <small>${escape(q.explanation)}</small>
                                            </div>
                                        ` : `
                                            <button type="button" class="sl-btn-sm no-print" data-lib-reveal="${escape(key)}">Show Answer</button>
                                        `}
                                    </div>
                                `;
                            }).join("")}
                        </div>
                    </section>
                ` : ""}

                <footer class="lib-cross-nav no-print">
                    <h3>Continue Learning</h3>
                    <div class="tutor-shortcut-row">
                        <button type="button" class="sl-btn" data-lib-nav="lesson" data-topic-id="${escape(res.topicId)}">📖 Open Full Lesson</button>
                        <button type="button" class="sl-btn" data-lib-nav="quiz" data-topic-id="${escape(res.topicId)}">📝 Start Practice Quiz</button>
                        <button type="button" class="sl-btn" data-lib-nav="flashcards" data-topic-id="${escape(res.topicId)}">🗂️ Open Flashcards</button>
                        <button type="button" class="sl-btn" data-lib-nav="tutor" data-topic-id="${escape(res.topicId)}">🤖 Ask Smart Tutor</button>
                    </div>
                </footer>
            </article>
        `;
    }

    function renderCatalog() {
        const list = filteredResources();
        const subjects = ["All", ...Object.keys(courseData || {})];
        const recentResources = state.recentIds
            .map(id => resourceByTopic.get(id))
            .filter(Boolean);
        const bookmarkCount = state.bookmarkMap.size;

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">CURATED CURRICULUM RESOURCES</p>
                    <h2>📚 Study Library</h2>
                    <p>Structured Hinglish study notes, concepts, verified formulas &amp; practice examples across all ${resources.length} topics.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill">${resources.length} Topics · ${bookmarkCount} Bookmarked</span>
                </div>
            </div>

            <div class="lib-controls-panel">
                <div class="lib-search-row">
                    <label for="lib-search" class="sr-only">Search study resources</label>
                    <input
                        id="lib-search"
                        type="search"
                        class="lib-search-input"
                        maxlength="100"
                        placeholder="Search study notes, concepts, examples, formulas..."
                        value="${escape(state.search)}"
                    >
                    <label for="lib-subject-filter" class="sr-only">Filter by subject</label>
                    <select id="lib-subject-filter" class="lib-select">
                        ${subjects.map(s => `<option value="${escape(s)}" ${state.subject === s ? "selected" : ""}>${s === "All" ? "All Subjects" : escape(s)}</option>`).join("")}
                    </select>
                    <label for="lib-level-filter" class="sr-only">Filter by difficulty</label>
                    <select id="lib-level-filter" class="lib-select">
                        <option value="All" ${state.level === "All" ? "selected" : ""}>All Levels</option>
                        <option value="Beginner" ${state.level === "Beginner" ? "selected" : ""}>Beginner</option>
                        <option value="Intermediate" ${state.level === "Intermediate" ? "selected" : ""}>Intermediate</option>
                    </select>
                    <button type="button" class="sl-btn" id="lib-reset-filters">Reset</button>
                </div>

                <div class="lib-category-pills" role="tablist" aria-label="Resource categories">
                    ${CATEGORIES.map(cat => `
                        <button
                            type="button"
                            class="sl-chip-btn ${state.category === cat.id ? "active" : ""}"
                            data-lib-category="${escape(cat.id)}"
                            aria-pressed="${state.category === cat.id}"
                        >
                            ${escape(cat.label)}${cat.id === "bookmarks" ? ` (${bookmarkCount})` : ""}
                        </button>
                    `).join("")}
                </div>
            </div>

            ${recentResources.length && state.category === "all" && !state.search && state.subject === "All" && state.level === "All" ? `
                <section class="lib-recent-section">
                    <h3>Recently Viewed</h3>
                    <div class="lib-recent-row">
                        ${recentResources.map(r => `
                            <button type="button" class="lib-recent-chip" data-lib-open="${escape(r.topicId)}">
                                <span>${r.icon}</span>
                                <span>${escape(r.title)}</span>
                            </button>
                        `).join("")}
                    </div>
                </section>
            ` : ""}

            <div class="lib-results-meta">
                <strong id="lib-result-count">${list.length} resource${list.length === 1 ? "" : "s"} found</strong>
            </div>

            ${list.length === 0 ? `
                <div class="sl-empty">
                    <h3>No matching study resources</h3>
                    <p>${state.category === "bookmarks" ? "Bookmark any study resource to save it here for quick revision." : "Try clearing your search or switching subject/difficulty filters."}</p>
                    <button type="button" class="sl-btn" id="lib-empty-reset">Show All Resources</button>
                </div>
            ` : `
                <div class="lib-grid">
                    ${list.map(res => {
                        const bookmarked = state.bookmarkMap.has(res.id);
                        return `
                            <article class="lib-card">
                                <div class="lib-card-top">
                                    <span class="sl-badge">${res.icon} ${escape(res.subject)}</span>
                                    <span class="sl-badge sl-badge-neutral">${escape(res.level)}</span>
                                </div>
                                <h3>${escape(res.title)}</h3>
                                <p class="lib-card-type">${escape(res.primaryType)}</p>
                                <p class="lib-card-desc">${escape(res.revisionPoints[0] || res.introduction)}</p>
                                <div class="lib-card-actions">
                                    <button type="button" class="sl-btn sl-btn-primary" data-lib-open="${escape(res.topicId)}">Open Resource</button>
                                    <button
                                        type="button"
                                        class="sl-btn ${bookmarked ? "sl-btn-active" : ""}"
                                        data-lib-bookmark="${escape(res.topicId)}"
                                        aria-pressed="${bookmarked}"
                                        aria-label="${bookmarked ? "Remove bookmark for" : "Bookmark"} ${escape(res.title)}"
                                    >
                                        ${bookmarked ? "★ Saved" : "☆ Bookmark"}
                                    </button>
                                </div>
                            </article>
                        `;
                    }).join("")}
                </div>
            `}
        `;
    }

    function render() {
        if (state.activeTopicId) {
            const res = resourceByTopic.get(state.activeTopicId);
            if (res) {
                renderReader(res);
                return;
            }
            state.activeTopicId = null;
        }
        renderCatalog();
    }

    function openResource(topicId) {
        const res = resourceByTopic.get(topicId);
        if (!res) {
            window.EduBotLayout?.showToast("Study resource unavailable.");
            return false;
        }
        state.activeTopicId = topicId;
        state.revealedAnswers.clear();
        integration.navigate("library");
        loadProfileLibraryState(false).then(() => {
            recordRecentView(topicId);
            render();
        });
        return true;
    }

    // Event delegation on #library-page
    page.addEventListener("input", event => {
        if (event.target.id === "lib-search") {
            state.search = event.target.value;
            renderCatalog();
            const restored = page.querySelector("#lib-search");
            if (restored) {
                restored.focus();
                restored.setSelectionRange(restored.value.length, restored.value.length);
            }
        }
    });

    page.addEventListener("change", event => {
        if (event.target.id === "lib-subject-filter") {
            state.subject = event.target.value;
            render();
        } else if (event.target.id === "lib-level-filter") {
            state.level = event.target.value;
            render();
        }
    });

    page.addEventListener("click", event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "lib-reset-filters" || btn.id === "lib-empty-reset") {
            state.search = "";
            state.subject = "All";
            state.level = "All";
            state.category = "all";
            render();
            return;
        }

        if (btn.dataset.libCategory) {
            state.category = btn.dataset.libCategory;
            render();
            return;
        }

        if (btn.dataset.libOpen) {
            openResource(btn.dataset.libOpen);
            return;
        }

        if (btn.dataset.libBookmark) {
            toggleBookmark(btn.dataset.libBookmark);
            return;
        }

        if (btn.id === "lib-back-to-list") {
            state.activeTopicId = null;
            render();
            return;
        }

        if (btn.id === "lib-reader-bookmark" && state.activeTopicId) {
            toggleBookmark(state.activeTopicId);
            return;
        }

        if (btn.id === "lib-reader-copy" && state.activeTopicId) {
            const res = resourceByTopic.get(state.activeTopicId);
            if (!res) return;
            const text = formatResourceAsText(res);
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(text)
                    .then(() => window.EduBotLayout?.showToast("Study notes copied."))
                    .catch(() => window.EduBotLayout?.showToast("Clipboard permission unavailable."));
            } else {
                window.EduBotLayout?.showToast("Clipboard API unavailable.");
            }
            return;
        }

        if (btn.id === "lib-reader-download" && state.activeTopicId) {
            const res = resourceByTopic.get(state.activeTopicId);
            if (res) downloadTxt(res);
            return;
        }

        if (btn.id === "lib-reader-save-note" && state.activeTopicId) {
            const res = resourceByTopic.get(state.activeTopicId);
            if (res) {
                window.EduBotNotes?.createFromLearning({
                    title: res.title,
                    subject: res.subject,
                    topicId: res.topicId,
                    content: formatResourceAsText(res)
                });
            }
            return;
        }

        if (btn.id === "lib-reader-print") {
            window.print();
            return;
        }

        if (btn.dataset.libReveal) {
            state.revealedAnswers.add(btn.dataset.libReveal);
            render();
            return;
        }

        if (btn.dataset.libNav && btn.dataset.topicId) {
            const topic = integration.findTopic(btn.dataset.topicId);
            if (!topic) return;
            if (btn.dataset.libNav === "lesson") {
                if (integration.hasUnfinishedQuiz() && !window.confirm("Leave your unfinished quiz to open this lesson?")) return;
                openTopic(topic);
            } else if (btn.dataset.libNav === "quiz") {
                startQuiz(topic);
            } else if (btn.dataset.libNav === "flashcards") {
                window.EduBotFlashcards?.practiceTopic(topic.id);
            } else if (btn.dataset.libNav === "tutor") {
                window.EduBotTutor?.askTopic(topic.id);
            }
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "library") {
            loadProfileLibraryState(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        state.loadedProfileId = null;
        state.activeTopicId = null;
        if (integration.getCurrentPage() === "library") {
            loadProfileLibraryState(true);
        }
    });

    registerSearchRecords();

    window.EduBotStudyLibrary = Object.freeze({
        open: () => {
            state.activeTopicId = null;
            integration.navigate("library");
            return loadProfileLibraryState(false);
        },
        openResource,
        openBookmarks: () => {
            state.activeTopicId = null;
            state.category = "bookmarks";
            integration.navigate("library");
            return loadProfileLibraryState(false);
        },
        getResourceCount: () => resources.length,
        getResourceText: topicId => {
            const r = resourceByTopic.get(topicId);
            return r ? formatResourceAsText(r) : "";
        },
        getBookmarkCount: async profileId => {
            const pid = profileId || getActiveProfile()?.id;
            if (!pid) return 0;
            const list = await db.getProfileRecords("bookmarks", pid);
            return Array.isArray(list) ? list.length : 0;
        },
        recentKey
    });

    console.log(`EduBot Study Library loaded (${resources.length} resources).`);
})();
