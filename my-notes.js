// ==========================================
// EDUBOT 2.0 - MY NOTES (PERSONAL NOTEBOOK)
// ==========================================

(function () {
    "use strict";

    if (window.EduBotNotes) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!db || !integration) {
        console.error("My Notes dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("my-notes-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "my-notes-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    function getSubjects() {
        return [...Object.keys(courseData || {}), "General"];
    }

    const state = {
        notes: [],
        view: "list", // list | editor
        search: "",
        subjectFilter: "All",
        pinnedOnly: false,
        sort: "updated", // updated | created | alpha
        draft: null,
        dirty: false,
        saving: false,
        saveStatus: "",
        saveError: "",
        autosaveTimer: null,
        loadedProfileId: null,
        loadToken: 0,
        registeredSearchIds: new Set()
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function countWords(text) {
        const cleaned = String(text ?? "").trim();
        return cleaned ? cleaned.split(/\s+/).length : 0;
    }

    function formatDate(iso) {
        if (!iso) return "";
        const d = new Date(iso);
        return Number.isFinite(d.getTime()) ? d.toLocaleString() : "";
    }

    function clearSearchEntries() {
        const searchEngine = window.EduBotSearchEngine;
        if (!searchEngine?.remove) return;
        state.registeredSearchIds.forEach(id => searchEngine.remove(id));
        state.registeredSearchIds.clear();
    }

    function syncSearchEntries() {
        clearSearchEntries();
        const searchEngine = window.EduBotSearchEngine;
        const pid = getActiveProfile()?.id || null;
        if (!searchEngine?.register || !pid || state.loadedProfileId !== pid) return;

        state.notes.forEach(n => {
            const sid = `pnote:${n.id}`;
            searchEngine.register({
                id: sid,
                type: "personal-note",
                title: n.title,
                subject: n.subject,
                noteId: n.id,
                description: (n.content || "").slice(0, 110) || "Personal note",
                keywords: `${n.title} ${n.subject} ${n.tags || ""} ${n.content || ""}`,
                icon: "🗒️"
            });
            state.registeredSearchIds.add(sid);
        });
    }

    async function loadNotes(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            clearSearchEntries();
            state.notes = [];
            state.loadedProfileId = null;
            if (!page.hidden) render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const records = await db.getProfileRecords("notes", pid);
            if (token !== state.loadToken || getActiveProfile()?.id !== pid) return;
            // Strictly filter type === "personal-note" so PDF Studio notes are never mixed
            state.notes = (records || []).filter(n => n && n.profileId === pid && n.type === "personal-note");
            state.loadedProfileId = pid;
            syncSearchEntries();
        } catch (error) {
            window.EduBotErrors?.record("My Notes Load", error.message);
        }
        if (token === state.loadToken && !page.hidden) render();
    }

    function clearAutosaveTimer() {
        if (state.autosaveTimer) {
            clearTimeout(state.autosaveTimer);
            state.autosaveTimer = null;
        }
    }

    function updateStatusDOM() {
        const wcEl = document.getElementById("mn-word-count");
        const stEl = document.getElementById("mn-save-status");
        if (wcEl && state.draft) wcEl.textContent = `${countWords(state.draft.content)} words`;
        if (stEl) {
            stEl.textContent = state.saveError || state.saveStatus || (state.dirty ? "Unsaved changes" : "");
            stEl.classList.toggle("is-error", Boolean(state.saveError));
        }
    }

    async function persistDraft(options = {}, targetDraft = null) {
        clearAutosaveTimer();
        const d = targetDraft || state.draft;
        const pid = d?.profileId || getActiveProfile()?.id || null;
        const isCurrentProfile = getActiveProfile()?.id === pid;
        if (!d || !pid || pid === "guest") {
            if (isCurrentProfile) {
                state.saveError = "Create or select a student profile to save notes.";
                updateStatusDOM();
            }
            return null;
        }

        const cleanTitle = String(d.title ?? "").trim();
        const cleanContent = String(d.content ?? "").slice(0, 10000);
        if (cleanTitle.length < 1 || cleanTitle.length > 120) {
            if (isCurrentProfile) {
                state.saveError = "Unsaved: Note title is required (1–120 characters).";
                updateStatusDOM();
            }
            return null;
        }

        if (!targetDraft && state.saving) return null;
        if (!targetDraft) {
            state.saving = true;
            state.saveError = "";
            updateStatusDOM();
        }

        try {
            const nowIso = new Date().toISOString();
            const subject = getSubjects().includes(d.subject) ? d.subject : "General";
            const topicId = d.topicId && integration.findTopic(d.topicId) ? d.topicId : null;
            const tags = String(d.tags ?? "").trim().slice(0, 120);
            const pinned = Boolean(d.pinned);

            let savedRecord;
            if (d.id) {
                const updated = await db.update("notes", d.id, {
                    type: "personal-note",
                    title: cleanTitle,
                    subject,
                    topicId,
                    content: cleanContent,
                    tags,
                    pinned
                });
                if (!isCurrentProfile) return updated || d;
                const existing = state.notes.find(n => n.id === d.id && n.profileId === pid);
                if (existing && updated) Object.assign(existing, updated);
                savedRecord = existing || updated || d;
            } else {
                savedRecord = {
                    id: db.createId("pnote"),
                    profileId: pid,
                    type: "personal-note",
                    title: cleanTitle,
                    subject,
                    topicId,
                    content: cleanContent,
                    tags,
                    pinned,
                    createdAt: nowIso,
                    updatedAt: nowIso
                };
                await db.add("notes", savedRecord);
                if (!isCurrentProfile) return savedRecord;
                state.notes.unshift(savedRecord);
                d.id = savedRecord.id;
            }

            state.dirty = false;
            state.saveStatus = `Saved at ${new Date().toLocaleTimeString()}`;
            state.saveError = "";
            syncSearchEntries();
            integration.emit("productivityupdate", { source: "notes" });
            if (!options.silent) window.EduBotLayout?.showToast("Note saved.");
            updateStatusDOM();
            return savedRecord;
        } catch (error) {
            if (isCurrentProfile) {
                state.saveError = `Unsaved changes: ${error?.message || "Database save failed."}`;
                window.EduBotErrors?.record("My Notes Save", error.message);
                updateStatusDOM();
            }
            return null;
        } finally {
            if (!targetDraft) state.saving = false;
        }
    }

    function scheduleAutosave() {
        clearAutosaveTimer();
        state.dirty = true;
        state.saveStatus = "Typing...";
        updateStatusDOM();
        state.autosaveTimer = setTimeout(() => {
            if (state.draft && state.dirty) {
                persistDraft({ silent: true });
            }
        }, 700);
    }

    let activeFlushPromise = null;

    async function flushPendingAutosave() {
        clearAutosaveTimer();
        if (activeFlushPromise) return activeFlushPromise;
        if (state.view === "editor" && state.draft && state.dirty && state.draft.title?.trim()) {
            const snapshotDraft = { ...state.draft };
            state.dirty = false;
            activeFlushPromise = persistDraft({ silent: true }, snapshotDraft)
                .finally(() => { activeFlushPromise = null; });
            await activeFlushPromise;
        }
    }

    function startNewDraft(prefill = {}) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile to create notes.");
            window.EduBotProfileUI?.open();
            return false;
        }
        state.draft = {
            id: null,
            profileId: pid,
            title: String(prefill.title || ""),
            subject: getSubjects().includes(prefill.subject) ? prefill.subject : (getSubjects()[0] || "Maths"),
            topicId: prefill.topicId || "",
            content: String(prefill.content || ""),
            tags: String(prefill.tags || ""),
            pinned: Boolean(prefill.pinned)
        };
        state.dirty = Boolean(prefill.title || prefill.content);
        state.saveStatus = "";
        state.saveError = "";
        state.view = "editor";
        return true;
    }

    function openNoteEditor(noteId) {
        const pid = getActiveProfile()?.id || null;
        const note = state.notes.find(n => n.id === noteId && n.profileId === pid);
        if (!note) return false;
        state.draft = {
            id: note.id,
            profileId: pid,
            title: note.title,
            subject: note.subject,
            topicId: note.topicId || "",
            content: note.content || "",
            tags: note.tags || "",
            pinned: Boolean(note.pinned)
        };
        state.dirty = false;
        state.saveStatus = `Last saved ${formatDate(note.updatedAt || note.createdAt)}`;
        state.saveError = "";
        state.view = "editor";
        render();
        return true;
    }

    async function togglePin(noteId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const note = state.notes.find(n => n.id === noteId && n.profileId === pid);
        if (!note) return false;
        const updated = await db.update("notes", note.id, { pinned: !note.pinned });
        if (getActiveProfile()?.id !== pid) return false;
        if (updated) Object.assign(note, updated);
        render();
        return true;
    }

    async function duplicateNote(noteId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return null;
        const orig = state.notes.find(n => n.id === noteId && n.profileId === pid);
        if (!orig) return null;
        const nowIso = new Date().toISOString();
        const copy = {
            id: db.createId("pnote"),
            profileId: pid,
            type: "personal-note",
            title: `${orig.title} (Copy)`.slice(0, 120),
            subject: orig.subject,
            topicId: orig.topicId || null,
            content: orig.content || "",
            tags: orig.tags || "",
            pinned: false,
            createdAt: nowIso,
            updatedAt: nowIso
        };
        await db.add("notes", copy);
        if (getActiveProfile()?.id !== pid) return null;
        state.notes.unshift(copy);
        syncSearchEntries();
        integration.emit("productivityupdate", { source: "notes" });
        window.EduBotLayout?.showToast("Note duplicated.");
        render();
        return copy;
    }

    async function deleteNote(noteId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const note = state.notes.find(n => n.id === noteId && n.profileId === pid);
        if (!note || note.type !== "personal-note") return false;
        await db.remove("notes", note.id);
        if (getActiveProfile()?.id !== pid) return false;
        state.notes = state.notes.filter(n => n.id !== note.id);
        if (state.draft?.id === note.id) {
            state.draft = null;
            state.view = "list";
        }
        syncSearchEntries();
        integration.emit("productivityupdate", { source: "notes" });
        window.EduBotLayout?.showToast("Personal note deleted.");
        render();
        return true;
    }

    function downloadTextFile(filename, content) {
        const safeName = filename.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "edubot-notes.txt";
        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = safeName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        window.EduBotLayout?.showToast(`Exported ${safeName}`);
    }

    function formatSingleNoteText(note) {
        return [
            `EDUBOT PERSONAL STUDY NOTE`,
            `Title: ${note.title}`,
            `Subject: ${note.subject}`,
            note.tags ? `Tags: ${note.tags}` : "",
            ``,
            note.content || ""
        ].filter(line => line !== null).join("\n");
    }

    function copyTextSafe(text) {
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text)
                .then(() => window.EduBotLayout?.showToast("Note copied to clipboard."))
                .catch(() => window.EduBotLayout?.showToast("Clipboard unavailable over this connection — use Download TXT instead."));
        } else {
            window.EduBotLayout?.showToast("Clipboard API unavailable — use Download TXT instead.");
        }
    }

    function getFilteredNotes() {
        const q = state.search.trim().toLowerCase();
        const filtered = state.notes.filter(n => {
            if (state.pinnedOnly && !n.pinned) return false;
            if (state.subjectFilter !== "All" && n.subject !== state.subjectFilter) return false;
            if (q) {
                const hay = `${n.title} ${n.subject} ${n.tags || ""} ${n.content || ""}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        return filtered.sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            if (state.sort === "alpha") return (a.title || "").localeCompare(b.title || "");
            if (state.sort === "created") return Date.parse(b.createdAt) - Date.parse(a.createdAt);
            return Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
        });
    }

    function renderEditor() {
        const d = state.draft;
        if (!d) {
            state.view = "list";
            renderList();
            return;
        }
        const topics = integration.getTopics();
        const linkedTopic = d.topicId ? integration.findTopic(d.topicId) : null;

        page.innerHTML = `
            <div class="doc-reader-toolbar no-print">
                <button type="button" class="back-button" id="mn-back-list">← Back to My Notes</button>
                <div class="doc-reader-actions">
                    <span id="mn-word-count" class="sl-badge sl-badge-neutral">${countWords(d.content)} words</span>
                    <span id="mn-save-status" class="mn-save-status ${state.saveError ? "is-error" : ""}">
                        ${escape(state.saveError || state.saveStatus || (state.dirty ? "Unsaved changes" : ""))}
                    </span>
                    <button type="button" class="sl-btn sl-btn-primary" id="mn-save-btn">💾 Save</button>
                    <button type="button" class="sl-btn" id="mn-copy-btn">📋 Copy</button>
                    <button type="button" class="sl-btn" id="mn-export-btn">⬇ Download TXT</button>
                    <button type="button" class="sl-btn" id="mn-print-btn">🖨 Print</button>
                </div>
            </div>

            <form id="mn-editor-form" class="mn-editor-card">
                <div class="prod-form-grid">
                    <div class="fc-form-row">
                        <label for="mn-title">Note Title *</label>
                        <input id="mn-title" type="text" maxlength="120" required value="${escape(d.title)}" placeholder="Enter note title...">
                    </div>
                    <div class="fc-form-row">
                        <label for="mn-subject">Subject</label>
                        <select id="mn-subject">
                            ${getSubjects().map(s => `<option value="${escape(s)}" ${d.subject === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                        </select>
                    </div>
                    <div class="fc-form-row">
                        <label for="mn-topic">Related Curriculum Topic (Optional)</label>
                        <select id="mn-topic">
                            <option value="">General personal note</option>
                            ${topics.map(t => `<option value="${escape(t.id)}" ${d.topicId === t.id ? "selected" : ""}>${escape(t.subject)} · ${escape(t.title)}</option>`).join("")}
                        </select>
                    </div>
                    <div class="fc-form-row">
                        <label for="mn-tags">Tags (Optional, comma-separated)</label>
                        <input id="mn-tags" type="text" maxlength="120" value="${escape(d.tags || "")}" placeholder="e.g. formula, exam, revision">
                    </div>
                </div>

                <label class="mn-pin-check">
                    <input id="mn-pinned" type="checkbox" ${d.pinned ? "checked" : ""}>
                    <span>📌 Pin this note to top</span>
                </label>

                <div class="fc-form-row">
                    <label for="mn-content">Note Content (Plain Text)</label>
                    <textarea id="mn-content" rows="12" maxlength="10000" placeholder="Write your study notes, key formulas, examples, or summaries here...">${escape(d.content)}</textarea>
                </div>

                ${linkedTopic ? `
                    <div class="tutor-shortcut-row no-print">
                        <button type="button" class="sl-btn-sm" data-mn-nav="lesson" data-topic-id="${escape(linkedTopic.id)}">📖 Open Lesson: ${escape(linkedTopic.title)}</button>
                        <button type="button" class="sl-btn-sm" data-mn-nav="library" data-topic-id="${escape(linkedTopic.id)}">📚 Study Resource</button>
                    </div>
                ` : ""}
            </form>
        `;
    }

    function renderList() {
        const profile = getActiveProfile();
        const notes = getFilteredNotes();
        const pinnedCount = state.notes.filter(n => n.pinned).length;

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">PERSONAL STUDY NOTEBOOK</p>
                    <h2>🗒️ My Notes</h2>
                    <p>Write, organize, pin, and export your personal offline study notes (${state.notes.length} saved).</p>
                </div>
                <div class="sl-header-actions">
                    <button type="button" class="sl-btn" id="mn-export-all" ${!state.notes.length ? "disabled" : ""}>⬇ Export All TXT</button>
                    <button type="button" class="sl-btn sl-btn-primary" id="mn-create-btn">+ Create Note</button>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>Create or select a student profile to write and save personal notes locally.</span>
                    <button type="button" class="sl-btn-sm" id="mn-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="lib-controls-panel">
                <div class="doc-filter-row">
                    <label for="mn-search" class="sr-only">Search notes</label>
                    <input id="mn-search" type="search" class="lib-search-input" maxlength="100" placeholder="Search notes by title, tags, or content..." value="${escape(state.search)}">
                    <label for="mn-filter-subj" class="sr-only">Filter by subject</label>
                    <select id="mn-filter-subj" class="lib-select">
                        <option value="All" ${state.subjectFilter === "All" ? "selected" : ""}>All Subjects</option>
                        ${getSubjects().map(s => `<option value="${escape(s)}" ${state.subjectFilter === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                    </select>
                    <label for="mn-sort" class="sr-only">Sort notes</label>
                    <select id="mn-sort" class="lib-select">
                        <option value="updated" ${state.sort === "updated" ? "selected" : ""}>Sort: Last Edited</option>
                        <option value="created" ${state.sort === "created" ? "selected" : ""}>Sort: Created Date</option>
                        <option value="alpha" ${state.sort === "alpha" ? "selected" : ""}>Sort: Alphabetical</option>
                    </select>
                </div>
                <div class="lib-category-pills">
                    <button type="button" class="sl-chip-btn ${!state.pinnedOnly ? "active" : ""}" id="mn-filter-all">All Notes (${state.notes.length})</button>
                    <button type="button" class="sl-chip-btn ${state.pinnedOnly ? "active" : ""}" id="mn-filter-pinned">📌 Pinned (${pinnedCount})</button>
                </div>
            </div>

            ${!notes.length ? `
                <div class="sl-empty">
                    <h3>${state.notes.length ? "No matching personal notes" : "No personal notes yet"}</h3>
                    <p>${state.notes.length ? "Try clearing your search or subject filter." : "Click + Create Note or save excerpts from Lessons, Study Library, or Smart Tutor."}</p>
                </div>
            ` : `
                <div class="lib-grid">
                    ${notes.map(n => `
                        <article class="lib-card ${n.pinned ? "mn-card-pinned" : ""}">
                            <div class="lib-card-top">
                                <span class="sl-badge">${escape(n.subject)}</span>
                                ${n.pinned ? `<span class="sl-badge sl-badge-mastered">📌 Pinned</span>` : ""}
                            </div>
                            <h3>${escape(n.title)}</h3>
                            <p class="lib-card-desc">${escape((n.content || "").slice(0, 140))}${(n.content || "").length > 140 ? "..." : ""}</p>
                            ${n.tags ? `<small class="mn-tags-line">Tags: ${escape(n.tags)}</small>` : ""}
                            <p class="doc-card-dates">Edited: ${formatDate(n.updatedAt || n.createdAt)}</p>
                            <div class="doc-card-actions">
                                <button type="button" class="sl-btn sl-btn-primary" data-mn-edit="${escape(n.id)}">Edit</button>
                                <button type="button" class="sl-btn-sm" data-mn-pin="${escape(n.id)}">${n.pinned ? "Unpin" : "Pin"}</button>
                                <button type="button" class="sl-btn-sm" data-mn-dup="${escape(n.id)}">Duplicate</button>
                                <button type="button" class="sl-btn-sm sl-btn-danger-outline" data-mn-del="${escape(n.id)}">Delete</button>
                            </div>
                        </article>
                    `).join("")}
                </div>
            `}
        `;
    }

    function render() {
        if (state.view === "editor") renderEditor();
        else renderList();
    }

    // Event delegation
    page.addEventListener("input", event => {
        const el = event.target;
        if (el.id === "mn-search") {
            state.search = el.value;
            renderList();
            const restored = page.querySelector("#mn-search");
            if (restored) {
                restored.focus();
                restored.setSelectionRange(restored.value.length, restored.value.length);
            }
            return;
        }
        if (state.draft) {
            if (el.id === "mn-title") state.draft.title = el.value;
            else if (el.id === "mn-content") state.draft.content = el.value;
            else if (el.id === "mn-tags") state.draft.tags = el.value;
            else return;
            scheduleAutosave();
        }
    });

    page.addEventListener("change", event => {
        const el = event.target;
        if (el.id === "mn-filter-subj") {
            state.subjectFilter = el.value;
            render();
        } else if (el.id === "mn-sort") {
            state.sort = el.value;
            render();
        } else if (state.draft) {
            if (el.id === "mn-subject") state.draft.subject = el.value;
            else if (el.id === "mn-topic") state.draft.topicId = el.value;
            else if (el.id === "mn-pinned") state.draft.pinned = el.checked;
            else return;
            scheduleAutosave();
        }
    });

    page.addEventListener("submit", async event => {
        if (event.target.id === "mn-editor-form") {
            event.preventDefault();
            await persistDraft({ silent: false });
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "mn-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }
        if (btn.id === "mn-create-btn") {
            if (startNewDraft()) render();
            return;
        }
        if (btn.id === "mn-filter-all") {
            state.pinnedOnly = false;
            render();
            return;
        }
        if (btn.id === "mn-filter-pinned") {
            state.pinnedOnly = true;
            render();
            return;
        }
        if (btn.id === "mn-export-all" && state.notes.length) {
            const combined = state.notes.map(formatSingleNoteText).join("\n\n====================\n\n");
            downloadTextFile("edubot-all-notes.txt", combined);
            return;
        }
        if (btn.id === "mn-back-list") {
            await flushPendingAutosave();
            state.view = "list";
            state.draft = null;
            render();
            return;
        }
        if (btn.id === "mn-save-btn") {
            await persistDraft({ silent: false });
            return;
        }
        if (btn.id === "mn-copy-btn" && state.draft) {
            copyTextSafe(formatSingleNoteText(state.draft));
            return;
        }
        if (btn.id === "mn-export-btn" && state.draft) {
            downloadTextFile(`${state.draft.title || "note"}.txt`, formatSingleNoteText(state.draft));
            return;
        }
        if (btn.id === "mn-print-btn") {
            window.print();
            return;
        }
        if (btn.dataset.mnEdit) {
            openNoteEditor(btn.dataset.mnEdit);
            return;
        }
        if (btn.dataset.mnPin) {
            await togglePin(btn.dataset.mnPin);
            return;
        }
        if (btn.dataset.mnDup) {
            await duplicateNote(btn.dataset.mnDup);
            return;
        }
        if (btn.dataset.mnDel) {
            const n = state.notes.find(x => x.id === btn.dataset.mnDel);
            if (!n || !window.confirm(`Delete personal note "${n.title}"?`)) return;
            await deleteNote(n.id);
            return;
        }
        if (btn.dataset.mnNav && btn.dataset.topicId) {
            await flushPendingAutosave();
            const topic = integration.findTopic(btn.dataset.topicId);
            if (!topic) return;
            if (btn.dataset.mnNav === "lesson") openTopic(topic);
            else if (btn.dataset.mnNav === "library") window.EduBotStudyLibrary?.openResource(topic.id);
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.previousPage === "my-notes" && detail?.page !== "my-notes") {
            flushPendingAutosave();
        }
        if (detail?.page === "my-notes") {
            loadNotes(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        const pendingPreSwitch =
            state.dirty &&
            state.view === "editor" &&
            state.draft?.profileId &&
            state.draft.title?.trim()
                ? { ...state.draft }
                : null;
        clearAutosaveTimer();
        clearSearchEntries();
        state.dirty = false;
        state.loadedProfileId = null;
        state.notes = [];
        state.draft = null;
        state.view = "list";
        if (pendingPreSwitch) {
            persistDraft({ silent: true }, pendingPreSwitch);
        }
        if (integration.getCurrentPage() === "my-notes") {
            loadNotes(true);
        }
    });

    if (getActiveProfile()?.id) {
        loadNotes(false);
    }

    function createFromLearning({ title, subject, topicId, content }) {
        integration.navigate("my-notes");
        return loadNotes(false).then(() => {
            if (startNewDraft({ title, subject, topicId, content })) {
                render();
            }
        });
    }

    window.EduBotNotes = Object.freeze({
        open: () => {
            state.view = "list";
            integration.navigate("my-notes");
            return loadNotes(false);
        },
        openNewNote: () => {
            integration.navigate("my-notes");
            return loadNotes(false).then(() => {
                if (startNewDraft()) render();
            });
        },
        openNoteById: noteId => {
            integration.navigate("my-notes");
            return loadNotes(false).then(() => openNoteEditor(noteId));
        },
        createFromLearning,
        persistDraft,
        flushPendingAutosave,
        duplicateNote,
        togglePin,
        deleteNote,
        getNotes: () => [...state.notes],
        getNoteCount: async profileId => {
            const pid = profileId || getActiveProfile()?.id;
            if (!pid) return 0;
            const list = await db.getProfileRecords("notes", pid);
            return (list || []).filter(n => n && n.type === "personal-note").length;
        }
    });

    console.log("EduBot My Notes module loaded.");
})();
