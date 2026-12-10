import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT_DIR, loadEduBotRuntime } from "./helpers/runtime.js";

function setupFullProductivityRuntime() {
    const ctx = loadEduBotRuntime(["data.js", "quiz-data.js", "integration.js"]);
    vm.runInContext(`
        var appState = { completedTopics: new Set() };
        var quizHistory = [];
        var studentA = {
            id: "student_a",
            name: "Aarav",
            avatar: "🧑‍💻",
            educationLevel: "College",
            course: "B.Tech CS",
            language: "Hinglish",
            preferredSubjects: ["Maths", "Science"],
            dailyGoal: 5,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z"
        };
        var studentB = {
            id: "student_b",
            name: "Riya",
            avatar: "👩‍🎓",
            educationLevel: "School",
            course: "Class 10",
            language: "English",
            preferredSubjects: ["English"],
            dailyGoal: 3,
            createdAt: "2026-12-02T00:00:00.000Z",
            updatedAt: "2026-12-02T00:00:00.000Z"
        };
        var currentStudent = studentA;
        var snapshots = {
            student_a: {
                version: 1,
                profileId: "student_a",
                progress: { version: 1, completedTopics: [], quizHistory: [], lastUpdated: new Date().toISOString() },
                dashboard: { version: 1, studentName: "Aarav", dailyGoal: 5, lastLesson: null, activities: [], activeDates: [], dailyRecords: {} }
            },
            student_b: {
                version: 1,
                profileId: "student_b",
                progress: { version: 1, completedTopics: [], quizHistory: [], lastUpdated: new Date().toISOString() },
                dashboard: { version: 1, studentName: "Riya", dailyGoal: 3, lastLesson: null, activities: [], activeDates: [], dailyRecords: {} }
            }
        };
        window.EduBotProfiles = {
            initialize: async () => true,
            getActive: () => currentStudent,
            getActiveId: () => currentStudent?.id || null,
            list: async () => [studentA, studentB],
            getEducationLevels: () => ["School", "College", "Independent Learner"],
            getLanguages: () => ["English", "Hindi", "Hinglish"],
            getGoals: () => [3, 5, 10],
            getMaxProfiles: () => 20,
            validate: p => ({ ...p })
        };
        window.EduBotPersonalization = {
            getRecommendations: () => [],
            getDashboardMetrics: () => ({ currentStreak: 1, streakActive: false, activityToday: 0, dailyGoal: 5 })
        };
        window.EduBotProfileProgress = {
            getSnapshot: async pid => {
                if (pid === currentStudent.id) {
                    return {
                        version: 1,
                        profileId: pid,
                        progress: { version: 1, completedTopics: [...appState.completedTopics], quizHistory: [...quizHistory], lastUpdated: new Date().toISOString() },
                        dashboard: snapshots[pid].dashboard
                    };
                }
                return snapshots[pid];
            },
            getMigrationStatus: async () => ({ ownerProfileId: null })
        };
        window.EduBotProgressBridge = {
            flush: async () => true,
            getStatus: () => ({ ready: true, switching: false, ownerId: currentStudent.id })
        };
    `, ctx);

    const modules = [
        "study-planner.js",
        "focus-tools.js",
        "my-notes.js",
        "certificates.js",
        "backup-engine.js"
    ];
    for (const f of modules) {
        vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, f), "utf8"), ctx, { filename: f });
    }
    return ctx;
}

test("Study Planner accurately handles leap years and dynamic overdue logic", () => {
    const ctx = setupFullProductivityRuntime();
    const planner = ctx.EduBotPlanner;

    assert.equal(planner.getDaysInMonth(2024, 1), 29);
    assert.equal(planner.getDaysInMonth(2023, 1), 28);
    assert.equal(planner.getDaysInMonth(2000, 1), 29);
    assert.equal(planner.getDaysInMonth(1900, 1), 28);

    assert.equal(planner.isOverdue({ dueDate: "2026-12-09", status: "pending" }, "2026-12-10", "12:00"), true);
    assert.equal(planner.isOverdue({ dueDate: "2026-12-09", status: "completed" }, "2026-12-10", "12:00"), false);
    assert.equal(planner.isOverdue({ dueDate: "2026-12-10", dueTime: "09:00", status: "pending" }, "2026-12-10", "12:00"), true);
    assert.equal(planner.isOverdue({ dueDate: "2026-12-10", dueTime: "15:00", status: "pending" }, "2026-12-10", "12:00"), false);
});

test("Focus Tools analytics count study sessions while strictly excluding breaks", async () => {
    const ctx = setupFullProductivityRuntime();
    await ctx.EduBotDB.put("profiles", ctx.studentA);

    const today = new Date().toISOString().slice(0, 10);
    await ctx.EduBotDB.add("studySessions", {
        id: "sess_study_1",
        profileId: "student_a",
        mode: "pomodoro",
        isBreak: false,
        subject: "Maths",
        plannedDurationMs: 25 * 60000,
        actualDurationMs: 25 * 60000,
        date: today,
        startedAt: new Date(Date.now() - 25 * 60000).toISOString(),
        endedAt: new Date().toISOString()
    });
    await ctx.EduBotDB.add("studySessions", {
        id: "sess_break_1",
        profileId: "student_a",
        mode: "break",
        isBreak: true,
        subject: "Maths",
        plannedDurationMs: 10 * 60000,
        actualDurationMs: 10 * 60000,
        date: today,
        startedAt: new Date(Date.now() - 10 * 60000).toISOString(),
        endedAt: new Date().toISOString()
    });

    const todayMins = await ctx.EduBotFocus.getTodayMinutes("student_a");
    assert.equal(todayMins, 25);
});

test("Certificates strictly require 100% completion and >=80% best quiz average, and prevent duplicates", async () => {
    const ctx = setupFullProductivityRuntime();
    await ctx.EduBotDB.put("profiles", ctx.studentA);

    // 1. Complete 4 Maths topics but score avg 75% (< 80%) -> ineligible
    const mathsIds = ["math-addition", "math-multiplication", "math-percentages", "math-interest"];
    mathsIds.forEach((id, i) => {
        ctx.appState.completedTopics.add(id);
        ctx.quizHistory.push({ topicId: id, score: i < 3 ? 4 : 3, total: 5, percentage: i < 3 ? 80 : 60, completedAt: new Date().toISOString() });
    });
    let elig = await ctx.EduBotCertificates.evaluateEligibility("student_a");
    let maths = elig.find(e => e.certKey === "subject:Maths");
    assert.equal(maths.eligible, false);
    assert.equal(maths.quizAverage, 75);

    // 2. Retake 4th quiz with 5/5 (avg becomes 85% >= 80%) -> eligible
    ctx.quizHistory.push({ topicId: "math-interest", score: 5, total: 5, percentage: 100, completedAt: new Date().toISOString() });
    elig = await ctx.EduBotCertificates.evaluateEligibility("student_a");
    maths = elig.find(e => e.certKey === "subject:Maths");
    assert.equal(maths.eligible, true);
    assert.equal(maths.quizAverage, 85);

    const cert1 = await ctx.EduBotCertificates.issueCertificate("subject:Maths");
    const cert2 = await ctx.EduBotCertificates.issueCertificate("subject:Maths");
    assert.equal(cert1.id, cert2.id);
    const storedCerts = await ctx.EduBotDB.getProfileRecords("certificates", "student_a");
    assert.equal(storedCerts.length, 1);
});

test("Personal notes stay isolated from PDF document notes and backups preserve cross-profile separation", async () => {
    const ctx = setupFullProductivityRuntime();
    await ctx.EduBotDB.put("profiles", ctx.studentA);
    await ctx.EduBotDB.put("profiles", ctx.studentB);

    await ctx.EduBotDB.add("notes", {
        id: "note_pdf_1",
        profileId: "student_a",
        type: "pdf-note",
        documentId: "pdf_1",
        topicId: "pdf_1",
        text: "PDF secret annotation",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    });
    await ctx.EduBotDB.add("notes", {
        id: "note_personal_1",
        profileId: "student_a",
        type: "personal-note",
        title: "Personal Note 1",
        subject: "Maths",
        content: "Formula reminder",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    });

    const personalCountA = await ctx.EduBotNotes.getNoteCount("student_a");
    const personalCountB = await ctx.EduBotNotes.getNoteCount("student_b");
    assert.equal(personalCountA, 1);
    assert.equal(personalCountB, 0);

    // Build and inspect backup separation & additive restore
    const backup = await ctx.EduBotBackup.buildBackup("student_a", { includeFiles: true });
    assert.equal(backup.records[0].documentTools.notes.length, 1);
    assert.equal(backup.records[0].documentTools.notes[0].id, "note_pdf_1");
    assert.equal(backup.records[0].productivity.personalNotes.length, 1);
    assert.equal(backup.records[0].productivity.personalNotes[0].id, "note_personal_1");

    const imported = await ctx.EduBotBackup.importBackup(backup);
    assert.equal(imported.length, 1);
    const impId = imported[0].id;
    assert.notEqual(impId, "student_a");
    const impPersonalCount = await ctx.EduBotNotes.getNoteCount(impId);
    assert.equal(impPersonalCount, 1);

    // Delete imported profile cleans up all notes
    await ctx.EduBotBackup.deleteProfile(impId);
    const afterDelNotes = await ctx.EduBotDB.getProfileRecords("notes", impId);
    assert.equal(afterDelNotes.length, 0);
});
