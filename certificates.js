// ==========================================
// EDUBOT 2.0 - PRINTABLE CERTIFICATES
// ==========================================

(function () {
    "use strict";

    if (window.EduBotCertificates) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!db || !profiles || !integration) {
        console.error("Certificates dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("certificates-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "certificates-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    const state = {
        issued: [],
        eligibility: [],
        activeCertId: null,
        loadedProfileId: null,
        loadToken: 0
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    async function readProfileProgress(profileId) {
        const bridgeStatus = window.EduBotProgressBridge?.getStatus();
        const isLive =
            Boolean(bridgeStatus?.ready) &&
            !bridgeStatus?.switching &&
            bridgeStatus?.ownerId === profileId &&
            typeof appState !== "undefined" &&
            Array.isArray(quizHistory);

        if (isLive) {
            return {
                completedTopics: new Set(appState.completedTopics),
                quizHistory: [...quizHistory]
            };
        }
        const snap = await window.EduBotProfileProgress?.getSnapshot(profileId);
        return {
            completedTopics: new Set(snap?.progress?.completedTopics || []),
            quizHistory: snap?.progress?.quizHistory || []
        };
    }

    function computeEligibilityList(progressData) {
        const completed = progressData.completedTopics;
        const bestPctByTopic = new Map();

        (progressData.quizHistory || []).forEach(q => {
            if (!q || !q.topicId || !Number.isFinite(q.score) || !q.total) return;
            const pct = (q.score / q.total) * 100;
            const prev = bestPctByTopic.get(q.topicId);
            if (prev === undefined || pct > prev) bestPctByTopic.set(q.topicId, pct);
        });

        const items = [];
        const allTopics = integration.getTopics();

        // 1. Full EduBot Curriculum Certificate (all 36 topics, all quizzes attempted, >= 80% best avg)
        const allCompletedCount = allTopics.filter(t => completed.has(t.id)).length;
        const allQuizAttempted = allTopics.filter(t => bestPctByTopic.has(t.id)).length;
        const allAvg = allTopics.length > 0 && allQuizAttempted === allTopics.length
            ? Math.round(allTopics.reduce((s, t) => s + bestPctByTopic.get(t.id), 0) / allTopics.length)
            : 0;
        const allEligible =
            allTopics.length > 0 &&
            allCompletedCount === allTopics.length &&
            allQuizAttempted === allTopics.length &&
            allAvg >= 80;

        items.push({
            certKey: "curriculum:all",
            kind: "curriculum",
            title: "EduBot Complete Curriculum",
            subject: "All 9 Subjects",
            totalTopics: allTopics.length,
            completedTopics: allCompletedCount,
            quizzesAttempted: allQuizAttempted,
            quizAverage: allAvg,
            eligible: allEligible
        });

        // 2. Subject Completion Certificates
        Object.entries(courseData || {}).forEach(([subject, levels]) => {
            const topics = Object.values(levels).flat();
            const compCount = topics.filter(t => completed.has(t.id)).length;
            const quizCount = topics.filter(t => bestPctByTopic.has(t.id)).length;
            const avg = topics.length > 0 && quizCount === topics.length
                ? Math.round(topics.reduce((s, t) => s + bestPctByTopic.get(t.id), 0) / topics.length)
                : 0;
            const eligible =
                topics.length > 0 &&
                compCount === topics.length &&
                quizCount === topics.length &&
                avg >= 80;

            items.push({
                certKey: `subject:${subject}`,
                kind: "subject",
                title: `${subject} Mastery`,
                subject,
                totalTopics: topics.length,
                completedTopics: compCount,
                quizzesAttempted: quizCount,
                quizAverage: avg,
                eligible
            });
        });

        return items;
    }

    async function loadCertificates(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            state.issued = [];
            state.eligibility = computeEligibilityList({ completedTopics: new Set(), quizHistory: [] });
            state.activeCertId = null;
            state.loadedProfileId = null;
            if (!page.hidden) render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const [issuedList, prog] = await Promise.all([
                db.getProfileRecords("certificates", pid),
                readProfileProgress(pid)
            ]);
            if (token !== state.loadToken || getActiveProfile()?.id !== pid) return;
            state.issued = (issuedList || []).filter(c => c && c.profileId === pid);
            state.eligibility = computeEligibilityList(prog);
            state.loadedProfileId = pid;
        } catch (error) {
            window.EduBotErrors?.record("Certificates Load", error.message);
        }
        if (token === state.loadToken && !page.hidden) render();
    }

    function makeCertificateNumber(profileId, certKey) {
        const year = new Date().getFullYear();
        let hash = 2166136261;
        const src = `${profileId}:${certKey}:${Date.now()}`;
        for (let i = 0; i < src.length; i++) {
            hash ^= src.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return `EDUBOT-LOCAL-${year}-${(hash >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
    }

    async function issueCertificate(certKey) {
        const profile = getActiveProfile();
        const pid = profile?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile first.");
            window.EduBotProfileUI?.open();
            return null;
        }

        const prog = await readProfileProgress(pid);
        const list = computeEligibilityList(prog);
        const target = list.find(i => i.certKey === certKey);

        if (!target || !target.eligible) {
            window.EduBotLayout?.showToast("Eligibility requirements are not yet met for this certificate.");
            return null;
        }

        const existing = state.issued.find(c => c.certKey === certKey && c.profileId === pid);
        if (existing) {
            state.activeCertId = existing.id;
            render();
            return existing;
        }

        const certRecord = {
            id: `${pid}::cert::${certKey}`,
            profileId: pid,
            certKey,
            certificateNumber: makeCertificateNumber(pid, certKey),
            kind: target.kind,
            title: target.title,
            subject: target.subject,
            studentName: profile.name,
            totalTopics: target.totalTopics,
            completedTopics: target.completedTopics,
            quizzesAttempted: target.quizzesAttempted,
            quizAverage: target.quizAverage,
            issuedAt: new Date().toISOString(),
            isLocalRecord: true
        };

        await db.transaction(["certificates"], "readwrite", (stores, setResult) => {
            const store = stores.certificates;
            const req = store.get(certRecord.id);
            req.onsuccess = () => {
                if (!req.result) store.put(certRecord);
                setResult(req.result || certRecord);
            };
        });

        if (getActiveProfile()?.id !== pid) return null;
        if (!state.issued.some(c => c.id === certRecord.id)) {
            state.issued.unshift(certRecord);
        }
        state.activeCertId = certRecord.id;
        window.EduBotLayout?.showToast(`Certificate issued: ${certRecord.title}`);
        render();
        return certRecord;
    }

    function renderCertificateViewer(cert) {
        const dateStr = new Date(cert.issuedAt).toLocaleDateString("en-IN", {
            year: "numeric", month: "long", day: "numeric"
        });
        return `
            <div class="doc-reader-toolbar no-print">
                <button type="button" class="back-button" id="cert-back-list">← Back to Certificates</button>
                <div class="doc-reader-actions">
                    <button type="button" class="sl-btn sl-btn-primary" id="cert-print-btn">🖨 Print / Save PDF (Landscape A4)</button>
                </div>
            </div>

            <article class="cert-sheet" aria-label="Printable Certificate of Learning Completion">
                <div class="cert-sheet-border">
                    <div class="cert-brand-row">
                        <span class="cert-logo">🎓</span>
                        <strong>EDUBOT · PERSONAL LEARNING COMPANION</strong>
                    </div>
                    <p class="cert-eyebrow">CERTIFICATE OF SELF-STUDY COMPLETION</p>
                    <p class="cert-presented">This certifies that</p>
                    <h2 class="cert-student-name">${escape(cert.studentName)}</h2>
                    <p class="cert-summary">
                        has completed all <strong>${cert.completedTopics}</strong> structured learning topics and topic assessments in
                    </p>
                    <h3 class="cert-course-title">${escape(cert.title)}</h3>
                    <p class="cert-score-line">
                        Verified Best Quiz Score Average: <strong>${cert.quizAverage}%</strong> (${cert.quizzesAttempted}/${cert.totalTopics} topic quizzes)
                    </p>

                    <div class="cert-footer-row">
                        <div>
                            <small>Issue Date</small>
                            <strong>${escape(dateStr)}</strong>
                        </div>
                        <div>
                            <small>Local Certificate ID</small>
                            <code>${escape(cert.certificateNumber)}</code>
                        </div>
                    </div>

                    <p class="cert-disclaimer">
                        Self-Study Completion Record · Generated offline on this device. This certificate documents local EduBot progress and is not an accredited school, university, or professional credential.
                    </p>
                </div>
            </article>
        `;
    }

    function render() {
        if (state.activeCertId) {
            const cert = state.issued.find(c => c.id === state.activeCertId);
            if (cert) {
                page.innerHTML = renderCertificateViewer(cert);
                return;
            }
            state.activeCertId = null;
        }

        const profile = getActiveProfile();
        const issuedMap = new Map(state.issued.map(c => [c.certKey, c]));

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">SELF-STUDY COMPLETION RECORDS</p>
                    <h2>📜 Printable Certificates</h2>
                    <p>Earn printable completion certificates when you finish every lesson in a subject or the full curriculum with at least 80% best-quiz average.</p>
                </div>
                <div class="sl-header-actions">
                    <span class="sl-status-pill">${state.issued.length} Earned</span>
                </div>
            </div>

            <div class="sl-notice-banner">
                <span><strong>Honest Credential Notice:</strong> EduBot certificates are local self-study completion records generated from your device progress, not accredited institutional credentials.</span>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>Create or select a student profile to track eligibility and issue certificates.</span>
                    <button type="button" class="sl-btn-sm" id="cert-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="lib-grid">
                ${state.eligibility.map(item => {
                    const issued = issuedMap.get(item.certKey);
                    const pctLessons = item.totalTopics ? Math.round((item.completedTopics / item.totalTopics) * 100) : 0;
                    return `
                        <article class="lib-card ${issued ? "ach-badge-card is-unlocked" : ""}">
                            <div class="lib-card-top">
                                <span class="sl-badge">${item.kind === "curriculum" ? "🎓 Full Curriculum" : "📘 Subject"}</span>
                                <span class="sl-badge ${issued ? "sl-badge-math" : item.eligible ? "sl-badge-mastered" : "sl-badge-neutral"}">
                                    ${issued ? "✓ Issued" : item.eligible ? "Eligible!" : "🔒 Locked"}
                                </span>
                            </div>
                            <h3>${escape(item.title)}</h3>
                            <p class="lib-card-desc">
                                Lessons: <strong>${item.completedTopics}/${item.totalTopics}</strong> ·
                                Quizzes: <strong>${item.quizzesAttempted}/${item.totalTopics}</strong> ·
                                Best Avg: <strong>${item.quizAverage}%</strong> (need ≥ 80%)
                            </p>
                            <div class="fc-progress-track">
                                <div class="fc-progress-fill" style="width:${pctLessons}%"></div>
                            </div>
                            <div class="doc-card-actions">
                                ${issued ? `
                                    <button type="button" class="sl-btn sl-btn-primary" data-cert-view="${escape(issued.id)}">View Certificate</button>
                                    <button type="button" class="sl-btn" data-cert-print="${escape(issued.id)}">🖨 Print</button>
                                ` : `
                                    <button type="button" class="sl-btn ${item.eligible ? "sl-btn-primary" : ""}" data-cert-issue="${escape(item.certKey)}" ${!item.eligible ? "disabled" : ""}>
                                        ${item.eligible ? "Generate Certificate" : "Complete Requirements"}
                                    </button>
                                `}
                            </div>
                        </article>
                    `;
                }).join("")}
            </div>
        `;
    }

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "cert-open-profile") {
            window.EduBotProfileUI?.open();
        } else if (btn.dataset.certIssue) {
            await issueCertificate(btn.dataset.certIssue);
        } else if (btn.dataset.certView) {
            state.activeCertId = btn.dataset.certView;
            render();
        } else if (btn.dataset.certPrint) {
            state.activeCertId = btn.dataset.certPrint;
            render();
            window.print();
        } else if (btn.id === "cert-back-list") {
            state.activeCertId = null;
            render();
        } else if (btn.id === "cert-print-btn") {
            window.print();
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "certificates") {
            loadCertificates(true).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        state.loadedProfileId = null;
        state.issued = [];
        state.activeCertId = null;
        if (integration.getCurrentPage() === "certificates") {
            loadCertificates(true);
        }
    });

    window.EduBotCertificates = Object.freeze({
        open: () => {
            integration.navigate("certificates");
            return loadCertificates(true);
        },
        issueCertificate,
        evaluateEligibility: async profileId => {
            const pid = profileId || getActiveProfile()?.id;
            if (!pid) return computeEligibilityList({ completedTopics: new Set(), quizHistory: [] });
            return computeEligibilityList(await readProfileProgress(pid));
        },
        getIssued: () => [...state.issued]
    });

    console.log("EduBot Certificates module loaded.");
})();
