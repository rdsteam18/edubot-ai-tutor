import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadEduBotRuntime } from "./helpers/runtime.js";

// Loads the real production modules into an isolated VM context.
function loadLearningRuntime(history = [], completed = []) {
    const ctx = loadEduBotRuntime(["data.js", "quiz-data.js"]);
    vm.runInContext(`
        var appState = { completedTopics: new Set(${JSON.stringify(completed)}) };
        var quizHistory = ${JSON.stringify(history)};
        window.EduBotProfiles = {
            getActive: () => ({ name: "Asha", educationLevel: "School", preferredSubjects: ["Maths"], dailyGoal: 5 })
        };
    `, ctx);
    for (const f of ["integration.js", "personalization-engine.js", "search-engine.js"]) {
        vm.runInContext(require_(f), ctx, { filename: f });
    }
    return ctx;
}

import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "./helpers/runtime.js";
const require_ = f => fs.readFileSync(path.join(ROOT_DIR, f), "utf8");

function firstTopic(ctx, subject = "Maths") {
    return vm.runInContext(`({ ...courseData[${JSON.stringify(subject)}].Beginner[0] })`, ctx);
}

test("Personalization flags topics scored below 80% as weak and ranks them as high-priority revision", () => {
    const probe = loadLearningRuntime();
    const topic = firstTopic(probe);
    const ctx = loadLearningRuntime([
        { topicId: topic.id, score: 2, total: 5, date: "2026-12-01T10:00:00.000Z" }
    ], [topic.id]);
    const p = ctx.EduBotPersonalization;

    const weak = p.getWeakTopics();
    assert.equal(weak.length, 1);
    assert.equal(weak[0].topicId, topic.id);
    assert.equal(weak[0].percentage, 40);

    const recs = p.getRecommendations(6);
    assert.ok(recs.length > 0 && recs.length <= 6, "recommendations respect the limit");
    assert.equal(recs[0].topicId ?? recs[0].topic?.id, topic.id, "weak topic is recommended first");
    assert.equal(recs[0].category, "revision");
});

test("Personalization uses the latest attempt, so a later 100% clears a topic from weak list", () => {
    const probe = loadLearningRuntime();
    const topic = firstTopic(probe);
    const ctx = loadLearningRuntime([
        { topicId: topic.id, score: 1, total: 5, date: "2026-12-01T10:00:00.000Z" },
        { topicId: topic.id, score: 5, total: 5, date: "2026-12-02T10:00:00.000Z" }
    ], [topic.id]);
    assert.equal(ctx.EduBotPersonalization.getWeakTopics().length, 0);
});

test("Personalization ignores malformed or tampered quiz history entries", () => {
    const probe = loadLearningRuntime();
    const topic = firstTopic(probe);
    const ctx = loadLearningRuntime([
        { topicId: topic.id, score: 9, total: 5, date: "2026-12-01T10:00:00.000Z" },   // score > total
        { topicId: topic.id, score: -1, total: 5, date: "2026-12-01T10:00:00.000Z" },  // negative
        { topicId: topic.id, score: 1, total: 0, date: "2026-12-01T10:00:00.000Z" },   // zero total
        { topicId: 42, score: 1, total: 5, date: "2026-12-01T10:00:00.000Z" },         // non-string id
        null
    ]);
    assert.equal(ctx.EduBotPersonalization.getWeakTopics().length, 0);
    assert.doesNotThrow(() => ctx.EduBotPersonalization.getRecommendations(6));
});

test("Search engine finds curriculum topics, rejects empty queries, and treats regex metacharacters literally", () => {
    const ctx = loadLearningRuntime();
    const se = ctx.EduBotSearchEngine;
    const topic = firstTopic(ctx, "Science");

    const hit = se.search(topic.title, { limit: 10 });
    assert.ok(hit.total > 0, "known topic title returns results");
    assert.ok(hit.results.length <= 10, "limit respected");

    const empty = se.search("   ");
    assert.equal(empty.total, 0);
    assert.equal(empty.results.length, 0);
    for (const q of [".*", "(((", "[a-", "\\", "<script>alert(1)</script>"]) {
        assert.doesNotThrow(() => se.search(q), `query ${q} must not throw`);
    }
    const huge = se.search("a".repeat(10000), { limit: 5000 });
    assert.ok(huge.results.length <= 100, "limit is clamped to 100");
});

test("safeJsonParse rejects nested __proto__ / constructor keys but accepts normal JSON", () => {
    const ctx = loadLearningRuntime();
    const { safeJsonParse, hasDangerousKeys, escapeHTML } = ctx.EduBotIntegration;
    assert.throws(() => safeJsonParse('{"a":{"b":{"__proto__":{"polluted":1}}}}'));
    assert.throws(() => safeJsonParse('[{"constructor":{"prototype":{"x":1}}}]'));
    assert.equal(({}).polluted, undefined);
    const parsed = safeJsonParse('{"name":"Asha","n":[1,2]}');
    assert.equal(parsed.name, "Asha");
    assert.equal(JSON.stringify(parsed.n), "[1,2]");
    assert.equal(hasDangerousKeys({ ok: [{ fine: true }] }), false);
    assert.equal(escapeHTML(`"><img src=x onerror=alert(1)>`), "&quot;&gt;&lt;img src=x onerror=alert(1)&gt;");
    assert.equal(escapeHTML(null), "");
});
