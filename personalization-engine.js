(function () {
    "use strict";

    if (window.EduBotPersonalization) return;

    const EDUCATION_PREFERENCES = {
        "School": [
            "Maths",
            "Science",
            "English",
            "Social Science",
            "Computer Science"
        ],

        "College": [
            "Computer Science",
            "Maths",
            "AI & Technology",
            "Communication Skills",
            "Financial Literacy"
        ],

        "Independent Learner": [
            "Computer Science",
            "Financial Literacy",
            "Communication Skills",
            "Logical Reasoning",
            "AI & Technology"
        ]
    };

    function getTopics() {

        return Object.entries(courseData).flatMap(
            ([subject, levels]) =>
                Object.entries(levels).flatMap(
                    ([level, topics]) =>
                        topics
                            .filter(topic =>
                                Array.isArray(topic.steps) &&
                                topic.steps.length > 0
                            )
                            .map(topic => ({
                                ...topic,
                                subject,
                                level
                            }))
                )
        );

    }

    function getProfile() {

        return window.EduBotProfiles?.getActive() || {
            name: "Student",
            avatar: "👨‍🎓",
            educationLevel: "Independent Learner",
            preferredSubjects: [],
            dailyGoal: 5
        };

    }

    function getPreferredSubjects(profile = getProfile()) {

        const available = Object.keys(courseData);

        const selected = Array.isArray(
            profile.preferredSubjects
        )
            ? profile.preferredSubjects.filter(
                subject => available.includes(subject)
            )
            : [];

        if (selected.length) {
            return [...new Set(selected)];
        }

        return (
            EDUCATION_PREFERENCES[
                profile.educationLevel
            ] || EDUCATION_PREFERENCES[
                "Independent Learner"
            ]
        ).filter(subject => available.includes(subject));

    }

    function getLearningData() {

        const completed = new Set(
            appState.completedTopics
        );

        const history = quizHistory.filter(
            item =>
                item &&
                typeof item.topicId === "string" &&
                Number.isFinite(item.score) &&
                Number.isFinite(item.total) &&
                item.total > 0 &&
                item.score >= 0 &&
                item.score <= item.total
        );

        const latest = new Map();
        const best = new Map();
        const attempts = new Map();

        history.forEach(item => {

            const percentage = Math.round(
                item.score / item.total * 100
            );

            const result = {
                ...item,
                percentage
            };

            const previous = latest.get(item.topicId);

            if (
                !previous ||
                Date.parse(item.date) >=
                Date.parse(previous.date)
            ) {
                latest.set(item.topicId, result);
            }

            best.set(
                item.topicId,
                Math.max(
                    best.get(item.topicId) || 0,
                    percentage
                )
            );

            attempts.set(
                item.topicId,
                (attempts.get(item.topicId) || 0) + 1
            );

        });

        return {
            completed,
            history,
            latest,
            best,
            attempts
        };

    }

    function getSubjectAnalysis() {

        const data = getLearningData();
        const topics = getTopics();

        return Object.keys(courseData).map(subject => {

            const subjectTopics = topics.filter(
                topic => topic.subject === subject
            );

            const topicIds = new Set(
                subjectTopics.map(topic => topic.id)
            );

            const completed = subjectTopics.filter(
                topic => data.completed.has(topic.id)
            ).length;

            const history = data.history.filter(
                item => topicIds.has(item.topicId)
            );

            const correct = history.reduce(
                (sum, item) => sum + item.score,
                0
            );

            const questions = history.reduce(
                (sum, item) => sum + item.total,
                0
            );

            const completion = subjectTopics.length
                ? Math.round(
                    completed / subjectTopics.length * 100
                )
                : 0;

            const accuracy = questions
                ? Math.round(correct / questions * 100)
                : null;

            // Estimated mastery is not an exam grade.
            // 40% lesson completion + 60% quiz accuracy.

            const mastery = accuracy === null
                ? null
                : Math.round(
                    completion * 0.4 + accuracy * 0.6
                );

            let status = "Not started";

            if (completed || history.length) {

                if (accuracy === null) {
                    status = "Practice pending";
                } else if (mastery >= 80) {
                    status = "Strong";
                } else if (mastery >= 60) {
                    status = "Improving";
                } else {
                    status = "Needs practice";
                }

            }

            return {
                subject,
                totalTopics: subjectTopics.length,
                completed,
                completion,
                accuracy,
                mastery,
                attempts: history.length,
                status
            };

        });

    }

    function getWeakTopics() {

        const data = getLearningData();

        return getTopics()
            .filter(topic => {

                const result = data.latest.get(topic.id);

                return result &&
                    result.percentage < 80;

            })
            .map(topic => ({

                topicId: topic.id,

                title: topic.title,

                subject: topic.subject,

                level: topic.level,

                percentage:
                    data.latest.get(topic.id).percentage,

                bestScore:
                    data.best.get(topic.id),

                attempts:
                    data.attempts.get(topic.id),

                priority:
                    data.latest.get(topic.id).percentage < 60
                        ? "high"
                        : "medium"

            }))
            .sort(
                (a, b) => a.percentage - b.percentage
            );

    }

    function getResumePosition() {

        try {

            const raw = localStorage.getItem(
                "edubot_dashboard_v1"
            );

            const dashboard = JSON.parse(
                raw || "{}"
            );

            const lesson = dashboard.lastLesson;

            if (!lesson || lesson.completed) {
                return null;
            }

            const topic = getTopics().find(
                item => item.id === lesson.topicId
            );

            if (!topic) return null;

            const step = Math.max(
                0,
                Math.min(
                    Number.isInteger(lesson.step)
                        ? lesson.step
                        : 0,
                    topic.steps.length - 1
                )
            );

            return {
                topicId: topic.id,
                title: topic.title,
                subject: topic.subject,
                level: topic.level,
                step,
                totalSteps: topic.steps.length
            };

        } catch (error) {

            console.warn(
                "Unable to read resume position.",
                error
            );

            return null;

        }

    }

    function getRecommendations(limit = 6) {

        const profile = getProfile();
        const preferred = getPreferredSubjects(profile);
        const data = getLearningData();
        const resume = getResumePosition();

        const recommendations = [];

        getTopics().forEach(topic => {

            const result = data.latest.get(topic.id);

            const completed = data.completed.has(
                topic.id
            );

            const preferredIndex = preferred.indexOf(
                topic.subject
            );

            const preferenceBonus = preferredIndex >= 0
                ? Math.max(1, 10 - preferredIndex)
                : 0;

            let score = 0;
            let reason = "";
            let action = "learn";
            let step = 0;
            let category = "learn";

            if (result && result.percentage < 60) {

                score = 100 + (60 - result.percentage);
                reason = "High-priority revision";
                category = "revision";

            } else if (
                resume &&
                resume.topicId === topic.id
            ) {

                score = 95;
                reason = "Continue your unfinished lesson";
                category = "resume";
                step = resume.step;

            } else if (
                result &&
                result.percentage < 80
            ) {

                score = 80 + (80 - result.percentage);
                reason = "Additional practice recommended";
                category = "revision";

            } else if (
                completed &&
                !result &&
                hasQuiz(topic.id)
            ) {

                score = 70;
                reason = "Lesson completed. Quiz pending.";
                action = "quiz";
                category = "practice";

            } else if (!completed) {

                score = 40 + preferenceBonus;

                if (topic.level === "Beginner") {
                    score += 5;
                }

                reason = preferredIndex >= 0
                    ? "Matches your preferred subjects"
                    : "Explore a new topic";

            } else {

                return;

            }

            recommendations.push({
                topicId: topic.id,
                title: topic.title,
                subject: topic.subject,
                level: topic.level,
                score,
                reason,
                action,
                step,
                category
            });

        });

        if (!recommendations.length) {

            getTopics()
                .filter(topic => hasQuiz(topic.id))
                .forEach(topic => {

                    const percentage =
                        data.latest.get(topic.id)
                            ?.percentage ?? 0;

                    recommendations.push({
                        topicId: topic.id,
                        title: topic.title,
                        subject: topic.subject,
                        level: topic.level,
                        score: 100 - percentage,
                        reason: "Refresh your knowledge",
                        action: "quiz",
                        step: 0,
                        category: "practice"
                    });

                });

        }

        return recommendations
            .sort((a, b) => b.score - a.score)
            .slice(
                0,
                Math.max(
                    1,
                    Math.min(36, Number(limit) || 6)
                )
            );

    }

    function getLearningInsights() {

        const data = getLearningData();
        const subjects = getSubjectAnalysis();

        const correct = data.history.reduce(
            (sum, item) => sum + item.score,
            0
        );

        const questions = data.history.reduce(
            (sum, item) => sum + item.total,
            0
        );

        const attemptedSubjects = subjects.filter(
            subject => subject.mastery !== null
        );

        const strongest = [...attemptedSubjects].sort(
            (a, b) => b.mastery - a.mastery
        )[0] || null;

        const weakest = [...attemptedSubjects].sort(
            (a, b) => a.mastery - b.mastery
        )[0] || null;

        return {
            completedTopics: data.completed.size,
            totalTopics: getTopics().length,
            quizAttempts: data.history.length,
            accuracy: questions
                ? Math.round(correct / questions * 100)
                : null,
            strongestSubject: strongest,
            weakestSubject: weakest,
            weakTopics: getWeakTopics().length,
            streak:
                window.EduBotDashboard?.getStreak() || 0,
            dailyActivity:
                window.EduBotDashboard?.getDailyCount() || 0
        };

    }

    function openRecommendation(recommendation) {

        if (!recommendation) return false;

        const topic = getTopics().find(
            item => item.id === recommendation.topicId
        );

        if (!topic) return false;

        if (
            quizState.topic &&
            !quizState.finished &&
            quizState.answers.length > 0
        ) {

            const confirmed = window.confirm(
                "You have an unfinished quiz. " +
                "Leave this attempt and continue?"
            );

            if (!confirmed) return false;

            quizState.topic = null;
            quizState.questions = [];
            quizState.currentQuestion = 0;
            quizState.answers = [];
            quizState.score = 0;
            quizState.finished = false;

        }

        appState.subject = topic.subject;
        appState.level = topic.level;

        renderSubjects();

        levelButtons.forEach(button => {

            const selected =
                button.dataset.level === topic.level;

            button.classList.toggle(
                "selected",
                selected
            );

            button.setAttribute(
                "aria-pressed",
                String(selected)
            );

        });

        renderTopics();

        if (
            recommendation.action === "quiz" &&
            hasQuiz(topic.id)
        ) {

            appState.selectedTopic = topic;
            appState.currentStep = 0;

            startQuiz(topic);

        } else {

            openTopic(topic);

            appState.currentStep = Math.max(
                0,
                Math.min(
                    Number.isInteger(recommendation.step)
                        ? recommendation.step
                        : 0,
                    topic.steps.length - 1
                )
            );

            renderLesson();

        }

        return true;

    }

    window.EduBotPersonalization = Object.freeze({
        getProfile,
        getTopics,
        getPreferredSubjects,
        getSubjectAnalysis,
        getWeakTopics,
        getResumePosition,
        getRecommendations,
        getLearningInsights,
        openRecommendation
    });

    console.log(
        "EduBot Personalization Engine loaded."
    );

})();
