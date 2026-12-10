// ==========================================
// EDUBOT 2.0 - DATABASE TEST ENGINE
// ==========================================

(function () {

    "use strict";

    if (window.EduBotDBTest) return;

    let running = false;
    let lastReport = null;

    function assert(condition, message) {

        if (!condition) {
            throw new Error(message);
        }

    }

    async function run() {

        if (running) {

            throw new Error(
                "Database tests already running."
            );

        }

        running = true;

        const results = [];

        const db = window.EduBotDB;

        const testId = db.createId("diagnostic");

        const noteId = `${testId}_note`;

        const documentId = `${testId}_document`;

        const bulkIds = [
            `${testId}_bulk1`,
            `${testId}_bulk2`
        ];

        const duplicateId = `${testId}_duplicate`;

        const progressId = `${testId}_progress`;

        const rollbackId = `${testId}_rollback`;

        const start = performance.now();

        async function test(name, callback) {

            try {

                const message = await callback();

                results.push({

                    name,

                    status: "pass",

                    message: message || "Passed"

                });

            } catch (error) {

                results.push({

                    name,

                    status: "fail",

                    message: error.message

                });

            }

        }

        try {

            // TEST 1

            await test(
                "Database initialization",
                async () => {

                    const connection = await db.open();

                    assert(
                        connection.name === "EduBotDB",
                        "Incorrect database name."
                    );

                    return `Database version ${connection.version}`;

                }
            );

            // TEST 2

            await test(
                "Object store validation",
                async () => {

                    const connection = await db.open();

                    const expected = Object.keys(
                        db.getSchema().stores
                    );

                    expected.forEach(name => {

                        assert(
                            connection.objectStoreNames
                                .contains(name),
                            `Missing store: ${name}`
                        );

                    });

                    return `${expected.length} stores available.`;

                }
            );

            // TEST 3

            await test(
                "Create record",
                async () => {

                    await db.add("profiles", {

                        id: testId,

                        name: "Temporary Test Profile",

                        diagnostic: true,

                        createdAt: new Date().toISOString()

                    });

                    const profile = await db.get(
                        "profiles",
                        testId
                    );

                    assert(
                        profile?.id === testId,
                        "Record creation failed."
                    );

                }
            );

            // TEST 4

            await test(
                "Duplicate key protection",
                async () => {

                    let rejected = false;

                    try {

                        await db.add("profiles", {

                            id: testId,

                            name: "Duplicate"

                        });

                    } catch (error) {

                        rejected =
                            error.name === "ConstraintError";

                    }

                    assert(
                        rejected,
                        "Duplicate primary key was not rejected."
                    );

                }
            );

            // TEST 5

            await test(
                "Read record",
                async () => {

                    const profile = await db.get(
                        "profiles",
                        testId
                    );

                    assert(
                        profile?.name ===
                            "Temporary Test Profile",
                        "Incorrect record returned."
                    );

                }
            );

            // TEST 6

            await test(
                "Update record",
                async () => {

                    await db.update(
                        "profiles",
                        testId,
                        {
                            name: "Updated Test Profile"
                        }
                    );

                    const profile = await db.get(
                        "profiles",
                        testId
                    );

                    assert(
                        profile?.name ===
                            "Updated Test Profile",
                        "Update failed."
                    );

                }
            );

            // TEST 7

            await test(
                "Indexed search",
                async () => {

                    const records =
                        await db.getAllByIndex(
                            "profiles",
                            "name",
                            "Updated Test Profile"
                        );

                    assert(
                        records.some(
                            record => record.id === testId
                        ),
                        "Index search failed."
                    );

                }
            );

            // TEST 8

            await test(
                "Profile-based filtering",
                async () => {

                    await db.add("notes", {

                        id: noteId,

                        profileId: testId,

                        title: "Test Note",

                        content: "Offline storage test."

                    });

                    const records =
                        await db.getProfileRecords(
                            "notes",
                            testId
                        );

                    assert(
                        records.some(
                            record => record.id === noteId
                        ),
                        "Profile filtering failed."
                    );

                    assert(
                        records.every(
                            record => record.profileId === testId
                        ),
                        "Incorrect profile records returned."
                    );

                }
            );

            // TEST 9

            await test(
                "Binary file storage",
                async () => {

                    const blob = new Blob(
                        ["EduBot offline file test"],
                        { type: "text/plain" }
                    );

                    await db.add("documents", {

                        id: documentId,

                        profileId: testId,

                        name: "test.txt",

                        type: "text/plain",

                        file: blob,

                        size: blob.size

                    });

                    const documentRecord =
                        await db.get(
                            "documents",
                            documentId
                        );

                    assert(
                        documentRecord?.file instanceof Blob,
                        "Blob was not preserved."
                    );

                    const text =
                        await documentRecord.file.text();

                    assert(
                        text === "EduBot offline file test",
                        "Stored file content mismatch."
                    );

                    return "Binary file saved and retrieved.";

                }
            );

            // TEST 10

            await test(
                "Bulk database operations",
                async () => {

                    await db.bulkPut(
                        "notes",
                        bulkIds.map((id, index) => ({

                            id,

                            profileId: testId,

                            title: `Bulk Note ${index + 1}`,

                            content: "Temporary test record"

                        }))
                    );

                    const records =
                        await db.getProfileRecords(
                            "notes",
                            testId
                        );

                    assert(
                        bulkIds.every(id =>
                            records.some(
                                record => record.id === id
                            )
                        ),
                        "Bulk write failed."
                    );

                }
            );

            // TEST 11

            await test(
                "Compound unique index",
                async () => {

                    await db.add("progress", {

                        id: progressId,

                        profileId: testId,

                        topicId: "diagnostic-topic",

                        completed: true

                    });

                    let rejected = false;

                    try {

                        await db.add("progress", {

                            id: duplicateId,

                            profileId: testId,

                            topicId: "diagnostic-topic",

                            completed: true

                        });

                    } catch (error) {

                        rejected =
                            error.name === "ConstraintError";

                    }

                    assert(
                        rejected,
                        "Duplicate topic progress accepted."
                    );

                }
            );

            // TEST 12

            await test(
                "Transaction rollback",
                async () => {

                    let rejected = false;

                    try {

                        await db.transaction(
                            "notes",
                            "readwrite",
                            stores => {

                                stores.notes.add({

                                    id: rollbackId,

                                    profileId: testId,

                                    title: "Rollback test"

                                });

                                throw new Error(
                                    "Intentional rollback"
                                );

                            }
                        );

                    } catch (_) {

                        rejected = true;

                    }

                    const record = await db.get(
                        "notes",
                        rollbackId
                    );

                    assert(
                        rejected && record === undefined,
                        "Transaction did not roll back."
                    );

                }
            );

            // TEST 13

            await test(
                "Invalid record protection",
                async () => {

                    let rejected = false;

                    try {

                        await db.add("notes", {
                            title: "Missing primary key"
                        });

                    } catch (_) {

                        rejected = true;

                    }

                    assert(
                        rejected,
                        "Invalid record was accepted."
                    );

                }
            );

            // TEST 14

            await test(
                "Delete record",
                async () => {

                    await db.remove("notes", noteId);

                    const note = await db.get(
                        "notes",
                        noteId
                    );

                    assert(
                        note === undefined,
                        "Record deletion failed."
                    );

                }
            );

            // TEST 15

            await test(
                "Database statistics",
                async () => {

                    const stats = await db.getStats();

                    assert(
                        stats.storeCount === 18,
                        "Unexpected object store count."
                    );

                    return `${stats.storeCount} stores detected.`;

                }
            );

        } finally {

            // REMOVE ONLY TEMPORARY TEST RECORDS

            await test(
                "Temporary data cleanup",
                async () => {

                    const cleanup = [

                        ["notes", noteId],

                        ["notes", rollbackId],

                        ...bulkIds.map(id => ["notes", id]),

                        ["documents", documentId],

                        ["progress", progressId],

                        ["progress", duplicateId],

                        ["profiles", testId]

                    ];

                    const errors = [];

                    for (const [store, id] of cleanup) {

                        try {

                            await db.remove(store, id);

                            assert(
                                await db.get(store, id) === undefined,
                                "Record still exists."
                            );

                        } catch (error) {

                            errors.push(
                                `${store}: ${error.message}`
                            );

                        }

                    }

                    assert(
                        errors.length === 0,
                        errors.join("; ")
                    );

                    return "Temporary records removed.";

                }
            );

            running = false;

        }

        lastReport = {

            timestamp: new Date().toISOString(),

            durationMs: Math.round(
                performance.now() - start
            ),

            total: results.length,

            passed: results.filter(
                item => item.status === "pass"
            ).length,

            failed: results.filter(
                item => item.status === "fail"
            ).length,

            results

        };

        console.table(results);

        console.log(
            "EduBot Database Test Report:",
            lastReport
        );

        return lastReport;

    }

    window.EduBotDBTest = Object.freeze({

        run,

        isRunning: () => running,

        getLastReport: () => lastReport

    });

    console.log(
        "EduBot Database Test Engine loaded."
    );

})();
