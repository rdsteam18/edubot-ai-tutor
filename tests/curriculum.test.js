import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadEduBotRuntime } from "./helpers/runtime.js";

const ctx = loadEduBotRuntime(["data.js", "quiz-data.js"]);
const { courseData, subjectMeta, quizData } = vm.runInContext("({ courseData, subjectMeta, quizData })", ctx);

test("Curriculum contains 9 subjects, Beginner & Intermediate levels, and 36 unique topics", () => {
    const subjects = Object.keys(courseData);
    assert.equal(subjects.length, 9);

    const seenIds = new Set();
    let topicCount = 0;

    for (const subject of subjects) {
        assert.ok(subjectMeta[subject], `Missing subjectMeta for ${subject}`);
        assert.equal(typeof subjectMeta[subject].icon, "string");
        assert.equal(typeof subjectMeta[subject].description, "string");

        const levels = courseData[subject];
        assert.deepEqual(Object.keys(levels), ["Beginner", "Intermediate"]);

        for (const level of ["Beginner", "Intermediate"]) {
            const topics = levels[level];
            assert.equal(topics.length, 2, `${subject} ${level} should have 2 topics`);
            for (const topic of topics) {
                assert.ok(typeof topic.id === "string" && topic.id.length > 0);
                assert.ok(!seenIds.has(topic.id), `Duplicate topic ID: ${topic.id}`);
                seenIds.add(topic.id);
                topicCount++;
            }
        }
    }

    assert.equal(topicCount, 36);
});

test("Every curriculum topic has exactly 4 valid learning steps with non-empty explanations and examples", () => {
    let stepCount = 0;
    for (const [subject, levels] of Object.entries(courseData)) {
        for (const [level, topics] of Object.entries(levels)) {
            for (const topic of topics) {
                assert.ok(Array.isArray(topic.steps) && topic.steps.length === 4, `${topic.id} must have 4 steps`);
                assert.ok(typeof topic.title === "string" && topic.title.trim().length > 0);
                for (const step of topic.steps) {
                    assert.ok(typeof step.title === "string" && step.title.trim().length > 0, `${subject}/${level}/${topic.id} empty step title`);
                    assert.ok(typeof step.explanation === "string" && step.explanation.trim().length > 5, `${topic.id} empty explanation`);
                    assert.ok(typeof step.example === "string" && step.example.trim().length > 2, `${topic.id} empty example`);
                    stepCount++;
                }
            }
        }
    }
    assert.equal(stepCount, 144);
});

test("Every topic maps to 5 valid MCQs with 4 options, valid answer indexes, and zero orphan quizzes", () => {
    const topicIds = new Set();
    for (const levels of Object.values(courseData)) {
        for (const topics of Object.values(levels)) {
            for (const t of topics) topicIds.add(t.id);
        }
    }

    assert.equal(Object.keys(quizData).length, topicIds.size);

    let totalQuestions = 0;
    for (const topicId of topicIds) {
        const qs = quizData[topicId];
        assert.ok(Array.isArray(qs) && qs.length === 5, `${topicId} must have 5 MCQs`);
        for (const q of qs) {
            assert.ok(typeof q.question === "string" && q.question.trim().length > 3);
            assert.ok(Array.isArray(q.options) && q.options.length === 4);
            assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `Invalid answer index in ${topicId}`);
            assert.ok(typeof q.explanation === "string" && q.explanation.trim().length > 3);
            totalQuestions++;
        }
    }

    for (const key of Object.keys(quizData)) {
        assert.ok(topicIds.has(key), `Orphan quiz mapping: ${key}`);
    }
    assert.equal(totalQuestions, 180);
});
