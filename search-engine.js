// ==========================================
// EDUBOT 2.0 - UNIVERSAL SEARCH ENGINE
// ==========================================

(function () {
    "use strict";

    const records = new Map();

    const aliases = {
        ganit: "maths",
        math: "maths",
        mathematics: "maths",
        vigyan: "science",
        pratishat: "percentage",
        percent: "percentage",
        byaj: "interest",
        coding: "programming",
        ai: "artificial intelligence",
        computer: "computer science",
        grammar: "grammar",
        paisa: "money",
        bachat: "saving",
        paudhe: "plants",
        sharir: "body",
        "गणित": "maths",
        "विज्ञान": "science",
        "प्रतिशत": "percentage",
        "ब्याज": "interest",
        "पैसा": "money",
        "पौधे": "plants"
    };

    // NORMALIZE SEARCH TEXT

    function normalize(value) {

        return String(value ?? "")
            .normalize("NFKC")
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
            .replace(/\s+/g, " ")
            .trim();

    }

    function tokenize(value) {

        return normalize(value)
            .split(" ")
            .filter(Boolean);

    }

    // LEVENSHTEIN DISTANCE

    function distance(a, b) {

        let previous = Array.from(
            { length: b.length + 1 },
            (_, index) => index
        );

        for (let i = 1; i <= a.length; i++) {

            const current = [i];

            for (let j = 1; j <= b.length; j++) {

                current[j] = Math.min(

                    current[j - 1] + 1,

                    previous[j] + 1,

                    previous[j - 1] +
                    (a[i - 1] === b[j - 1] ? 0 : 1)

                );

            }

            previous = current;

        }

        return previous[b.length];

    }

    function fuzzyMatch(token, words) {

        if (token.length < 4) return false;

        const allowedErrors =
            token.length >= 7 ? 2 : 1;

        return words.some(word => {

            if (
                Math.abs(word.length - token.length)
                > allowedErrors
            ) {
                return false;
            }

            return distance(token, word)
                <= allowedErrors;

        });

    }

    // REGISTER SEARCHABLE RECORD

    function register(record) {

        if (
            !record ||
            !record.id ||
            !record.title ||
            !record.type
        ) {
            return false;
        }

        const item = {

            ...record,

            id: String(record.id),

            title: String(record.title),

            description:
                String(record.description ?? ""),

            subject:
                String(record.subject ?? ""),

            level:
                String(record.level ?? "")

        };

        item.titleText = normalize(item.title);

        item.searchText = normalize([

            item.title,
            item.subject,
            item.level,
            item.description,
            item.keywords || ""

        ].join(" "));

        item.words = [
            ...new Set(tokenize(item.searchText))
        ];

        records.set(item.id, item);

        return true;

    }

    // BUILD CURRICULUM INDEX

    function buildIndex() {

        records.clear();

        Object.entries(courseData).forEach(

            ([subject, levels]) => {

                const metadata =
                    subjectMeta[subject] || {};

                register({

                    id: `subject:${subject}`,

                    type: "subject",

                    title: subject,

                    subject,

                    description:
                        metadata.description ||
                        `Explore ${subject} lessons.`,

                    icon: metadata.icon || "📚"

                });

                Object.entries(levels).forEach(

                    ([level, topics]) => {

                        topics.forEach(topic => {

                            const steps =
                                Array.isArray(topic.steps)
                                    ? topic.steps
                                    : [];

                            if (!steps.length) return;

                            register({

                                id: `lesson:${topic.id}`,

                                type: "lesson",

                                title: topic.title,

                                subject,

                                level,

                                topicId: topic.id,

                                description:
                                    steps[0].explanation || "",

                                keywords: steps.map(step => [

                                    step.title,
                                    step.explanation,
                                    step.example

                                ].join(" ")).join(" "),

                                icon: "📖"

                            });

                            // INDEX INDIVIDUAL LESSON STEPS

                            steps.forEach((step, index) => {

                                register({

                                    id:
                                        `step:${topic.id}:${index}`,

                                    type: "step",

                                    title: step.title,

                                    subject,

                                    level,

                                    topicId: topic.id,

                                    topicTitle: topic.title,

                                    stepIndex: index,

                                    description:
                                        step.explanation || "",

                                    keywords:
                                        `${topic.title} ${step.example || ""}`,

                                    icon: "💡"

                                });

                            });

                            // INDEX QUIZ QUESTIONS

                            const questions =
                                quizData[topic.id] || [];

                            questions.forEach(

                                (question, index) => {

                                    register({

                                        id:
                                            `question:${topic.id}:${index}`,

                                        type: "question",

                                        title: question.question,

                                        subject,

                                        level,

                                        topicId: topic.id,

                                        topicTitle: topic.title,

                                        questionIndex: index,

                                        description:
                                            `Practice quiz: ${topic.title}`,

                                        keywords: [
                                            topic.title,
                                            ...(question.options || [])
                                        ].join(" "),

                                        icon: "📝"

                                    });

                                }

                            );

                        });

                    }

                );

            }

        );

        return records.size;

    }

    // QUERY EXPANSION

    function expandQuery(query) {

        const original = normalize(query);

        const expanded = tokenize(original)
            .map(word => aliases[word] || word)
            .join(" ");

        return [...new Set([original, expanded])]
            .filter(Boolean);

    }

    // SEARCH RELEVANCE SCORING

    function scoreRecord(record, query) {

        const tokens = tokenize(query);

        if (!tokens.length) return 0;

        let score = 0;

        for (const token of tokens) {

            if (record.titleText.includes(token)) {

                score += 25;

            } else if (
                record.searchText.includes(token)
            ) {

                score += 10;

            } else if (
                fuzzyMatch(token, record.words)
            ) {

                score += 3;

            } else {

                // Require every query token
                // to match the searchable record.

                return 0;

            }

        }

        if (record.titleText === query) {

            score += 100;

        } else if (
            record.titleText.startsWith(query)
        ) {

            score += 60;

        } else if (
            record.titleText.includes(query)
        ) {

            score += 40;

        } else if (
            record.searchText.includes(query)
        ) {

            score += 15;

        }

        if (record.type === "subject") score += 8;

        if (record.type === "lesson") score += 6;

        return score;

    }

    // CATEGORY FILTERING

    function matchesFilter(record, filter) {

        if (filter === "all") return true;

        if (filter === "lessons") {

            return (
                record.type === "lesson" ||
                record.type === "step"
            );

        }

        if (filter === "subjects") {

            return record.type === "subject";

        }

        if (filter === "questions") {

            return record.type === "question";

        }

        return record.type === filter;

    }

    // MAIN SEARCH FUNCTION

    function search(query, options = {}) {

        const text = normalize(
            String(query).slice(0, 120)
        );

        if (!text) {

            return {
                total: 0,
                results: []
            };

        }

        const filter = options.filter || "all";

        const limit = Math.max(
            1,
            Math.min(100, Number(options.limit) || 20)
        );

        const queries = expandQuery(text);

        const matches = [];

        records.forEach(record => {

            if (!matchesFilter(record, filter)) {
                return;
            }

            const score = Math.max(

                ...queries.map(value =>
                    scoreRecord(record, value)
                )

            );

            if (score > 0) {

                matches.push({
                    ...record,
                    score
                });

            }

        });

        matches.sort((a, b) =>

            b.score - a.score ||
            a.title.localeCompare(b.title)

        );

        return {

            total: matches.length,

            results: matches.slice(0, limit)

        };

    }

    function getRecord(id) {

        return records.get(id) || null;

    }

    function getStats() {

        const stats = {
            total: records.size
        };

        records.forEach(record => {

            stats[record.type] =
                (stats[record.type] || 0) + 1;

        });

        return stats;

    }

    // PUBLIC SEARCH API

    window.EduBotSearchEngine = Object.freeze({

        search,

        register,

        rebuild: buildIndex,

        getRecord,

        getStats,

        remove: id => records.delete(id)

    });

    const total = buildIndex();

    console.log(
        `EduBot Search Engine: ${total} records indexed.`
    );

})();
