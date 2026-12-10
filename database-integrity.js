(function () {
    "use strict";

    if (window.EduBotIntegrity) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const progress = window.EduBotProfileProgress;
    const bridge = window.EduBotProgressBridge;
    const backup = window.EduBotBackup;
    const integration = window.EduBotIntegration;

    if (
        !db ||
        !profiles ||
        !progress ||
        !bridge ||
        !backup ||
        !integration
    ) {
        throw new Error(
            "Database integrity dependencies missing."
        );
    }

    let running = false;
    let lastReport = null;

    const EXPECTED_STORES = [
        "profiles",
        "preferences",
        "progress",
        "quizHistory",
        "quizSessions",
        "documents",
        "annotations",
        "notes",
        "bookmarks",
        "flashcards",
        "tasks",
        "studySessions",
        "achievements",
        "xpHistory",
        "competitions",
        "competitionResults",
        "certificates",
        "metadata"
    ];

    function assert(condition, message) {

        if (!condition) {
            throw new Error(message);
        }

    }

    function clone(value) {

        return JSON.parse(
            JSON.stringify(value)
        );

    }

    function validDate(value) {

        return typeof value === "string" &&
            Number.isFinite(Date.parse(value));

    }

    function getTopicIds() {

        return new Set(
            integration.getTopics().map(
                topic => topic.id
            )
        );

    }

    function compareJSON(a, b) {

        return JSON.stringify(a) ===
            JSON.stringify(b);

    }

    async function run() {

        if (running) {
            throw new Error(
                "Integrity tests already running."
            );
        }

        if (bridge.getStatus().switching) {
            throw new Error(
                "Wait for profile switching to finish."
            );
        }

        if (backup.isBusy()) {
            throw new Error(
                "Wait for backup operation to finish."
            );
        }

        running = true;

        const started = performance.now();

        const results = [];

        let students = [];
        let snapshots = [];
        let activeId = null;
        let generatedBackup = null;

        async function test(name, operation) {

            try {

                const message = await operation();

                results.push({
                    name,
                    status: "PASS",
                    message: message || "Successful"
                });

            } catch (error) {

                results.push({
                    name,
                    status: "FAIL",
                    message: error.message
                });

            }

        }

        function warning(name, message) {

            results.push({
                name,
                status: "WARNING",
                message
            });

        }

        try {

            await test(
                "Database connection",
                async () => {

                    const connection = await db.open();

                    assert(
                        connection.name === "EduBotDB",
                        "Unexpected database name."
                    );

                    return connection.name +
                        " version " +
                        connection.version;

                }
            );

            await test(
                "Database schema",
                async () => {

                    const connection = await db.open();

                    EXPECTED_STORES.forEach(store => {

                        assert(
                            connection.objectStoreNames
                                .contains(store),
                            "Missing store: " + store
                        );

                    });

                    return "All 18 required stores available.";

                }
            );

            await test(
                "Pending progress synchronization",
                async () => {

                    await bridge.flush();

                    assert(
                        !bridge.getStatus().switching,
                        "Profile switch still running."
                    );

                    return "Progress flush completed.";

                }
            );

            await test(
                "Student profile records",
                async () => {

                    students = await profiles.list();

                    assert(
                        Array.isArray(students),
                        "Invalid profile list."
                    );

                    assert(
                        students.length <=
                            profiles.getMaxProfiles(),
                        "Profile limit exceeded."
                    );

                    return students.length +
                        " student profiles.";

                }
            );

            await test(
                "Unique student identifiers",
                () => {

                    const ids = students.map(
                        student => student.id
                    );

                    assert(
                        ids.every(id =>
                            typeof id === "string" &&
                            id.length > 0
                        ),
                        "Invalid student ID."
                    );

                    assert(
                        new Set(ids).size === ids.length,
                        "Duplicate student IDs detected."
                    );

                    return "All student IDs are unique.";

                }
            );

            await test(
                "Student profile validation",
                () => {

                    students.forEach(student => {

                        profiles.validate(student);

                        assert(
                            typeof student.name === "string" &&
                            student.name.trim().length > 0,
                            "Invalid student name."
                        );

                    });

                    return "Profile validation passed.";

                }
            );

            await test(
                "Active student ownership",
                async () => {

                    activeId = profiles.getActiveId();

                    const stored = await db.get(
                        "metadata",
                        "activeProfileId"
                    );

                    if (students.length === 0) {

                        assert(
                            !activeId,
                            "Active profile exists without students."
                        );

                        return "No student selected.";

                    }

                    assert(
                        students.some(
                            student => student.id === activeId
                        ),
                        "Active student does not exist."
                    );

                    assert(
                        stored?.value === activeId,
                        "Stored and active profile IDs differ."
                    );

                    return "Active profile ownership verified.";

                }
            );

            await test(
                "Student learning snapshots",
                async () => {

                    snapshots = await Promise.all(
                        students.map(async student => ({

                            student,

                            snapshot:
                                await progress.getSnapshot(
                                    student.id
                                )

                        }))
                    );

                    snapshots.forEach(item => {

                        assert(
                            item.snapshot &&
                            item.snapshot.profileId ===
                                item.student.id,
                            "Snapshot ownership mismatch: " +
                                item.student.name
                        );

                    });

                    return snapshots.length +
                        " snapshots checked.";

                }
            );

            await test(
                "Completed lesson integrity",
                () => {

                    const topicIds = getTopicIds();

                    let count = 0;

                    snapshots.forEach(({ snapshot }) => {

                        const completed =
                            snapshot.progress.completedTopics;

                        assert(
                            Array.isArray(completed),
                            "Invalid completed lesson array."
                        );

                        assert(
                            new Set(completed).size ===
                                completed.length,
                            "Duplicate completed lessons."
                        );

                        completed.forEach(id => {

                            assert(
                                topicIds.has(id),
                                "Unknown completed topic: " + id
                            );

                            count++;

                        });

                    });

                    return count +
                        " completed lesson records verified.";

                }
            );

            await test(
                "Quiz history integrity",
                () => {

                    const topicIds = getTopicIds();

                    let count = 0;

                    snapshots.forEach(({ snapshot }) => {

                        const history =
                            snapshot.progress.quizHistory;

                        assert(
                            Array.isArray(history),
                            "Invalid quiz history."
                        );

                        history.forEach(item => {

                            assert(
                                topicIds.has(item.topicId),
                                "Unknown quiz topic."
                            );

                            assert(
                                Number.isInteger(item.score) &&
                                item.total === 5 &&
                                item.score >= 0 &&
                                item.score <= item.total,
                                "Invalid quiz score."
                            );

                            assert(
                                validDate(item.date),
                                "Invalid quiz date."
                            );

                            count++;

                        });

                    });

                    return count +
                        " quiz attempts verified.";

                }
            );

            await test(
                "Dashboard profile synchronization",
                () => {

                    snapshots.forEach(
                        ({ student, snapshot }) => {

                            const dashboard =
                                snapshot.dashboard;

                            assert(
                                dashboard.studentName ===
                                    student.name,
                                "Dashboard name mismatch: " +
                                    student.name
                            );

                            assert(
                                dashboard.dailyGoal ===
                                    student.dailyGoal,
                                "Daily goal mismatch: " +
                                    student.name
                            );

                        }
                    );

                    return "Dashboard preferences synchronized.";

                }
            );

            await test(
                "Resume lesson integrity",
                () => {

                    snapshots.forEach(({ snapshot }) => {

                        const lesson =
                            snapshot.dashboard.lastLesson;

                        if (!lesson) return;

                        const topic =
                            integration.findTopic(
                                lesson.topicId
                            );

                        assert(
                            topic,
                            "Resume topic does not exist."
                        );

                        assert(
                            Number.isInteger(lesson.step) &&
                            lesson.step >= 0 &&
                            lesson.step < topic.steps.length,
                            "Invalid resume step."
                        );

                    });

                    return "Resume positions verified.";

                }
            );

            await test(
                "Active runtime progress synchronization",
                () => {

                    if (!activeId) {
                        return "No active student.";
                    }

                    const record = snapshots.find(
                        item => item.student.id === activeId
                    );

                    assert(
                        record,
                        "Active snapshot missing."
                    );

                    const saved = [
                        ...record.snapshot.progress.completedTopics
                    ].sort();

                    const runtime = [
                        ...appState.completedTopics
                    ].sort();

                    assert(
                        compareJSON(saved, runtime),
                        "Runtime lesson progress differs from database."
                    );

                    assert(
                        compareJSON(
                            record.snapshot.progress.quizHistory,
                            quizHistory
                        ),
                        "Runtime quiz history differs from database."
                    );

                    return "Memory and database progress match.";

                }
            );

            await test(
                "Personalization integrity",
                () => {

                    const engine =
                        window.EduBotPersonalization;

                    assert(
                        engine,
                        "Personalization engine missing."
                    );

                    const recommendations =
                        engine.getRecommendations();

                    const ids = getTopicIds();

                    assert(
                        recommendations.every(
                            item => ids.has(item.topicId)
                        ),
                        "Invalid recommended topic."
                    );

                    assert(
                        new Set(
                            recommendations.map(
                                item => item.topicId
                            )
                        ).size === recommendations.length,
                        "Duplicate recommendations."
                    );

                    return "Recommendation records verified.";

                }
            );

            await test(
                "Backup generation",
                async () => {

                    if (!students.length) {
                        return "Skipped: no student profiles.";
                    }

                    generatedBackup =
                        await backup.buildBackup();

                    assert(
                        generatedBackup.records.length ===
                            students.length,
                        "Backup profile count mismatch."
                    );

                    return "All student records exported in memory.";

                }
            );

            await test(
                "Backup JSON round-trip",
                () => {

                    if (!generatedBackup) {
                        return "Skipped: no generated backup.";
                    }

                    const serialized =
                        JSON.stringify(generatedBackup);

                    const restored =
                        backup.validateBackup(
                            JSON.parse(serialized)
                        );

                    assert(
                        restored.records.length ===
                            generatedBackup.records.length,
                        "Backup round-trip count mismatch."
                    );

                    restored.records.forEach(record => {

                        const original =
                            generatedBackup.records.find(
                                item =>
                                    item.profile.id ===
                                    record.profile.id
                            );

                        assert(
                            original,
                            "Original backup record missing."
                        );

                        assert(
                            compareJSON(
                                original.learning.progress
                                    .completedTopics,
                                record.learning.progress
                                    .completedTopics
                            ),
                            "Completed lesson round-trip mismatch."
                        );

                        assert(
                            compareJSON(
                                original.learning.progress
                                    .quizHistory,
                                record.learning.progress
                                    .quizHistory
                            ),
                            "Quiz history round-trip mismatch."
                        );

                    });

                    return "JSON learning data round-trip passed.";

                }
            );

            await test(
                "Invalid backup rejection",
                () => {

                    let rejected = false;

                    try {

                        backup.validateBackup({
                            format: "INVALID",
                            version: 999,
                            records: []
                        });

                    } catch {

                        rejected = true;

                    }

                    assert(
                        rejected,
                        "Invalid backup was accepted."
                    );

                    return "Invalid backup rejected.";

                }
            );

            await test(
                "Backup ownership protection",
                () => {

                    if (!generatedBackup) {
                        return "Skipped: no generated backup.";
                    }

                    const modified = clone(
                        generatedBackup
                    );

                    modified.records[0]
                        .learning.profileId =
                            "invalid-owner";

                    let rejected = false;

                    try {

                        backup.validateBackup(modified);

                    } catch {

                        rejected = true;

                    }

                    assert(
                        rejected,
                        "Backup ownership mismatch accepted."
                    );

                    return "Invalid ownership rejected.";

                }
            );

            await test(
                "Duplicate backup detection",
                async () => {

                    if (!generatedBackup) {
                        return "Skipped: no generated backup.";
                    }

                    const preview =
                        await backup.inspectBackup(
                            generatedBackup
                        );

                    assert(
                        preview.duplicateIds ===
                            students.length,
                        "Duplicate detection mismatch."
                    );

                    return "Existing student IDs detected.";

                }
            );

            await test(
                "Legacy migration integrity",
                async () => {

                    const migration =
                        await progress.getMigrationStatus();

                    if (!migration?.ownerProfileId) {
                        return "No migration owner recorded.";
                    }

                    assert(
                        students.some(student =>
                            student.id ===
                                migration.ownerProfileId
                        ),
                        "Original migration owner missing."
                    );

                    return "Migration owner preserved.";

                }
            );

            await test(
                "Atomic transaction rollback",
                async () => {

                    const key = db.createId(
                        "integrity-test"
                    );

                    try {

                        let aborted = false;

                        try {

                            await db.transaction(
                                ["metadata"],
                                "readwrite",
                                (stores, setResult, tx) => {

                                    const request =
                                        stores.metadata.add({
                                            key,
                                            value: "temporary-test"
                                        });

                                    request.onsuccess = () => {
                                        tx.abort();
                                    };

                                }
                            );

                        } catch {

                            aborted = true;

                        }

                        assert(
                            aborted,
                            "Transaction did not abort."
                        );

                        const record = await db.get(
                            "metadata",
                            key
                        );

                        assert(
                            !record,
                            "Aborted transaction left data."
                        );

                    } finally {

                        await db.remove("metadata", key);

                    }

                    return "Aborted writes rolled back.";

                }
            );

            await test(
                "Profile snapshot orphan detection",
                async () => {

                    const metadata =
                        await db.getAll("metadata");

                    const ids = new Set(
                        students.map(student => student.id)
                    );

                    const orphaned = metadata.filter(
                        item =>

                            typeof item.key === "string" &&

                            item.key.startsWith(
                                "learningSnapshot:"
                            ) &&

                            !ids.has(
                                item.key.slice(
                                    "learningSnapshot:".length
                                )
                            )
                    );

                    assert(
                        orphaned.length === 0,
                        orphaned.length +
                            " orphaned snapshots detected."
                    );

                    return "No orphaned learning snapshots.";

                }
            );

            await test(
                "Storage availability",
                async () => {

                    const key = db.createId(
                        "integrity-storage"
                    );

                    try {

                        localStorage.setItem(key, "test");

                        assert(
                            localStorage.getItem(key) ===
                                "test",
                            "Local storage read failed."
                        );

                    } finally {

                        localStorage.removeItem(key);

                    }

                    return "Local storage available.";

                }
            );

            if (!navigator.locks) {

                warning(
                    "Multiple-tab protection",
                    "Web Locks API unavailable. Use one EduBot tab only."
                );

            } else if (
                !window.EduBotSession?.isProtected()
            ) {

                warning(
                    "Multiple-tab protection",
                    "Exclusive session lock not confirmed."
                );

            } else {

                results.push({
                    name: "Multiple-tab protection",
                    status: "PASS",
                    message: "Exclusive application lock acquired."
                });

            }

            const errors =
                window.EduBotErrors?.count() || 0;

            if (errors > 0) {

                warning(
                    "Runtime errors",
                    errors + " recorded runtime error(s)."
                );

            } else {

                results.push({
                    name: "Runtime errors",
                    status: "PASS",
                    message: "No recorded runtime errors."
                });

            }

            const summary = {

                total: results.length,

                passed: results.filter(
                    item => item.status === "PASS"
                ).length,

                warnings: results.filter(
                    item => item.status === "WARNING"
                ).length,

                failed: results.filter(
                    item => item.status === "FAIL"
                ).length

            };

            lastReport = {

                application: "EduBot 2.0",

                phase: "2.7",

                timestamp: new Date().toISOString(),

                durationMs: Math.round(
                    performance.now() - started
                ),

                summary,

                results

            };

            console.table(results);
            console.log(summary);

            return lastReport;

        } finally {

            running = false;

        }

    }

    function exportReport() {

        if (!lastReport) {

            throw new Error(
                "Run integrity tests first."
            );

        }

        const blob = new Blob(
            [JSON.stringify(lastReport, null, 2)],
            { type: "application/json" }
        );

        const url = URL.createObjectURL(blob);

        const anchor = document.createElement("a");

        anchor.href = url;
        anchor.download =
            "edubot-database-integrity-report.json";

        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();

        setTimeout(
            () => URL.revokeObjectURL(url),
            30000
        );

    }

    // =====================================
    // INTEGRITY TEST INTERFACE
    // =====================================

    const dialog = document.createElement("dialog");

    dialog.id = "database-integrity-dialog";
    dialog.className = "di-dialog";

    dialog.setAttribute(
        "aria-labelledby",
        "di-title"
    );

    dialog.innerHTML = `
        <header class="di-header">
            <div>
                <h2 id="di-title">
                    Database Integrity
                </h2>
                <p>Phase 2 — Final verification</p>
            </div>
            <button type="button"
                data-di-action="close">
                Close
            </button>
        </header>

        <div id="di-results"
            class="di-results"
            aria-live="polite">
            Run the database integrity audit.
        </div>

        <footer class="di-footer">
            <button type="button"
                data-di-action="run">
                Run All Checks
            </button>

            <button type="button"
                data-di-action="export"
                disabled>
                Export Report
            </button>
        </footer>
    `;

    document.body.appendChild(dialog);

    function renderReport(report) {

        const escape = integration.escapeHTML;

        const target = dialog.querySelector(
            "#di-results"
        );

        target.innerHTML = `

            <div class="di-stats">

                <div>
                    <strong>${report.summary.passed}</strong>
                    <span>Passed</span>
                </div>

                <div>
                    <strong>${report.summary.warnings}</strong>
                    <span>Warnings</span>
                </div>

                <div>
                    <strong>${report.summary.failed}</strong>
                    <span>Failed</span>
                </div>

            </div>

            ${report.results.map(item => `

                <div class="di-result">

                    <div>
                        <strong>${escape(item.name)}</strong>
                        <p>${escape(item.message)}</p>
                    </div>

                    <span class="di-status
                        di-${item.status.toLowerCase()}">

                        ${escape(item.status)}

                    </span>

                </div>

            `).join("")}

            <p class="di-duration">
                Completed in ${report.durationMs} ms
            </p>

        `;

    }

    function open() {

        if (!dialog.open) {

            dialog.showModal();

        }

    }

    dialog.addEventListener("cancel", event => {

        if (running) event.preventDefault();

    });

    dialog.addEventListener("click", async event => {

        const button = event.target.closest(
            "[data-di-action]"
        );

        if (!button || running) return;

        switch (button.dataset.diAction) {

            case "close":

                dialog.close();
                break;

            case "export":

                exportReport();
                break;

            case "run":

                button.disabled = true;

                dialog.querySelector(
                    "#di-results"
                ).textContent =
                    "Running database integrity checks...";

                try {

                    const report = await run();

                    renderReport(report);

                    dialog.querySelector(
                        '[data-di-action="export"]'
                    ).disabled = false;

                } catch (error) {

                    dialog.querySelector(
                        "#di-results"
                    ).textContent = error.message;

                } finally {

                    button.disabled = false;

                }

                break;

        }

    });

    function mountShortcut() {

        const settings = document.getElementById(
            "settings-page"
        );

        if (!settings ||
            document.getElementById("di-settings-button")) {
            return;
        }

        const button = document.createElement("button");

        button.id = "di-settings-button";
        button.type = "button";
        button.className = "dm-button dm-block";

        button.textContent =
            "Run Database Integrity Tests";

        button.addEventListener("click", open);

        settings.appendChild(button);

    }

    integration.on("pagechange", event => {

        if (event.page === "settings") {

            mountShortcut();

        }

    });

    window.addEventListener("edubot:settingschange", mountShortcut);
    window.addEventListener("edubot:themechange", mountShortcut);

    window.EduBotIntegrity = Object.freeze({

        run,

        open,

        exportReport,

        isRunning: () => running,

        getLastReport: () => lastReport

    });

    mountShortcut();

    console.log(
        "EduBot Database Integrity Engine loaded."
    );

})();
