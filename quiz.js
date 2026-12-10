// QUIZ STATE

const quizState = {
    topic: null,
    questions: [],
    currentQuestion: 0,
    answers: [],
    score: 0,
    finished: false
};

// Results will be persisted in Step 4
const quizHistory = [];

const quizContent = document.getElementById("quiz-content");

// CHECK QUIZ AVAILABILITY

function hasQuiz(topicId) {
    return Array.isArray(quizData[topicId]) &&
        quizData[topicId].length === 5;
}

// SHUFFLE OPTIONS

function shuffleOptions(question) {
    const options = question.options.map((text, index) => ({
        text: text,
        correct: index === question.answer
    }));

    // Fisher-Yates shuffle
    for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [options[i], options[j]] =
            [options[j], options[i]];
    }

    return {
        question: question.question,
        options: options.map(option => option.text),
        answer: options.findIndex(option => option.correct),
        explanation: question.explanation
    };
}

// START QUIZ

/**
 * Initialize a 5-question shuffled topic quiz session and navigate to the Quiz view.
 * @param {object} topic Selected curriculum topic with steps and metadata.
 */
function startQuiz(topic) {
    if (!topic || !hasQuiz(topic.id)) {
        showPage("quiz");
        return;
    }

    quizState.topic = topic;

    quizState.questions =
        quizData[topic.id].map(shuffleOptions);

    quizState.currentQuestion = 0;
    quizState.answers = [];
    quizState.score = 0;
    quizState.finished = false;

    showPage("quiz");
}

// RENDER QUIZ PAGE

function renderQuiz() {

    // No quiz started yet
    if (!quizState.topic) {
        renderQuizWelcome();
        return;
    }

    // Show final result
    if (quizState.finished) {
        renderQuizResult();
        return;
    }

    const index = quizState.currentQuestion;
    const total = quizState.questions.length;
    const question = quizState.questions[index];

    const selected = quizState.answers[index];
    const answered = selected !== undefined;

    const progress = Math.round(
        quizState.answers.length / total * 100
    );

    quizContent.innerHTML = `
        <div class="lesson-header">

            <span class="lesson-category">
                ${quizState.topic.subject} ·
                ${quizState.topic.level}
            </span>

            <h2>Test Your Knowledge</h2>

            <p>${quizState.topic.title}</p>

        </div>

        <div class="progress-wrapper">

            <div class="progress-label">
                <span>Question ${index + 1} of ${total}</span>
                <span>Score: ${quizState.score}/${total}</span>
            </div>

            <div class="progress-track"
                 role="progressbar"
                 aria-label="Quiz progress"
                 aria-valuemin="0"
                 aria-valuemax="100"
                 aria-valuenow="${progress}">

                <div class="progress-fill"
                     style="width: ${progress}%">
                </div>

            </div>

        </div>

        <div class="quiz-card">

            <span class="lesson-step">
                QUESTION ${index + 1}
            </span>

            <h2 class="quiz-question">
                ${question.question}
            </h2>

            <div id="quiz-options"
                 class="quiz-options">
            </div>

            <div id="quiz-feedback"
                 role="status"
                 aria-live="polite">
            </div>

            <button id="next-question"
                    class="btn-primary quiz-next"
                    ${answered ? "" : "disabled"}>

                ${index === total - 1
                    ? "View Result"
                    : "Next Question →"}

            </button>

        </div>

        <button id="exit-quiz" class="back-button">
            ← Back to Lesson
        </button>
    `;

    renderOptions(question, selected, answered);

    if (answered) {
        renderFeedback(question, selected);
    }

    document.getElementById("next-question")
        .addEventListener("click", nextQuestion);

    document.getElementById("exit-quiz")
        .addEventListener("click", reviewQuizLesson);
}

// QUIZ WELCOME SCREEN

function renderQuizWelcome() {
    const topic = appState.selectedTopic;

    const available =
        topic && hasQuiz(topic.id);

    quizContent.innerHTML = `
        <div class="empty-state">

            <div class="completion-icon">📝</div>

            <h2>Ready to test yourself?</h2>

            <p>
                ${available
                    ? `Start the quiz for ${topic.title}.`
                    : "Home page se koi available lesson select karo."}
            </p>

            <button id="quiz-welcome-button"
                    class="btn-primary">

                ${available
                    ? "Start Quiz"
                    : "Explore Subjects"}

            </button>

        </div>
    `;

    document.getElementById("quiz-welcome-button")
        .addEventListener("click", () => {

            if (available) {
                startQuiz(topic);
            } else {
                showPage("home");
            }

        });
}

// DISPLAY ANSWER OPTIONS

function renderOptions(question, selected, answered) {

    const optionsContainer =
        document.getElementById("quiz-options");

    question.options.forEach((option, index) => {

        const button = document.createElement("button");

        button.className = "quiz-option";
        button.disabled = answered;
        button.setAttribute("aria-pressed", String(answered && index === selected));

        let statusIcon = "";

        if (answered) {

            if (index === question.answer) {
                button.classList.add("correct");
                statusIcon = "✓";
            } else if (index === selected) {
                button.classList.add("incorrect");
                statusIcon = "✕";
            }

        }

        button.innerHTML = `
            <span class="option-letter">
                ${String.fromCharCode(65 + index)}
            </span>

            <span class="option-text"></span>

            <span class="option-status">
                ${statusIcon}
            </span>
        `;

        button.querySelector(".option-text")
            .textContent = option;

        button.addEventListener("click", () => {
            selectAnswer(index);
        });

        optionsContainer.appendChild(button);
    });
}

// HANDLE ANSWER SELECTION

/**
 * Record an answer for the current question while preventing duplicate scoring.
 * @param {number} selectedIndex Selected option index (0-3).
 */
function selectAnswer(selectedIndex) {

    if (quizState.finished) return;

    const index = quizState.currentQuestion;

    // Prevent duplicate scoring
    if (quizState.answers[index] !== undefined) {
        return;
    }

    const question = quizState.questions[index];

    quizState.answers[index] = selectedIndex;

    if (selectedIndex === question.answer) {
        quizState.score++;
    }

    renderQuiz();
}

// INSTANT FEEDBACK

function renderFeedback(question, selectedIndex) {

    const correct = selectedIndex === question.answer;

    const feedback =
        document.getElementById("quiz-feedback");

    feedback.innerHTML = `
        <div class="feedback-box
                    ${correct ? "success" : "error"}">

            <strong>
                ${correct
                    ? "✓ Correct Answer!"
                    : "✕ Incorrect Answer"}
            </strong>

            ${correct ? "" : `
                <p>
                    Correct answer:
                    <strong>
                        ${question.options[question.answer]}
                    </strong>
                </p>
            `}

            <p>${question.explanation}</p>

        </div>
    `;
}

// NEXT QUESTION

function nextQuestion() {

    if (quizState.finished) return;

    const index = quizState.currentQuestion;

    if (quizState.answers[index] === undefined) {
        return;
    }

    if (index < quizState.questions.length - 1) {

        quizState.currentQuestion++;
        renderQuiz();

    } else {

        finishQuiz();

    }
}

// FINISH QUIZ

function finishQuiz() {

    if (quizState.finished) return;

    quizState.finished = true;

    const result = {
        topicId: quizState.topic.id,
        topicTitle: quizState.topic.title,
        subject: quizState.topic.subject,
        level: quizState.topic.level,
        score: quizState.score,
        total: quizState.questions.length,
        date: new Date().toISOString()
    };

    // Temporary history for Step 3
    quizHistory.push(result);

    renderQuizResult();
}

// FINAL RESULT SCREEN

function renderQuizResult() {

    const total = quizState.questions.length;
    const score = quizState.score;

    const percentage = Math.round(
        score / total * 100
    );

    const incorrect = total - score;

    let message;
    let recommendation;
    let emoji;

    if (score === total) {

        emoji = "🏆";
        message = "Outstanding! Perfect Score!";
        recommendation =
            `Shabash! ${score}/${total} — tumne is topic ko poori tarah master kar liya hai. Aise hi aage badhte raho aur next topic explore karo!`;

    } else if (percentage >= 80) {

        emoji = "🌟";
        message = "Excellent Work!";
        recommendation =
            `Bahut badhiya! ${score}/${total} ek strong score hai — tumhari understanding achhi hai. Bas ek chhoti si revision se full score bhi pakka ho jayega!`;

    } else if (percentage >= 60) {

        emoji = "👏";
        message = "Keep Practicing!";
        recommendation =
            "Galat answers ko review karo aur quiz dobara try karo.";

    } else {

        emoji = "📖";
        message = "Keep Learning!";
        recommendation =
            "Lesson dobara revise karo. Practice se improvement hoga.";

    }

    quizContent.innerHTML = `
        <div class="result-card">

            <div class="completion-icon">
                ${emoji}
            </div>

            <span class="lesson-step">
                QUIZ COMPLETED
            </span>

            <h2>${message}</h2>

            <p class="result-topic">
                ${quizState.topic.title}
            </p>

            <div class="score-ring"
                 style="--score-angle: ${percentage * 3.6}deg">

                <div class="score-inner">
                    <strong>${score}/${total}</strong>
                    <span>${percentage}%</span>
                </div>

            </div>

            <div class="result-stats">

                <div class="result-stat correct-stat">
                    <strong>${score}</strong>
                    <span>Correct</span>
                </div>

                <div class="result-stat incorrect-stat">
                    <strong>${incorrect}</strong>
                    <span>Incorrect</span>
                </div>

            </div>

            <div class="recommendation-box">
                <strong>💡 Recommended Next Step</strong>
                <p>${recommendation}</p>
            </div>

            <div class="completion-actions">

                <button id="retry-quiz"
                        class="btn-primary">
                    ↻ Retry Quiz
                </button>

                <button id="review-lesson-result"
                        class="btn-secondary">
                    Review Lesson
                </button>

                <button id="quiz-home"
                        class="btn-secondary">
                    Explore Topics
                </button>

            </div>

        </div>

        <div class="section answer-review">

            <h2>Answer Review</h2>

            <p class="section-description">
                Apni mistakes se seekho.
            </p>

            <div id="answer-review-list"></div>

        </div>
    `;

    renderAnswerReview();

    document.getElementById("retry-quiz")
        .addEventListener("click", () => {
            startQuiz(quizState.topic);
        });

    document.getElementById("review-lesson-result")
        .addEventListener("click", reviewQuizLesson);

    document.getElementById("quiz-home")
        .addEventListener("click", () => {
            showPage("home");
        });
}

// REVIEW ALL ANSWERS

function renderAnswerReview() {

    const container =
        document.getElementById("answer-review-list");

    quizState.questions.forEach((question, index) => {

        const selected = quizState.answers[index];
        const correct = selected === question.answer;

        const item = document.createElement("div");

        item.className =
            `review-item ${correct
                ? "review-correct"
                : "review-incorrect"}`;

        item.innerHTML = `
            <strong>
                ${correct ? "✓" : "✕"}
                ${index + 1}. ${question.question}
            </strong>

            <p>
                Your answer:
                ${question.options[selected]}
            </p>

            <p>
                Correct answer:
                ${question.options[question.answer]}
            </p>

            <small>${question.explanation}</small>
        `;

        container.appendChild(item);
    });
}

// RETURN TO ASSOCIATED LESSON

function reviewQuizLesson() {

    if (quizState.topic) {
        appState.selectedTopic = quizState.topic;
        appState.currentStep = 0;
    }

    showPage("learn");
}
