// ==========================================
// EDUBOT 2.0 - PDF STUDIO MODULE (OFFLINE)
// ==========================================

(function () {
    "use strict";

    if (window.EduBotPDFStudio) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!db || !integration) {
        console.error("PDF Studio dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;
    const MAX_PDF_BYTES = 10 * 1024 * 1024;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("pdf-studio-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "pdf-studio-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    const state = {
        docs: [],
        notes: [], // notes for currently opened doc
        search: "",
        subjectFilter: "All",
        sort: "recent-opened",
        activeDocId: null,
        activeBlobUrl: null,
        expandedReader: false,
        editNoteId: null,
        pendingFile: null,
        pendingMeta: { title: "", subject: "Maths", description: "" },
        loadedProfileId: null,
        loadToken: 0,
        busy: false,
        registeredSearchIds: new Set(),
        storageUsed: null,
        storageQuota: null
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function getSubjects() {
        return [...Object.keys(courseData || {}), "General"];
    }

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
        const units = ["B", "KB", "MB", "GB"];
        const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
        return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
    }

    function formatDate(iso) {
        if (!iso) return "Never";
        const d = new Date(iso);
        return Number.isFinite(d.getTime()) ? d.toLocaleDateString() : "Unknown";
    }

    function revokeActiveBlobUrl() {
        if (state.activeBlobUrl) {
            try {
                URL.revokeObjectURL(state.activeBlobUrl);
            } catch (_) {
                // Ignore invalid URL revocation.
            }
            state.activeBlobUrl = null;
        }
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

        state.docs.forEach(doc => {
            const searchId = `pdfdoc:${doc.id}`;
            searchEngine.register({
                id: searchId,
                type: "pdf-document",
                title: doc.title,
                subject: doc.subject,
                docId: doc.id,
                description: doc.description || `Uploaded PDF · ${formatBytes(doc.size)}`,
                keywords: `${doc.title} ${doc.subject} ${doc.description || ""} ${doc.originalFileName || ""}`,
                icon: "📄"
            });
            state.registeredSearchIds.add(searchId);
        });
    }

    async function validatePdfFile(file) {
        if (!file || typeof file.arrayBuffer !== "function") {
            return { ok: false, error: "Please choose a valid file." };
        }
        const name = String(file.name || "");
        if (!/\.pdf$/i.test(name)) {
            return { ok: false, error: "Only .pdf files are supported." };
        }
        const mime = String(file.type || "").toLowerCase();
        if (mime && !["application/pdf", "application/x-pdf"].includes(mime)) {
            return { ok: false, error: `Unsupported file type (${mime}). Expected a PDF file.` };
        }
        if (!file.size || file.size <= 0) {
            return { ok: false, error: "The selected PDF file is empty." };
        }
        if (file.size > MAX_PDF_BYTES) {
            return { ok: false, error: `PDF exceeds the 10 MB limit (${formatBytes(file.size)}).` };
        }

        try {
            const headBuffer = await file.slice(0, Math.min(1024, file.size)).arrayBuffer();
            const bytes = new Uint8Array(headBuffer);
            const ascii = String.fromCharCode(...bytes);
            if (!ascii.includes("%PDF-")) {
                return { ok: false, error: "Invalid PDF signature. The file does not appear to be a valid PDF document." };
            }
        } catch (error) {
            return { ok: false, error: "Could not read PDF file header." };
        }

        return { ok: true };
    }

    async function refreshStorageEstimate() {
        try {
            const est = await db.getStorageEstimate();
            if (est?.supported) {
                state.storageUsed = est.usage;
                state.storageQuota = est.quota;
            }
        } catch (_) {}
    }

    async function loadProfileDocuments(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            revokeActiveBlobUrl();
            clearSearchEntries();
            state.docs = [];
            state.notes = [];
            state.activeDocId = null;
            state.loadedProfileId = null;
            render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        state.busy = true;
        revokeActiveBlobUrl();
        clearSearchEntries();
        state.activeDocId = null;
        state.notes = [];
        render();

        try {
            const [records] = await Promise.all([
                db.getProfileRecords("documents", pid),
                refreshStorageEstimate()
            ]);
            if (token !== state.loadToken || (getActiveProfile()?.id || null) !== pid) return;

            state.docs = (records || []).filter(d => d && d.type === "pdf" && d.profileId === pid);
            state.loadedProfileId = pid;
            syncSearchEntries();
        } catch (error) {
            window.EduBotErrors?.record("PDF Studio Load", error.message);
        } finally {
            if (token === state.loadToken) {
                state.busy = false;
                if (!page.hidden) render();
            }
        }
    }

    async function stageUploadFile(file) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile before uploading PDFs.");
            window.EduBotProfileUI?.open();
            return { ok: false, error: "Profile required." };
        }

        const validation = await validatePdfFile(file);
        if (!validation.ok) {
            window.EduBotLayout?.showToast(validation.error);
            return validation;
        }

        const baseTitle = String(file.name || "Untitled PDF")
            .replace(/\.pdf$/i, "")
            .replace(/[_-]+/g, " ")
            .trim()
            .slice(0, 100) || "Untitled PDF";

        state.pendingFile = file;
        state.pendingMeta = {
            title: baseTitle,
            subject: getSubjects()[0] || "Maths",
            description: ""
        };
        render();
        return { ok: true };
    }

    async function savePendingUpload({ title, subject, description, forceDuplicate = false } = {}) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotProfileUI?.open();
            return null;
        }
        const file = state.pendingFile;
        if (!file) return null;

        const cleanTitle = String(title ?? "").trim();
        if (cleanTitle.length < 2 || cleanTitle.length > 100) {
            window.EduBotLayout?.showToast("Document title must be 2 to 100 characters.");
            return null;
        }
        const cleanSubject = getSubjects().includes(subject) ? subject : "General";
        const cleanDesc = String(description ?? "").trim().slice(0, 300);

        const dup = state.docs.find(
            d => d.originalFileName === file.name && d.size === file.size
        );
        if (dup && !forceDuplicate) {
            const approved = window.confirm(
                `A PDF named "${file.name}" (${formatBytes(file.size)}) already exists. Upload another copy?`
            );
            if (!approved) return null;
        }

        state.busy = true;
        render();

        try {
            const now = new Date().toISOString();
            const blob = new Blob([await file.arrayBuffer()], { type: "application/pdf" });
            const record = {
                id: db.createId("pdf"),
                profileId: pid,
                type: "pdf",
                title: cleanTitle,
                subject: cleanSubject,
                description: cleanDesc,
                originalFileName: String(file.name || `${cleanTitle}.pdf`).slice(0, 160),
                mimeType: "application/pdf",
                size: file.size,
                blob,
                createdAt: now,
                updatedAt: now,
                lastOpenedAt: null
            };

            await db.add("documents", record);
            if ((getActiveProfile()?.id || null) !== pid) return null;

            state.docs.unshift(record);
            state.pendingFile = null;
            state.pendingMeta = { title: "", subject: "Maths", description: "" };
            await refreshStorageEstimate();
            syncSearchEntries();
            window.EduBotLayout?.showToast("PDF saved locally on your device.");
            return record;
        } catch (error) {
            const quotaMsg = /quota/i.test(error?.name || error?.message || "")
                ? "Browser storage quota exceeded. Free up space before uploading large PDFs."
                : (error?.message || "Failed to save PDF.");
            window.EduBotErrors?.record("PDF Upload", quotaMsg);
            window.EduBotLayout?.showToast(quotaMsg);
            return null;
        } finally {
            state.busy = false;
            render();
        }
    }

    async function openDocument(docId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;

        const doc = state.docs.find(d => d.id === docId && d.profileId === pid);
        if (!doc) {
            window.EduBotLayout?.showToast("PDF document not found.");
            return false;
        }

        revokeActiveBlobUrl();
        state.activeDocId = doc.id;
        state.editNoteId = null;

        try {
            const now = new Date().toISOString();
            const updated = await db.update("documents", doc.id, { lastOpenedAt: now });
            if ((getActiveProfile()?.id || null) !== pid) return false;
            if (updated) {
                Object.assign(doc, updated);
            } else {
                doc.lastOpenedAt = now;
            }

            if (doc.blob instanceof Blob) {
                state.activeBlobUrl = URL.createObjectURL(doc.blob);
            }

            const allNotes = await db.getProfileRecords("notes", pid);
            if ((getActiveProfile()?.id || null) !== pid || state.activeDocId !== doc.id) {
                revokeActiveBlobUrl();
                return false;
            }
            state.notes = (allNotes || [])
                .filter(n => n && n.type !== "personal-note" && Boolean(n.documentId) && (n.documentId === doc.id || n.topicId === doc.id) && n.profileId === pid)
                .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));

            render();
            return true;
        } catch (error) {
            window.EduBotErrors?.record("PDF Open", error.message);
            window.EduBotLayout?.showToast("Could not open PDF document.");
            return false;
        }
    }

    function closeReader() {
        revokeActiveBlobUrl();
        state.activeDocId = null;
        state.notes = [];
        state.expandedReader = false;
        state.editNoteId = null;
        render();
    }

    async function updateDocumentMetadata(docId, { title, subject, description }) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const doc = state.docs.find(d => d.id === docId && d.profileId === pid);
        if (!doc) return false;

        const cleanTitle = String(title ?? "").trim();
        if (cleanTitle.length < 2 || cleanTitle.length > 100) {
            window.EduBotLayout?.showToast("Title must be 2 to 100 characters.");
            return false;
        }
        const cleanSubject = getSubjects().includes(subject) ? subject : doc.subject;
        const cleanDesc = String(description ?? "").trim().slice(0, 300);

        const updated = await db.update("documents", doc.id, {
            title: cleanTitle,
            subject: cleanSubject,
            description: cleanDesc
        });
        if ((getActiveProfile()?.id || null) !== pid) return false;
        if (updated) Object.assign(doc, updated);
        syncSearchEntries();
        window.EduBotLayout?.showToast("Document details updated.");
        render();
        return true;
    }

    async function deleteDocument(docId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const doc = state.docs.find(d => d.id === docId && d.profileId === pid);
        if (!doc) return false;

        try {
            const notesList = await db.getProfileRecords("notes", pid);
            const noteIds = (notesList || [])
                .filter(n => n && n.type !== "personal-note" && Boolean(n.documentId) && n.profileId === pid && (n.documentId === docId || n.topicId === docId))
                .map(n => n.id);

            await db.transaction(["documents", "notes"], "readwrite", (stores, setResult) => {
                stores.documents.delete(doc.id);
                noteIds.forEach(nid => stores.notes.delete(nid));
                setResult(true);
            });

            if ((getActiveProfile()?.id || null) !== pid) return false;
            if (state.activeDocId === doc.id) {
                revokeActiveBlobUrl();
                state.activeDocId = null;
                state.notes = [];
            }
            state.docs = state.docs.filter(d => d.id !== doc.id);
            await refreshStorageEstimate();
            syncSearchEntries();
            window.EduBotLayout?.showToast("PDF and associated notes deleted.");
            render();
            return true;
        } catch (error) {
            window.EduBotErrors?.record("PDF Delete", error.message);
            window.EduBotLayout?.showToast("Could not delete PDF.");
            return false;
        }
    }

    function downloadDocument(docId) {
        const pid = getActiveProfile()?.id || null;
        const doc = state.docs.find(d => d.id === docId && d.profileId === pid);
        if (!doc || !(doc.blob instanceof Blob)) {
            window.EduBotLayout?.showToast("PDF file data unavailable.");
            return false;
        }
        const url = URL.createObjectURL(doc.blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = String(doc.originalFileName || `${doc.title}.pdf`)
            .replace(/^.*[\\/]/, "")
            .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_")
            .replace(/^\.+/, "")
            .slice(0, 140) || "document.pdf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        return true;
    }

    async function saveNote({ documentId, noteId = null, text, pageRef = "" }) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return null;
        const doc = state.docs.find(d => d.id === documentId && d.profileId === pid);
        if (!doc) return null;

        const cleanText = String(text ?? "").trim();
        if (cleanText.length < 1 || cleanText.length > 2000) {
            window.EduBotLayout?.showToast("Note must be 1 to 2000 characters.");
            return null;
        }
        const cleanPage = String(pageRef ?? "").trim().slice(0, 16);

        if (noteId) {
            const existing = state.notes.find(n => n.id === noteId && n.profileId === pid);
            if (!existing) return null;
            const updated = await db.update("notes", existing.id, {
                text: cleanText,
                pageRef: cleanPage
            });
            if ((getActiveProfile()?.id || null) !== pid) return null;
            if (updated) Object.assign(existing, updated);
            state.editNoteId = null;
            window.EduBotLayout?.showToast("Note updated.");
            render();
            return existing;
        }

        const now = new Date().toISOString();
        const record = {
            id: db.createId("note"),
            profileId: pid,
            type: "pdf-note",
            topicId: doc.id,
            documentId: doc.id,
            pageRef: cleanPage,
            text: cleanText,
            createdAt: now,
            updatedAt: now
        };
        await db.add("notes", record);
        if ((getActiveProfile()?.id || null) !== pid) return null;
        state.notes.unshift(record);
        window.EduBotLayout?.showToast("Document note saved.");
        render();
        return record;
    }

    async function deleteNote(noteId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const note = state.notes.find(n => n.id === noteId && n.profileId === pid);
        if (!note) return false;

        await db.remove("notes", note.id);
        if ((getActiveProfile()?.id || null) !== pid) return false;
        state.notes = state.notes.filter(n => n.id !== note.id);
        if (state.editNoteId === note.id) state.editNoteId = null;
        window.EduBotLayout?.showToast("Note deleted.");
        render();
        return true;
    }

    function exportNotesTxt(doc) {
        if (!state.notes.length) {
            window.EduBotLayout?.showToast("No notes to export for this PDF.");
            return false;
        }
        const lines = [
            `EDUBOT PDF DOCUMENT NOTES`,
            `Document: ${doc.title}`,
            `Subject: ${doc.subject}`,
            `File: ${doc.originalFileName}`,
            `Note: These are EduBot document-linked notes; original PDF file is unmodified.`,
            ``
        ];
        state.notes.forEach((n, idx) => {
            lines.push(`--- Note ${idx + 1}${n.pageRef ? ` (Page ${n.pageRef})` : ""} ---`);
            lines.push(n.text);
            lines.push(`Updated: ${formatDate(n.updatedAt || n.createdAt)}`, ``);
        });
        const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${String(doc.id).replace(/[^a-z0-9_-]+/gi, "_")}-notes.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        window.EduBotLayout?.showToast("Notes exported as TXT.");
        return true;
    }

    function filteredDocs() {
        const q = state.search.trim().toLowerCase();
        const filtered = state.docs.filter(d => {
            if (state.subjectFilter !== "All" && d.subject !== state.subjectFilter) return false;
            if (q) {
                const hay = `${d.title} ${d.subject} ${d.description || ""} ${d.originalFileName || ""}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        return filtered.sort((a, b) => {
            if (state.sort === "name") return a.title.localeCompare(b.title);
            if (state.sort === "recent-uploaded") return Date.parse(b.createdAt) - Date.parse(a.createdAt);
            const ta = Date.parse(a.lastOpenedAt || a.createdAt);
            const tb = Date.parse(b.lastOpenedAt || b.createdAt);
            return tb - ta;
        });
    }

    function renderReader(doc) {
        const editingNote = state.editNoteId ? state.notes.find(n => n.id === state.editNoteId) : null;

        page.innerHTML = `
            <div class="doc-reader-toolbar">
                <button type="button" class="back-button" id="pdf-back-list">← Back to PDF Studio</button>
                <div class="doc-reader-actions">
                    <button type="button" class="sl-btn" id="pdf-toggle-expand">${state.expandedReader ? "Compress View" : "⛶ Expand View"}</button>
                    ${state.activeBlobUrl ? `<a class="sl-btn" href="${state.activeBlobUrl}" target="_blank" rel="noopener">↗ Open in Tab</a>` : ""}
                    <button type="button" class="sl-btn" id="pdf-reader-download">⬇ Download PDF</button>
                </div>
            </div>

            <div class="doc-reader-head">
                <div class="lib-reader-meta">
                    <span class="sl-badge">📄 ${escape(doc.subject)}</span>
                    <span class="sl-badge sl-badge-neutral">${formatBytes(doc.size)}</span>
                    <span class="sl-badge sl-badge-neutral">Uploaded ${formatDate(doc.createdAt)}</span>
                </div>
                <h2>${escape(doc.title)}</h2>
                ${doc.description ? `<p class="doc-desc">${escape(doc.description)}</p>` : ""}
            </div>

            <div class="pdf-reader-grid ${state.expandedReader ? "is-expanded" : ""}">
                <section class="pdf-viewer-pane" aria-label="Local PDF viewer">
                    ${state.activeBlobUrl ? `
                        <iframe
                            id="pdf-preview-frame"
                            class="pdf-preview-frame"
                            src="${state.activeBlobUrl}"
                            title="${escape(doc.title)}"
                        ></iframe>
                    ` : `
                        <div class="sl-empty">
                            <h3>PDF preview unavailable</h3>
                            <p>The browser could not initialize an inline PDF frame. Download the PDF file to read it in your device viewer.</p>
                        </div>
                    `}
                    <div class="pdf-viewer-fallback">
                        <span>Using browser-native PDF viewing. If embedded preview is unsupported on your device, open in a browser tab or download directly.</span>
                        <div class="pdf-fallback-btns">
                            ${state.activeBlobUrl ? `<a class="sl-btn-sm" href="${state.activeBlobUrl}" target="_blank" rel="noopener">Open PDF in Tab</a>` : ""}
                            <button type="button" class="sl-btn-sm" id="pdf-fallback-download">Download Original</button>
                        </div>
                    </div>
                </section>

                <aside class="pdf-notes-pane" aria-label="Document-linked notes">
                    <div class="pdf-notes-head">
                        <div>
                            <h3>Document Notes (${state.notes.length})</h3>
                            <small>Linked locally in EduBot; original PDF file stays unmodified.</small>
                        </div>
                        <button type="button" class="sl-btn-sm" id="pdf-export-notes" ${!state.notes.length ? "disabled" : ""}>⬇ Export TXT</button>
                    </div>

                    <form id="pdf-note-form" class="pdf-note-form">
                        <div class="pdf-note-inputs">
                            <label for="pdf-note-page" class="sr-only">Page number (optional)</label>
                            <input id="pdf-note-page" type="text" maxlength="16" placeholder="Page # (optional)" value="${editingNote ? escape(editingNote.pageRef || "") : ""}">
                        </div>
                        <label for="pdf-note-text" class="sr-only">Note text</label>
                        <textarea id="pdf-note-text" rows="3" maxlength="2000" required placeholder="Write summary, formulas, or key ideas from this PDF...">${editingNote ? escape(editingNote.text) : ""}</textarea>
                        <div class="fc-form-actions">
                            <button type="submit" class="sl-btn sl-btn-primary">${editingNote ? "Update Note" : "Add Note"}</button>
                            ${editingNote ? `<button type="button" class="sl-btn" id="pdf-note-cancel">Cancel</button>` : ""}
                        </div>
                    </form>

                    <div class="pdf-notes-list">
                        ${!state.notes.length ? `<div class="sl-empty"><p>No notes saved for this PDF yet.</p></div>` : state.notes.map(n => `
                            <article class="pdf-note-card">
                                <div class="pdf-note-meta">
                                    <strong>${n.pageRef ? `Page ${escape(n.pageRef)}` : "General Note"}</strong>
                                    <small>${formatDate(n.updatedAt || n.createdAt)}</small>
                                </div>
                                <p>${escape(n.text)}</p>
                                <div class="pdf-note-actions">
                                    <button type="button" class="sl-btn-text" data-pdf-copy-note="${escape(n.id)}">📋 Copy</button>
                                    <button type="button" class="sl-btn-text" data-pdf-edit-note="${escape(n.id)}">Edit</button>
                                    <button type="button" class="sl-btn-text sl-btn-danger-text" data-pdf-delete-note="${escape(n.id)}">Delete</button>
                                </div>
                            </article>
                        `).join("")}
                    </div>

                    <div class="pdf-tutor-bridge">
                        <h4>Need help with a concept from this PDF?</h4>
                        <p>EduBot does not read PDF text automatically. Paste a short question or concept below to ask Smart Tutor:</p>
                        <form id="pdf-tutor-form" class="pdf-tutor-form">
                            <label for="pdf-tutor-query" class="sr-only">Concept or question for Smart Tutor</label>
                            <input id="pdf-tutor-query" type="text" maxlength="240" placeholder="e.g. Explain percentages or Solve 2x + 5 = 15">
                            <button type="submit" class="sl-btn-sm">🤖 Ask Smart Tutor</button>
                        </form>
                    </div>
                </aside>
            </div>
        `;
    }

    function renderCatalog() {
        const profile = getActiveProfile();
        const docs = filteredDocs();
        const totalPdfBytes = state.docs.reduce((sum, d) => sum + (d.size || 0), 0);
        const recent = [...state.docs]
            .filter(d => d.lastOpenedAt)
            .sort((a, b) => Date.parse(b.lastOpenedAt) - Date.parse(a.lastOpenedAt))
            .slice(0, 4);
        const subjects = getSubjects();

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">LOCAL DOCUMENT WORKSPACE</p>
                    <h2>📄 PDF Studio</h2>
                    <p>Store study PDFs locally in IndexedDB, read them with your browser's native PDF viewer, and keep linked study notes offline.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill">● 100% On-Device · No Uploads</span>
                    <span class="sl-badge sl-badge-neutral">PDFs: ${state.docs.length} (${formatBytes(totalPdfBytes)})</span>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>Create or select a student profile to upload PDFs and store notes securely per student.</span>
                    <button type="button" class="sl-btn-sm" id="pdf-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <section class="doc-upload-panel">
                <div id="pdf-dropzone" class="doc-dropzone" tabindex="0" role="button" aria-label="Drop a PDF file here or click to select">
                    <div class="doc-drop-icon">📄</div>
                    <div>
                        <strong>Drop a PDF file here or choose from your device</strong>
                        <p>Valid .pdf files only · Maximum 10 MB per document · Stored locally in browser IndexedDB</p>
                    </div>
                    <label class="sl-btn sl-btn-primary doc-file-label" for="pdf-file-input">Upload PDF</label>
                    <input id="pdf-file-input" type="file" accept=".pdf,application/pdf" class="sr-only">
                </div>

                ${state.pendingFile ? `
                    <form id="pdf-upload-form" class="doc-meta-form">
                        <div class="doc-meta-banner">
                            <strong>Selected file:</strong> ${escape(state.pendingFile.name)} (${formatBytes(state.pendingFile.size)})
                        </div>
                        <div class="doc-meta-grid">
                            <div class="fc-form-row">
                                <label for="pdf-title-input">Document Title *</label>
                                <input id="pdf-title-input" type="text" maxlength="100" required value="${escape(state.pendingMeta.title)}">
                            </div>
                            <div class="fc-form-row">
                                <label for="pdf-subject-input">Subject</label>
                                <select id="pdf-subject-input">
                                    ${subjects.map(s => `<option value="${escape(s)}" ${state.pendingMeta.subject === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                                </select>
                            </div>
                        </div>
                        <div class="fc-form-row">
                            <label for="pdf-desc-input">Description (Optional)</label>
                            <input id="pdf-desc-input" type="text" maxlength="300" placeholder="Chapter name or exam reference..." value="${escape(state.pendingMeta.description)}">
                        </div>
                        <div class="fc-form-actions">
                            <button type="submit" class="sl-btn sl-btn-primary" ${state.busy ? "disabled" : ""}>Save PDF to Library</button>
                            <button type="button" class="sl-btn" id="pdf-cancel-upload">Cancel</button>
                        </div>
                    </form>
                ` : ""}
            </section>

            <div class="lib-controls-panel">
                <div class="doc-filter-row">
                    <label for="pdf-search" class="sr-only">Search PDF documents</label>
                    <input id="pdf-search" type="search" class="lib-search-input" maxlength="100" placeholder="Search PDFs by title, subject, or description..." value="${escape(state.search)}">
                    <label for="pdf-subject-filter" class="sr-only">Filter PDFs by subject</label>
                    <select id="pdf-subject-filter" class="lib-select">
                        <option value="All" ${state.subjectFilter === "All" ? "selected" : ""}>All Subjects</option>
                        ${subjects.map(s => `<option value="${escape(s)}" ${state.subjectFilter === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                    </select>
                    <label for="pdf-sort-select" class="sr-only">Sort PDFs</label>
                    <select id="pdf-sort-select" class="lib-select">
                        <option value="recent-opened" ${state.sort === "recent-opened" ? "selected" : ""}>Recently Opened</option>
                        <option value="recent-uploaded" ${state.sort === "recent-uploaded" ? "selected" : ""}>Recently Uploaded</option>
                        <option value="name" ${state.sort === "name" ? "selected" : ""}>Name (A–Z)</option>
                    </select>
                </div>
                <div class="doc-storage-bar">
                    <span>Active profile PDFs: ${formatBytes(totalPdfBytes)}</span>
                    ${Number.isFinite(state.storageUsed) ? `<span>Browser origin usage: ${formatBytes(state.storageUsed)}${Number.isFinite(state.storageQuota) ? ` / ${formatBytes(state.storageQuota)}` : ""}</span>` : ""}
                </div>
            </div>

            ${recent.length ? `
                <section class="lib-recent-section">
                    <h3>Recently Opened PDFs</h3>
                    <div class="lib-recent-row">
                        ${recent.map(d => `
                            <button type="button" class="lib-recent-chip" data-pdf-open="${escape(d.id)}">
                                <span>📄</span>
                                <span>${escape(d.title)}</span>
                            </button>
                        `).join("")}
                    </div>
                </section>
            ` : ""}

            ${!docs.length ? `
                <div class="sl-empty">
                    <h3>${state.docs.length ? "No matching PDF documents" : "Your PDF Studio is empty"}</h3>
                    <p>${state.docs.length ? "Try clearing your search or changing the subject filter." : "Upload textbooks, formula sheets, or lecture PDFs (up to 10 MB each) to read and take local notes offline."}</p>
                </div>
            ` : `
                <div class="lib-grid">
                    ${docs.map(doc => `
                        <article class="lib-card doc-card">
                            <div class="lib-card-top">
                                <span class="sl-badge">📄 ${escape(doc.subject)}</span>
                                <span class="sl-badge sl-badge-neutral">${formatBytes(doc.size)}</span>
                            </div>
                            <h3>${escape(doc.title)}</h3>
                            ${doc.description ? `<p class="lib-card-desc">${escape(doc.description)}</p>` : ""}
                            <p class="doc-card-dates">
                                Uploaded: ${formatDate(doc.createdAt)} · Last opened: ${formatDate(doc.lastOpenedAt)}
                            </p>
                            <div class="doc-card-actions">
                                <button type="button" class="sl-btn sl-btn-primary" data-pdf-open="${escape(doc.id)}">Open</button>
                                <button type="button" class="sl-btn-sm" data-pdf-rename="${escape(doc.id)}">Rename</button>
                                <button type="button" class="sl-btn-sm" data-pdf-download="${escape(doc.id)}">Download</button>
                                <button type="button" class="sl-btn-sm sl-btn-danger-outline" data-pdf-delete="${escape(doc.id)}">Delete</button>
                            </div>
                        </article>
                    `).join("")}
                </div>
            `}
        `;
    }

    function render() {
        if (state.activeDocId) {
            const doc = state.docs.find(d => d.id === state.activeDocId);
            if (doc) {
                renderReader(doc);
                return;
            }
            revokeActiveBlobUrl();
            state.activeDocId = null;
        }
        renderCatalog();
    }

    // Event delegation on #pdf-studio-page
    page.addEventListener("change", async event => {
        if (event.target.id === "pdf-file-input") {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) await stageUploadFile(file);
        } else if (event.target.id === "pdf-subject-filter") {
            state.subjectFilter = event.target.value;
            render();
        } else if (event.target.id === "pdf-sort-select") {
            state.sort = event.target.value;
            render();
        }
    });

    page.addEventListener("input", event => {
        if (event.target.id === "pdf-search") {
            state.search = event.target.value;
            renderCatalog();
            const restored = page.querySelector("#pdf-search");
            if (restored) {
                restored.focus();
                restored.setSelectionRange(restored.value.length, restored.value.length);
            }
        }
    });

    page.addEventListener("submit", async event => {
        if (event.target.id === "pdf-upload-form") {
            event.preventDefault();
            await savePendingUpload({
                title: page.querySelector("#pdf-title-input")?.value,
                subject: page.querySelector("#pdf-subject-input")?.value,
                description: page.querySelector("#pdf-desc-input")?.value
            });
        } else if (event.target.id === "pdf-note-form" && state.activeDocId) {
            event.preventDefault();
            await saveNote({
                documentId: state.activeDocId,
                noteId: state.editNoteId,
                text: page.querySelector("#pdf-note-text")?.value,
                pageRef: page.querySelector("#pdf-note-page")?.value
            });
        } else if (event.target.id === "pdf-tutor-form") {
            event.preventDefault();
            const q = page.querySelector("#pdf-tutor-query")?.value?.trim();
            if (!q) {
                window.EduBotLayout?.showToast("Enter a question or concept to ask Smart Tutor.");
                return;
            }
            window.EduBotTutor?.askQuestion(q);
        }
    });

    page.addEventListener("dragover", event => {
        const dz = event.target.closest("#pdf-dropzone");
        if (dz) {
            event.preventDefault();
            dz.classList.add("is-dragover");
        }
    });

    page.addEventListener("dragleave", event => {
        const dz = event.target.closest("#pdf-dropzone");
        if (dz) dz.classList.remove("is-dragover");
    });

    page.addEventListener("drop", async event => {
        const dz = event.target.closest("#pdf-dropzone");
        if (!dz) return;
        event.preventDefault();
        dz.classList.remove("is-dragover");
        const file = event.dataTransfer?.files?.[0];
        if (file) await stageUploadFile(file);
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "pdf-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }
        if (btn.id === "pdf-cancel-upload") {
            state.pendingFile = null;
            render();
            return;
        }
        if (btn.dataset.pdfOpen) {
            await openDocument(btn.dataset.pdfOpen);
            return;
        }
        if (btn.dataset.pdfDownload) {
            downloadDocument(btn.dataset.pdfDownload);
            return;
        }
        if (btn.dataset.pdfRename) {
            const doc = state.docs.find(d => d.id === btn.dataset.pdfRename);
            if (!doc) return;
            const nextTitle = window.prompt("Rename PDF document (2–100 characters):", doc.title);
            if (nextTitle !== null) {
                await updateDocumentMetadata(doc.id, { title: nextTitle, subject: doc.subject, description: doc.description });
            }
            return;
        }
        if (btn.dataset.pdfDelete) {
            const doc = state.docs.find(d => d.id === btn.dataset.pdfDelete);
            if (!doc) return;
            if (!window.confirm(`Delete "${doc.title}" and all of its local notes?`)) return;
            await deleteDocument(doc.id);
            return;
        }

        // Reader actions
        if (btn.id === "pdf-back-list") {
            closeReader();
            return;
        }
        if (btn.id === "pdf-toggle-expand") {
            state.expandedReader = !state.expandedReader;
            render();
            return;
        }
        if ((btn.id === "pdf-reader-download" || btn.id === "pdf-fallback-download") && state.activeDocId) {
            downloadDocument(state.activeDocId);
            return;
        }
        if (btn.id === "pdf-export-notes" && state.activeDocId) {
            const doc = state.docs.find(d => d.id === state.activeDocId);
            if (doc) exportNotesTxt(doc);
            return;
        }
        if (btn.id === "pdf-note-cancel") {
            state.editNoteId = null;
            render();
            return;
        }
        if (btn.dataset.pdfEditNote) {
            state.editNoteId = btn.dataset.pdfEditNote;
            render();
            return;
        }
        if (btn.dataset.pdfDeleteNote) {
            if (!window.confirm("Delete this note?")) return;
            await deleteNote(btn.dataset.pdfDeleteNote);
            return;
        }
        if (btn.dataset.pdfCopyNote) {
            const n = state.notes.find(item => item.id === btn.dataset.pdfCopyNote);
            if (n && navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(n.text)
                    .then(() => window.EduBotLayout?.showToast("Note copied."))
                    .catch(() => window.EduBotLayout?.showToast("Copy unavailable."));
            }
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.previousPage === "pdf-studio" && detail?.page !== "pdf-studio") {
            revokeActiveBlobUrl();
        }
        if (detail?.page === "pdf-studio") {
            loadProfileDocuments(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        revokeActiveBlobUrl();
        clearSearchEntries();
        state.loadedProfileId = null;
        state.activeDocId = null;
        state.pendingFile = null;
        state.docs = [];
        state.notes = [];
        if (integration.getCurrentPage() === "pdf-studio") {
            loadProfileDocuments(true);
        }
    });

    window.addEventListener("beforeunload", revokeActiveBlobUrl);

    window.EduBotPDFStudio = Object.freeze({
        open: () => {
            integration.navigate("pdf-studio");
            return loadProfileDocuments(false);
        },
        openDocument: docId => {
            integration.navigate("pdf-studio");
            return loadProfileDocuments(false).then(() => openDocument(docId));
        },
        closeReader,
        validatePdfFile,
        stageUploadFile,
        savePendingUpload,
        updateDocumentMetadata,
        deleteDocument,
        saveNote,
        deleteNote,
        exportNotesTxt,
        getDocuments: () => [...state.docs],
        getNotes: () => [...state.notes],
        getActiveBlobUrl: () => state.activeBlobUrl,
        syncSearchEntries
    });

    if (getActiveProfile()?.id) {
        loadProfileDocuments(false);
    }

    console.log("EduBot PDF Studio module loaded.");
})();
