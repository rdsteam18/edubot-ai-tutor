// ==========================================
// EDUBOT 2.0 - FLASHCARDS & SPACED REPETITION
// ==========================================

(function () {
    "use strict";

    if (window.EduBotFlashcards) return;

    const integration = window.EduBotIntegration;
    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;

    if (!integration || !db) {
        console.error("Flashcards dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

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

    const RATINGS = Object.freeze({
        again: { key: "1", label: "Don't Know", hint: "10m", ms: 10 * 60 * 1000 },
        hard: { key: "2", label: "Hard", hint: "1d", ms: 24 * 60 * 60 * 1000 },
        good: { key: "3", label: "Good", hint: "3d", ms: 3 * 24 * 60 * 60 * 1000 },
        easy: { key: "4", label: "Easy", hint: "7d", ms: 7 * 24 * 60 * 60 * 1000 }
    });

    const main = document.querySelector(".app-main");
    let page = document.getElementById("flashcards-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "flashcards-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    // Make terse prompts self-contained without exposing MCQ options
    function normalizeCardPrompt(questionText, topic) {
        const q = String(questionText ?? "").trim();
        if (!q) return "";
        if (/___/.test(q)) {
            return `${topic.title}: Complete the sentence — ${q}`;
        }
        if (/^(example|proper noun|web browser|habit sentence|future sentence|ongoing action|5 × 3 ke equal)/i.test(q) || q.length < 18) {
            return `${topic.title}: ${q}`;
        }
        return q;
    }

    function buildBuiltInDeckData() {
        const cards = [];
        const bySubject = new Map();
        const byTopic = new Map();

        integration.getTopics().forEach(topic => {
            const list = Array.isArray(quizData?.[topic.id]) ? quizData[topic.id] : [];
            list.forEach((q, idx) => {
                if (
                    !q ||
                    typeof q.question !== "string" ||
                    !q.question.trim() ||
                    !Array.isArray(q.options) ||
                    !Number.isInteger(q.answer) ||
                    typeof q.options[q.answer] !== "string" ||
                    !q.options[q.answer].trim() ||
                    typeof q.explanation !== "string" ||
                    !q.explanation.trim()
                ) {
                    return;
                }

                const card = {
                    id: `builtin:${topic.id}:q${idx}`,
                    deckId: `subject:${topic.subject}`,
                    topicId: topic.id,
                    topicTitle: topic.title,
                    subject: topic.subject,
                    level: topic.level,
                    front: normalizeCardPrompt(q.question, topic),
                    back: q.options[q.answer].trim(),
                    explanation: q.explanation.trim(),
                    builtIn: true
                };

                cards.push(card);
                if (!bySubject.has(topic.subject)) bySubject.set(topic.subject, []);
                bySubject.get(topic.subject).push(card);
                if (!byTopic.has(topic.id)) byTopic.set(topic.id, []);
                byTopic.get(topic.id).push(card);
            });
        });

        return { cards, bySubject, byTopic };
    }

    const builtIn = buildBuiltInDeckData();

    const state = {
        view: "dashboard", // dashboard | custom-manage | practice | results
        mode: "due", // due | all | weak | random
        reviews: new Map(), // cardId -> review record
        customDecks: [],
        customCards: [],
        loadedProfileId: null,
        loadToken: 0,
        manageDeckId: null,
        editCardId: null,
        session: null,
        ratingBusy: false
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function isDue(cardId, now = Date.now()) {
        const rev = state.reviews.get(cardId);
        if (!rev) return true;
        const ts = Date.parse(rev.nextReview);
        return !Number.isFinite(ts) || ts <= now;
    }

    function isWeak(cardId) {
        const rev = state.reviews.get(cardId);
        return Boolean(rev && (rev.lastRating === "again" || rev.lastRating === "hard"));
    }

    function getAllCards() {
        const customMapped = state.customCards.map(c => {
            const deck = state.customDecks.find(d => d.deckId === c.deckId);
            return {
                id: c.id,
                deckId: c.deckId,
                topicId: null,
                topicTitle: deck ? deck.name : "Custom Deck",
                subject: deck ? deck.subject : "Custom",
                level: "Custom",
                front: c.front,
                back: c.back,
                explanation: c.explanation || "",
                builtIn: false
            };
        });
        return [...builtIn.cards, ...customMapped];
    }

    async function loadProfileFlashcards(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            state.reviews = new Map();
            state.customDecks = [];
            state.customCards = [];
            state.loadedProfileId = null;
            render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const records = await db.getProfileRecords("flashcards", pid);
            if (token !== state.loadToken || (getActiveProfile()?.id || null) !== pid) return;

            const reviews = new Map();
            const customDecks = [];
            const customCards = [];

            (records || []).forEach(rec => {
                if (!rec || rec.profileId !== pid) return;
                if (rec.kind === "review" && rec.cardId) {
                    reviews.set(rec.cardId, rec);
                } else if (rec.kind === "custom-deck" && rec.deckId) {
                    customDecks.push(rec);
                } else if (rec.kind === "custom-card" && rec.deckId) {
                    customCards.push(rec);
                }
            });

            state.reviews = reviews;
            state.customDecks = customDecks;
            state.customCards = customCards;
            state.loadedProfileId = pid;
        } catch (error) {
            window.EduBotErrors?.record("Flashcards Load", error.message);
        }

        if (token === state.loadToken) render();
    }

    function shuffleArray(items) {
        const arr = [...items];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    function selectCardsForMode(pool, mode) {
        const now = Date.now();
        if (mode === "all") return pool;
        if (mode === "random") return shuffleArray(pool).slice(0, Math.min(20, pool.length));
        if (mode === "weak") {
            return pool.filter(c => isWeak(c.id));
        }
        // "due": prioritize weak due cards first, then unreviewed / due
        const dueCards = pool.filter(c => isDue(c.id, now));
        return dueCards.sort((a, b) => {
            const wa = isWeak(a.id) ? 0 : 1;
            const wb = isWeak(b.id) ? 0 : 1;
            if (wa !== wb) return wa - wb;
            const ra = state.reviews.has(a.id) ? 0 : 1;
            const rb = state.reviews.has(b.id) ? 0 : 1;
            return ra - rb;
        });
    }

    function startSession({ title, cards, mode = state.mode, deckId = null, topicId = null }) {
        let chosen = selectCardsForMode(cards, mode);
        if (!chosen.length && mode === "due" && cards.length) {
            // If nothing is strictly due in this deck, inform user or practice all
            chosen = cards;
            window.EduBotLayout?.showToast("No cards strictly due in this deck — practicing full deck.");
        }
        if (!chosen.length) {
            window.EduBotLayout?.showToast("No flashcards available for this filter.");
            return false;
        }

        state.session = {
            title,
            deckId,
            topicId,
            mode,
            cards: chosen,
            index: 0,
            revealed: false,
            startedAt: Date.now(),
            ratedCardIds: new Set(),
            counts: { again: 0, hard: 0, good: 0, easy: 0 },
            completed: false
        };
        state.view = "practice";
        render();
        return true;
    }

    async function rateCurrentCard(ratingKey) {
        const s = state.session;
        if (!s || s.completed || !s.revealed || state.ratingBusy) return;
        const cfg = RATINGS[ratingKey];
        if (!cfg) return;

        const card = s.cards[s.index];
        if (!card) return;

        state.ratingBusy = true;
        try {
            const pid = getActiveProfile()?.id || null;
            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();
            const nextIso = new Date(nowMs + cfg.ms).toISOString();

            const prev = state.reviews.get(card.id);
            const nextStreak = (ratingKey === "good" || ratingKey === "easy")
                ? (prev?.streak || 0) + 1
                : 0;
            const mastered = nextStreak >= 3;

            const record = {
                id: pid ? `${pid}::review::${card.id}` : `guest::review::${card.id}`,
                kind: "review",
                profileId: pid || "guest",
                cardId: card.id,
                deckId: card.deckId,
                reviewCount: (prev?.reviewCount || 0) + 1,
                lastRating: ratingKey,
                lastReviewed: nowIso,
                nextReview: nextIso,
                streak: nextStreak,
                mastered,
                updatedAt: nowIso
            };

            if (pid) {
                await db.put("flashcards", record);
                if ((getActiveProfile()?.id || null) !== pid) return;
                integration.emit("smartlearningupdate", { source: "flashcards" });
            }

            state.reviews.set(card.id, record);

            if (!s.ratedCardIds.has(card.id)) {
                s.ratedCardIds.add(card.id);
                s.counts[ratingKey]++;
            }

            if (s.index + 1 < s.cards.length) {
                s.index++;
                s.revealed = false;
                render();
            } else {
                s.completed = true;
                s.endedAt = Date.now();
                state.view = "results";
                integration.emit("flashcardscomplete", {
                    profileId: pid,
                    distinctCount: s.ratedCardIds.size
                });
                render();
            }
        } catch (error) {
            window.EduBotErrors?.record("Flashcard Rating Save", error.message);
            window.EduBotLayout?.showToast("Could not save flashcard review.");
        } finally {
            state.ratingBusy = false;
        }
    }

    function requireProfile() {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Please create or select a student profile first.");
            window.EduBotProfileUI?.open();
            return null;
        }
        return pid;
    }

    async function createCustomDeck(name, subject) {
        const pid = requireProfile();
        if (!pid) return null;

        const cleanName = String(name ?? "").trim();
        if (cleanName.length < 2 || cleanName.length > 60) {
            window.EduBotLayout?.showToast("Deck name must be 2 to 60 characters.");
            return null;
        }
        const deckId = db.createId("cdeck");
        const now = new Date().toISOString();
        const record = {
            id: `${pid}::deck::${deckId}`,
            kind: "custom-deck",
            profileId: pid,
            deckId,
            name: cleanName,
            subject: Object.keys(courseData || {}).includes(subject) ? subject : "Maths",
            createdAt: now,
            updatedAt: now
        };
        await db.put("flashcards", record);
        if ((getActiveProfile()?.id || null) === pid) {
            state.customDecks.push(record);
            integration.emit("smartlearningupdate", { source: "flashcards" });
            window.EduBotLayout?.showToast("Custom deck created.");
        }
        return record;
    }

    async function renameCustomDeck(deckId, newName) {
        const pid = requireProfile();
        if (!pid) return false;
        const deck = state.customDecks.find(d => d.deckId === deckId && d.profileId === pid);
        if (!deck) return false;

        const clean = String(newName ?? "").trim();
        if (clean.length < 2 || clean.length > 60) {
            window.EduBotLayout?.showToast("Deck name must be 2 to 60 characters.");
            return false;
        }
        deck.name = clean;
        deck.updatedAt = new Date().toISOString();
        await db.put("flashcards", deck);
        window.EduBotLayout?.showToast("Deck renamed.");
        render();
        return true;
    }

    async function deleteCustomDeck(deckId) {
        const pid = requireProfile();
        if (!pid) return false;
        const deck = state.customDecks.find(d => d.deckId === deckId && d.profileId === pid);
        if (!deck) return false;

        const cardsToDelete = state.customCards.filter(c => c.deckId === deckId && c.profileId === pid);
        const idsToDelete = new Set([deck.id, ...cardsToDelete.map(c => c.id)]);

        // Also remove associated review records
        cardsToDelete.forEach(c => {
            const rev = state.reviews.get(c.id);
            if (rev && rev.profileId === pid) idsToDelete.add(rev.id);
        });

        for (const id of idsToDelete) {
            await db.remove("flashcards", id);
        }

        if ((getActiveProfile()?.id || null) === pid) {
            state.customDecks = state.customDecks.filter(d => d.deckId !== deckId);
            state.customCards = state.customCards.filter(c => c.deckId !== deckId);
            cardsToDelete.forEach(c => state.reviews.delete(c.id));
            if (state.manageDeckId === deckId) {
                state.manageDeckId = null;
                state.view = "dashboard";
            }
            integration.emit("smartlearningupdate", { source: "flashcards" });
            window.EduBotLayout?.showToast("Custom deck deleted.");
            render();
        }
        return true;
    }

    async function saveCustomCard({ deckId, cardId = null, front, back, explanation = "" }) {
        const pid = requireProfile();
        if (!pid) return null;

        const cleanFront = String(front ?? "").trim();
        const cleanBack = String(back ?? "").trim();
        const cleanExp = String(explanation ?? "").trim().slice(0, 500);

        if (cleanFront.length < 2 || cleanFront.length > 300) {
            window.EduBotLayout?.showToast("Question must be 2 to 300 characters.");
            return null;
        }
        if (cleanBack.length < 1 || cleanBack.length > 300) {
            window.EduBotLayout?.showToast("Answer must be 1 to 300 characters.");
            return null;
        }
        if (!state.customDecks.some(d => d.deckId === deckId && d.profileId === pid)) {
            window.EduBotLayout?.showToast("Select a valid custom deck first.");
            return null;
        }

        const now = new Date().toISOString();
        if (cardId) {
            const existing = state.customCards.find(c => c.id === cardId && c.profileId === pid);
            if (!existing) {
                window.EduBotLayout?.showToast("Built-in curriculum cards cannot be edited.");
                return null;
            }
            existing.front = cleanFront;
            existing.back = cleanBack;
            existing.explanation = cleanExp;
            existing.updatedAt = now;
            await db.put("flashcards", existing);
            window.EduBotLayout?.showToast("Flashcard updated.");
            return existing;
        }

        const cid = db.createId("ccard");
        const record = {
            id: `${pid}::card::${cid}`,
            kind: "custom-card",
            profileId: pid,
            deckId,
            front: cleanFront,
            back: cleanBack,
            explanation: cleanExp,
            createdAt: now,
            updatedAt: now
        };
        await db.put("flashcards", record);
        if ((getActiveProfile()?.id || null) === pid) {
            state.customCards.push(record);
            integration.emit("smartlearningupdate", { source: "flashcards" });
            window.EduBotLayout?.showToast("Custom flashcard added.");
        }
        return record;
    }

    async function deleteCustomCard(cardId) {
        const pid = requireProfile();
        if (!pid) return false;
        const card = state.customCards.find(c => c.id === cardId && c.profileId === pid);
        if (!card) {
            window.EduBotLayout?.showToast("Built-in curriculum cards cannot be deleted.");
            return false;
        }
        await db.remove("flashcards", card.id);
        const rev = state.reviews.get(card.id);
        if (rev && rev.profileId === pid) {
            await db.remove("flashcards", rev.id);
        }
        if ((getActiveProfile()?.id || null) === pid) {
            state.customCards = state.customCards.filter(c => c.id !== card.id);
            state.reviews.delete(card.id);
            integration.emit("smartlearningupdate", { source: "flashcards" });
            window.EduBotLayout?.showToast("Custom flashcard deleted.");
            render();
        }
        return true;
    }

    function computeStats() {
        const all = getAllCards();
        const now = Date.now();
        let due = 0;
        let mastered = 0;
        let needsPractice = 0;
        all.forEach(c => {
            if (isDue(c.id, now)) due++;
            const rev = state.reviews.get(c.id);
            if (rev?.mastered) mastered++;
            if (rev && (rev.lastRating === "again" || rev.lastRating === "hard")) needsPractice++;
        });
        return { total: all.length, due, mastered, needsPractice };
    }

    function renderDashboard() {
        const profile = getActiveProfile();
        const stats = computeStats();
        const subjects = Object.keys(courseData || {});

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">ACTIVE RECALL &amp; SPACED REPETITION</p>
                    <h2>🗂️ Flashcards</h2>
                    <p>Practice ${builtIn.cards.length} verified curriculum cards or build custom study decks. Self-assessments schedule revision intervals (independent of quiz scores).</p>
                </div>
                <div class="sl-header-actions">
                    <button type="button" class="sl-btn sl-btn-primary" id="fc-continue-rev">Continue Revision (${stats.due})</button>
                    <button type="button" class="sl-btn" id="fc-random-rev">🎲 Random Practice</button>
                    <button type="button" class="sl-btn" id="fc-new-deck">+ Create Deck</button>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>You can browse built-in decks now. Create or select a student profile to save review intervals and custom cards.</span>
                    <button type="button" class="sl-btn-sm" id="fc-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="fc-stats-grid">
                <article class="fc-stat-card">
                    <span>Total Available</span>
                    <strong>${stats.total}</strong>
                </article>
                <article class="fc-stat-card">
                    <span>Due for Revision</span>
                    <strong>${stats.due}</strong>
                </article>
                <article class="fc-stat-card">
                    <span>Mastered (3+ streak)</span>
                    <strong>${stats.mastered}</strong>
                </article>
                <article class="fc-stat-card">
                    <span>Needs Practice</span>
                    <strong>${stats.needsPractice}</strong>
                </article>
            </div>

            <div class="fc-mode-bar" role="group" aria-label="Revision mode">
                <span>Revision Mode:</span>
                ${[
                    { id: "due", label: "Due for Revision" },
                    { id: "all", label: "All Cards" },
                    { id: "weak", label: "Weak Cards" },
                    { id: "random", label: "Random Practice" }
                ].map(m => `
                    <button type="button" class="sl-chip-btn ${state.mode === m.id ? "active" : ""}" data-fc-mode="${m.id}" aria-pressed="${state.mode === m.id}">
                        ${m.label}
                    </button>
                `).join("")}
            </div>

            <section class="fc-section">
                <h3>Subject Decks</h3>
                <div class="fc-deck-grid">
                    ${subjects.map(subj => {
                        const cards = builtIn.bySubject.get(subj) || [];
                        const reviewed = cards.filter(c => state.reviews.has(c.id)).length;
                        const masteredCount = cards.filter(c => state.reviews.get(c.id)?.mastered).length;
                        const pct = cards.length ? Math.round((masteredCount / cards.length) * 100) : 0;
                        return `
                            <article class="fc-deck-card">
                                <div class="fc-deck-head">
                                    <span class="fc-deck-icon">${SUBJECT_ICONS[subj] || "📘"}</span>
                                    <div>
                                        <h4>${escape(subj)}</h4>
                                        <small>${cards.length} cards · ${reviewed} reviewed · ${masteredCount} mastered</small>
                                    </div>
                                </div>
                                <div class="fc-progress-track" aria-label="${escape(subj)} mastery ${pct}%">
                                    <div class="fc-progress-fill" style="width:${pct}%"></div>
                                </div>
                                <button type="button" class="sl-btn sl-btn-primary" data-fc-start-subject="${escape(subj)}">Start Revision</button>
                            </article>
                        `;
                    }).join("")}
                </div>
            </section>

            <section class="fc-section">
                <div class="fc-section-head">
                    <h3>Custom Decks (${state.customDecks.length})</h3>
                    <button type="button" class="sl-btn-sm" id="fc-new-deck-inline">+ New Custom Deck</button>
                </div>

                ${!state.customDecks.length ? `
                    <div class="sl-empty">
                        <p>No custom decks yet. Create your own deck to practice personal notes and formulas.</p>
                    </div>
                ` : `
                    <div class="fc-deck-grid">
                        ${state.customDecks.map(deck => {
                            const dCards = state.customCards.filter(c => c.deckId === deck.deckId);
                            const masteredCount = dCards.filter(c => state.reviews.get(c.id)?.mastered).length;
                            return `
                                <article class="fc-deck-card">
                                    <div class="fc-deck-head">
                                        <span class="fc-deck-icon">${SUBJECT_ICONS[deck.subject] || "🗂️"}</span>
                                        <div>
                                            <h4>${escape(deck.name)}</h4>
                                            <small>${escape(deck.subject)} · ${dCards.length} card${dCards.length === 1 ? "" : "s"} · ${masteredCount} mastered</small>
                                        </div>
                                    </div>
                                    <div class="fc-custom-actions">
                                        <button type="button" class="sl-btn sl-btn-primary" data-fc-start-custom="${escape(deck.deckId)}" ${!dCards.length ? "disabled" : ""}>Practice</button>
                                        <button type="button" class="sl-btn" data-fc-manage-deck="${escape(deck.deckId)}">Add / Edit Cards</button>
                                        <button type="button" class="sl-btn-sm" data-fc-rename-deck="${escape(deck.deckId)}">Rename</button>
                                        <button type="button" class="sl-btn-sm sl-btn-danger-outline" data-fc-delete-deck="${escape(deck.deckId)}">Delete</button>
                                    </div>
                                </article>
                            `;
                        }).join("")}
                    </div>
                `}
            </section>
        `;
    }

    function renderCustomManage() {
        const deck = state.customDecks.find(d => d.deckId === state.manageDeckId);
        if (!deck) {
            state.view = "dashboard";
            renderDashboard();
            return;
        }
        const cards = state.customCards.filter(c => c.deckId === deck.deckId);
        const editing = state.editCardId ? cards.find(c => c.id === state.editCardId) : null;

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <button type="button" class="back-button" id="fc-back-dash">← Back to Flashcards</button>
                    <h2>${escape(deck.name)}</h2>
                    <p>${escape(deck.subject)} · ${cards.length} custom flashcard${cards.length === 1 ? "" : "s"}</p>
                </div>
                <div class="sl-header-actions">
                    <button type="button" class="sl-btn sl-btn-primary" data-fc-start-custom="${escape(deck.deckId)}" ${!cards.length ? "disabled" : ""}>Practice Deck</button>
                </div>
            </div>

            <form id="fc-card-form" class="fc-card-form">
                <h3>${editing ? "Edit Flashcard" : "Add New Flashcard"}</h3>
                <div class="fc-form-row">
                    <label for="fc-card-front">Question / Prompt (Front) *</label>
                    <textarea id="fc-card-front" rows="2" maxlength="300" required placeholder="Enter the question or concept prompt...">${editing ? escape(editing.front) : ""}</textarea>
                </div>
                <div class="fc-form-row">
                    <label for="fc-card-back">Answer (Back) *</label>
                    <textarea id="fc-card-back" rows="2" maxlength="300" required placeholder="Enter the answer...">${editing ? escape(editing.back) : ""}</textarea>
                </div>
                <div class="fc-form-row">
                    <label for="fc-card-exp">Explanation (Optional)</label>
                    <input id="fc-card-exp" type="text" maxlength="500" placeholder="Optional short explanation..." value="${editing ? escape(editing.explanation || "") : ""}">
                </div>
                <div class="fc-form-actions">
                    <button type="submit" class="sl-btn sl-btn-primary">${editing ? "Save Changes" : "Add Flashcard"}</button>
                    ${editing ? `<button type="button" class="sl-btn" id="fc-cancel-edit">Cancel Edit</button>` : ""}
                </div>
            </form>

            <div class="fc-custom-list">
                ${cards.length === 0 ? `<div class="sl-empty"><p>No custom cards in this deck yet.</p></div>` : cards.map(c => `
                    <article class="fc-custom-item">
                        <div>
                            <strong>Q: ${escape(c.front)}</strong>
                            <p>A: ${escape(c.back)}</p>
                            ${c.explanation ? `<small>${escape(c.explanation)}</small>` : ""}
                        </div>
                        <div class="fc-item-btns">
                            <button type="button" class="sl-btn-sm" data-fc-edit-card="${escape(c.id)}">Edit</button>
                            <button type="button" class="sl-btn-sm sl-btn-danger-outline" data-fc-delete-card="${escape(c.id)}">Delete</button>
                        </div>
                    </article>
                `).join("")}
            </div>
        `;
    }

    function renderPractice() {
        const s = state.session;
        if (!s || !s.cards.length) {
            state.view = "dashboard";
            renderDashboard();
            return;
        }
        const card = s.cards[s.index];
        const total = s.cards.length;
        const pct = Math.round(((s.index + 1) / total) * 100);
        const rev = state.reviews.get(card.id);

        page.innerHTML = `
            <div class="fc-practice-wrap">
                <div class="fc-practice-top">
                    <button type="button" class="back-button" id="fc-end-session">← End Session</button>
                    <div class="fc-practice-meta">
                        <strong>${escape(s.title)}</strong>
                        <span>Card ${s.index + 1} of ${total}</span>
                    </div>
                    <button type="button" class="sl-btn-sm" id="fc-shuffle-session" title="Shuffle remaining cards">🔀 Shuffle</button>
                </div>

                <div class="fc-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
                    <div class="fc-progress-fill" style="width:${pct}%"></div>
                </div>

                <p class="fc-disclaimer">Self-assessment flashcard mode — ratings schedule spaced repetition intervals and do not count as verified quiz scores.</p>

                <article class="fc-card-stage">
                    <div class="fc-card-badges">
                        <span class="sl-badge">${SUBJECT_ICONS[card.subject] || "📘"} ${escape(card.subject)}</span>
                        <span class="sl-badge sl-badge-neutral">${escape(card.topicTitle)}</span>
                        ${rev?.mastered ? `<span class="sl-badge sl-badge-mastered">★ Mastered</span>` : ""}
                    </div>

                    <div class="fc-front-box">
                        <small class="fc-side-label">QUESTION</small>
                        <h3 class="fc-question-text">${escape(card.front)}</h3>
                    </div>

                    ${!s.revealed ? `
                        <div class="fc-reveal-area">
                            <button type="button" class="btn-primary" id="fc-reveal-btn">Reveal Answer (Space)</button>
                        </div>
                    ` : `
                        <div class="fc-back-box" aria-live="polite">
                            <small class="fc-side-label">ANSWER</small>
                            <p class="fc-answer-text">${escape(card.back)}</p>
                            ${card.explanation ? `<p class="fc-explanation-text">${escape(card.explanation)}</p>` : ""}
                        </div>
                    `}
                </article>

                <div class="fc-rating-row" aria-label="Self-assessment ratings">
                    ${Object.entries(RATINGS).map(([key, cfg]) => `
                        <button
                            type="button"
                            class="fc-rate-btn fc-rate-${key}"
                            data-fc-rate="${key}"
                            ${!s.revealed || state.ratingBusy ? "disabled" : ""}
                        >
                            <strong>${cfg.label}</strong>
                            <small>[${cfg.key}] · ${cfg.hint}</small>
                        </button>
                    `).join("")}
                </div>

                <div class="fc-nav-row">
                    <button type="button" class="sl-btn" id="fc-prev-card" ${s.index === 0 ? "disabled" : ""}>← Previous</button>
                    ${card.topicId ? `
                        <div class="fc-cross-mini">
                            <button type="button" class="sl-btn-sm" data-fc-nav="library" data-topic-id="${escape(card.topicId)}">📚 Study Notes</button>
                            <button type="button" class="sl-btn-sm" data-fc-nav="lesson" data-topic-id="${escape(card.topicId)}">📖 Lesson</button>
                            <button type="button" class="sl-btn-sm" data-fc-nav="tutor" data-topic-id="${escape(card.topicId)}">🤖 Ask Tutor</button>
                        </div>
                    ` : ""}
                    <button type="button" class="sl-btn" id="fc-next-card" ${s.index + 1 >= total ? "disabled" : ""}>Next →</button>
                </div>
            </div>
        `;
    }

    function renderResults() {
        const s = state.session;
        if (!s) {
            state.view = "dashboard";
            renderDashboard();
            return;
        }
        const counts = s.counts;
        const reviewed = counts.again + counts.hard + counts.good + counts.easy;
        const recallPct = reviewed ? Math.round(((counts.good + counts.easy) / reviewed) * 100) : 0;
        const sec = Math.max(1, Math.round(((s.endedAt || Date.now()) - s.startedAt) / 1000));
        const duration = sec >= 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${sec}s`;
        const difficultCards = s.cards.filter(c => {
            const rev = state.reviews.get(c.id);
            return rev && (rev.lastRating === "again" || rev.lastRating === "hard");
        });
        const sampleTopicId = s.topicId || s.cards.find(c => c.topicId)?.topicId || null;

        page.innerHTML = `
            <div class="fc-results-card">
                <span class="lesson-step">FLASHCARD SESSION COMPLETED</span>
                <h2>Revision Summary — ${escape(s.title)}</h2>
                <p class="fc-disclaimer">Self-reported recall percentage reflects your flashcard ratings (separate from quiz scores).</p>

                <div class="fc-stats-grid">
                    <article class="fc-stat-card"><span>Cards Reviewed</span><strong>${reviewed}</strong></article>
                    <article class="fc-stat-card"><span>Self-Reported Recall</span><strong>${recallPct}%</strong></article>
                    <article class="fc-stat-card"><span>Session Duration</span><strong>${duration}</strong></article>
                    <article class="fc-stat-card"><span>Scheduled Next Review</span><strong>${reviewed}</strong></article>
                </div>

                <div class="fc-breakdown-grid">
                    <div class="fc-break-item fc-rate-again"><span>Don't Know (10m)</span><strong>${counts.again}</strong></div>
                    <div class="fc-break-item fc-rate-hard"><span>Hard (1d)</span><strong>${counts.hard}</strong></div>
                    <div class="fc-break-item fc-rate-good"><span>Good (3d)</span><strong>${counts.good}</strong></div>
                    <div class="fc-break-item fc-rate-easy"><span>Easy (7d)</span><strong>${counts.easy}</strong></div>
                </div>

                <div class="tutor-shortcut-row">
                    ${difficultCards.length ? `<button type="button" class="sl-btn sl-btn-primary" id="fc-review-difficult">Review Difficult Cards (${difficultCards.length})</button>` : ""}
                    <button type="button" class="sl-btn" id="fc-another-session">Start Another Session</button>
                    <button type="button" class="sl-btn" id="fc-return-dash">Return to Flashcards</button>
                    ${sampleTopicId ? `<button type="button" class="sl-btn" data-fc-nav="lesson" data-topic-id="${escape(sampleTopicId)}">📖 Open Related Lesson</button>` : ""}
                </div>
            </div>
        `;
    }

    function render() {
        if (state.view === "practice") {
            renderPractice();
        } else if (state.view === "results") {
            renderResults();
        } else if (state.view === "custom-manage") {
            renderCustomManage();
        } else {
            renderDashboard();
        }
    }

    // Event listeners (delegated cleanly on #flashcards-page)
    page.addEventListener("submit", async event => {
        if (event.target.id === "fc-card-form") {
            event.preventDefault();
            const front = page.querySelector("#fc-card-front")?.value;
            const back = page.querySelector("#fc-card-back")?.value;
            const explanation = page.querySelector("#fc-card-exp")?.value;
            const saved = await saveCustomCard({
                deckId: state.manageDeckId,
                cardId: state.editCardId,
                front,
                back,
                explanation
            });
            if (saved) {
                state.editCardId = null;
                render();
            }
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "fc-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }

        if (btn.dataset.fcMode) {
            state.mode = btn.dataset.fcMode;
            render();
            return;
        }

        if (btn.id === "fc-continue-rev") {
            startSession({ title: "Daily Revision", cards: getAllCards(), mode: state.mode });
            return;
        }

        if (btn.id === "fc-random-rev") {
            startSession({ title: "Random Practice", cards: getAllCards(), mode: "random" });
            return;
        }

        if (btn.dataset.fcStartSubject) {
            const subj = btn.dataset.fcStartSubject;
            const cards = builtIn.bySubject.get(subj) || [];
            startSession({ title: `${subj} Deck`, cards, mode: state.mode, deckId: `subject:${subj}` });
            return;
        }

        if (btn.dataset.fcStartCustom) {
            const deckId = btn.dataset.fcStartCustom;
            const deck = state.customDecks.find(d => d.deckId === deckId);
            if (!deck) return;
            const cards = getAllCards().filter(c => c.deckId === deckId);
            startSession({ title: deck.name, cards, mode: state.mode, deckId });
            return;
        }

        if (btn.id === "fc-new-deck" || btn.id === "fc-new-deck-inline") {
            const pid = requireProfile();
            if (!pid) return;
            const name = window.prompt("Enter custom deck name (2–60 characters):");
            if (name === null) return;
            const subjects = Object.keys(courseData || {});
            const subjPrompt = window.prompt(`Enter subject (${subjects.join(", ")}):`, subjects[0] || "Maths");
            if (subjPrompt === null) return;
            const deck = await createCustomDeck(name, subjPrompt.trim());
            if (deck) {
                state.manageDeckId = deck.deckId;
                state.editCardId = null;
                state.view = "custom-manage";
                render();
            }
            return;
        }

        if (btn.dataset.fcManageDeck) {
            state.manageDeckId = btn.dataset.fcManageDeck;
            state.editCardId = null;
            state.view = "custom-manage";
            render();
            return;
        }

        if (btn.dataset.fcRenameDeck) {
            const deck = state.customDecks.find(d => d.deckId === btn.dataset.fcRenameDeck);
            if (!deck) return;
            const next = window.prompt("Rename custom deck:", deck.name);
            if (next !== null) await renameCustomDeck(deck.deckId, next);
            return;
        }

        if (btn.dataset.fcDeleteDeck) {
            const deck = state.customDecks.find(d => d.deckId === btn.dataset.fcDeleteDeck);
            if (!deck) return;
            if (!window.confirm(`Delete deck "${deck.name}" and all its custom flashcards?`)) return;
            await deleteCustomDeck(deck.deckId);
            return;
        }

        if (btn.id === "fc-back-dash" || btn.id === "fc-return-dash") {
            state.view = "dashboard";
            state.session = null;
            state.editCardId = null;
            render();
            return;
        }

        if (btn.dataset.fcEditCard) {
            state.editCardId = btn.dataset.fcEditCard;
            render();
            return;
        }

        if (btn.id === "fc-cancel-edit") {
            state.editCardId = null;
            render();
            return;
        }

        if (btn.dataset.fcDeleteCard) {
            if (!window.confirm("Delete this custom flashcard?")) return;
            await deleteCustomCard(btn.dataset.fcDeleteCard);
            return;
        }

        // Practice controls
        if (btn.id === "fc-reveal-btn" && state.session) {
            state.session.revealed = true;
            render();
            return;
        }

        if (btn.dataset.fcRate) {
            await rateCurrentCard(btn.dataset.fcRate);
            return;
        }

        if (btn.id === "fc-prev-card" && state.session && state.session.index > 0) {
            state.session.index--;
            state.session.revealed = false;
            render();
            return;
        }

        if (btn.id === "fc-next-card" && state.session && state.session.index + 1 < state.session.cards.length) {
            state.session.index++;
            state.session.revealed = false;
            render();
            return;
        }

        if (btn.id === "fc-shuffle-session" && state.session) {
            const cur = state.session.index;
            const head = state.session.cards.slice(0, cur + 1);
            const tail = shuffleArray(state.session.cards.slice(cur + 1));
            state.session.cards = [...head, ...tail];
            window.EduBotLayout?.showToast("Remaining cards shuffled.");
            render();
            return;
        }

        if (btn.id === "fc-end-session" && state.session) {
            state.session.completed = true;
            state.session.endedAt = Date.now();
            const rated = Object.values(state.session.counts).reduce((a, b) => a + b, 0);
            state.view = rated > 0 ? "results" : "dashboard";
            if (rated > 0) {
                integration.emit("flashcardscomplete", {
                    profileId: getActiveProfile()?.id || null,
                    distinctCount: state.session.ratedCardIds.size
                });
            }
            if (rated === 0) state.session = null;
            render();
            return;
        }

        if (btn.id === "fc-review-difficult" && state.session) {
            const difficult = state.session.cards.filter(c => {
                const rev = state.reviews.get(c.id);
                return rev && (rev.lastRating === "again" || rev.lastRating === "hard");
            });
            startSession({ title: `Difficult Cards — ${state.session.title}`, cards: difficult, mode: "all" });
            return;
        }

        if (btn.id === "fc-another-session" && state.session) {
            startSession({ title: state.session.title, cards: state.session.cards, mode: "all", deckId: state.session.deckId, topicId: state.session.topicId });
            return;
        }

        if (btn.dataset.fcNav && btn.dataset.topicId) {
            const topic = integration.findTopic(btn.dataset.topicId);
            if (!topic) return;
            if (btn.dataset.fcNav === "lesson") {
                if (integration.hasUnfinishedQuiz() && !window.confirm("Leave your unfinished quiz to open this lesson?")) return;
                openTopic(topic);
            } else if (btn.dataset.fcNav === "library") {
                window.EduBotStudyLibrary?.openResource(topic.id);
            } else if (btn.dataset.fcNav === "tutor") {
                window.EduBotTutor?.askTopic(topic.id);
            }
        }
    });

    // Safe scoped keyboard shortcuts during Flashcard Practice ONLY
    document.addEventListener("keydown", event => {
        if (integration.getCurrentPage() !== "flashcards" || state.view !== "practice" || !state.session) {
            return;
        }
        const activeEl = document.activeElement;
        if (activeEl && (["INPUT", "TEXTAREA", "SELECT"].includes(activeEl.tagName) || activeEl.isContentEditable)) {
            return;
        }
        if (document.querySelector("dialog[open]")) return;

        if (event.code === "Space") {
            event.preventDefault();
            if (!state.session.revealed) {
                state.session.revealed = true;
                render();
            }
            return;
        }

        if (event.key === "ArrowLeft" && state.session.index > 0) {
            event.preventDefault();
            state.session.index--;
            state.session.revealed = false;
            render();
            return;
        }

        if (event.key === "ArrowRight" && state.session.index + 1 < state.session.cards.length) {
            event.preventDefault();
            state.session.index++;
            state.session.revealed = false;
            render();
            return;
        }

        const keyRatingMap = { "1": "again", "2": "hard", "3": "good", "4": "easy" };
        if (keyRatingMap[event.key] && state.session.revealed && !state.ratingBusy) {
            event.preventDefault();
            rateCurrentCard(keyRatingMap[event.key]);
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "flashcards") {
            loadProfileFlashcards(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        state.loadedProfileId = null;
        state.view = "dashboard";
        state.session = null;
        if (integration.getCurrentPage() === "flashcards") {
            loadProfileFlashcards(true);
        }
    });

    function practiceTopic(topicId) {
        const topic = integration.findTopic(topicId);
        const cards = builtIn.byTopic.get(topicId) || [];
        integration.navigate("flashcards");
        loadProfileFlashcards(false).then(() => {
            if (cards.length) {
                startSession({
                    title: topic ? topic.title : "Topic Flashcards",
                    cards,
                    mode: "all",
                    topicId
                });
            } else {
                state.view = "dashboard";
                render();
            }
        });
    }

    async function getSummaryStats(profileId) {
        const pid = profileId || getActiveProfile()?.id;
        if (!pid) {
            return { total: builtIn.cards.length, due: builtIn.cards.length, mastered: 0 };
        }
        const recs = await db.getProfileRecords("flashcards", pid);
        const revMap = new Map();
        let customCount = 0;
        (recs || []).forEach(r => {
            if (r.kind === "review" && r.cardId) revMap.set(r.cardId, r);
            if (r.kind === "custom-card") customCount++;
        });
        const now = Date.now();
        let mastered = 0;
        let notDue = 0;
        revMap.forEach(r => {
            if (r.mastered) mastered++;
            const ts = Date.parse(r.nextReview);
            if (Number.isFinite(ts) && ts > now) notDue++;
        });
        const total = builtIn.cards.length + customCount;
        return {
            total,
            due: Math.max(0, total - notDue),
            mastered
        };
    }

    window.EduBotFlashcards = Object.freeze({
        open: () => {
            state.view = "dashboard";
            state.session = null;
            integration.navigate("flashcards");
            return loadProfileFlashcards(false);
        },
        practiceTopic,
        createCustomDeck,
        renameCustomDeck,
        deleteCustomDeck,
        saveCustomCard,
        deleteCustomCard,
        rateCurrentCard,
        getBuiltInCount: () => builtIn.cards.length,
        getBuiltInCards: () => [...builtIn.cards],
        getSummaryStats
    });

    console.log(`EduBot Flashcards module loaded (${builtIn.cards.length} built-in cards).`);
})();
