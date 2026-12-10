(function () {
    "use strict";

    if (window.EduBotProfileProgress) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;

    if (!db || !profiles) {
        throw new Error(
            "Profile progress dependencies missing."
        );
    }

    const VERSION = 1;

    const PROGRESS_KEY = "edubot_progress_v1";
    const DASHBOARD_KEY = "edubot_dashboard_v1";

    const MIGRATION_KEY =
        "profileProgressMigrationV1";

    const BACKUP_KEY =
        "legacyLearningBackupV1";

    let queue = Promise.resolve();

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function enqueue(operation) {

        const result = queue.then(operation);

        queue = result.catch(() => {});

        return result;

    }

    function snapshotKey(profileId) {

        if (
            typeof profileId !== "string" ||
            !profileId.trim()
        ) {
            throw new Error("Invalid profile ID.");
        }

        return `learningSnapshot:${profileId}`;

    }

    function emptyProgress() {

        return {
            version: 1,
            completedTopics: [],
            quizHistory: [],
            lastUpdated: new Date().toISOString()
        };

    }

    function emptyDashboard(profile) {

        return {
            version: 1,

            studentName: profile?.name || "Student",

            dailyGoal: [3, 5, 10].includes(
                profile?.dailyGoal
            )
                ? profile.dailyGoal
                : 5,

            lastLesson: null,

            activities: [],

            activeDates: [],

            dailyRecords: {}
        };

    }

    function topicMap() {

        const result = new Map();

        Object.entries(courseData).forEach(
            ([subject, levels]) => {

                Object.entries(levels).forEach(
                    ([level, topics]) => {

                        topics.forEach(topic => {

                            result.set(topic.id, {
                                ...topic,
                                subject,
                                level
                            });

                        });

                    }
                );

            }
        );

        return result;

    }

    function normalizeProgress(input) {

        const result = emptyProgress();

        const topics = topicMap();

        if (!input || typeof input !== "object") {
            return result;
        }

        if (Array.isArray(input.completedTopics)) {

            result.completedTopics = [
                ...new Set(
                    input.completedTopics.filter(
                        id => topics.has(id)
                    )
                )
            ];

        }

        if (Array.isArray(input.quizHistory)) {

            result.quizHistory = input.quizHistory
                .filter(item => {

                    return item &&
                        topics.has(item.topicId) &&
                        Number.isInteger(item.score) &&
                        Number.isInteger(item.total) &&
                        item.total > 0 &&
                        item.score >= 0 &&
                        item.score <= item.total &&
                        typeof item.date === "string" &&
                        Number.isFinite(
                            Date.parse(item.date)
                        );

                })
                .map(item => {

                    const topic = topics.get(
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

        }

        return result;

    }

    function normalizeDashboard(input, profile) {

        const result = emptyDashboard(profile);

        const topics = topicMap();

        if (!input || typeof input !== "object") {
            return result;
        }

        const lesson = input.lastLesson;

        if (
            lesson &&
            topics.has(lesson.topicId)
        ) {

            const topic = topics.get(lesson.topicId);

            result.lastLesson = {

                topicId: lesson.topicId,

                step: Math.max(
                    0,
                    Math.min(
                        Number.isInteger(lesson.step)
                            ? lesson.step
                            : 0,
                        Math.max(
                            0,
                            (topic.steps?.length || 1) - 1
                        )
                    )
                ),

                completed: Boolean(lesson.completed),

                updatedAt:
                    typeof lesson.updatedAt === "string"
                        ? lesson.updatedAt
                        : new Date().toISOString()

            };

        }

        if (Array.isArray(input.activities)) {

            result.activities = input.activities
                .filter(item =>
                    item &&
                    topics.has(item.topicId) &&
                    ["lesson", "quiz"].includes(item.type) &&
                    typeof item.date === "string" &&
                    Number.isFinite(Date.parse(item.date))
                )
                .slice(0, 50)
                .map(item => {

                    const topic = topics.get(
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

                });

        }

        const validDate = date =>
            typeof date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(date);

        if (Array.isArray(input.activeDates)) {

            result.activeDates = [
                ...new Set(
                    input.activeDates.filter(validDate)
                )
            ].sort().slice(-365);

        }

        if (
            input.dailyRecords &&
            typeof input.dailyRecords === "object" &&
            !Array.isArray(input.dailyRecords)
        ) {

            Object.keys(input.dailyRecords)
                .filter(validDate)
                .sort()
                .slice(-365)
                .forEach(date => {

                    const records =
                        input.dailyRecords[date];

                    if (!Array.isArray(records)) return;

                    result.dailyRecords[date] = [
                        ...new Set(
                            records.filter(record => {

                                if (
                                    typeof record !== "string"
                                ) return false;

                                const separator =
                                    record.indexOf(":");

                                if (separator < 0) {
                                    return false;
                                }

                                const type = record.slice(
                                    0, separator
                                );

                                const id = record.slice(
                                    separator + 1
                                );

                                return [
                                    "lesson", "quiz"
                                ].includes(type) &&
                                    topics.has(id);

                            })
                        )
                    ];

                });

        }

        return result;

    }

    function readLocal(key) {

        const raw = localStorage.getItem(key);

        if (raw === null) return null;

        return JSON.parse(raw);

    }

    function buildSnapshot(
        profile,
        progress,
        dashboard
    ) {

        return {
            version: VERSION,

            profileId: profile.id,

            progress: normalizeProgress(progress),

            dashboard: normalizeDashboard(
                dashboard,
                profile
            ),

            updatedAt: new Date().toISOString()
        };

    }

    async function getSnapshot(profileId) {

        const profile = await db.get(
            "profiles",
            profileId
        );

        if (!profile) {
            throw new Error("Student profile not found.");
        }

        const record = await db.get(
            "metadata",
            snapshotKey(profileId)
        );

        if (!record) {

            return buildSnapshot(
                profile,
                null,
                null
            );

        }

        if (
            record.value?.profileId !== profileId ||
            record.value?.version !== VERSION
        ) {

            throw new Error(
                "Invalid learning snapshot."
            );

        }

        return buildSnapshot(
            profile,
            record.value.progress,
            record.value.dashboard
        );

    }

    function saveSnapshot(
        profileId,
        progress,
        dashboard
    ) {

        // Capture data before the queued operation.
        // Prevent changes from a later profile switch.

        const capturedProgress = clone(progress);
        const capturedDashboard = clone(dashboard);

        return enqueue(async () => {

            const profile = await db.get(
                "profiles",
                profileId
            );

            if (!profile) {
                throw new Error(
                    "Cannot save unknown profile."
                );
            }

            const snapshot = buildSnapshot(
                profile,
                capturedProgress,
                capturedDashboard
            );

            await db.put("metadata", {

                key: snapshotKey(profileId),

                value: snapshot,

                updatedAt: snapshot.updatedAt

            });

            return clone(snapshot);

        });

    }

    // ======================================
    // ONE-TIME LEGACY DATA MIGRATION
    // ======================================

    async function migrate() {

        await profiles.initialize();

        const existing = await db.get(
            "metadata",
            MIGRATION_KEY
        );

        if (existing?.value?.completed) {
            return existing.value;
        }

        const students = await profiles.list();

        if (!students.length) {

            return {
                completed: false,
                reason: "no-profile"
            };

        }

        const originalStudent = students[0];

        // Preserve the exact original strings.

        const rawProgress = localStorage.getItem(
            PROGRESS_KEY
        );

        const rawDashboard = localStorage.getItem(
            DASHBOARD_KEY
        );

        const legacyProgress = readLocal(PROGRESS_KEY);
        const legacyDashboard = readLocal(DASHBOARD_KEY);

        const snapshot = buildSnapshot(
            originalStudent,
            legacyProgress,
            legacyDashboard
        );

        const timestamp = new Date().toISOString();

        const migration = {

            completed: true,

            version: VERSION,

            ownerProfileId: originalStudent.id,

            migratedAt: timestamp,

            completedTopics:
                snapshot.progress.completedTopics.length,

            quizAttempts:
                snapshot.progress.quizHistory.length

        };

        // Backup, snapshot and migration marker
        // are written in one atomic transaction.

        return db.transaction(

            ["metadata"],

            "readwrite",

            (stores, setResult) => {

                const request = stores.metadata.get(
                    MIGRATION_KEY
                );

                request.onsuccess = () => {

                    if (request.result?.value?.completed) {

                        setResult(request.result.value);

                        return;

                    }

                    stores.metadata.put({

                        key: BACKUP_KEY,

                        value: {
                            progress: rawProgress,
                            dashboard: rawDashboard,
                            createdAt: timestamp
                        },

                        updatedAt: timestamp

                    });

                    stores.metadata.put({

                        key: snapshotKey(
                            originalStudent.id
                        ),

                        value: snapshot,

                        updatedAt: timestamp

                    });

                    stores.metadata.put({

                        key: MIGRATION_KEY,

                        value: migration,

                        updatedAt: timestamp

                    });

                    setResult(migration);

                };

            }

        );

    }

    async function getMigrationStatus() {

        const record = await db.get(
            "metadata",
            MIGRATION_KEY
        );

        return record?.value || null;

    }

    async function getSummary(profileId) {

        const snapshot = await getSnapshot(profileId);

        const history = snapshot.progress.quizHistory;

        const correct = history.reduce(
            (sum, item) => sum + item.score,
            0
        );

        const total = history.reduce(
            (sum, item) => sum + item.total,
            0
        );

        return {

            profileId,

            completedTopics:
                snapshot.progress.completedTopics.length,

            quizAttempts: history.length,

            accuracy: total
                ? Math.round(correct / total * 100)
                : null,

            activeDays:
                snapshot.dashboard.activeDates.length

        };

    }

    window.EduBotProfileProgress = Object.freeze({

        migrate,

        getMigrationStatus,

        getSnapshot,

        saveSnapshot,

        getSummary,

        emptyProgress,

        emptyDashboard,

        flush: () => queue,

        getLegacyBackup: async () => {

            const record = await db.get(
                "metadata",
                BACKUP_KEY
            );

            return record?.value || null;

        }

    });

    console.log(
        "EduBot Profile Progress Engine loaded."
    );

})();
