// APPLICATION STATE

const appState = {
    subject: "Maths",
    level: "Beginner",
    selectedTopic: null,
    currentStep: 0,
    completedTopics: new Set()
};

// DOM ELEMENTS

const subjectGrid =
    document.getElementById("subject-grid");

const topicsList =
    document.getElementById("topics-list");

const topicDescription =
    document.getElementById("topic-description");

const lessonContent =
    document.getElementById("lesson-content");

const levelButtons =
    document.querySelectorAll(".level-card");

const navButtons =
    document.querySelectorAll(".nav-btn");

// NAVIGATION

function showPage(pageName) {

    const target =
        document.getElementById(`${pageName}-page`);

    if (!target) return;

    document.querySelectorAll(".page")
        .forEach(page => {
            page.hidden = true;
        });

    target.hidden = false;

    navButtons.forEach(button => {

        const active =
            button.dataset.page === pageName;

        button.classList.toggle("active", active);

        if (active) {
            button.setAttribute("aria-current", "page");
        } else {
            button.removeAttribute("aria-current");
        }

    });

    if (pageName === "home") {
        renderTopics();
    }

    if (pageName === "learn") {
        renderLesson();
    }

    if (pageName === "quiz") {
        renderQuiz();
    }

    window.scrollTo(0, 0);
}

navButtons.forEach(button => {

    button.addEventListener("click", () => {

        showPage(button.dataset.page);

    });

});

document.getElementById("back-home")
    .addEventListener("click", () => {
        showPage("home");
    });

// SUBJECT COUNTS

function updateCounts() {

    const subjects = Object.keys(courseData);

    let totalTopics = 0;

    subjects.forEach(subject => {

        Object.values(courseData[subject])
            .forEach(topics => {
                totalTopics += topics.length;
            });

    });

    document.getElementById("subject-count")
        .textContent = `✓ ${subjects.length} Subjects`;

    document.getElementById("topic-count")
        .textContent = `✓ ${totalTopics} Planned Topics`;
}

// SUBJECT SELECTION

function renderSubjects() {

    subjectGrid.innerHTML = "";

    Object.keys(courseData).forEach(subject => {

        const meta = subjectMeta[subject];

        const selected =
            appState.subject === subject;

        const button = document.createElement("button");

        button.className =
            `subject-card ${selected ? "selected" : ""}`;

        button.setAttribute(
            "aria-pressed",
            String(selected)
        );

        button.innerHTML = `
            <span class="subject-icon">
                ${meta.icon}
            </span>

            <strong>${subject}</strong>

            <small>${meta.description}</small>
        `;

        button.addEventListener("click", () => {

            appState.subject = subject;

            renderSubjects();
            renderTopics();

        });

        subjectGrid.appendChild(button);

    });
}

// LEVEL SELECTION

levelButtons.forEach(button => {

    button.addEventListener("click", () => {

        appState.level = button.dataset.level;

        levelButtons.forEach(item => {

            const selected = item === button;

            item.classList.toggle(
                "selected",
                selected
            );

            item.setAttribute(
                "aria-pressed",
                String(selected)
            );

        });

        renderTopics();

    });

});

// RENDER TOPICS

function renderTopics() {

    const topics =
        courseData[appState.subject][appState.level];

    topicDescription.textContent =
        `${appState.subject} • ${appState.level} • ${topics.length} Topics`;

    topicsList.innerHTML = "";

    topics.forEach((topic, index) => {

        const button = document.createElement("button");

        const ready =
            Array.isArray(topic.steps) &&
            topic.steps.length > 0;

        const completed =
            appState.completedTopics.has(topic.id);

        const attempts = quizHistory.filter(
            result => result.topicId === topic.id
        );

        const bestScore = attempts.length
            ? Math.max(...attempts.map(result => result.score))
            : null;

        button.className = "topic-card";
        button.disabled = !ready;

        let status = hasQuiz(topic.id)
            ? "Lesson + Quiz"
            : "Lesson";

        if (!ready) {

            status = "Content coming in Step 5";

        } else if (bestScore !== null) {

            status =
                `Best quiz score: ${bestScore}/5`;

            if (completed) {
                status = `✓ Completed · ${status}`;
            }

        } else if (completed) {

            status = "✓ Lesson completed";

        }

        button.innerHTML = `
            <span class="topic-number">

                ${completed
                    ? "✓"
                    : String(index + 1).padStart(2, "0")}

            </span>

            <span class="topic-info">

                <strong>${topic.title}</strong>

                <small>
                    ${appState.level} · ${status}
                </small>

            </span>

            <span class="topic-arrow">
                ${ready ? "→" : "🔒"}
            </span>
        `;

        button.addEventListener("click", () => {
            openTopic(topic);
        });

        topicsList.appendChild(button);

    });
}

// OPEN LESSON

function escapeSafeText(value) {
    if (window.EduBotIntegration?.escapeHTML) {
        return window.EduBotIntegration.escapeHTML(value);
    }
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[ch]));
}

/**
 * Open a curriculum topic inside the Learn view from step 1.
 * @param {object} topic Curriculum topic record.
 */
function openTopic(topic) {

    if (!topic.steps || !topic.steps.length) return;

    appState.selectedTopic = {
        ...topic,
        subject: appState.subject,
        level: appState.level
    };

    appState.currentStep = 0;

    showPage("learn");
}

// RENDER LESSON

function renderLesson() {

    const topic = appState.selectedTopic;

    if (!topic) {

        lessonContent.innerHTML = `
            <div class="empty-state">

                <div class="completion-icon">📖</div>

                <h2>Choose a lesson first</h2>

                <p>
                    Home page se subject aur topic select karo.
                </p>

                <button id="choose-topic"
                        class="btn-primary">
                    Explore Subjects
                </button>

            </div>
        `;

        document.getElementById("choose-topic")
            .addEventListener("click", () => {
                showPage("home");
            });

        return;
    }

    const index = appState.currentStep;
    const total = topic.steps.length;
    const step = topic.steps[index];

    const lastStep = index === total - 1;

    const progress = Math.round(
        ((index + 1) / total) * 100
    );

    lessonContent.innerHTML = `
        <div class="lesson-header">

            <span class="lesson-category">
                ${escapeSafeText(topic.subject)} · ${escapeSafeText(topic.level)}
            </span>

            <h2>${escapeSafeText(topic.title)}</h2>

            <p>${total} short learning steps</p>

        </div>

        <div class="progress-wrapper">

            <div class="progress-label">
                <span>Lesson progress</span>
                <span>${progress}%</span>
            </div>

            <div class="progress-track"
                 role="progressbar"
                 aria-label="Lesson progress"
                 aria-valuemin="0"
                 aria-valuemax="100"
                 aria-valuenow="${progress}">

                <div class="progress-fill"
                     style="width: ${progress}%">
                </div>

            </div>

        </div>

        <article class="lesson-card">

            <span class="lesson-step">
                STEP ${index + 1} OF ${total}
            </span>

            <h3>${escapeSafeText(step.title)}</h3>

            <p class="lesson-explanation">
                ${escapeSafeText(step.explanation)}
            </p>

            <div class="example-box">

                <strong>💡 Practical Example</strong>

                <p>${escapeSafeText(step.example)}</p>

            </div>

        </article>

        <div class="lesson-actions">

            <button id="prev-step"
                    class="btn-secondary"
                    ${index === 0 ? "disabled" : ""}>

                ← Previous

            </button>

            <button id="save-lesson-note"
                    type="button"
                    class="btn-secondary">

                🗒️ Save Note

            </button>

            <button id="next-step"
                    class="btn-primary">

                ${lastStep
                    ? "✓ Mark Complete"
                    : "Next Step →"}

            </button>

        </div>
    `;

    document.getElementById("prev-step")
        .addEventListener("click", previousStep);

    document.getElementById("save-lesson-note")
        ?.addEventListener("click", () => {
            window.EduBotNotes?.createFromLearning({
                title: `${topic.title} — Step ${index + 1}`,
                subject: topic.subject || appState.subject,
                topicId: topic.id,
                content: `${step.title}\n\n${step.explanation}\n\nPractical Example:\n${step.example}`
            });
        });

    document.getElementById("next-step")
        .addEventListener("click", nextStep);
}

// PREVIOUS STEP

function previousStep() {

    if (appState.currentStep > 0) {

        appState.currentStep--;

        renderLesson();

    }
}

// NEXT STEP

function nextStep() {

    const topic = appState.selectedTopic;

    if (!topic) return;

    if (appState.currentStep < topic.steps.length - 1) {

        appState.currentStep++;

        renderLesson();

    } else {

        completeLesson();

    }
}

// COMPLETE LESSON

function completeLesson() {

    const topic = appState.selectedTopic;

    appState.completedTopics.add(topic.id);

    const available = hasQuiz(topic.id);

    lessonContent.innerHTML = `
        <div class="completion-card">

            <div class="completion-icon">🎉</div>

            <h2>Lesson Completed!</h2>

            <p>
                Shabash! Tumne ${topic.title} ke
                saare ${topic.steps.length} steps
                complete kar liye.
            </p>

            <div class="completion-actions">

                <button id="start-topic-quiz"
                        class="btn-primary"
                        ${available ? "" : "disabled"}>

                    ${available
                        ? "Start Quiz →"
                        : "Quiz Coming Soon"}

                </button>

                <button id="review-lesson"
                        class="btn-secondary">

                    Review Lesson

                </button>

                <button id="return-home"
                        class="btn-secondary">

                    Explore More Topics

                </button>

            </div>

        </div>
    `;

    document.getElementById("start-topic-quiz")
        .addEventListener("click", () => {
            startQuiz(topic);
        });

    document.getElementById("review-lesson")
        .addEventListener("click", () => {

            appState.currentStep = 0;

            renderLesson();

        });

    document.getElementById("return-home")
        .addEventListener("click", () => {
            showPage("home");
        });
}

// INITIALIZE APPLICATION

updateCounts();
renderSubjects();
showPage("home");
