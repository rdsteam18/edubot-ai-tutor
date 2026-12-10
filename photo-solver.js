// ==========================================
// EDUBOT 2.0 - PHOTO SOLVER ASSISTANT (OFFLINE)
// ==========================================

(function () {
    "use strict";

    if (window.EduBotPhotoSolver) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;
    const tutorEngine = window.EduBotTutorEngine;

    if (!db || !integration || !tutorEngine) {
        console.error("Photo Solver dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;
    const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    const MAX_DIMENSION_REJECT = 12000;
    const MAX_DIMENSION_RESIZE = 1600;
    const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

    const SAMPLE_QUESTIONS = [
        "Solve 2x + 5 = 15.",
        "Find 20% of 500.",
        "Calculate simple interest on 1000 at 5% for 2 years.",
        "Explain photosynthesis.",
        "What is artificial intelligence?",
        "Explain Python loops."
    ];

    const main = document.querySelector(".app-main");
    let page = document.getElementById("photo-solver-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "photo-solver-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    const state = {
        previewBlob: null,
        previewUrl: null,
        previewName: "",
        previewDimensions: null,
        rotation: 0,
        zoom: 1,
        questionText: "",
        subject: "Maths",
        solution: null,
        activeSavedId: null,
        history: [],
        historySearch: "",
        loadedProfileId: null,
        loadToken: 0,
        busy: false,
        registeredSearchIds: new Set()
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function getSubjects() {
        return [...Object.keys(courseData || {}), "General"];
    }

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
        const units = ["B", "KB", "MB"];
        const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
        return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
    }

    function formatDate(iso) {
        const d = new Date(iso);
        return Number.isFinite(d.getTime()) ? d.toLocaleString() : "Unknown";
    }

    function revokePreviewUrl() {
        if (state.previewUrl) {
            try {
                URL.revokeObjectURL(state.previewUrl);
            } catch (_) {}
            state.previewUrl = null;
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

        state.history.forEach(item => {
            const searchId = `qsolve:${item.id}`;
            searchEngine.register({
                id: searchId,
                type: "solved-question",
                title: item.title || item.questionText,
                subject: item.subject,
                solvedId: item.id,
                description: item.solution?.answer || item.solution?.conceptTitle || "Saved Photo Solver solution",
                keywords: `${item.questionText} ${item.subject} ${item.solution?.conceptTitle || ""}`,
                icon: "📷"
            });
            state.registeredSearchIds.add(searchId);
        });
    }

    function detectImageMimeFromBytes(bytes) {
        if (bytes.length < 12) return null;
        // JPEG: FF D8 FF
        if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
            return "image/jpeg";
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (
            bytes[0] === 0x89 && bytes[1] === 0x50 &&
            bytes[2] === 0x4e && bytes[3] === 0x47 &&
            bytes[4] === 0x0d && bytes[5] === 0x0a &&
            bytes[6] === 0x1a && bytes[7] === 0x0a
        ) {
            return "image/png";
        }
        // WebP: RIFF....WEBP
        if (
            bytes[0] === 0x52 && bytes[1] === 0x49 &&
            bytes[2] === 0x46 && bytes[3] === 0x46 &&
            bytes[8] === 0x57 && bytes[9] === 0x45 &&
            bytes[10] === 0x42 && bytes[11] === 0x50
        ) {
            return "image/webp";
        }
        return null;
    }

    function decodeImageFromBlob(blob) {
        return new Promise((resolve, reject) => {
            const tempUrl = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => {
                const width = img.naturalWidth || 0;
                const height = img.naturalHeight || 0;
                if (!width || !height) {
                    URL.revokeObjectURL(tempUrl);
                    reject(new Error("Corrupted image dimensions."));
                    return;
                }
                if (width > MAX_DIMENSION_REJECT || height > MAX_DIMENSION_REJECT) {
                    URL.revokeObjectURL(tempUrl);
                    reject(new Error("Image dimensions exceed maximum 12000px limit."));
                    return;
                }
                resolve({ img, width, height, tempUrl });
            };
            img.onerror = () => {
                URL.revokeObjectURL(tempUrl);
                reject(new Error("Corrupted or unreadable image file."));
            };
            img.src = tempUrl;
        });
    }

    async function maybeResizeBlob(img, width, height, mime) {
        if (width <= MAX_DIMENSION_RESIZE && height <= MAX_DIMENSION_RESIZE) {
            return null;
        }
        const scale = MAX_DIMENSION_RESIZE / Math.max(width, height);
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const outMime = mime === "image/png" ? "image/png" : "image/jpeg";
        return new Promise(resolve => {
            canvas.toBlob(
                resized => resolve(resized ? { blob: resized, width: targetW, height: targetH } : null),
                outMime,
                0.88
            );
        });
    }

    async function validateAndLoadImage(file) {
        if (!file || typeof file.arrayBuffer !== "function") {
            return { ok: false, error: "Please select a valid image file." };
        }
        const rawMime = String(file.type || "").toLowerCase();
        if (rawMime === "image/svg+xml" || /\.svg$/i.test(file.name || "") || /\.html?$/i.test(file.name || "")) {
            return { ok: false, error: "SVG and HTML files are rejected for security. Use JPEG, PNG, or WebP." };
        }
        if (rawMime && !ALLOWED_MIMES.has(rawMime)) {
            return { ok: false, error: `Unsupported format (${rawMime}). Use JPEG, PNG, or WebP.` };
        }
        if (!file.size || file.size <= 0) {
            return { ok: false, error: "The selected image file is empty." };
        }
        if (file.size > MAX_IMAGE_BYTES) {
            return { ok: false, error: `Image exceeds the 5 MB limit (${formatBytes(file.size)}).` };
        }

        let detectedMime;
        let buffer;
        try {
            buffer = await file.arrayBuffer();
            detectedMime = detectImageMimeFromBytes(new Uint8Array(buffer));
        } catch {
            return { ok: false, error: "Could not read image data." };
        }

        if (!detectedMime || !ALLOWED_MIMES.has(detectedMime)) {
            return { ok: false, error: "Invalid image signature. Only real JPEG, PNG, or WebP images are supported." };
        }

        let cleanBlob = new Blob([buffer], { type: detectedMime });
        let decoded = null;
        try {
            decoded = await decodeImageFromBlob(cleanBlob);
            let finalWidth = decoded.width;
            let finalHeight = decoded.height;
            const resized = await maybeResizeBlob(decoded.img, decoded.width, decoded.height, detectedMime);
            URL.revokeObjectURL(decoded.tempUrl);

            if (resized?.blob) {
                cleanBlob = resized.blob;
                finalWidth = resized.width;
                finalHeight = resized.height;
            }

            revokePreviewUrl();
            state.previewBlob = cleanBlob;
            state.previewUrl = URL.createObjectURL(cleanBlob);
            state.previewName = String(file.name || "Question image").slice(0, 120);
            state.previewDimensions = { width: finalWidth, height: finalHeight };
            state.rotation = 0;
            state.zoom = 1;
            render();
            return { ok: true, width: finalWidth, height: finalHeight };
        } catch (error) {
            if (decoded?.tempUrl) URL.revokeObjectURL(decoded.tempUrl);
            window.EduBotLayout?.showToast(error.message || "Invalid image file.");
            return { ok: false, error: error.message || "Invalid image file." };
        }
    }

    function removePreviewImage() {
        revokePreviewUrl();
        state.previewBlob = null;
        state.previewName = "";
        state.previewDimensions = null;
        state.rotation = 0;
        state.zoom = 1;
        render();
    }

    function isSupportedSolution(solution) {
        return Boolean(
            solution &&
            ["math", "curriculum", "recommendation"].includes(solution.kind)
        );
    }

    function solveQuestionText(rawText) {
        const text = String(rawText ?? "").trim();
        if (!text) {
            window.EduBotLayout?.showToast("Please enter the question shown in your image or type a question.");
            return null;
        }
        state.questionText = text;
        state.activeSavedId = null;
        state.solution = tutorEngine.answer(text);
        if (state.solution?.subject && getSubjects().includes(state.solution.subject)) {
            state.subject = state.solution.subject;
        }
        render();
        return state.solution;
    }

    async function saveSolvedQuestion() {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile to save solved questions.");
            window.EduBotProfileUI?.open();
            return null;
        }
        if (!isSupportedSolution(state.solution)) {
            window.EduBotLayout?.showToast("Only verified supported solutions can be saved.");
            return null;
        }

        const now = new Date().toISOString();
        const record = {
            id: db.createId("qsolve"),
            profileId: pid,
            type: "solved-question",
            title: state.questionText.slice(0, 80),
            subject: state.subject,
            questionText: state.questionText,
            solution: JSON.parse(JSON.stringify(state.solution)),
            mimeType: state.previewBlob ? state.previewBlob.type : null,
            size: state.previewBlob ? state.previewBlob.size : 0,
            blob: state.previewBlob || null,
            createdAt: now,
            updatedAt: now
        };

        try {
            await db.add("documents", record);
            if ((getActiveProfile()?.id || null) !== pid) return null;
            state.history.unshift(record);
            state.activeSavedId = record.id;
            syncSearchEntries();
            window.EduBotLayout?.showToast("Question and solution saved to history.");
            render();
            return record;
        } catch (error) {
            const msg = /quota/i.test(error?.name || error?.message || "")
                ? "Browser storage quota exceeded."
                : (error?.message || "Could not save solved question.");
            window.EduBotErrors?.record("Photo Solver Save", msg);
            window.EduBotLayout?.showToast(msg);
            return null;
        }
    }

    async function deleteSavedQuestion(savedId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const item = state.history.find(h => h.id === savedId && h.profileId === pid);
        if (!item) return false;

        try {
            await db.remove("documents", item.id);
            if ((getActiveProfile()?.id || null) !== pid) return false;
            state.history = state.history.filter(h => h.id !== item.id);
            if (state.activeSavedId === item.id) state.activeSavedId = null;
            syncSearchEntries();
            window.EduBotLayout?.showToast("Saved question deleted.");
            render();
            return true;
        } catch (error) {
            window.EduBotErrors?.record("Photo Solver Delete", error.message);
            window.EduBotLayout?.showToast("Could not delete saved question.");
            return false;
        }
    }

    function openSavedQuestion(savedId) {
        const pid = getActiveProfile()?.id || null;
        const item = state.history.find(h => h.id === savedId && h.profileId === pid);
        if (!item) {
            window.EduBotLayout?.showToast("Saved question unavailable.");
            return false;
        }

        revokePreviewUrl();
        state.questionText = item.questionText;
        state.subject = item.subject || "Maths";
        state.solution = JSON.parse(JSON.stringify(item.solution));
        state.activeSavedId = item.id;
        state.rotation = 0;
        state.zoom = 1;

        if (item.blob instanceof Blob) {
            state.previewBlob = item.blob;
            state.previewUrl = URL.createObjectURL(item.blob);
            state.previewName = "Saved question image";
            state.previewDimensions = null;
        } else {
            state.previewBlob = null;
            state.previewName = "";
            state.previewDimensions = null;
        }

        render();
        return true;
    }

    async function loadProfileHistory(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            revokePreviewUrl();
            clearSearchEntries();
            state.history = [];
            state.loadedProfileId = null;
            render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const records = await db.getProfileRecords("documents", pid);
            if (token !== state.loadToken || (getActiveProfile()?.id || null) !== pid) return;
            state.history = (records || [])
                .filter(d => d && d.type === "solved-question" && d.profileId === pid)
                .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
            state.loadedProfileId = pid;
            syncSearchEntries();
        } catch (error) {
            window.EduBotErrors?.record("Photo Solver History Load", error.message);
        }
        if (token === state.loadToken && !page.hidden) render();
    }

    function formatSolutionText(question, sol) {
        if (!sol) return "";
        const lines = [`EDUBOT PHOTO SOLVER SOLUTION`, `Question: ${question}`, ``];
        if (sol.kind === "math") {
            lines.push(`1. Given: ${sol.given}`);
            lines.push(`2. Method / Formula: ${sol.method}`);
            lines.push(`3. Substitution: ${sol.substitution}`);
            lines.push(`4. Calculation Steps:`);
            (sol.steps || []).forEach((s, i) => lines.push(`   ${i + 1}. ${s}`));
            lines.push(`5. Final Answer: ${sol.answer}`);
        } else {
            lines.push(`Concept: ${sol.conceptTitle}`);
            if (sol.explanation) lines.push(sol.explanation);
            if (sol.importantPoints?.length) {
                lines.push(``, `Important Points:`);
                sol.importantPoints.forEach(p => lines.push(`- ${p}`));
            }
            if (sol.example) lines.push(``, `Example: ${sol.example}`);
            if (sol.formula) lines.push(``, `Formula:\n${sol.formula}`);
        }
        return lines.join("\n");
    }

    function downloadSolutionTxt() {
        if (!state.solution) return;
        const text = formatSolutionText(state.questionText, state.solution);
        const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "edubot-solution.txt";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        window.EduBotLayout?.showToast("Solution exported as TXT.");
    }

    function renderSolutionHTML(sol) {
        if (!sol) return "";
        const topic = sol.topicId ? integration.findTopic(sol.topicId) : null;
        const supported = isSupportedSolution(sol);

        let body = "";
        if (sol.kind === "math") {
            body = `
                <div class="tutor-structured-card">
                    <div class="tutor-card-header">
                        <strong>${escape(sol.conceptTitle)}</strong>
                        <span class="sl-badge sl-badge-math">Step-by-Step Solution</span>
                    </div>
                    <dl class="tutor-math-dl">
                        <dt>1. Given</dt><dd>${escape(sol.given)}</dd>
                        <dt>2. Formula / Method</dt><dd>${escape(sol.method)}</dd>
                        <dt>3. Substitution</dt><dd>${escape(sol.substitution)}</dd>
                        <dt>4. Calculation Steps</dt>
                        <dd>
                            <ol class="tutor-step-list">
                                ${(sol.steps || []).map(s => `<li>${escape(s)}</li>`).join("")}
                            </ol>
                        </dd>
                        <dt>5. Final Answer</dt><dd class="tutor-math-answer">${escape(sol.answer)}</dd>
                    </dl>
                </div>
            `;
        } else if (sol.kind === "curriculum") {
            body = `
                <div class="tutor-structured-card">
                    <div class="tutor-card-header">
                        <strong>${escape(sol.conceptTitle)}</strong>
                        <span class="sl-badge">${escape(sol.subject)} · ${escape(sol.level)}</span>
                    </div>
                    <p>${escape(sol.explanation)}</p>
                    ${sol.importantPoints?.length ? `
                        <div class="tutor-subblock">
                            <h4>Important Points</h4>
                            <ul>${sol.importantPoints.map(p => `<li>${escape(p)}</li>`).join("")}</ul>
                        </div>
                    ` : ""}
                    ${sol.example ? `
                        <div class="tutor-subblock tutor-example-box">
                            <h4>Example</h4>
                            <p>${escape(sol.example)}</p>
                        </div>
                    ` : ""}
                    ${sol.formula ? `
                        <div class="tutor-subblock tutor-formula-box">
                            <h4>Formula</h4>
                            <pre>${escape(sol.formula)}</pre>
                        </div>
                    ` : ""}
                </div>
            `;
        } else if (sol.kind === "recommendation") {
            body = `
                <div class="tutor-structured-card">
                    <strong>${escape(sol.conceptTitle)}</strong>
                    <p>${escape(sol.explanation)}</p>
                </div>
            `;
        } else {
            body = `
                <div class="tutor-structured-card tutor-card-warn">
                    <strong>${escape(sol.conceptTitle || "Offline Solution Unavailable")}</strong>
                    <p>${escape(sol.explanation)}</p>
                    ${sol.hint ? `<p>${escape(sol.hint)}</p>` : ""}
                </div>
            `;
        }

        return `
            <div class="ps-solution-card">
                ${body}
                <div class="ps-solution-actions no-print">
                    <button type="button" class="sl-btn-sm" id="ps-copy-sol">📋 Copy Solution</button>
                    ${supported ? `
                        <button type="button" class="sl-btn-sm sl-btn-primary" id="ps-save-question" ${state.activeSavedId ? "disabled" : ""}>
                            ${state.activeSavedId ? "✓ Saved" : "💾 Save Question"}
                        </button>
                    ` : ""}
                    <button type="button" class="sl-btn-sm" id="ps-download-sol">⬇ Save as TXT</button>
                    <button type="button" class="sl-btn-sm" id="ps-print-sol">🖨 Print</button>
                    ${topic ? `
                        <button type="button" class="sl-btn-sm" data-ps-nav="lesson" data-topic-id="${escape(topic.id)}">📖 Open Lesson</button>
                        <button type="button" class="sl-btn-sm" data-ps-nav="library" data-topic-id="${escape(topic.id)}">📚 Study Resource</button>
                        <button type="button" class="sl-btn-sm" data-ps-nav="tutor" data-topic-id="${escape(topic.id)}">🤖 Ask Smart Tutor</button>
                    ` : ""}
                    <button type="button" class="sl-btn-sm" id="ps-solve-another">🔄 Solve Another</button>
                </div>
            </div>
        `;
    }

    function render() {
        const profile = getActiveProfile();
        const subjects = getSubjects();
        const hQuery = state.historySearch.trim().toLowerCase();
        const filteredHistory = state.history.filter(item => {
            if (!hQuery) return true;
            return `${item.questionText} ${item.subject}`.toLowerCase().includes(hQuery);
        });

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">OFFLINE IMAGE QUESTION ASSISTANT</p>
                    <h2>📷 Photo Solver</h2>
                    <p>Upload or capture a photo of your question, rotate/zoom to read it clearly, and type or correct the text below for Smart Tutor's offline solver.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill">● Offline Image Question Assistant</span>
                </div>
            </div>

            <div class="sl-notice-banner ps-honest-banner">
                <span><strong>Honest Offline Mode:</strong> Automatic image-to-text recognition (OCR) is not available in this lightweight offline version. View your question image alongside the editor and enter or adjust the question text below.</span>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>You can test solving questions right away. Create or select a student profile to save question history locally.</span>
                    <button type="button" class="sl-btn-sm" id="ps-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="ps-workspace-grid">
                <section class="ps-image-pane" aria-label="Question image preview">
                    ${!state.previewUrl ? `
                        <div id="ps-dropzone" class="doc-dropzone ps-dropzone">
                            <div class="doc-drop-icon">📷</div>
                            <div>
                                <strong>Optional: Upload or capture a question photo</strong>
                                <p>JPEG, PNG or WebP · Max 5 MB · Stays offline on your device</p>
                            </div>
                            <div class="ps-upload-btns">
                                <label class="sl-btn sl-btn-primary doc-file-label" for="ps-file-input">Upload Image</label>
                                <label class="sl-btn doc-file-label" for="ps-capture-input">📸 Capture Photo</label>
                            </div>
                            <input id="ps-file-input" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only">
                            <input id="ps-capture-input" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" class="sr-only">
                        </div>
                    ` : `
                        <div class="ps-preview-card">
                            <div class="ps-preview-toolbar">
                                <button type="button" class="sl-btn-sm" id="ps-rot-left" title="Rotate left 90°">↺ Rotate Left</button>
                                <button type="button" class="sl-btn-sm" id="ps-rot-right" title="Rotate right 90°">↻ Rotate Right</button>
                                <button type="button" class="sl-btn-sm" id="ps-zoom-in">🔍+ Zoom In</button>
                                <button type="button" class="sl-btn-sm" id="ps-zoom-out">🔍− Zoom Out</button>
                                <button type="button" class="sl-btn-sm" id="ps-reset-view">Reset</button>
                                <label class="sl-btn-sm doc-file-label" for="ps-replace-input">Replace</label>
                                <input id="ps-replace-input" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only">
                                <button type="button" class="sl-btn-sm sl-btn-danger-outline" id="ps-remove-img">Remove</button>
                            </div>
                            <div class="ps-preview-stage">
                                <img
                                    id="ps-preview-img"
                                    src="${state.previewUrl}"
                                    alt="${escape(state.previewName || "Uploaded question preview")}"
                                    style="transform: rotate(${state.rotation}deg) scale(${state.zoom});"
                                >
                            </div>
                            <p class="ps-preview-caption">
                                Preview-only rotation (${state.rotation}°) &amp; zoom (${Math.round(state.zoom * 100)}%)
                                ${state.previewDimensions ? ` · ${state.previewDimensions.width}×${state.previewDimensions.height}px` : ""}
                                ${state.previewBlob ? ` · ${formatBytes(state.previewBlob.size)}` : ""}
                            </p>
                        </div>
                    `}
                </section>

                <section class="ps-solver-pane" aria-label="Question input and solution">
                    <form id="ps-question-form" class="ps-question-form">
                        <div class="fc-form-row">
                            <label for="ps-question-input">Enter the question shown in your image.</label>
                            <textarea
                                id="ps-question-input"
                                rows="3"
                                maxlength="300"
                                placeholder="Type or paste a math expression, word problem, or curriculum question..."
                            >${escape(state.questionText)}</textarea>
                        </div>

                        <div class="ps-sample-chips">
                            <span>Sample supported questions:</span>
                            <div class="tutor-chip-row">
                                ${SAMPLE_QUESTIONS.map(q => `
                                    <button type="button" class="sl-chip-btn sl-chip-compact" data-ps-sample="${escape(q)}">${escape(q)}</button>
                                `).join("")}
                            </div>
                        </div>

                        <div class="ps-form-controls">
                            <div class="ps-subject-wrap">
                                <label for="ps-subject-select" class="sr-only">Subject</label>
                                <select id="ps-subject-select" class="lib-select">
                                    ${subjects.map(s => `<option value="${escape(s)}" ${state.subject === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                                </select>
                            </div>
                            <button type="submit" id="ps-solve-btn" class="sl-btn sl-btn-primary">Solve Question →</button>
                            <button type="button" id="ps-clear-btn" class="sl-btn">Clear</button>
                        </div>
                    </form>

                    <div id="ps-solution-output" aria-live="polite">
                        ${renderSolutionHTML(state.solution)}
                    </div>
                </section>
            </div>

            <section class="ps-history-section" aria-label="Saved question history">
                <div class="fc-section-head">
                    <h3>Previous Saved Questions (${state.history.length})</h3>
                    ${state.history.length ? `
                        <label for="ps-history-search" class="sr-only">Search saved questions</label>
                        <input id="ps-history-search" type="search" class="lib-search-input ps-history-search" placeholder="Search saved questions..." value="${escape(state.historySearch)}">
                    ` : ""}
                </div>

                ${!filteredHistory.length ? `
                    <div class="sl-empty">
                        <p>${state.history.length ? "No saved questions match your search." : "No saved questions yet. Solve a supported question and click Save Question."}</p>
                    </div>
                ` : `
                    <div class="lib-grid">
                        ${filteredHistory.map(item => `
                            <article class="lib-card">
                                <div class="lib-card-top">
                                    <span class="sl-badge">📷 ${escape(item.subject || "General")}</span>
                                    <span class="sl-badge sl-badge-neutral">${item.blob ? "With Image" : "Text Only"}</span>
                                </div>
                                <h3>${escape(item.questionText)}</h3>
                                <p class="lib-card-desc">${escape(item.solution?.answer || item.solution?.explanation || "")}</p>
                                <p class="doc-card-dates">${formatDate(item.createdAt)}</p>
                                <div class="doc-card-actions">
                                    <button type="button" class="sl-btn sl-btn-primary" data-ps-open="${escape(item.id)}">Open</button>
                                    <button type="button" class="sl-btn-sm" data-ps-copy-hist="${escape(item.id)}">Copy</button>
                                    <button type="button" class="sl-btn-sm sl-btn-danger-outline" data-ps-delete="${escape(item.id)}">Delete</button>
                                </div>
                            </article>
                        `).join("")}
                    </div>
                `}
            </section>
        `;
    }

    // Event delegation
    page.addEventListener("change", async event => {
        if (["ps-file-input", "ps-capture-input", "ps-replace-input"].includes(event.target.id)) {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) await validateAndLoadImage(file);
        } else if (event.target.id === "ps-subject-select") {
            state.subject = event.target.value;
        }
    });

    page.addEventListener("input", event => {
        if (event.target.id === "ps-question-input") {
            state.questionText = event.target.value;
        } else if (event.target.id === "ps-history-search") {
            state.historySearch = event.target.value;
            render();
            const restored = page.querySelector("#ps-history-search");
            if (restored) {
                restored.focus();
                restored.setSelectionRange(restored.value.length, restored.value.length);
            }
        }
    });

    page.addEventListener("dragover", event => {
        const dz = event.target.closest("#ps-dropzone");
        if (dz) {
            event.preventDefault();
            dz.classList.add("is-dragover");
        }
    });

    page.addEventListener("dragleave", event => {
        const dz = event.target.closest("#ps-dropzone");
        if (dz) dz.classList.remove("is-dragover");
    });

    page.addEventListener("drop", async event => {
        const dz = event.target.closest("#ps-dropzone");
        if (!dz) return;
        event.preventDefault();
        dz.classList.remove("is-dragover");
        const file = event.dataTransfer?.files?.[0];
        if (file) await validateAndLoadImage(file);
    });

    page.addEventListener("submit", event => {
        if (event.target.id === "ps-question-form") {
            event.preventDefault();
            const val = page.querySelector("#ps-question-input")?.value ?? state.questionText;
            solveQuestionText(val);
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "ps-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }

        if (btn.id === "ps-rot-left") {
            state.rotation = (state.rotation - 90 + 360) % 360;
            render();
            return;
        }
        if (btn.id === "ps-rot-right") {
            state.rotation = (state.rotation + 90) % 360;
            render();
            return;
        }
        if (btn.id === "ps-zoom-in") {
            state.zoom = Math.min(3, Math.round((state.zoom + 0.25) * 100) / 100);
            render();
            return;
        }
        if (btn.id === "ps-zoom-out") {
            state.zoom = Math.max(0.5, Math.round((state.zoom - 0.25) * 100) / 100);
            render();
            return;
        }
        if (btn.id === "ps-reset-view") {
            state.rotation = 0;
            state.zoom = 1;
            render();
            return;
        }
        if (btn.id === "ps-remove-img") {
            removePreviewImage();
            return;
        }
        if (btn.dataset.psSample) {
            state.questionText = btn.dataset.psSample;
            solveQuestionText(state.questionText);
            return;
        }
        if (btn.id === "ps-clear-btn" || btn.id === "ps-solve-another") {
            state.questionText = "";
            state.solution = null;
            state.activeSavedId = null;
            render();
            return;
        }
        if (btn.id === "ps-save-question") {
            await saveSolvedQuestion();
            return;
        }
        if (btn.id === "ps-copy-sol" && state.solution) {
            const text = formatSolutionText(state.questionText, state.solution);
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(text)
                    .then(() => window.EduBotLayout?.showToast("Solution copied."))
                    .catch(() => window.EduBotLayout?.showToast("Clipboard unavailable."));
            }
            return;
        }
        if (btn.id === "ps-download-sol") {
            downloadSolutionTxt();
            return;
        }
        if (btn.id === "ps-print-sol") {
            window.print();
            return;
        }
        if (btn.dataset.psOpen) {
            openSavedQuestion(btn.dataset.psOpen);
            return;
        }
        if (btn.dataset.psCopyHist) {
            const item = state.history.find(h => h.id === btn.dataset.psCopyHist);
            if (item && navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(formatSolutionText(item.questionText, item.solution))
                    .then(() => window.EduBotLayout?.showToast("Saved solution copied."))
                    .catch(() => window.EduBotLayout?.showToast("Clipboard unavailable."));
            }
            return;
        }
        if (btn.dataset.psDelete) {
            const item = state.history.find(h => h.id === btn.dataset.psDelete);
            if (!item) return;
            if (!window.confirm(`Delete saved question "${item.questionText.slice(0, 60)}"?`)) return;
            await deleteSavedQuestion(item.id);
            return;
        }
        if (btn.dataset.psNav && btn.dataset.topicId) {
            const topic = integration.findTopic(btn.dataset.topicId);
            if (!topic) return;
            if (btn.dataset.psNav === "lesson") {
                if (integration.hasUnfinishedQuiz() && !window.confirm("Leave your unfinished quiz to open this lesson?")) return;
                openTopic(topic);
            } else if (btn.dataset.psNav === "library") {
                window.EduBotStudyLibrary?.openResource(topic.id);
            } else if (btn.dataset.psNav === "tutor") {
                window.EduBotTutor?.askQuestion(state.questionText);
            }
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.previousPage === "photo-solver" && detail?.page !== "photo-solver") {
            revokePreviewUrl();
        }
        if (detail?.page === "photo-solver") {
            // Re-hydrate previewUrl if user still has a previewBlob in session
            if (state.previewBlob && !state.previewUrl) {
                state.previewUrl = URL.createObjectURL(state.previewBlob);
            }
            loadProfileHistory(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        clearSearchEntries();
        removePreviewImage();
        state.loadedProfileId = null;
        state.history = [];
        state.solution = null;
        state.questionText = "";
        state.activeSavedId = null;
        if (integration.getCurrentPage() === "photo-solver") {
            loadProfileHistory(true);
        }
    });

    window.addEventListener("beforeunload", revokePreviewUrl);

    window.EduBotPhotoSolver = Object.freeze({
        open: () => {
            integration.navigate("photo-solver");
            return loadProfileHistory(false);
        },
        openSavedQuestion: savedId => {
            integration.navigate("photo-solver");
            return loadProfileHistory(false).then(() => openSavedQuestion(savedId));
        },
        validateAndLoadImage,
        removePreviewImage,
        solveQuestionText,
        saveSolvedQuestion,
        deleteSavedQuestion,
        getHistory: () => [...state.history],
        getPreviewState: () => ({
            hasImage: Boolean(state.previewBlob),
            previewUrl: state.previewUrl,
            rotation: state.rotation,
            zoom: state.zoom
        }),
        syncSearchEntries
    });

    if (getActiveProfile()?.id) {
        loadProfileHistory(false);
    }

    console.log("EduBot Photo Solver module loaded.");
})();
