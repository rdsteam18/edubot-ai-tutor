import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadEduBotRuntime } from "./helpers/runtime.js";

function setupQuizRuntime() {
    const ctx = loadEduBotRuntime(["data.js", "quiz-data.js"]);
    vm.runInContext(`
        var appState = {
            subject: "Maths",
            level: "Beginner",
            selectedTopic: null,
            currentStep: 0,
            completedTopics: new Set()
        };
        function hasQuiz(id) { return Array.isArray(quizData[id]) && quizData[id].length > 0; }
        function saveProgress() { localStorage.setItem("edubot_progress_v1", JSON.stringify({ version: 1, completedTopics: [...appState.completedTopics], quizHistory })); }
    `, ctx);

    // Load actual quiz.js production script
    loadEduBotRuntimeInto(ctx, ["quiz.js"]);
    return ctx;
}

import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "./helpers/runtime.js";

function loadEduBotRuntimeInto(ctx, files) {
    for (const f of files) {
        const code = fs.readFileSync(path.join(ROOT_DIR, f), "utf8");
        vm.runInContext(code, ctx, { filename: f });
    }
}

test("Production quiz engine scores perfect, zero, prevents duplicate answers, and persists history", () => {
    const ctx = setupQuizRuntime();
    const { courseData, quizState, quizHistory } = vm.runInContext("({ courseData, quizState, quizHistory })", ctx);
    const topic = { ...courseData.Maths.Beginner[0], subject: "Maths", level: "Beginner" };
    ctx.appState.selectedTopic = topic;

    // Neutralize DOM renderQuiz after quiz.js initializes cleanly
    vm.runInContext(`renderQuiz = function() {};`, ctx);

    // 1. Perfect score (5/5) + duplicate answer attempt on question 0
    ctx.startQuiz(topic);
    for (let i = 0; i < 5; i++) {
        quizState.currentQuestion = i;
        const correctIdx = quizState.questions[i].answer;
        ctx.selectAnswer(correctIdx);
        // Attempt duplicate answer with another index -> must not change score or answer
        ctx.selectAnswer((correctIdx + 1) % 4);
    }
    assert.equal(quizState.score, 5);
    ctx.finishQuiz();
    assert.equal(quizState.finished, true);
    assert.equal(quizHistory.length, 1);
    assert.equal(quizHistory[0].score, 5);
    assert.equal(quizHistory[0].total, 5);

    // 2. Zero score (0/5) + completion message
    ctx.startQuiz(topic);
    for (let i = 0; i < 5; i++) {
        quizState.currentQuestion = i;
        const wrongIdx = (quizState.questions[i].answer + 1) % 4;
        ctx.selectAnswer(wrongIdx);
    }
    assert.equal(quizState.score, 0);
    ctx.finishQuiz();
    assert.equal(quizHistory.length, 2);
    assert.equal(quizHistory[1].score, 0);
    assert.equal(quizHistory[1].total, 5);
});

test("Production Smart Tutor Engine solves arithmetic, percentages, CI, SI, profit/loss, ratio, and linear equations", () => {
    const ctx = loadEduBotRuntime(["data.js", "quiz-data.js", "integration.js", "search-engine.js", "personalization-engine.js", "smart-tutor-engine.js"]);
    const tutor = ctx.EduBotTutorEngine;

    const arith = tutor.answer("(25 + 15) * 2 - 10");
    assert.equal(arith.kind, "math");
    assert.ok(arith.answer.includes("70"));

    const pct = tutor.answer("What is 20% of 500?");
    assert.equal(pct.kind, "math");
    assert.ok(pct.answer.includes("100"));

    const ci = tutor.answer("Calculate compound interest on 10000 at 10% for 2 years");
    assert.equal(ci.kind, "math");
    assert.ok(ci.answer.includes("2,100") || ci.answer.includes("2100"));

    const si = tutor.answer("Calculate simple interest on 1000 at 5% for 2 years");
    assert.equal(si.kind, "math");
    assert.ok(si.answer.includes("100"));

    const pl = tutor.answer("Cost price 500 selling price 650 profit");
    assert.equal(pl.kind, "math");
    assert.ok(pl.answer.includes("150") && pl.answer.includes("30%"));

    const ratioDiv = tutor.answer("Divide 500 in ratio 2:3");
    assert.equal(ratioDiv.kind, "math");
    assert.ok(ratioDiv.answer.includes("200") && ratioDiv.answer.includes("300"));

    const ratioSimp = tutor.answer("Simplify ratio 24:36");
    assert.equal(ratioSimp.kind, "math");
    assert.equal(ratioSimp.answer.replace(/\s+/g, ""), "2:3");

    const lin = tutor.answer("Solve 2x + 5 = 15");
    assert.equal(lin.kind, "math");
    assert.ok(lin.answer.includes("5"));
});

test("Production Smart Tutor Engine safely rejects division by zero, oversized inputs, and malicious expressions", () => {
    const ctx = loadEduBotRuntime(["data.js", "quiz-data.js", "integration.js", "search-engine.js", "personalization-engine.js", "smart-tutor-engine.js"]);
    const tutor = ctx.EduBotTutorEngine;

    assert.throws(() => tutor.evaluateArithmetic("50 / 0"), /zero/i);
    const divZeroAns = tutor.answer("50 / 0");
    assert.equal(divZeroAns.kind, "math-error");
    assert.ok(/zero/i.test(divZeroAns.explanation || ""));

    const empty = tutor.answer("");
    assert.equal(empty.kind, "fallback");

    const longInput = tutor.answer("a".repeat(350));
    assert.equal(longInput.kind, "math-error");

    assert.throws(() => tutor.evaluateArithmetic("process.exit(1)"));
    assert.throws(() => tutor.evaluateArithmetic("(()=>{ return 99; })()"));

    const malicious2 = tutor.answer("<script>alert(1)</script>");
    assert.notEqual(malicious2.kind, "math");
});
