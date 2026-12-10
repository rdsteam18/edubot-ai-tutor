import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadEduBotRuntime } from "./helpers/runtime.js";

function loadGamificationAndSecurityRuntime() {
    const ctx = loadEduBotRuntime(["data.js", "quiz-data.js", "integration.js"]);
    vm.runInContext(`
        var appState = { completedTopics: new Set() };
        var quizHistory = [];
        var activeStudent = {
            id: "student_1",
            name: "Aarav",
            avatar: "🧑‍💻",
            educationLevel: "College",
            course: "CS",
            language: "Hinglish",
            preferredSubjects: ["Maths"],
            dailyGoal: 5,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z"
        };
        var allStudents = [activeStudent];
        window.EduBotProfiles = {
            initialize: async () => true,
            getActive: () => activeStudent,
            getActiveId: () => activeStudent?.id || null,
            list: async () => allStudents,
            getEducationLevels: () => ["School", "College", "Independent Learner"],
            getLanguages: () => ["English", "Hindi", "Hinglish"],
            getGoals: () => [3, 5, 10],
            getMaxProfiles: () => 20,
            validate: p => ({ ...p })
        };
        window.EduBotPersonalization = {
            getDashboardMetrics: () => ({ currentStreak: 1, streakActive: false, activityToday: 0, dailyGoal: 5 })
        };
        window.EduBotProfileProgress = {
            getSnapshot: async pid => ({
                version: 1,
                profileId: pid,
                progress: { version: 1, completedTopics: [...appState.completedTopics], quizHistory: [...quizHistory], lastUpdated: new Date().toISOString() },
                dashboard: { version: 1, studentName: activeStudent.name, dailyGoal: 5, lastLesson: null, activities: 0, activeDates: [], dailyRecords: {} }
            }),
            getMigrationStatus: async () => ({ ownerProfileId: null })
        };
        window.EduBotProgressBridge = {
            flush: async () => true,
            getStatus: () => ({ ready: true, switching: false, ownerId: activeStudent.id })
        };
    `, ctx);
    return ctx;
}

import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "./helpers/runtime.js";

function attachFiles(ctx, files) {
    for (const f of files) {
        vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, f), "utf8"), ctx, { filename: f });
    }
}

test("Gamification validates level boundaries, prevents duplicate XP events, and awards achievements accurately", async () => {
    const ctx = loadGamificationAndSecurityRuntime();
    attachFiles(ctx, ["gamification-engine.js"]);
    const gam = ctx.EduBotGamification;

    assert.equal(gam.getLevelInfo(0).level, 1);
    assert.equal(gam.getLevelInfo(99).level, 1);
    assert.equal(gam.getLevelInfo(100).level, 2);
    assert.equal(gam.getLevelInfo(250).level, 3);
    assert.equal(gam.getLevelInfo(4000).level, 7);
    assert.equal(gam.getLevelInfo(4000).isMax, true);

    const pid = ctx.activeStudent.id;
    await ctx.EduBotDB.put("profiles", ctx.activeStudent);

    // Complete math-addition -> reconcileProfile awards +20 XP once; second reconcile awards 0 duplicate XP
    ctx.appState.completedTopics.add("math-addition");
    await gam.reconcileProfile(pid, { suppressToast: true });
    await gam.reconcileProfile(pid, { suppressToast: true });

    const summary = await gam.getProfileSummary(pid);
    assert.equal(summary.totalXp, 20);
    const firstStep = summary.badgeProgress.find(b => b.id === "first_step");
    assert.ok(firstStep && firstStep.unlocked, "First Step badge should unlock after completing math-addition");

    // Duplicate competition ranked/XP check on same period ID
    const compRec = {
        id: "comp_daily_1",
        profileId: pid,
        mode: "daily",
        ranked: true,
        challengePeriod: gam.localDateKey(),
        correctCount: 8,
        questionCount: 10,
        accuracy: 80,
        status: "completed"
    };
    await gam.recordCompetitionReward(pid, compRec);
    const afterFirstDaily = (await gam.getProfileSummary(pid)).totalXp;
    await gam.recordCompetitionReward(pid, compRec);
    const afterDupDaily = (await gam.getProfileSummary(pid)).totalXp;
    assert.equal(afterFirstDaily, 70);
    assert.equal(afterDupDaily, 70);
});

test("Security helpers escape XSS payloads, reject prototype-pollution JSON keys, and sanitize filenames", () => {
    const ctx = loadGamificationAndSecurityRuntime();
    const integ = ctx.EduBotIntegration;

    const escaped = integ.escapeHTML('<script>alert("xss")</script><img src=x onerror=alert(1)>');
    assert.ok(!escaped.includes("<script>") && !escaped.includes("<img"));
    assert.ok(escaped.includes("&lt;script&gt;") && escaped.includes("&quot;xss&quot;"));

    // Prototype pollution payloads must be rejected
    assert.throws(() => integ.safeJsonParse('{"__proto__":{"polluted":true}}'), /Unsafe JSON key/);
    assert.throws(() => integ.safeJsonParse('{"nested":{"constructor":{"prototype":{"x":1}}}}'), /Unsafe JSON key/);
    assert.equal(integ.hasDangerousKeys({ normal: 1, nested: { a: 2 } }), false);

    // Path traversal & invalid filename characters sanitized
    assert.equal(integ.sanitizeFileName("../../etc/passwd?bad*name.pdf"), "passwd_bad_name.pdf");
    assert.equal(integ.sanitizeFileName("..."), "edubot-file");
});

test("Backup engine rejects malformed payloads, ownership mismatches, and prototype pollution", async () => {
    const ctx = loadGamificationAndSecurityRuntime();
    attachFiles(ctx, ["backup-engine.js"]);
    const bkp = ctx.EduBotBackup;

    assert.throws(() => bkp.validateBackup(null), /Invalid backup structure/);
    assert.throws(() => bkp.validateBackup({ format: "OTHER", version: 1 }), /not an EduBot backup/);

    await ctx.EduBotDB.put("profiles", ctx.activeStudent);
    const valid = await bkp.buildBackup("student_1");
    assert.equal(valid.records.length, 1);

    // Ownership tampering rejected
    const tampered = JSON.parse(JSON.stringify(valid));
    tampered.records[0].learning.profileId = "other_student";
    assert.throws(() => bkp.validateBackup(tampered), /ownership mismatch/i);

    // Prototype pollution key injection via raw JSON File rejected
    const pollutedJson = JSON.stringify(valid).replace('"format":', '"__proto__":{"isAdmin":true},"format":');
    const maliciousFile = new File([pollutedJson], "bad.json", { type: "application/json" });
    await assert.rejects(() => bkp.readFile(maliciousFile), /Unsafe JSON/);
});

test("PDF Studio and Photo Solver reject empty, oversized, wrong-extension, and fake magic-byte files", async () => {
    const ctx = loadGamificationAndSecurityRuntime();
    attachFiles(ctx, ["smart-tutor-engine.js", "pdf-studio.js", "photo-solver.js"]);

    // PDF validation: wrong extension, invalid magic bytes, empty size, oversized mock file
    const notPdfExt = new File(["%PDF-1.4\n"], "hack.html", { type: "text/html" });
    const resExt = await ctx.EduBotPDFStudio.validatePdfFile(notPdfExt);
    assert.equal(resExt.ok, false);

    const fakePdfMagic = new File(["<html><script>alert(1)</script></html>"], "fake.pdf", { type: "application/pdf" });
    const resMagic = await ctx.EduBotPDFStudio.validatePdfFile(fakePdfMagic);
    assert.equal(resMagic.ok, false);

    const emptyPdf = new File([], "empty.pdf", { type: "application/pdf" });
    const resEmpty = await ctx.EduBotPDFStudio.validatePdfFile(emptyPdf);
    assert.equal(resEmpty.ok, false);

    const oversizedPdf = { name: "huge.pdf", type: "application/pdf", size: 11 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) };
    const resHuge = await ctx.EduBotPDFStudio.validatePdfFile(oversizedPdf);
    assert.equal(resHuge.ok, false);

    const validPdf = new File(["%PDF-1.4\n1 0 obj<<>>endobj\n"], "notes.pdf", { type: "application/pdf" });
    const resOk = await ctx.EduBotPDFStudio.validatePdfFile(validPdf);
    assert.equal(resOk.ok, true);

    // Photo Solver rejects SVG/HTML, unsupported MIME, oversized, and fake magic bytes
    const svgImg = new File(["<svg><script>alert(1)</script></svg>"], "xss.svg", { type: "image/svg+xml" });
    assert.equal((await ctx.EduBotPhotoSolver.validateAndLoadImage(svgImg)).ok, false);

    const oversizedImg = { name: "huge.png", type: "image/png", size: 6 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) };
    assert.equal((await ctx.EduBotPhotoSolver.validateAndLoadImage(oversizedImg)).ok, false);

    const fakeImg = new File(["NOT_A_PNG_FILE_CONTENT"], "pic.png", { type: "image/png" });
    assert.equal((await ctx.EduBotPhotoSolver.validateAndLoadImage(fakeImg)).ok, false);
});
