(function () {
    "use strict";

    if (window.EduBotBackup) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const progress = window.EduBotProfileProgress;
    const bridge = window.EduBotProgressBridge;

    if (!db || !profiles || !progress || !bridge) {
        throw new Error("Backup dependencies missing.");
    }

    const FORMAT = "EDUBOT_BACKUP";
    const VERSION = 1;
    const MAX_BYTES = 10 * 1024 * 1024;
    const HISTORY_KEY = "backupHistoryV1";

    let busy = false;

    const DANGEROUS_KEYS = new Set([
        "__proto__",
        "constructor",
        "prototype"
    ]);

    function safeJsonReviver(key, value) {
        if (DANGEROUS_KEYS.has(key)) {
            throw new Error(`Unsafe JSON property "${key}" is not allowed.`);
        }
        return value;
    }

    function assertSafeObjectGraph(value) {
        if (!value || typeof value !== "object") return;
        const stack = [value];
        const seen = new Set();
        while (stack.length > 0) {
            const curr = stack.pop();
            if (!curr || typeof curr !== "object" || seen.has(curr)) continue;
            seen.add(curr);
            if (Array.isArray(curr)) {
                for (let i = 0; i < curr.length; i++) {
                    if (curr[i] && typeof curr[i] === "object") stack.push(curr[i]);
                }
            } else {
                const keys = Object.keys(curr);
                for (let i = 0; i < keys.length; i++) {
                    assert(
                        !DANGEROUS_KEYS.has(keys[i]),
                        `Unsafe backup property "${keys[i]}" rejected.`
                    );
                    const child = curr[keys[i]];
                    if (child && typeof child === "object") stack.push(child);
                }
            }
        }
    }

    function sanitizeDocFileName(name, fallback = "document.pdf") {
        const cleaned = String(name ?? "")
            .replace(/^.*[\\/]/, "")
            .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_")
            .replace(/^\.+/, "")
            .trim()
            .slice(0, 140);
        return cleaned || fallback;
    }

    /**
     * Deep-clone plain JSON data safely via dangerous-key reviver.
     * @param {*} value Value to clone.
     * @returns {*} Deep copy.
     */
    function clone(value) {
        return JSON.parse(JSON.stringify(value), safeJsonReviver);
    }

    function assert(condition, message) {
        if (!condition) {
            throw new Error(message);
        }
    }

    function isObject(value) {
        return value !== null &&
            typeof value === "object" &&
            !Array.isArray(value);
    }

    function validDate(value) {
        return typeof value === "string" &&
            Number.isFinite(Date.parse(value));
    }

    function snapshotKey(id) {
        return `learningSnapshot:${id}`;
    }

    function tutorKey(id) {
        return `tutorConversations:${id}`;
    }

    function recentKey(id) {
        return `libraryRecent:${id}`;
    }

    function focusStateKey(id) {
        return `focusTimerState:${id}`;
    }

    function byteSize(value) {
        return new Blob([
            JSON.stringify(value)
        ]).size;
    }

    const ALLOWED_DOC_MIMES = new Set([
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp"
    ]);

    async function blobToEncoded(blob) {
        if (!(blob instanceof Blob)) return null;
        const buf = await blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const chunk = 8192;
        let binary = "";
        for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(
                null,
                bytes.subarray(i, i + chunk)
            );
        }
        return {
            mimeType: blob.type || "application/octet-stream",
            byteLength: bytes.length,
            base64: btoa(binary)
        };
    }

    function encodedToBlob(encoded, expectedType) {
        if (!encoded) return null;
        assert(
            isObject(encoded) &&
            typeof encoded.base64 === "string" &&
            ALLOWED_DOC_MIMES.has(encoded.mimeType),
            "Invalid binary file metadata in backup."
        );
        if (expectedType === "pdf") {
            assert(
                encoded.mimeType === "application/pdf",
                "Invalid PDF MIME type in backup."
            );
        } else if (expectedType === "solved-question") {
            assert(
                encoded.mimeType.startsWith("image/"),
                "Invalid question image MIME type in backup."
            );
        }
        let binary;
        try {
            binary = atob(encoded.base64);
        } catch {
            throw new Error("Corrupted base64 file data in backup.");
        }
        const limit = expectedType === "pdf" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
        assert(
            binary.length > 0 && binary.length <= limit,
            "Restored file exceeds allowed size limit."
        );
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        if (expectedType === "pdf") {
            const head = String.fromCharCode(...bytes.subarray(0, Math.min(1024, bytes.length)));
            assert(head.includes("%PDF-"), "Invalid PDF signature in restored backup.");
        }
        return new Blob([bytes], { type: encoded.mimeType });
    }

    function getTopicIds() {
        return new Set(
            Object.values(courseData)
                .flatMap(levels => Object.values(levels))
                .flat()
                .map(topic => topic.id)
        );
    }

    async function exclusive(operation) {

        if (busy) {
            throw new Error(
                "Another data operation is running."
            );
        }

        if (bridge.getStatus().switching) {
            throw new Error(
                "Wait for profile switching to finish."
            );
        }

        busy = true;

        try {
            return await operation();
        } finally {
            busy = false;
        }

    }

    // =====================================
    // BACKUP HISTORY
    // =====================================

    async function getHistory() {

        const record = await db.get(
            "metadata",
            HISTORY_KEY
        );

        return Array.isArray(record?.value)
            ? record.value
            : [];

    }

    async function recordHistory(type, details) {

        try {

            await db.transaction(
                ["metadata"],
                "readwrite",
                (stores, setResult) => {

                    const request =
                        stores.metadata.get(HISTORY_KEY);

                    request.onsuccess = () => {

                        const previous =
                            Array.isArray(
                                request.result?.value
                            )
                                ? request.result.value
                                : [];

                        const history = [

                            {
                                type,
                                ...details,
                                date: new Date().toISOString()
                            },

                            ...previous

                        ].slice(0, 30);

                        stores.metadata.put({
                            key: HISTORY_KEY,
                            value: history,
                            updatedAt: new Date().toISOString()
                        });

                        setResult(history);

                    };

                }
            );

        } catch (error) {

            // History failure must not invalidate
            // an already successful backup/import.

            console.warn(
                "Backup history unavailable.",
                error
            );

        }

    }

    // =====================================
    // GENERATE BACKUP
    // =====================================

    async function buildBackup(profileId = null, options = {}) {

        const includeFiles = options?.includeFiles !== false;

        await profiles.initialize();

        await bridge.flush();

        const allStudents = await profiles.list();

        const selected = profileId
            ? allStudents.filter(
                student => student.id === profileId
            )
            : allStudents;

        assert(
            selected.length > 0,
            "No student profiles available to export."
        );

        const records = [];

        for (const student of selected) {

            const [
                snapshot,
                tutorRec,
                recentRec,
                bookmarksList,
                flashcardsList,
                documentsList,
                notesList,
                xpList,
                achList,
                compResList,
                allComps,
                tasksList,
                studySessionsList,
                certificatesList,
                focusTimerRec
            ] = await Promise.all([
                progress.getSnapshot(student.id),
                db.get("metadata", tutorKey(student.id)),
                db.get("metadata", recentKey(student.id)),
                db.getProfileRecords("bookmarks", student.id),
                db.getProfileRecords("flashcards", student.id),
                db.getProfileRecords("documents", student.id),
                db.getProfileRecords("notes", student.id),
                db.getProfileRecords("xpHistory", student.id),
                db.getProfileRecords("achievements", student.id),
                db.getProfileRecords("competitionResults", student.id),
                db.getAll("competitions"),
                db.getProfileRecords("tasks", student.id),
                db.getProfileRecords("studySessions", student.id),
                db.getProfileRecords("certificates", student.id),
                db.get("metadata", focusStateKey(student.id))
            ]);

            const serializedDocs = [];

            for (const doc of (documentsList || [])) {
                if (!doc || !doc.id) continue;
                const copy = {
                    id: doc.id,
                    profileId: student.id,
                    type: doc.type,
                    title: doc.title || "",
                    subject: doc.subject || "General",
                    description: doc.description || "",
                    originalFileName: doc.originalFileName || "",
                    mimeType: doc.mimeType || null,
                    size: Number.isFinite(doc.size) ? doc.size : 0,
                    questionText: doc.questionText || "",
                    solution: doc.solution ? clone(doc.solution) : null,
                    createdAt: doc.createdAt,
                    updatedAt: doc.updatedAt,
                    lastOpenedAt: doc.lastOpenedAt || null
                };
                if (includeFiles && doc.blob instanceof Blob) {
                    copy.blobData = await blobToEncoded(doc.blob);
                } else if (!includeFiles && doc.blob instanceof Blob) {
                    copy.binaryOmitted = true;
                }
                serializedDocs.push(copy);
            }

            records.push({

                profile: clone(student),

                learning: clone(snapshot),

                smartLearning: {
                    version: 1,
                    profileId: student.id,
                    tutorConversations: clone(
                        Array.isArray(tutorRec?.value)
                            ? tutorRec.value
                            : []
                    ),
                    libraryRecent: clone(
                        Array.isArray(recentRec?.value)
                            ? recentRec.value
                            : []
                    ),
                    bookmarks: clone(bookmarksList || []),
                    flashcards: clone(flashcardsList || [])
                },

                documentTools: {
                    version: 1,
                    profileId: student.id,
                    filesIncluded: includeFiles,
                    documents: serializedDocs,
                    notes: clone((notesList || []).filter(n => n && n.type !== "personal-note" && Boolean(n.documentId)))
                },

                competeGrow: {
                    version: 1,
                    profileId: student.id,
                    xpHistory: clone(xpList || []),
                    achievements: clone(achList || []),
                    competitionResults: clone(compResList || []),
                    competitions: clone(
                        (allComps || []).filter(c =>
                            (compResList || []).some(r => r.competitionId === c.id)
                        )
                    )
                },

                productivity: {
                    version: 1,
                    profileId: student.id,
                    tasks: clone(tasksList || []),
                    studySessions: clone(studySessionsList || []),
                    personalNotes: clone((notesList || []).filter(n => n && n.type === "personal-note")),
                    certificates: clone(certificatesList || []),
                    focusTimerState: focusTimerRec?.value ? clone(focusTimerRec.value) : null
                }

            });

        }

        const backup = {

            format: FORMAT,

            version: VERSION,

            application: "EduBot 2.0",

            scope: profileId ? "student" : "all-students",

            filesIncluded: includeFiles,

            createdAt: new Date().toISOString(),

            activeProfileId: profiles.getActiveId(),

            records

        };

        assert(
            byteSize(backup) <= MAX_BYTES,
            includeFiles
                ? "Complete backup with uploaded PDFs/images exceeds the 10 MB limit. Use Metadata-Only Backup or download individual PDFs from PDF Studio."
                : "Backup exceeds the current 10 MB limit."
        );

        return backup;

    }

    function downloadJSON(data, filename) {

        const content = JSON.stringify(
            data,
            null,
            2
        );

        const blob = new Blob(
            [content],
            { type: "application/json" }
        );

        assert(
            blob.size <= MAX_BYTES,
            "Export file exceeds 10 MB."
        );

        const url = URL.createObjectURL(blob);

        const anchor = document.createElement("a");

        anchor.href = url;
        anchor.download = filename;

        document.body.appendChild(anchor);

        anchor.click();
        anchor.remove();

        setTimeout(
            () => URL.revokeObjectURL(url),
            30000
        );

        return blob.size;

    }

    function exportBackup(profileId = null, options = { includeFiles: true }) {

        const includeFiles = options?.includeFiles !== false;

        return exclusive(async () => {

            const backup = await buildBackup(profileId, { includeFiles });

            const date = new Date()
                .toISOString()
                .replace(/[:.]/g, "-");

            const prefix = includeFiles ? "edubot" : "edubot-metadata";
            const filename = profileId
                ? `${prefix}-student-${date}.json`
                : `${prefix}-all-students-${date}.json`;

            const bytes = downloadJSON(
                backup,
                filename
            );

            await recordHistory(includeFiles ? "export" : "export-metadata", {
                filename,
                profiles: backup.records.length,
                bytes
            });

            return {
                filename,
                bytes,
                profiles: backup.records.length,
                filesIncluded: includeFiles
            };

        });

    }

    function exportMetadataBackup(profileId = null) {
        return exportBackup(profileId, { includeFiles: false });
    }

    // =====================================
    // BACKUP VALIDATION
    // =====================================

    /**
     * Validate a parsed EduBot backup object against schema, size, ownership, and key-safety rules.
     * @param {object} backup Candidate backup object.
     * @returns {object} Normalized validated backup payload.
     */
    function validateBackup(backup) {

        assert(
            isObject(backup),
            "Invalid backup structure."
        );

        assertSafeObjectGraph(backup);

        assert(
            backup.format === FORMAT,
            "This is not an EduBot backup."
        );

        assert(
            backup.version === VERSION,
            "Unsupported backup version."
        );

        assert(
            validDate(backup.createdAt),
            "Invalid backup creation date."
        );

        assert(
            ["student", "all-students"].includes(
                backup.scope
            ),
            "Invalid backup scope."
        );

        assert(
            Array.isArray(backup.records) &&
            backup.records.length > 0 &&
            backup.records.length <=
                profiles.getMaxProfiles(),
            "Invalid number of student records."
        );

        assert(
            backup.scope !== "student" ||
            backup.records.length === 1,
            "Invalid individual student backup."
        );

        assert(
            byteSize(backup) <= MAX_BYTES,
            "Backup exceeds 10 MB."
        );

        const topicIds = getTopicIds();
        const seenIds = new Set();

        const records = backup.records.map(record => {

            assert(
                isObject(record) &&
                isObject(record.profile) &&
                isObject(record.learning),
                "Invalid student record."
            );

            const student = record.profile;
            const learning = record.learning;

            assert(
                typeof student.id === "string" &&
                student.id.length > 0 &&
                student.id.length <= 150 &&
                !seenIds.has(student.id),
                "Invalid or duplicate student ID."
            );

            seenIds.add(student.id);

            assert(
                learning.version === 1 &&
                learning.profileId === student.id,
                "Learning data ownership mismatch."
            );

            assert(
                isObject(learning.progress) &&
                isObject(learning.dashboard),
                "Missing learning data."
            );

            const p = learning.progress;
            const d = learning.dashboard;

            assert(
                p.version === 1 &&
                d.version === 1,
                "Unsupported learning data version."
            );

            assert(
                Array.isArray(p.completedTopics) &&
                p.completedTopics.every(
                    id => topicIds.has(id)
                ),
                "Invalid completed lesson records."
            );

            assert(
                Array.isArray(p.quizHistory),
                "Invalid quiz history."
            );

            const history = p.quizHistory.map(item => {

                assert(
                    isObject(item) &&
                    topicIds.has(item.topicId) &&
                    Number.isInteger(item.score) &&
                    item.total === 5 &&
                    item.score >= 0 &&
                    item.score <= item.total &&
                    validDate(item.date),
                    "Invalid quiz attempt."
                );

                const topic =
                    EduBotIntegration.findTopic(
                        item.topicId
                    );

                return {
                    topicId: topic.id,
                    topicTitle: topic.title,
                    subject: topic.subject,
                    level: topic.level,
                    score: item.score,
                    total: item.total,
                    date: item.date
                };

            });

            assert(
                Array.isArray(d.activities) &&
                Array.isArray(d.activeDates) &&
                isObject(d.dailyRecords),
                "Invalid dashboard activity data."
            );

            const datePattern =
                /^\d{4}-\d{2}-\d{2}$/;

            const activities = d.activities.map(item => {

                assert(
                    isObject(item) &&
                    ["lesson", "quiz"].includes(item.type) &&
                    topicIds.has(item.topicId) &&
                    validDate(item.date),
                    "Invalid dashboard activity."
                );

                const topic =
                    EduBotIntegration.findTopic(
                        item.topicId
                    );

                return {
                    type: item.type,
                    topicId: topic.id,
                    title: topic.title,
                    subject: topic.subject,
                    details: String(
                        item.details || ""
                    ).slice(0, 200),
                    date: item.date
                };

            }).slice(0, 50);

            const activeDates = [
                ...new Set(d.activeDates)
            ].sort().slice(-365);

            assert(
                activeDates.every(date =>
                    typeof date === "string" &&
                    datePattern.test(date)
                ),
                "Invalid activity dates."
            );

            const dailyRecords = {};

            for (const [date, items] of
                Object.entries(d.dailyRecords)) {

                assert(
                    datePattern.test(date) &&
                    Array.isArray(items),
                    "Invalid daily activity records."
                );

                dailyRecords[date] = [
                    ...new Set(items.filter(item => {

                        if (typeof item !== "string") {
                            return false;
                        }

                        const separator = item.indexOf(":");

                        return separator > 0 &&
                            ["lesson", "quiz"].includes(
                                item.slice(0, separator)
                            ) &&
                            topicIds.has(
                                item.slice(separator + 1)
                            );

                    }))
                ];

            }

            let lastLesson = null;

            if (d.lastLesson !== null &&
                d.lastLesson !== undefined) {

                const lesson = d.lastLesson;

                assert(
                    isObject(lesson) &&
                    topicIds.has(lesson.topicId),
                    "Invalid resume lesson."
                );

                const topic =
                    EduBotIntegration.findTopic(
                        lesson.topicId
                    );

                assert(
                    Number.isInteger(lesson.step) &&
                    lesson.step >= 0 &&
                    lesson.step < topic.steps.length,
                    "Invalid lesson step."
                );

                lastLesson = {
                    topicId: topic.id,
                    step: lesson.step,
                    completed: Boolean(lesson.completed),
                    updatedAt: validDate(lesson.updatedAt)
                        ? lesson.updatedAt
                        : new Date().toISOString()
                };

            }

            const validatedProfile =
                profiles.validate(student);

            let smartLearning = null;

            if (
                record.smartLearning !== undefined &&
                record.smartLearning !== null
            ) {

                const sl = record.smartLearning;

                assert(
                    isObject(sl) &&
                    sl.version === 1 &&
                    sl.profileId === student.id,
                    "Smart Learning backup ownership mismatch."
                );

                const convs = Array.isArray(sl.tutorConversations)
                    ? sl.tutorConversations
                        .filter(c =>
                            isObject(c) &&
                            typeof c.id === "string" &&
                            Array.isArray(c.messages)
                        )
                        .slice(0, 20)
                    : [];

                const recent = Array.isArray(sl.libraryRecent)
                    ? sl.libraryRecent
                        .filter(id => topicIds.has(id))
                        .slice(0, 12)
                    : [];

                const bmarks = Array.isArray(sl.bookmarks)
                    ? sl.bookmarks.filter(b =>
                        isObject(b) &&
                        typeof b.targetId === "string" &&
                        topicIds.has(b.topicId)
                    )
                    : [];

                const fcards = Array.isArray(sl.flashcards)
                    ? sl.flashcards.filter(f =>
                        isObject(f) &&
                        typeof f.id === "string" &&
                        ["review", "custom-deck", "custom-card"].includes(f.kind)
                    )
                    : [];

                smartLearning = {
                    version: 1,
                    profileId: student.id,
                    tutorConversations: clone(convs),
                    libraryRecent: clone(recent),
                    bookmarks: clone(bmarks),
                    flashcards: clone(fcards)
                };

            }

            let documentTools = null;

            if (
                record.documentTools !== undefined &&
                record.documentTools !== null
            ) {

                const dt = record.documentTools;

                assert(
                    isObject(dt) &&
                    dt.version === 1 &&
                    dt.profileId === student.id,
                    "Document Tools backup ownership mismatch."
                );

                const docs = Array.isArray(dt.documents)
                    ? dt.documents.map(d => {
                        assert(
                            isObject(d) &&
                            typeof d.id === "string" &&
                            ["pdf", "solved-question"].includes(d.type),
                            "Invalid document record in backup."
                        );
                        if (d.blobData !== undefined && d.blobData !== null) {
                            // Verify encoded binary payload & signature synchronously
                            encodedToBlob(d.blobData, d.type);
                        }
                        return clone(d);
                    })
                    : [];

                const notes = Array.isArray(dt.notes)
                    ? dt.notes.filter(n =>
                        isObject(n) &&
                        typeof n.id === "string" &&
                        typeof n.text === "string"
                    )
                    : [];

                documentTools = {
                    version: 1,
                    profileId: student.id,
                    filesIncluded: dt.filesIncluded !== false,
                    documents: docs,
                    notes: clone(notes)
                };

            }

            let competeGrow = null;

            if (
                record.competeGrow !== undefined &&
                record.competeGrow !== null
            ) {

                const cg = record.competeGrow;

                assert(
                    isObject(cg) &&
                    cg.version === 1 &&
                    cg.profileId === student.id,
                    "Compete & Grow backup ownership mismatch."
                );

                const xpHistory = Array.isArray(cg.xpHistory)
                    ? cg.xpHistory.filter(x =>
                        isObject(x) &&
                        typeof x.eventId === "string" &&
                        Number.isInteger(x.amount) &&
                        x.amount > 0
                    )
                    : [];

                const achievements = Array.isArray(cg.achievements)
                    ? cg.achievements.filter(a =>
                        isObject(a) &&
                        typeof a.achievementId === "string"
                    )
                    : [];

                const competitionResults = Array.isArray(cg.competitionResults)
                    ? cg.competitionResults.filter(c =>
                        isObject(c) &&
                        typeof c.mode === "string" &&
                        typeof c.status === "string"
                    )
                    : [];

                const competitions = Array.isArray(cg.competitions)
                    ? cg.competitions.filter(c => isObject(c) && typeof c.id === "string")
                    : [];

                competeGrow = {
                    version: 1,
                    profileId: student.id,
                    xpHistory: clone(xpHistory),
                    achievements: clone(achievements),
                    competitionResults: clone(competitionResults),
                    competitions: clone(competitions)
                };

            }

            let productivity = null;

            if (
                record.productivity !== undefined &&
                record.productivity !== null
            ) {

                const pr = record.productivity;

                assert(
                    isObject(pr) &&
                    pr.version === 1 &&
                    pr.profileId === student.id,
                    "Productivity backup ownership mismatch."
                );

                const tasks = Array.isArray(pr.tasks)
                    ? pr.tasks.filter(t =>
                        isObject(t) &&
                        typeof t.id === "string" &&
                        typeof t.title === "string"
                    )
                    : [];

                const studySessions = Array.isArray(pr.studySessions)
                    ? pr.studySessions.filter(s =>
                        isObject(s) &&
                        typeof s.id === "string" &&
                        (Number.isFinite(s.actualDurationMs) || Number.isFinite(s.durationMs))
                    )
                    : [];

                const personalNotes = Array.isArray(pr.personalNotes)
                    ? pr.personalNotes.filter(n =>
                        isObject(n) &&
                        typeof n.id === "string" &&
                        typeof n.content === "string"
                    )
                    : [];

                const certificates = Array.isArray(pr.certificates)
                    ? pr.certificates.filter(c =>
                        isObject(c) &&
                        typeof c.id === "string" &&
                        typeof c.certKey === "string"
                    )
                    : [];

                const focusTimerState = isObject(pr.focusTimerState)
                    ? clone(pr.focusTimerState)
                    : null;

                productivity = {
                    version: 1,
                    profileId: student.id,
                    tasks: clone(tasks),
                    studySessions: clone(studySessions),
                    personalNotes: clone(personalNotes),
                    certificates: clone(certificates),
                    focusTimerState
                };

            }

            return {

                profile: {
                    ...validatedProfile,
                    id: student.id,
                    createdAt: validDate(student.createdAt)
                        ? student.createdAt
                        : backup.createdAt
                },

                learning: {

                    version: 1,

                    profileId: student.id,

                    progress: {
                        version: 1,
                        completedTopics: [
                            ...new Set(p.completedTopics)
                        ],
                        quizHistory: history,
                        lastUpdated:
                            new Date().toISOString()
                    },

                    dashboard: {
                        version: 1,
                        studentName: validatedProfile.name,
                        dailyGoal: validatedProfile.dailyGoal,
                        lastLesson,
                        activities,
                        activeDates,
                        dailyRecords
                    }

                },

                ...(smartLearning ? { smartLearning } : {}),

                ...(documentTools ? { documentTools } : {}),

                ...(competeGrow ? { competeGrow } : {}),

                ...(productivity ? { productivity } : {})

            };

        });

        return {
            format: FORMAT,
            version: VERSION,
            scope: backup.scope,
            createdAt: backup.createdAt,
            records
        };

    }

    async function readFile(file) {

        assert(
            file && typeof file.text === "function",
            "Please select a backup file."
        );

        assert(
            file.size > 0 &&
            file.size <= MAX_BYTES,
            "Backup must be between 1 byte and 10 MB."
        );

        let parsed;

        try {
            parsed = JSON.parse(await file.text(), safeJsonReviver);
        } catch (error) {
            throw new Error(
                error?.message?.includes("Unsafe JSON")
                    ? error.message
                    : "Invalid JSON file."
            );
        }

        return validateBackup(parsed);

    }

    async function inspectBackup(input) {

        const backup = validateBackup(input);

        const existing = await profiles.list();

        const ids = new Set(
            existing.map(student => student.id)
        );

        return {

            createdAt: backup.createdAt,

            profiles: backup.records.length,

            duplicateIds: backup.records.filter(
                record => ids.has(record.profile.id)
            ).length,

            availableSlots:
                profiles.getMaxProfiles() - existing.length,

            students: backup.records.map(record => ({

                name: record.profile.name,

                avatar: record.profile.avatar,

                completedTopics:
                    record.learning.progress
                        .completedTopics.length,

                quizAttempts:
                    record.learning.progress
                        .quizHistory.length,

                duplicate: ids.has(record.profile.id)

            }))

        };

    }

    // =====================================
    // SAFE ADDITIVE IMPORT
    // =====================================

    function importBackup(input) {

        return exclusive(async () => {

            const backup = validateBackup(input);

            await bridge.flush();

            const timestamp = new Date().toISOString();

            // Decode binary Blobs safely before entering the IndexedDB transaction.
            const decodedBlobsByRecordDoc = backup.records.map(record => {
                const map = new Map();
                if (record.documentTools?.documents) {
                    record.documentTools.documents.forEach(d => {
                        if (d.blobData) {
                            map.set(d.id, encodedToBlob(d.blobData, d.type));
                        }
                    });
                }
                return map;
            });

            const imported = await db.transaction(

                [
                    "profiles", "metadata", "bookmarks", "flashcards",
                    "documents", "notes", "xpHistory", "achievements",
                    "competitionResults", "competitions",
                    "tasks", "studySessions", "certificates"
                ],

                "readwrite",

                (stores, setResult, tx) => {

                    const request =
                        stores.profiles.getAll();

                    request.onsuccess = () => {

                        const existing = request.result
                            .filter(item => !item.diagnostic);

                        if (
                            existing.length +
                            backup.records.length >
                            profiles.getMaxProfiles()
                        ) {

                            tx.abort();
                            return;

                        }

                        const existingIds = new Set(
                            existing.map(item => item.id)
                        );

                        const names = new Set(
                            existing.map(item =>
                                item.name.toLowerCase()
                            )
                        );

                        const result = [];

                        for (let rIdx = 0; rIdx < backup.records.length; rIdx++) {
                            const record = backup.records[rIdx];
                            const decodedDocBlobs = decodedBlobsByRecordDoc[rIdx];

                            const original = record.profile;

                            const duplicate =
                                existingIds.has(original.id);

                            // Always assign a fresh local ID.
                            // Never overwrite existing profiles.

                            const id = db.createId("student");

                            let name = original.name;
                            let counter = 1;

                            while (
                                names.has(name.toLowerCase())
                            ) {

                                const suffix = counter === 1
                                    ? " (Imported)"
                                    : ` (Imported ${counter})`;

                                name = original.name.slice(
                                    0,
                                    40 - suffix.length
                                ) + suffix;

                                counter++;

                            }

                            names.add(name.toLowerCase());

                            const student = {

                                ...original,

                                id,
                                name,

                                createdAt: timestamp,
                                updatedAt: timestamp,

                                importedFrom: original.id,
                                importedAt: timestamp

                            };

                            const learning = {

                                ...clone(record.learning),

                                profileId: id,

                                updatedAt: timestamp

                            };

                            learning.dashboard.studentName =
                                name;

                            stores.profiles.add(student);

                            stores.metadata.add({

                                key: snapshotKey(id),

                                value: learning,

                                updatedAt: timestamp

                            });

                            if (record.smartLearning) {

                                const sl = clone(record.smartLearning);

                                const remappedConvs = (sl.tutorConversations || []).map(conv => ({
                                    ...conv,
                                    id: db.createId("conv"),
                                    profileId: id
                                }));

                                stores.metadata.put({
                                    key: tutorKey(id),
                                    value: remappedConvs,
                                    updatedAt: timestamp
                                });

                                stores.metadata.put({
                                    key: recentKey(id),
                                    value: sl.libraryRecent || [],
                                    updatedAt: timestamp
                                });

                                (sl.bookmarks || []).forEach(b => {
                                    stores.bookmarks.put({
                                        ...b,
                                        id: `${id}::${b.targetId}`,
                                        profileId: id
                                    });
                                });

                                const deckIdMap = new Map();
                                const cardIdMap = new Map();

                                (sl.flashcards || [])
                                    .filter(f => f.kind === "custom-deck")
                                    .forEach(deck => {
                                        const newDeckId = db.createId("cdeck");
                                        deckIdMap.set(deck.deckId, newDeckId);
                                        stores.flashcards.put({
                                            ...deck,
                                            id: `${id}::deck::${newDeckId}`,
                                            deckId: newDeckId,
                                            profileId: id,
                                            updatedAt: timestamp
                                        });
                                    });

                                (sl.flashcards || [])
                                    .filter(f => f.kind === "custom-card")
                                    .forEach(card => {
                                        const newDeckId = deckIdMap.get(card.deckId) || card.deckId;
                                        const newCardId = `${id}::card::${db.createId("ccard")}`;
                                        cardIdMap.set(card.id, newCardId);
                                        stores.flashcards.put({
                                            ...card,
                                            id: newCardId,
                                            deckId: newDeckId,
                                            profileId: id,
                                            updatedAt: timestamp
                                        });
                                    });

                                (sl.flashcards || [])
                                    .filter(f => f.kind === "review")
                                    .forEach(rev => {
                                        const newCardId = cardIdMap.get(rev.cardId) || rev.cardId;
                                        const newDeckId = deckIdMap.get(rev.deckId) || rev.deckId;
                                        stores.flashcards.put({
                                            ...rev,
                                            id: `${id}::review::${newCardId}`,
                                            cardId: newCardId,
                                            deckId: newDeckId,
                                            profileId: id,
                                            updatedAt: timestamp
                                        });
                                    });

                            }

                            if (record.documentTools) {

                                const dt = record.documentTools;
                                const docIdMap = new Map();

                                (dt.documents || []).forEach(doc => {
                                    const newDocId = db.createId(doc.type === "pdf" ? "pdf" : "qsolve");
                                    docIdMap.set(doc.id, newDocId);

                                    const restoredBlob = decodedDocBlobs.get(doc.id) || null;
                                    const recordToPut = {
                                        id: newDocId,
                                        profileId: id,
                                        type: doc.type,
                                        title: doc.title || "",
                                        subject: doc.subject || "General",
                                        description: doc.description || "",
                                        originalFileName: sanitizeDocFileName(
                                            doc.originalFileName,
                                            doc.type === "pdf" ? "document.pdf" : "question.png"
                                        ),
                                        mimeType: doc.mimeType || (restoredBlob ? restoredBlob.type : null),
                                        size: restoredBlob ? restoredBlob.size : (doc.size || 0),
                                        questionText: doc.questionText || "",
                                        solution: doc.solution ? clone(doc.solution) : null,
                                        createdAt: doc.createdAt || timestamp,
                                        updatedAt: timestamp,
                                        lastOpenedAt: doc.lastOpenedAt || null
                                    };
                                    if (restoredBlob) {
                                        recordToPut.blob = restoredBlob;
                                    }
                                    stores.documents.put(recordToPut);
                                });

                                (dt.notes || []).forEach(note => {
                                    const oldDocId = note.documentId || note.topicId;
                                    const newDocId = docIdMap.get(oldDocId) || oldDocId;
                                    stores.notes.put({
                                        ...clone(note),
                                        id: db.createId("note"),
                                        profileId: id,
                                        documentId: newDocId,
                                        topicId: newDocId,
                                        updatedAt: timestamp
                                    });
                                });

                            }

                            if (record.competeGrow) {

                                const cg = clone(record.competeGrow);

                                (cg.competitions || []).forEach(comp => {
                                    stores.competitions.put(comp);
                                });

                                const seenEvents = new Set();
                                (cg.xpHistory || []).forEach(ev => {
                                    if (!ev.eventId || seenEvents.has(ev.eventId)) return;
                                    seenEvents.add(ev.eventId);
                                    stores.xpHistory.put({
                                        ...ev,
                                        id: `${id}::xp::${ev.eventId}`,
                                        profileId: id
                                    });
                                });

                                const seenBadges = new Set();
                                (cg.achievements || []).forEach(ach => {
                                    if (!ach.achievementId || seenBadges.has(ach.achievementId)) return;
                                    seenBadges.add(ach.achievementId);
                                    stores.achievements.put({
                                        ...ach,
                                        id: `${id}::ach::${ach.achievementId}`,
                                        profileId: id
                                    });
                                });

                                (cg.competitionResults || []).forEach(res => {
                                    stores.competitionResults.put({
                                        ...res,
                                        id: db.createId("compres"),
                                        profileId: id
                                    });
                                });

                            }

                            if (record.productivity) {

                                const pr = clone(record.productivity);
                                const taskIdMap = new Map();

                                (pr.tasks || []).forEach(task => {
                                    const newTaskId = db.createId("task");
                                    taskIdMap.set(task.id, newTaskId);
                                    stores.tasks.put({
                                        ...task,
                                        id: newTaskId,
                                        profileId: id,
                                        updatedAt: timestamp
                                    });
                                });

                                (pr.studySessions || []).forEach(sess => {
                                    const remappedTaskId = sess.taskId
                                        ? (taskIdMap.get(sess.taskId) || null)
                                        : null;
                                    stores.studySessions.put({
                                        ...sess,
                                        id: db.createId("sess"),
                                        profileId: id,
                                        taskId: remappedTaskId
                                    });
                                });

                                (pr.personalNotes || []).forEach(note => {
                                    stores.notes.put({
                                        ...note,
                                        id: db.createId("note"),
                                        profileId: id,
                                        type: "personal-note",
                                        updatedAt: timestamp
                                    });
                                });

                                (pr.certificates || []).forEach(cert => {
                                    const cleanKey = String(cert.certKey || "cert")
                                        .replace(/[^A-Z0-9]/gi, "")
                                        .slice(0, 6)
                                        .toUpperCase() || "CERT";
                                    const randSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
                                    stores.certificates.put({
                                        ...cert,
                                        id: `${id}::cert::${cert.certKey}`,
                                        profileId: id,
                                        studentName: name,
                                        certificateNumber: `EDUBOT-IMP-${id.slice(-5).toUpperCase()}-${cleanKey}-${randSuffix}`
                                    });
                                });

                                if (pr.focusTimerState) {
                                    const savedTimer = pr.focusTimerState.timer || pr.focusTimerState;
                                    const wasRunning = savedTimer.status === "running";
                                    const nowMs = Date.now();
                                    let adjustedRemaining = savedTimer.remainingMs;
                                    let adjustedAccum = savedTimer.accumulatedMs || 0;
                                    if (wasRunning && savedTimer.mode !== "stopwatch" && savedTimer.deadlineMs) {
                                        adjustedRemaining = Math.max(0, savedTimer.deadlineMs - nowMs);
                                    } else if (wasRunning && savedTimer.mode === "stopwatch" && savedTimer.segmentStartMs) {
                                        adjustedAccum = adjustedAccum + Math.max(0, nowMs - savedTimer.segmentStartMs);
                                    }
                                    stores.metadata.put({
                                        key: focusStateKey(id),
                                        value: {
                                            ...savedTimer,
                                            ownerProfileId: id,
                                            taskId: savedTimer.taskId ? (taskIdMap.get(savedTimer.taskId) || "") : "",
                                            status: wasRunning ? "paused" : (savedTimer.status || "idle"),
                                            remainingMs: adjustedRemaining,
                                            accumulatedMs: adjustedAccum,
                                            deadlineMs: null,
                                            segmentStartMs: null,
                                            restoredNote: wasRunning
                                                ? "Restored from backup (paused)."
                                                : (savedTimer.restoredNote || "")
                                        },
                                        updatedAt: timestamp
                                    });
                                }

                            }

                            result.push({
                                id,
                                name,
                                duplicate
                            });

                        }

                        setResult(result);

                    };

                }

            );

            await recordHistory("import", {

                profiles: imported.length,

                bytes: byteSize(backup)

            });

            return imported;

        });

    }

    // =====================================
    // DELETE INACTIVE STUDENT
    // =====================================

    function deleteProfile(profileId) {

        return exclusive(async () => {

            assert(
                typeof profileId === "string" &&
                profileId.length > 0,
                "Invalid profile ID."
            );

            await bridge.flush();

            assert(
                profileId !== profiles.getActiveId(),
                "Switch to another student before deleting this profile."
            );

            const migration =
                await progress.getMigrationStatus();

            // The legacy migration owner is protected
            // during this development phase.

            assert(
                migration?.ownerProfileId !== profileId,
                "The original migration profile is protected."
            );

            const deleted = await db.transaction(

                [
                    "profiles", "metadata", "bookmarks", "flashcards",
                    "documents", "notes", "xpHistory", "achievements",
                    "competitionResults", "quizSessions",
                    "tasks", "studySessions", "certificates"
                ],

                "readwrite",

                (stores, setResult, tx) => {

                    const request =
                        stores.profiles.getAll();

                    request.onsuccess = () => {

                        const students = request.result
                            .filter(item => !item.diagnostic);

                        const student = students.find(
                            item => item.id === profileId
                        );

                        if (!student || students.length <= 1) {
                            tx.abort();
                            return;
                        }

                        const activeRequest =
                            stores.metadata.get(
                                "activeProfileId"
                            );

                        activeRequest.onsuccess = () => {

                            if (
                                activeRequest.result?.value
                                === profileId
                            ) {

                                tx.abort();
                                return;

                            }

                            stores.profiles.delete(profileId);

                            stores.metadata.delete(
                                snapshotKey(profileId)
                            );

                            stores.metadata.delete(
                                tutorKey(profileId)
                            );

                            stores.metadata.delete(
                                recentKey(profileId)
                            );

                            stores.metadata.delete(
                                focusStateKey(profileId)
                            );

                            const bKeysReq = stores.bookmarks
                                .index("profileId")
                                .getAllKeys(profileId);

                            bKeysReq.onsuccess = () => {
                                (bKeysReq.result || []).forEach(key => {
                                    stores.bookmarks.delete(key);
                                });
                            };

                            const fKeysReq = stores.flashcards
                                .index("profileId")
                                .getAllKeys(profileId);

                            fKeysReq.onsuccess = () => {
                                (fKeysReq.result || []).forEach(key => {
                                    stores.flashcards.delete(key);
                                });
                            };

                            const dKeysReq = stores.documents
                                .index("profileId")
                                .getAllKeys(profileId);

                            dKeysReq.onsuccess = () => {
                                (dKeysReq.result || []).forEach(key => {
                                    stores.documents.delete(key);
                                });
                            };

                            const nKeysReq = stores.notes
                                .index("profileId")
                                .getAllKeys(profileId);

                            nKeysReq.onsuccess = () => {
                                (nKeysReq.result || []).forEach(key => {
                                    stores.notes.delete(key);
                                });
                            };

                            const xpKeysReq = stores.xpHistory
                                .index("profileId")
                                .getAllKeys(profileId);

                            xpKeysReq.onsuccess = () => {
                                (xpKeysReq.result || []).forEach(key => {
                                    stores.xpHistory.delete(key);
                                });
                            };

                            const achKeysReq = stores.achievements
                                .index("profileId")
                                .getAllKeys(profileId);

                            achKeysReq.onsuccess = () => {
                                (achKeysReq.result || []).forEach(key => {
                                    stores.achievements.delete(key);
                                });
                            };

                            const crKeysReq = stores.competitionResults
                                .index("profileId")
                                .getAllKeys(profileId);

                            crKeysReq.onsuccess = () => {
                                (crKeysReq.result || []).forEach(key => {
                                    stores.competitionResults.delete(key);
                                });
                            };

                            const qsKeysReq = stores.quizSessions
                                .index("profileId")
                                .getAllKeys(profileId);

                            qsKeysReq.onsuccess = () => {
                                (qsKeysReq.result || []).forEach(key => {
                                    stores.quizSessions.delete(key);
                                });
                            };

                            const tKeysReq = stores.tasks
                                .index("profileId")
                                .getAllKeys(profileId);

                            tKeysReq.onsuccess = () => {
                                (tKeysReq.result || []).forEach(key => {
                                    stores.tasks.delete(key);
                                });
                            };

                            const ssKeysReq = stores.studySessions
                                .index("profileId")
                                .getAllKeys(profileId);

                            ssKeysReq.onsuccess = () => {
                                (ssKeysReq.result || []).forEach(key => {
                                    stores.studySessions.delete(key);
                                });
                            };

                            const certKeysReq = stores.certificates
                                .index("profileId")
                                .getAllKeys(profileId);

                            certKeysReq.onsuccess = () => {
                                (certKeysReq.result || []).forEach(key => {
                                    stores.certificates.delete(key);
                                });
                            };

                            setResult({
                                id: profileId,
                                name: student.name
                            });

                        };

                    };

                }

            );

            await recordHistory("delete", {
                profiles: 1,
                studentName: deleted.name
            });

            return deleted;

        });

    }

    // =====================================
    // STORAGE MANAGEMENT
    // =====================================

    async function getStorageInfo() {

        const estimate =
            navigator.storage?.estimate
                ? await navigator.storage.estimate()
                : {};

        const persistent =
            navigator.storage?.persisted
                ? await navigator.storage.persisted()
                : null;

        return {

            usage: Number.isFinite(estimate.usage)
                ? estimate.usage
                : null,

            quota: Number.isFinite(estimate.quota)
                ? estimate.quota
                : null,

            persistent,

            supported: Boolean(
                navigator.storage?.estimate
            )

        };

    }

    async function requestPersistence() {

        if (!navigator.storage?.persist) {
            return {
                supported: false,
                granted: false
            };
        }

        const granted =
            await navigator.storage.persist();

        return {
            supported: true,
            granted
        };

    }

    async function exportLegacyBackup() {

        const backup = await progress.getLegacyBackup();

        assert(
            backup,
            "No legacy backup is available."
        );

        return downloadJSON({

            format: "EDUBOT_LEGACY_RECOVERY",

            version: 1,

            exportedAt: new Date().toISOString(),

            data: backup

        }, "edubot-legacy-recovery.json");

    }

    window.EduBotBackup = Object.freeze({

        buildBackup,

        exportBackup,

        exportMetadataBackup,

        validateBackup,

        readFile,

        inspectBackup,

        importBackup,

        deleteProfile,

        getHistory,

        getStorageInfo,

        requestPersistence,

        exportLegacyBackup,

        getMaxBytes: () => MAX_BYTES,

        isBusy: () => busy

    });

    console.log("EduBot Backup Engine loaded.");

})();
