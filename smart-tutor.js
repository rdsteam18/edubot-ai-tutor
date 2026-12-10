// ==========================================
// EDUBOT 2.0 - SMART TUTOR INTERFACE
// ==========================================

(function () {
    "use strict";

    if (window.EduBotTutor) return;

    const engine = window.EduBotTutorEngine;
    const integration = window.EduBotIntegration;
    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;

    if (!engine || !integration || !db) {
        console.error("Smart Tutor dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;
    const MAX_CONVERSATIONS = 20;
    const MAX_MESSAGES = 40;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("tutor-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "tutor-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }

    if (!page) return;

    const state = {
        profileId: null,
        conversations: [],
        activeId: null,
        loadedProfileId: null,
        loading: false,
        busy: false,
        loadToken: 0
    };

    function metadataKey(profileId) {
        return `tutorConversations:${profileId}`;
    }

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function activeConversation() {
        return state.conversations.find(c => c.id === state.activeId) || state.conversations[0] || null;
    }

    function createEmptyConversation(profileId, title = "New Study Chat") {
        const now = new Date().toISOString();
        return {
            id: db.createId("conv"),
            profileId,
            title,
            messages: [],
            createdAt: now,
            updatedAt: now
        };
    }

    function sanitizeConversation(conv, ownerId) {
        if (!conv || typeof conv !== "object" || !conv.id) return null;
        const msgs = Array.isArray(conv.messages)
            ? conv.messages
                .filter(m => m && (m.role === "user" || m.role === "tutor") && typeof m.text === "string")
                .slice(-MAX_MESSAGES)
            : [];
        return {
            id: String(conv.id),
            profileId: ownerId,
            title: String(conv.title || "Study Chat").slice(0, 80),
            messages: msgs,
            createdAt: typeof conv.createdAt === "string" ? conv.createdAt : new Date().toISOString(),
            updatedAt: typeof conv.updatedAt === "string" ? conv.updatedAt : new Date().toISOString()
        };
    }

    async function loadForActiveProfile(force = false) {
        const profile = getActiveProfile();
        const pid = profile?.id || null;

        if (!pid) {
            state.profileId = null;
            state.loadedProfileId = null;
            state.conversations = [createEmptyConversation("guest", "Quick Guest Chat")];
            state.activeId = state.conversations[0].id;
            render();
            return;
        }

        if (!force && state.loadedProfileId === pid && state.conversations.length) {
            return;
        }

        const token = ++state.loadToken;
        state.loading = true;
        render();

        try {
            const record = await db.get("metadata", metadataKey(pid));
            if (token !== state.loadToken || (getActiveProfile()?.id || null) !== pid) {
                return;
            }
            const rawList = Array.isArray(record?.value) ? record.value : [];
            const sanitized = rawList.map(item => sanitizeConversation(item, pid)).filter(Boolean);
            state.profileId = pid;
            state.loadedProfileId = pid;
            state.conversations = sanitized.length ? sanitized.slice(0, MAX_CONVERSATIONS) : [createEmptyConversation(pid)];
            state.activeId = state.conversations[0].id;
        } catch (error) {
            window.EduBotErrors?.record("Smart Tutor Load", error.message);
            state.profileId = pid;
            state.loadedProfileId = pid;
            state.conversations = [createEmptyConversation(pid)];
            state.activeId = state.conversations[0].id;
        } finally {
            if (token === state.loadToken) {
                state.loading = false;
                render();
            }
        }
    }

    async function persistConversations(ownerId, conversationsSnapshot) {
        if (!ownerId || ownerId === "guest") return true;
        try {
            const trimmed = conversationsSnapshot
                .slice(0, MAX_CONVERSATIONS)
                .map(c => sanitizeConversation(c, ownerId))
                .filter(Boolean);
            await db.put("metadata", {
                key: metadataKey(ownerId),
                value: trimmed,
                updatedAt: new Date().toISOString()
            });
            return true;
        } catch (error) {
            window.EduBotErrors?.record("Smart Tutor Save", error.message);
            window.EduBotLayout?.showToast("Could not save conversation locally.");
            return false;
        }
    }

    function formatCopyText(message) {
        if (!message.response) return message.text;
        const r = message.response;
        const lines = [r.conceptTitle || ""];
        if (r.kind === "math") {
            lines.push(`Given: ${r.given}`);
            lines.push(`Method: ${r.method}`);
            lines.push(`Substitution: ${r.substitution}`);
            (r.steps || []).forEach((s, i) => lines.push(`${i + 1}. ${s}`));
            lines.push(`Answer: ${r.answer}`);
        } else {
            if (r.explanation) lines.push(r.explanation);
            if (r.importantPoints?.length) {
                lines.push("\nImportant Points:");
                r.importantPoints.forEach(p => lines.push(`- ${p}`));
            }
            if (r.example) lines.push(`\nExample: ${r.example}`);
            if (r.formula) lines.push(`\nFormula:\n${r.formula}`);
            if (r.source) lines.push(`\nSource: ${r.source}`);
        }
        return lines.filter(Boolean).join("\n");
    }

    function renderResponseHTML(response, msgIndex) {
        if (!response) return "";

        if (response.kind === "math") {
            return `
                <div class="tutor-structured-card">
                    <div class="tutor-card-header">
                        <strong>${escape(response.conceptTitle)}</strong>
                        <span class="sl-badge sl-badge-math">Step-by-Step Solver</span>
                    </div>
                    <dl class="tutor-math-dl">
                        <dt>1. Given</dt><dd>${escape(response.given)}</dd>
                        <dt>2. Method</dt><dd>${escape(response.method)}</dd>
                        <dt>3. Substitution</dt><dd>${escape(response.substitution)}</dd>
                        <dt>4. Calculation Steps</dt>
                        <dd>
                            <ol class="tutor-step-list">
                                ${(response.steps || []).map(s => `<li>${escape(s)}</li>`).join("")}
                            </ol>
                        </dd>
                        <dt>5. Final Answer</dt><dd class="tutor-math-answer">${escape(response.answer)}</dd>
                    </dl>
                    ${response.topicId ? renderTopicShortcuts(response.topicId) : ""}
                </div>
            `;
        }

        if (response.kind === "math-error") {
            return `
                <div class="tutor-structured-card tutor-card-warn">
                    <strong>${escape(response.conceptTitle)}</strong>
                    <p>${escape(response.explanation)}</p>
                    ${response.hint ? `<p class="tutor-muted">${escape(response.hint)}</p>` : ""}
                </div>
            `;
        }

        if (response.kind === "recommendation") {
            return `
                <div class="tutor-structured-card">
                    <div class="tutor-card-header">
                        <strong>${escape(response.conceptTitle)}</strong>
                        <span class="sl-badge">Personalized Plan</span>
                    </div>
                    <p>${escape(response.explanation)}</p>
                    <div class="tutor-rec-list">
                        ${(response.items || []).map(item => `
                            <div class="tutor-rec-item">
                                <div>
                                    <strong>${escape(item.title)}</strong>
                                    <small>${escape(item.subject)} · ${escape(item.level)} — ${escape(item.reason)}</small>
                                </div>
                                <div class="tutor-rec-actions">
                                    <button type="button" class="sl-btn-sm" data-tutor-nav="lesson" data-topic-id="${escape(item.topicId)}">Lesson</button>
                                    <button type="button" class="sl-btn-sm" data-tutor-nav="quiz" data-topic-id="${escape(item.topicId)}">Quiz</button>
                                    <button type="button" class="sl-btn-sm" data-tutor-nav="flashcards" data-topic-id="${escape(item.topicId)}">Flashcards</button>
                                </div>
                            </div>
                        `).join("")}
                    </div>
                </div>
            `;
        }

        if (response.kind === "curriculum") {
            return `
                <div class="tutor-structured-card">
                    <div class="tutor-card-header">
                        <strong>${escape(response.conceptTitle)}</strong>
                        <span class="sl-badge">${escape(response.subject)} · ${escape(response.level)}</span>
                    </div>
                    <p>${escape(response.explanation)}</p>
                    ${response.importantPoints?.length ? `
                        <div class="tutor-subblock">
                            <h4>Important Points</h4>
                            <ul>
                                ${response.importantPoints.map(pt => `<li>${escape(pt)}</li>`).join("")}
                            </ul>
                        </div>
                    ` : ""}
                    ${response.example ? `
                        <div class="tutor-subblock tutor-example-box">
                            <h4>Practical Example</h4>
                            <p>${escape(response.example)}</p>
                        </div>
                    ` : ""}
                    ${response.formula ? `
                        <div class="tutor-subblock tutor-formula-box">
                            <h4>Formula</h4>
                            <pre>${escape(response.formula)}</pre>
                        </div>
                    ` : ""}
                    ${response.source ? `<p class="tutor-source">Source: ${escape(response.source)}</p>` : ""}
                    ${response.topicId ? renderTopicShortcuts(response.topicId) : ""}
                </div>
            `;
        }

        // Fallback
        const alts = Array.isArray(response.alternatives) ? response.alternatives : [];
        return `
            <div class="tutor-structured-card">
                <strong>${escape(response.conceptTitle || "Offline Answer Not Available")}</strong>
                <p>${escape(response.explanation)}</p>
                ${alts.length ? `
                    <div class="tutor-alt-topics">
                        <span>Suggested curriculum topics:</span>
                        <div class="tutor-chip-row">
                            ${alts.map(t => `
                                <button type="button" class="sl-chip-btn" data-tutor-suggest="Explain ${escape(t.title)}">
                                    ${escape(t.title)} (${escape(t.subject)})
                                </button>
                            `).join("")}
                        </div>
                    </div>
                ` : ""}
            </div>
        `;
    }

    function renderTopicShortcuts(topicId) {
        return `
            <div class="tutor-shortcut-row">
                <button type="button" class="sl-btn-sm" data-tutor-nav="lesson" data-topic-id="${escape(topicId)}">📖 Open Lesson</button>
                <button type="button" class="sl-btn-sm" data-tutor-nav="library" data-topic-id="${escape(topicId)}">📚 Study Resource</button>
                <button type="button" class="sl-btn-sm" data-tutor-nav="quiz" data-topic-id="${escape(topicId)}">📝 Practice Quiz</button>
                <button type="button" class="sl-btn-sm" data-tutor-nav="flashcards" data-topic-id="${escape(topicId)}">🗂️ Flashcards</button>
            </div>
        `;
    }

    function render() {
        const profile = getActiveProfile();
        const conv = activeConversation();
        const suggestions = engine.getSuggestedQuestions();
        const studentName = profile?.name || "Student";

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">SMART LEARNING ASSISTANT</p>
                    <h2>🤖 Smart Tutor</h2>
                    <p>Curriculum-powered offline concept explanations, math solver &amp; revision guide.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill" title="Works completely offline without cloud APIs">● Rule-Based Offline Tutor</span>
                    <button type="button" class="sl-btn" id="tutor-new-chat">+ New Chat</button>
                    <button type="button" class="sl-btn sl-btn-danger-outline" id="tutor-clear-chat" ${!conv?.messages?.length ? "disabled" : ""}>Clear Chat</button>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>No active student profile selected. Create or switch to a profile to save your chats permanently across sessions.</span>
                    <button type="button" class="sl-btn-sm" id="tutor-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="tutor-layout">
                <aside class="tutor-history-sidebar" aria-label="Saved tutor conversations">
                    <div class="tutor-history-header">
                        <strong>Conversations (${state.conversations.length})</strong>
                    </div>
                    <div class="tutor-history-list">
                        ${state.conversations.map(c => `
                            <div class="tutor-history-item ${c.id === conv?.id ? "active" : ""}">
                                <button type="button" class="tutor-history-select" data-conv-select="${escape(c.id)}">
                                    <strong>${escape(c.title)}</strong>
                                    <small>${c.messages.length} msg</small>
                                </button>
                                ${state.conversations.length > 1 || c.messages.length > 0 ? `
                                    <button type="button" class="tutor-history-delete" data-conv-delete="${escape(c.id)}" aria-label="Delete conversation ${escape(c.title)}" title="Delete conversation">×</button>
                                ` : ""}
                            </div>
                        `).join("")}
                    </div>
                </aside>

                <div class="tutor-chat-panel">
                    <div class="tutor-messages" id="tutor-messages" aria-live="polite">
                        ${state.loading ? `<div class="sl-empty">Loading conversations...</div>` : ""}
                        ${!state.loading && (!conv || !conv.messages.length) ? `
                            <div class="tutor-welcome-card">
                                <div class="tutor-welcome-avatar">${escape(profile?.avatar || "🤖")}</div>
                                <h3>Namaste, ${escape(studentName)}!</h3>
                                <p>Main tumhara offline EduBot Smart Tutor hoon. Curriculum concepts, Hinglish doubts, math sums ya "what should I study next?" poochho.</p>
                                <div class="tutor-suggestions-wrap">
                                    <span class="tutor-suggest-label">Try asking:</span>
                                    <div class="tutor-chip-row">
                                        ${suggestions.map(q => `
                                            <button type="button" class="sl-chip-btn" data-tutor-suggest="${escape(q)}">${escape(q)}</button>
                                        `).join("")}
                                    </div>
                                </div>
                            </div>
                        ` : ""}
                        ${!state.loading && conv?.messages?.map((msg, idx) => `
                            <div class="tutor-bubble-row ${msg.role === "user" ? "is-user" : "is-tutor"}">
                                <div class="tutor-bubble">
                                    ${msg.role === "user"
                                        ? `<p>${escape(msg.text)}</p>`
                                        : `
                                            ${msg.response ? renderResponseHTML(msg.response, idx) : `<p>${escape(msg.text)}</p>`}
                                            <div class="tutor-bubble-footer">
                                                <button type="button" class="sl-btn-text" data-tutor-copy="${idx}">📋 Copy response</button>
                                                <button type="button" class="sl-btn-text" data-tutor-save-note="${idx}">🗒️ Save to My Notes</button>
                                            </div>
                                        `
                                    }
                                </div>
                            </div>
                        `).join("")}
                    </div>

                    ${conv?.messages?.length ? `
                        <div class="tutor-quick-bar" aria-label="Suggested follow-up questions">
                            ${suggestions.slice(0, 5).map(q => `
                                <button type="button" class="sl-chip-btn sl-chip-compact" data-tutor-suggest="${escape(q)}">${escape(q)}</button>
                            `).join("")}
                        </div>
                    ` : ""}

                    <form id="tutor-form" class="tutor-composer">
                        <label for="tutor-input" class="sr-only">Ask Smart Tutor a question</label>
                        <textarea
                            id="tutor-input"
                            rows="2"
                            maxlength="300"
                            placeholder="Ask a topic question (e.g. Explain percentages), math problem (e.g. Solve 2x + 5 = 15), or study advice..."
                        ></textarea>
                        <button type="submit" id="tutor-send-btn" class="btn-primary">Send →</button>
                    </form>
                </div>
            </div>
        `;

        const box = page.querySelector("#tutor-messages");
        if (box) box.scrollTop = box.scrollHeight;
    }

    async function sendQuestion(rawQuestion) {
        const question = String(rawQuestion ?? "").trim();
        if (!question || state.busy) return;

        state.busy = true;
        const ownerId = getActiveProfile()?.id || "guest";

        try {
            if (!state.conversations.length) {
                state.conversations.push(createEmptyConversation(ownerId));
            }
            const conv = activeConversation();
            if (!conv) return;

            if (conv.messages.length === 0) {
                conv.title = question.slice(0, 48) + (question.length > 48 ? "..." : "");
            }

            const now = new Date().toISOString();
            conv.messages.push({ role: "user", text: question, createdAt: now });

            const result = engine.answer(question);
            conv.messages.push({
                role: "tutor",
                text: result.explanation || result.answer || result.conceptTitle || "",
                response: result,
                createdAt: new Date().toISOString()
            });

            if (conv.messages.length > MAX_MESSAGES) {
                conv.messages = conv.messages.slice(-MAX_MESSAGES);
            }
            conv.updatedAt = new Date().toISOString();

            // Move active conversation to top
            state.conversations = [
                conv,
                ...state.conversations.filter(c => c.id !== conv.id)
            ].slice(0, MAX_CONVERSATIONS);
            state.activeId = conv.id;

            await persistConversations(ownerId, state.conversations);

            // Prevent stale render if profile changed during async write
            if ((getActiveProfile()?.id || "guest") === ownerId) {
                render();
                page.querySelector("#tutor-input")?.focus();
            }
        } finally {
            state.busy = false;
        }
    }

    function navigateTopicAction(action, topicId) {
        const topic = integration.findTopic(topicId);
        if (!topic && action !== "flashcards") {
            window.EduBotLayout?.showToast("Topic not found.");
            return;
        }

        if (action === "lesson") {
            if (integration.hasUnfinishedQuiz()) {
                if (!window.confirm("Leave your unfinished quiz to open this lesson?")) return;
            }
            openTopic(topic);
        } else if (action === "quiz") {
            startQuiz(topic);
        } else if (action === "library") {
            if (window.EduBotStudyLibrary?.openResource) {
                window.EduBotStudyLibrary.openResource(topicId);
            } else {
                integration.navigate("library");
            }
        } else if (action === "flashcards") {
            if (window.EduBotFlashcards?.practiceTopic) {
                window.EduBotFlashcards.practiceTopic(topicId);
            } else {
                integration.navigate("flashcards");
            }
        }
    }

    // Event delegation on #tutor-page (prevents duplicate listeners)
    page.addEventListener("submit", event => {
        if (event.target.id === "tutor-form") {
            event.preventDefault();
            const input = page.querySelector("#tutor-input");
            if (input) {
                const value = input.value;
                input.value = "";
                sendQuestion(value);
            }
        }
    });

    page.addEventListener("keydown", event => {
        if (event.target.id === "tutor-input" && event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            const value = event.target.value;
            event.target.value = "";
            sendQuestion(value);
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "tutor-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }

        if (btn.id === "tutor-new-chat") {
            const ownerId = getActiveProfile()?.id || "guest";
            const fresh = createEmptyConversation(ownerId);
            state.conversations = [fresh, ...state.conversations].slice(0, MAX_CONVERSATIONS);
            state.activeId = fresh.id;
            await persistConversations(ownerId, state.conversations);
            if ((getActiveProfile()?.id || "guest") === ownerId) render();
            return;
        }

        if (btn.id === "tutor-clear-chat") {
            const conv = activeConversation();
            if (!conv || !conv.messages.length) return;
            if (!window.confirm("Clear all messages in this conversation?")) return;
            const ownerId = getActiveProfile()?.id || "guest";
            conv.messages = [];
            conv.title = "New Study Chat";
            conv.updatedAt = new Date().toISOString();
            await persistConversations(ownerId, state.conversations);
            if ((getActiveProfile()?.id || "guest") === ownerId) render();
            return;
        }

        if (btn.dataset.tutorSuggest) {
            sendQuestion(btn.dataset.tutorSuggest);
            return;
        }

        if (btn.dataset.convSelect) {
            state.activeId = btn.dataset.convSelect;
            render();
            return;
        }

        if (btn.dataset.convDelete) {
            const targetId = btn.dataset.convDelete;
            if (!window.confirm("Delete this conversation?")) return;
            const ownerId = getActiveProfile()?.id || "guest";
            state.conversations = state.conversations.filter(c => c.id !== targetId);
            if (!state.conversations.length) {
                state.conversations.push(createEmptyConversation(ownerId));
            }
            if (state.activeId === targetId) {
                state.activeId = state.conversations[0].id;
            }
            await persistConversations(ownerId, state.conversations);
            if ((getActiveProfile()?.id || "guest") === ownerId) render();
            return;
        }

        if (btn.dataset.tutorCopy !== undefined) {
            const conv = activeConversation();
            const msg = conv?.messages[Number(btn.dataset.tutorCopy)];
            if (!msg) return;
            const text = formatCopyText(msg);
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(text)
                    .then(() => window.EduBotLayout?.showToast("Response copied."))
                    .catch(() => window.EduBotLayout?.showToast("Copy unavailable in this browser context."));
            } else {
                window.EduBotLayout?.showToast("Clipboard API unavailable.");
            }
            return;
        }

        if (btn.dataset.tutorNav && btn.dataset.topicId) {
            navigateTopicAction(btn.dataset.tutorNav, btn.dataset.topicId);
            return;
        }

        if (btn.dataset.tutorSaveNote !== undefined) {
            const conv = activeConversation();
            const msg = conv?.messages[Number(btn.dataset.tutorSaveNote)];
            if (!msg) return;
            const title = msg.response?.title || conv?.title || "Smart Tutor Explanation";
            const subject = msg.response?.subject || "General";
            const topicId = msg.response?.topicId || null;
            window.EduBotNotes?.createFromLearning({
                title,
                subject,
                topicId,
                content: formatCopyText(msg)
            });
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "tutor") {
            loadForActiveProfile(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        state.loadedProfileId = null;
        if (integration.getCurrentPage() === "tutor") {
            loadForActiveProfile(true);
        }
    });

    function askTopic(topicId, promptText) {
        const topic = integration.findTopic(topicId);
        integration.navigate("tutor");
        loadForActiveProfile(false).then(() => {
            const query = promptText || (topic ? `Explain ${topic.title}` : "");
            if (query) sendQuestion(query);
        });
    }

    window.EduBotTutor = Object.freeze({
        open: () => {
            integration.navigate("tutor");
            return loadForActiveProfile(false);
        },
        askTopic,
        askQuestion: q => {
            integration.navigate("tutor");
            return loadForActiveProfile(false).then(() => sendQuestion(q));
        },
        getConversations: async profileId => {
            const pid = profileId || getActiveProfile()?.id;
            if (!pid) return [];
            const record = await db.get("metadata", metadataKey(pid));
            return Array.isArray(record?.value) ? record.value : [];
        },
        metadataKey
    });

    console.log("EduBot Smart Tutor module loaded.");
})();
