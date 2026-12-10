// ==========================================
// EDUBOT 2.0 - SMART TUTOR ENGINE (OFFLINE)
// ==========================================

(function () {
    "use strict";

    if (window.EduBotTutorEngine) return;

    const MAX_EXPR_LENGTH = 160;
    const MAX_NUMBER_ABS = 1e12;
    const MIN_CONFIDENCE = 18;

    const STOPWORDS = new Set([
        "a", "an", "the", "is", "are", "was", "were", "am", "be", "been",
        "in", "on", "at", "to", "for", "of", "by", "with", "from", "into",
        "and", "or", "but", "not", "this", "that", "these", "those", "it",
        "what", "which", "who", "how", "why", "where", "when", "does", "do",
        "did", "can", "could", "explain", "define", "teach", "tell", "give",
        "example", "please", "about", "me", "my", "your",
        "kya", "hai", "hain", "ka", "ki", "ke", "ko", "se", "par", "mein",
        "batao", "samjhao", "hota", "hoti", "mujhe", "karo"
    ]);

    // Verified topic formulas mapped strictly to matching curriculum topics.
    const VERIFIED_FORMULAS = Object.freeze({
        "math-percentages": [
            "Percentage = (Part / Whole) × 100",
            "X% of Value = (X / 100) × Value",
            "Discounted Price = Original Price − Discount"
        ],
        "math-interest": [
            "Simple Interest (SI) = (P × R × T) / 100",
            "Total Amount = Principal (P) + Simple Interest (SI)"
        ],
        "science-force": [
            "Speed = Distance / Time"
        ],
        "finance-saving": [
            "Remaining Savings = Income − Expenses"
        ]
    });

    const CONCEPT_PATTERNS = [
        /^(what is|what are|define|definition of|explain|tell me about|teach me|how does|how do|difference between|give an example of|give me an example of|mujhe samjhao|samjhao|kya hota hai|kya hai|example do|revision karao|revise|important points batao|important points of)\b/i,
        /\b(kya hota hai|kya hai|samjhao|batao|example do|explain please|in simple words)\b/i
    ];

    const PERSONAL_PATTERNS = [
        {
            intent: "weak",
            regex: /\b(weak|weakness|weakest|revise|revision|improve|score|struggling|kamzor|kya revise|help me revise)\b/i
        },
        {
            intent: "continue",
            regex: /\b(continue|resume|previous lesson|last lesson|where i left|pichhla|aage padho)\b/i
        },
        {
            intent: "quiz",
            regex: /\b(recommend.*quiz|which quiz|quiz suggest|practice quiz|test me|quiz du)\b/i
        },
        {
            intent: "study_next",
            regex: /\b(what should i study|study today|study next|kya padhu|recommend|next lesson|suggest topic|start today)\b/i
        }
    ];

    const TOPIC_EXTRA_KEYWORDS = Object.freeze({
        "math-addition": ["add", "addition", "subtract", "subtraction", "plus", "minus", "jod", "ghatana", "number line"],
        "math-multiplication": ["multiply", "multiplication", "table", "tables", "pahada", "product", "guna"],
        "math-percentages": ["percent", "percentage", "percentages", "pratishat", "discount", "off"],
        "math-interest": ["simple interest", "interest", "byaj", "principal", "rate", "time", "si"],
        "science-body": ["body", "heart", "lungs", "brain", "bones", "digestive", "sharir", "organs"],
        "science-plants": ["plant", "plants", "photosynthesis", "roots", "leaves", "stem", "flowers", "paudhe"],
        "science-force": ["force", "motion", "speed", "friction", "push", "pull", "distance", "time", "brakes"],
        "science-acids": ["acid", "acids", "base", "bases", "ph", "litmus", "neutralization", "lemon"],
        "english-grammar": ["noun", "nouns", "verb", "verbs", "grammar", "proper noun"],
        "english-conversation": ["conversation", "greeting", "polite", "thank you", "welcome", "please"],
        "english-tenses": ["tense", "tenses", "past", "present", "future", "habit", "ongoing"],
        "english-letter": ["letter", "formal letter", "leave letter", "subject line", "salutation", "yours faithfully"],
        "computer-basics": ["computer", "hardware", "software", "cpu", "ram", "ssd", "keyboard"],
        "computer-internet": ["internet", "browser", "url", "wifi", "wi-fi", "https", "network", "website"],
        "computer-python": ["python", "variable", "variables", "int", "float", "str", "bool", "data type", "coding"],
        "computer-loops": ["loop", "loops", "python loops", "for loop", "while loop", "range", "break", "continue", "iteration"],
        "social-india": ["india", "diversity", "culture", "garba", "himalayas", "kerala", "traditions"],
        "social-geography": ["geography", "map", "plateau", "deccan", "ocean", "directions", "continent"],
        "social-constitution": ["constitution", "samvidhan", "rights", "duty", "legislature", "judiciary", "equality"],
        "social-democracy": ["democracy", "loktantra", "election", "elections", "voting", "accountability"],
        "finance-money": ["money", "paisa", "needs", "wants", "exchange", "change", "spending"],
        "finance-saving": ["saving", "savings", "budget", "budgeting", "income", "expense", "emergency fund", "bachat"],
        "finance-banking": ["bank", "banking", "upi", "otp", "digital payment", "savings account"],
        "finance-investment": ["investment", "invest", "diversification", "risk", "time horizon", "returns"],
        "logic-patterns": ["pattern", "patterns", "number sequence", "series", "square"],
        "logic-analogy": ["analogy", "analogies", "relationship", "pair"],
        "logic-coding": ["coding decoding", "cipher", "shift", "reverse"],
        "logic-directions": ["direction sense", "north", "south", "east", "west", "left turn", "right turn"],
        "ai-intro": ["artificial intelligence", "ai", "training data", "machine learning", "classifier"],
        "ai-safety": ["digital safety", "password", "phishing", "two-factor", "2fa", "security"],
        "ai-prompts": ["prompt", "prompt engineering", "context", "constraint", "ai prompt"],
        "ai-ethics": ["ai ethics", "bias", "privacy", "transparency", "fairness", "human review"],
        "comm-intro": ["self introduction", "introduce", "greeting", "introduction"],
        "comm-listening": ["active listening", "listening", "paraphrase", "clarify", "summarize"],
        "comm-speaking": ["public speaking", "speech", "audience", "rehearse", "pause", "delivery"],
        "comm-interview": ["interview", "star method", "job description", "skills"]
    });

    function getAllTopics() {
        if (window.EduBotIntegration?.getTopics) {
            return window.EduBotIntegration.getTopics();
        }
        const list = [];
        Object.entries(courseData || {}).forEach(([subject, levels]) => {
            Object.entries(levels || {}).forEach(([level, topics]) => {
                (topics || []).forEach(topic => {
                    list.push({ ...topic, subject, level });
                });
            });
        });
        return list;
    }

    function normalizeText(value) {
        return String(value ?? "")
            .normalize("NFKC")
            .toLowerCase()
            .replace(/×/g, " * ")
            .replace(/÷/g, " / ")
            .replace(/[−–—]/g, "-")
            .replace(/\s+/g, " ")
            .trim();
    }

    function formatNum(num) {
        if (!Number.isFinite(num)) return String(num);
        if (Math.abs(num) > MAX_NUMBER_ABS) {
            throw new Error("Result is too large to display safely.");
        }
        if (Math.abs(num) < 1e-10) return "0";
        const rounded = Math.round(num * 1e6) / 1e6;
        return Number.isInteger(rounded)
            ? String(rounded)
            : String(parseFloat(rounded.toFixed(4)));
    }

    function parseStrictNumber(raw) {
        if (typeof raw !== "string" && typeof raw !== "number") return null;
        const cleaned = String(raw).replace(/[₹$,]/g, "").trim();
        if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
        const num = Number(cleaned);
        if (!Number.isFinite(num) || Math.abs(num) > MAX_NUMBER_ABS) return null;
        return num;
    }

    // ======================================
    // SAFE RESTRICTED ARITHMETIC PARSER
    // (No eval, no new Function)
    // ======================================

    function tokenizeMath(input) {
        const expr = input
            .replace(/×/g, "*")
            .replace(/÷/g, "/")
            .replace(/[−–]/g, "-")
            .trim();

        if (!expr || expr.length > MAX_EXPR_LENGTH) {
            throw new Error("Expression is empty or too long.");
        }
        if (!/^[\d.+\-*/()\s]+$/.test(expr)) {
            throw new Error("Unsupported characters in math expression.");
        }

        const tokens = [];
        let i = 0;

        while (i < expr.length) {
            const ch = expr[i];
            if (/\s/.test(ch)) {
                i++;
                continue;
            }
            if ("+-*/()".includes(ch)) {
                tokens.push({ type: "op", value: ch });
                i++;
                continue;
            }
            if (/\d|\./.test(ch)) {
                let numStr = "";
                let dots = 0;
                while (i < expr.length && /[\d.]/.test(expr[i])) {
                    if (expr[i] === ".") dots++;
                    if (dots > 1) throw new Error("Invalid decimal number.");
                    numStr += expr[i];
                    i++;
                }
                if (numStr === ".") throw new Error("Invalid decimal point.");
                const num = Number(numStr);
                if (!Number.isFinite(num) || Math.abs(num) > MAX_NUMBER_ABS) {
                    throw new Error("Number is out of allowed range.");
                }
                tokens.push({ type: "num", value: num });
                continue;
            }
            throw new Error("Invalid token in expression.");
        }

        return tokens;
    }

    function evaluateArithmetic(input) {
        const tokens = tokenizeMath(input);
        if (!tokens.length) throw new Error("Empty expression.");

        let pos = 0;
        let depth = 0;

        function peek() {
            return tokens[pos] || null;
        }

        function consume() {
            return tokens[pos++] || null;
        }

        function parseExpression() {
            let value = parseTerm();
            while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
                const op = consume().value;
                const right = parseTerm();
                value = op === "+" ? value + right : value - right;
                if (!Number.isFinite(value) || Math.abs(value) > MAX_NUMBER_ABS) {
                    throw new Error("Calculation exceeds safe limits.");
                }
            }
            return value;
        }

        function parseTerm() {
            let value = parseFactor();
            while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
                const op = consume().value;
                const right = parseFactor();
                if (op === "/") {
                    if (Math.abs(right) < 1e-12) {
                        throw new Error("Division by zero is not defined.");
                    }
                    value = value / right;
                } else {
                    value = value * right;
                }
                if (!Number.isFinite(value) || Math.abs(value) > MAX_NUMBER_ABS) {
                    throw new Error("Calculation exceeds safe limits.");
                }
            }
            return value;
        }

        function parseFactor() {
            const tok = peek();
            if (!tok) throw new Error("Incomplete mathematical expression.");

            if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
                consume();
                const val = parseFactor();
                return tok.value === "-" ? -val : val;
            }

            if (tok.type === "op" && tok.value === "(") {
                depth++;
                if (depth > 20) throw new Error("Parentheses nesting is too deep.");
                consume();
                const inner = parseExpression();
                const close = consume();
                if (!close || close.type !== "op" || close.value !== ")") {
                    throw new Error("Missing closing parenthesis.");
                }
                depth--;
                return inner;
            }

            if (tok.type === "num") {
                consume();
                return tok.value;
            }

            throw new Error("Unexpected symbol in expression.");
        }

        const result = parseExpression();
        if (pos !== tokens.length) {
            throw new Error("Unexpected trailing expression.");
        }
        return result;
    }

    function mathResponse({ title, given, method, substitution, steps, answer, topicId = null }) {
        return {
            kind: "math",
            conceptTitle: title,
            given,
            method,
            substitution,
            steps,
            answer,
            topicId,
            source: "Offline Deterministic Math Solver"
        };
    }

    function mathErrorResponse(title, message, hint) {
        return {
            kind: "math-error",
            conceptTitle: title,
            explanation: message,
            hint: hint || "Check numbers, operators, or missing values and try again.",
            source: "Offline Deterministic Math Solver"
        };
    }

    // ======================================
    // LINEAR EQUATION SOLVER (1 VARIABLE)
    // Supports patterns like: 2x + 5 = 15, -3x - 4 = 8, 2x + 3 = x + 9
    // ======================================

    function parseLinearSide(side) {
        const cleaned = side.replace(/\s+/g, "");
        if (!cleaned) throw new Error("Empty side in equation.");
        if (/[^a-zA-Z0-9.+\-]/.test(cleaned)) {
            throw new Error("Only +, -, numbers and one variable are supported in linear equations.");
        }

        const vars = cleaned.match(/[a-zA-Z]/g) || [];
        const uniqueVars = [...new Set(vars.map(v => v.toLowerCase()))];
        if (uniqueVars.length > 1) {
            throw new Error("Only equations in a single variable (like x) are supported.");
        }

        const tokens = cleaned.match(/[+-]?(?:\d+\.?\d*|\.\d+)?[a-zA-Z]?/g)?.filter(Boolean) || [];
        if (tokens.join("") !== cleaned) {
            throw new Error("Could not parse equation terms.");
        }

        let coeff = 0;
        let constant = 0;

        for (const term of tokens) {
            const varMatch = term.match(/^([+-]?(?:\d+\.?\d*|\.\d+)?)([a-zA-Z])$/);
            if (varMatch) {
                const rawCoeff = varMatch[1];
                let num;
                if (rawCoeff === "" || rawCoeff === "+") num = 1;
                else if (rawCoeff === "-") num = -1;
                else num = parseStrictNumber(rawCoeff);
                if (num === null) throw new Error("Invalid variable coefficient.");
                coeff += num;
            } else {
                const num = parseStrictNumber(term);
                if (num === null) throw new Error("Invalid number in equation.");
                constant += num;
            }
        }

        return { coeff, constant, variable: uniqueVars[0] || null };
    }

    function trySolveLinearEquation(raw) {
        const cleaned = raw
            .replace(/^(solve|find|calculate|value of|equation)\b[:\s]*/i, "")
            .replace(/[?？]+$/, "")
            .trim();

        if (!cleaned.includes("=")) return null;
        const parts = cleaned.split("=");
        if (parts.length !== 2) {
            return mathErrorResponse("Linear Equation Solver", "Equation must contain exactly one '=' sign.");
        }

        try {
            const left = parseLinearSide(parts[0]);
            const right = parseLinearSide(parts[1]);
            const variable = left.variable || right.variable || "x";
            if (!left.variable && !right.variable) return null;
            if (left.variable && right.variable && left.variable !== right.variable) {
                return mathErrorResponse("Linear Equation Solver", "Please use only one variable across the equation.");
            }

            const netCoeff = left.coeff - right.coeff;
            const netConst = right.constant - left.constant;

            if (Math.abs(netCoeff) < 1e-12) {
                const msg = Math.abs(netConst) < 1e-12
                    ? `All real values of ${variable} satisfy this identity (0 = 0).`
                    : `This equation has no solution (${formatNum(left.constant)} cannot equal ${formatNum(right.constant)}).`;
                return mathErrorResponse("Linear Equation Solver", msg);
            }

            const value = netConst / netCoeff;
            const steps = [
                `Original equation: ${parts[0].trim()} = ${parts[1].trim()}`,
                `Group variable terms on the left and constants on the right: ${formatNum(netCoeff)}${variable} = ${formatNum(netConst)}`,
                `Divide both sides by ${formatNum(netCoeff)}: ${variable} = ${formatNum(netConst)} / ${formatNum(netCoeff)}`,
                `${variable} = ${formatNum(value)}`
            ];

            return mathResponse({
                title: `Linear Equation (${variable})`,
                given: `Equation: ${parts[0].trim()} = ${parts[1].trim()}`,
                method: "Isolate the variable by balancing constant and variable terms on opposite sides.",
                substitution: `${formatNum(netCoeff)}${variable} = ${formatNum(netConst)}`,
                steps,
                answer: `${variable} = ${formatNum(value)}`
            });
        } catch (error) {
            return mathErrorResponse("Linear Equation Solver", error.message);
        }
    }

    // ======================================
    // WORD & APPLIED MATH SOLVER
    // ======================================

    function wordsToDigits(text) {
        const map = {
            zero: "0", one: "1", two: "2", three: "3", four: "4",
            five: "5", six: "6", seven: "7", eight: "8", nine: "9",
            ten: "10", eleven: "11", twelve: "12"
        };
        return text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi, w => map[w.toLowerCase()] || w);
    }

    function trySolveAppliedMath(raw) {
        const text = wordsToDigits(normalizeText(raw)).replace(/[?？]+$/, "").trim();
        const numPattern = "([+-]?(?:₹|rs\\.?|\\$)?\\s*(?:\\d+\\.?\\d*|\\.\\d+))";

        // 1. Compound Interest
        if (/\b(compound interest|ci)\b/i.test(text)) {
            const pMatch = text.match(/\b(?:on|principal|p\s*=|amount)\s*[₹rs.\s]*([+-]?\d+(?:\.\d+)?)/i) ||
                text.match(/\b([+-]?\d+(?:\.\d+)?)\s+(?:at|@)/i);
            const rMatch = text.match(/([+-]?\d+(?:\.\d+)?)\s*(?:%|percent\b)/i);
            const tMatch = text.match(/\b(?:for|time|t\s*=|in)\s*([+-]?\d+(?:\.\d+)?)\s*(year|years|yr|yrs|month|months)\b/i);

            if (!pMatch || !rMatch || !tMatch) {
                return mathErrorResponse(
                    "Compound Interest Solver",
                    "Please provide Principal, Rate (%), and Time (years or months) clearly.",
                    "Example: Calculate compound interest on 1000 at 10% for 2 years."
                );
            }

            const P = parseStrictNumber(pMatch[1]);
            const R = parseStrictNumber(rMatch[1]);
            const rawT = parseStrictNumber(tMatch[1]);
            const unit = tMatch[2].toLowerCase();
            const T = unit.startsWith("month") ? rawT / 12 : rawT;

            if (P === null || P <= 0 || R === null || R < 0 || T === null || T <= 0 || T > 100) {
                return mathErrorResponse("Compound Interest Solver", "Principal and time must be positive numbers, and rate must be non-negative.");
            }

            const amount = P * Math.pow(1 + R / 100, T);
            const ci = amount - P;

            return mathResponse({
                title: "Compound Interest",
                given: `Principal (P) = ${formatNum(P)}, Rate (R) = ${formatNum(R)}% per year, Time (T) = ${formatNum(T)} year(s)`,
                method: "Amount (A) = P × (1 + R / 100)^T, and Compound Interest (CI) = A − P",
                substitution: `A = ${formatNum(P)} × (1 + ${formatNum(R)} / 100)^${formatNum(T)}`,
                steps: [
                    `Compute factor: 1 + ${formatNum(R)}/100 = ${formatNum(1 + R / 100)}`,
                    `Multiply by power ${formatNum(T)}: A = ${formatNum(P)} × ${formatNum(Math.pow(1 + R / 100, T))} = ${formatNum(amount)}`,
                    `Subtract Principal: CI = ${formatNum(amount)} − ${formatNum(P)} = ${formatNum(ci)}`
                ],
                answer: `Compound Interest = ${formatNum(ci)} (Total Amount = ${formatNum(amount)})`,
                topicId: "math-interest"
            });
        }

        // 2. Simple Interest
        if (/\b(simple interest|si)\b/i.test(text)) {
            const pMatch = text.match(/\b(?:on|principal|p\s*=)\s*[₹rs.\s]*([+-]?\d+(?:\.\d+)?)/i) ||
                text.match(/\b([+-]?\d+(?:\.\d+)?)\s+(?:at|@)/i);
            const rMatch = text.match(/([+-]?\d+(?:\.\d+)?)\s*(?:%|percent\b)/i);
            const tMatch = text.match(/\b(?:for|time|t\s*=|in)\s*([+-]?\d+(?:\.\d+)?)\s*(year|years|yr|yrs|month|months)\b/i);

            if (!pMatch || !rMatch || !tMatch) {
                return mathErrorResponse(
                    "Simple Interest Solver",
                    "Missing required financial input. Simple Interest needs Principal, Rate (%), and Time.",
                    "Example: Calculate simple interest on 1000 at 5% for 2 years."
                );
            }

            const P = parseStrictNumber(pMatch[1]);
            const R = parseStrictNumber(rMatch[1]);
            const rawT = parseStrictNumber(tMatch[1]);
            const unit = tMatch[2].toLowerCase();
            const T = unit.startsWith("month") ? rawT / 12 : rawT;

            if (P === null || P <= 0 || R === null || R < 0 || T === null || T <= 0) {
                return mathErrorResponse("Simple Interest Solver", "Principal and Time must be positive, and Rate must be non-negative.");
            }

            const si = (P * R * T) / 100;
            const total = P + si;

            return mathResponse({
                title: "Simple Interest",
                given: `Principal (P) = ${formatNum(P)}, Rate (R) = ${formatNum(R)}%, Time (T) = ${formatNum(T)} year(s)`,
                method: "Simple Interest (SI) = (P × R × T) / 100; Total Amount = P + SI",
                substitution: `SI = (${formatNum(P)} × ${formatNum(R)} × ${formatNum(T)}) / 100`,
                steps: [
                    `Multiply P × R × T: ${formatNum(P)} × ${formatNum(R)} × ${formatNum(T)} = ${formatNum(P * R * T)}`,
                    `Divide by 100: ${formatNum(P * R * T)} / 100 = ${formatNum(si)}`,
                    `Total Amount = ${formatNum(P)} + ${formatNum(si)} = ${formatNum(total)}`
                ],
                answer: `Simple Interest = ${formatNum(si)} (Total Amount = ${formatNum(total)})`,
                topicId: "math-interest"
            });
        }

        // 3. Percentage Increase / Decrease
        const incDec = text.match(
            new RegExp(`\\b(increase|decrease|reduce|add|discount|raise)\\s+${numPattern}\\s+(?:by)\\s+${numPattern}\\s*(?:%|percent\\b)`, "i")
        );
        if (incDec) {
            const action = incDec[1].toLowerCase();
            const base = parseStrictNumber(incDec[2]);
            const pct = parseStrictNumber(incDec[3]);
            if (base === null || pct === null) {
                return mathErrorResponse("Percentage Change Solver", "Could not read valid numeric values.");
            }
            const isIncrease = action === "increase" || action === "add" || action === "raise";
            const delta = (base * pct) / 100;
            const result = isIncrease ? base + delta : base - delta;
            const opWord = isIncrease ? "Increase" : "Decrease";
            const sign = isIncrease ? "+" : "−";

            return mathResponse({
                title: `Percentage ${opWord}`,
                given: `Original value = ${formatNum(base)}, ${opWord} = ${formatNum(pct)}%`,
                method: `Change = (Original × Percent) / 100; New Value = Original ${sign} Change`,
                substitution: `Change = (${formatNum(base)} × ${formatNum(pct)}) / 100`,
                steps: [
                    `Calculate ${formatNum(pct)}% of ${formatNum(base)}: (${formatNum(base)} × ${formatNum(pct)}) / 100 = ${formatNum(delta)}`,
                    `${opWord} original value: ${formatNum(base)} ${sign} ${formatNum(delta)} = ${formatNum(result)}`
                ],
                answer: formatNum(result),
                topicId: "math-percentages"
            });
        }

        // 4. X% of Y
        const pctOf = text.match(
            new RegExp(`([+-]?(?:\\d+\\.?\\d*|\\.\\d+))\\s*(?:%|percent)\\s+(?:of)\\s+${numPattern}`, "i")
        );
        if (pctOf) {
            const pct = parseStrictNumber(pctOf[1]);
            const whole = parseStrictNumber(pctOf[2]);
            if (pct === null || whole === null) {
                return mathErrorResponse("Percentage Solver", "Invalid numbers in percentage query.");
            }
            const res = (pct / 100) * whole;
            return mathResponse({
                title: "Percentage Calculation",
                given: `Percentage = ${formatNum(pct)}%, Base value = ${formatNum(whole)}`,
                method: "Value = (Percent / 100) × Base",
                substitution: `(${formatNum(pct)} / 100) × ${formatNum(whole)}`,
                steps: [
                    `Convert ${formatNum(pct)}% to decimal: ${formatNum(pct)} / 100 = ${formatNum(pct / 100)}`,
                    `Multiply by ${formatNum(whole)}: ${formatNum(pct / 100)} × ${formatNum(whole)} = ${formatNum(res)}`
                ],
                answer: formatNum(res),
                topicId: "math-percentages"
            });
        }

        // 5. What percent is X of Y / X out of Y
        const partWhole = text.match(
            new RegExp(`([+-]?(?:\\d+\\.?\\d*|\\.\\d+))\\s+(?:out of|of)\\s+([+-]?(?:\\d+\\.?\\d*|\\.\\d+)).*\\bpercent`, "i")
        );
        if (partWhole) {
            const part = parseStrictNumber(partWhole[1]);
            const whole = parseStrictNumber(partWhole[2]);
            if (part === null || whole === null) return mathErrorResponse("Percentage Solver", "Invalid numbers provided.");
            if (Math.abs(whole) < 1e-12) return mathErrorResponse("Percentage Solver", "Total (denominator) cannot be zero.");
            const pct = (part / whole) * 100;
            return mathResponse({
                title: "Percentage Conversion",
                given: `Part = ${formatNum(part)}, Whole = ${formatNum(whole)}`,
                method: "Percentage = (Part / Whole) × 100",
                substitution: `(${formatNum(part)} / ${formatNum(whole)}) × 100`,
                steps: [
                    `Divide Part by Whole: ${formatNum(part)} / ${formatNum(whole)} = ${formatNum(part / whole)}`,
                    `Multiply by 100: ${formatNum(part / whole)} × 100 = ${formatNum(pct)}%`
                ],
                answer: `${formatNum(pct)}%`,
                topicId: "math-percentages"
            });
        }

        // 6. Profit and Loss
        if (/\b(profit|loss|cost price|selling price|cp\b|sp\b)/i.test(text)) {
            const cpMatch = text.match(/\b(?:cost price|cp)\s*(?:is|=|of)?\s*[₹rs.\s]*([+-]?\d+(?:\.\d+)?)/i);
            const spMatch = text.match(/\b(?:selling price|sp)\s*(?:is|=|of)?\s*[₹rs.\s]*([+-]?\d+(?:\.\d+)?)/i);
            if (cpMatch && spMatch) {
                const cp = parseStrictNumber(cpMatch[1]);
                const sp = parseStrictNumber(spMatch[1]);
                if (cp === null || sp === null || cp <= 0) {
                    return mathErrorResponse("Profit & Loss Solver", "Cost price must be greater than zero.");
                }
                const diff = sp - cp;
                const isProfit = diff >= 0;
                const absDiff = Math.abs(diff);
                const pct = (absDiff / cp) * 100;
                const label = isProfit ? "Profit" : "Loss";
                return mathResponse({
                    title: `Profit & Loss`,
                    given: `Cost Price (CP) = ${formatNum(cp)}, Selling Price (SP) = ${formatNum(sp)}`,
                    method: `${label} = ${isProfit ? "SP − CP" : "CP − SP"}; ${label}% = (${label} / CP) × 100`,
                    substitution: `${label} = ${isProfit ? `${formatNum(sp)} − ${formatNum(cp)}` : `${formatNum(cp)} − ${formatNum(sp)}`}`,
                    steps: [
                        `${label} amount = ${formatNum(absDiff)}`,
                        `${label}% = (${formatNum(absDiff)} / ${formatNum(cp)}) × 100 = ${formatNum(pct)}%`
                    ],
                    answer: `${label} = ${formatNum(absDiff)} (${formatNum(pct)}%)`,
                    topicId: "math-percentages"
                });
            }
            if (/\b(calculate|find|cp|sp|cost price|selling price)\b/i.test(text)) {
                return mathErrorResponse(
                    "Profit & Loss Solver",
                    "Please provide both Cost Price (CP) and Selling Price (SP).",
                    "Example: Cost price 500 selling price 600 profit."
                );
            }
        }

        // 7. Average / Mean
        if (/\b(average|mean)\b/i.test(text)) {
            const afterKeyword = text.split(/\b(?:average|mean)\b/i)[1] || text;
            const nums = (afterKeyword.match(/[+-]?(?:\d+\.?\d*|\.\d+)/g) || [])
                .map(parseStrictNumber)
                .filter(n => n !== null);
            if (nums.length >= 2 && nums.length <= 50) {
                const sum = nums.reduce((acc, n) => acc + n, 0);
                const avg = sum / nums.length;
                return mathResponse({
                    title: "Average (Arithmetic Mean)",
                    given: `Numbers = ${nums.map(formatNum).join(", ")} (Count = ${nums.length})`,
                    method: "Average = Sum of all numbers / Count of numbers",
                    substitution: `(${nums.map(formatNum).join(" + ")}) / ${nums.length}`,
                    steps: [
                        `Add all values: ${nums.map(formatNum).join(" + ")} = ${formatNum(sum)}`,
                        `Divide by total count (${nums.length}): ${formatNum(sum)} / ${nums.length} = ${formatNum(avg)}`
                    ],
                    answer: formatNum(avg)
                });
            }
            return mathErrorResponse(
                "Average Solver",
                "Please provide at least two numbers to calculate their average.",
                "Example: Find the average of 10, 20 and 30."
            );
        }

        // 8. Ratio & Proportion
        if (/\b(ratio|proportion)\b/i.test(text)) {
            // Divide total in ratio a:b
            const divRatio = text.match(/divide\s+([+-]?\d+(?:\.\d+)?)\s+in(?:to)?(?:\s+the)?\s+ratio\s+(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/i);
            if (divRatio) {
                const total = parseStrictNumber(divRatio[1]);
                const a = parseStrictNumber(divRatio[2]);
                const b = parseStrictNumber(divRatio[3]);
                if (total !== null && a > 0 && b > 0) {
                    const sumParts = a + b;
                    const partA = (a / sumParts) * total;
                    const partB = (b / sumParts) * total;
                    return mathResponse({
                        title: "Ratio Division",
                        given: `Total = ${formatNum(total)}, Ratio = ${formatNum(a)} : ${formatNum(b)}`,
                        method: "Part = (Ratio term / Sum of ratio terms) × Total",
                        substitution: `Sum of ratio parts = ${formatNum(a)} + ${formatNum(b)} = ${formatNum(sumParts)}`,
                        steps: [
                            `First part = (${formatNum(a)} / ${formatNum(sumParts)}) × ${formatNum(total)} = ${formatNum(partA)}`,
                            `Second part = (${formatNum(b)} / ${formatNum(sumParts)}) × ${formatNum(total)} = ${formatNum(partB)}`
                        ],
                        answer: `${formatNum(partA)} and ${formatNum(partB)}`
                    });
                }
            }

            // Simplify integer ratio a:b
            const simpRatio = text.match(/\b(\d+)\s*:\s*(\d+)\b/);
            if (simpRatio) {
                let a = parseInt(simpRatio[1], 10);
                let b = parseInt(simpRatio[2], 10);
                if (a > 0 && b > 0) {
                    const gcd = (x, y) => (y === 0 ? x : gcd(y, x % y));
                    const g = gcd(a, b);
                    return mathResponse({
                        title: "Simplify Ratio",
                        given: `Ratio = ${a} : ${b}`,
                        method: "Divide both terms by their Highest Common Factor (HCF / GCD).",
                        substitution: `HCF(${a}, ${b}) = ${g}`,
                        steps: [
                            `First term: ${a} / ${g} = ${a / g}`,
                            `Second term: ${b} / ${g} = ${b / g}`
                        ],
                        answer: `${a / g} : ${b / g}`
                    });
                }
            }
        }

        // 9. Pure or wrapped arithmetic expression
        const cleanedExpr = text
            .replace(/^(what is|calculate|evaluate|find|solve|compute|answer of)\s+/i, "")
            .replace(/[=?\s]+$/, "")
            .trim();

        if (/^[\d.+\-*/()\s]+$/.test(cleanedExpr) && /\d/.test(cleanedExpr)) {
            if (!/[+\-*/()]/.test(cleanedExpr)) return null;
            try {
                const value = evaluateArithmetic(cleanedExpr);
                return mathResponse({
                    title: "Arithmetic Expression",
                    given: `Expression: ${cleanedExpr}`,
                    method: "Follow BODMAS / PEMDAS order of operations (Brackets, Division/Multiplication, Addition/Subtraction).",
                    substitution: cleanedExpr,
                    steps: [
                        `Evaluate operators strictly from left to right according to precedence`,
                        `${cleanedExpr} = ${formatNum(value)}`
                    ],
                    answer: formatNum(value),
                    topicId: /[*/]/.test(cleanedExpr) ? "math-multiplication" : "math-addition"
                });
            } catch (error) {
                return mathErrorResponse("Arithmetic Solver", error.message);
            }
        }

        return null;
    }

    // ======================================
    // PERSONALIZED RECOMMENDATIONS
    // ======================================

    function tryPersonalRecommendation(raw) {
        const text = normalizeText(raw);
        let matched = null;
        for (const p of PERSONAL_PATTERNS) {
            if (p.regex.test(text)) {
                matched = p.intent;
                break;
            }
        }
        if (!matched) return null;

        const engine = window.EduBotPersonalization;
        if (!engine) return null;

        const profile = engine.getProfile();
        const weak = engine.getWeakTopics(3);
        const recs = engine.getRecommendations(4);
        const resume = engine.getResumePosition();
        const completedCount = appState?.completedTopics?.size || 0;
        const totalTopics = getAllTopics().length;

        if (matched === "continue" && resume?.topic) {
            return {
                kind: "recommendation",
                conceptTitle: "Continue Your Previous Lesson",
                explanation: `${profile.name}, tum last time "${resume.topic.title}" (${resume.topic.subject}) ke Step ${resume.step + 1} of ${resume.topic.steps.length} par the. Wahin se continue kar sakte ho.`,
                items: [
                    {
                        topicId: resume.topic.id,
                        title: resume.topic.title,
                        subject: resume.topic.subject,
                        level: resume.topic.level,
                        reason: `Resume from Step ${resume.step + 1}`,
                        action: "lesson"
                    }
                ],
                source: "Personalized Learning Engine"
            };
        }

        if (matched === "weak") {
            if (!weak.length) {
                return {
                    kind: "recommendation",
                    conceptTitle: "Revision & Weak Topics Check",
                    explanation: `Abhi koi topic 80% se kam quiz score mein nahi hai (${completedCount}/${totalTopics} lessons completed). Revision ke liye niche diye recommended topics ya flashcards try kar sakte ho.`,
                    items: recs.slice(0, 3),
                    source: "Personalized Learning Engine"
                };
            }
            return {
                kind: "recommendation",
                conceptTitle: "Weak Topics to Revise",
                explanation: `${profile.name}, tumhare quiz scores ke hisaab se in topics par focus karna sabse helpful rahega:`,
                items: weak.map(item => ({
                    topicId: item.topic.id,
                    title: item.topic.title,
                    subject: item.topic.subject,
                    level: item.topic.level,
                    reason: `Latest quiz score: ${item.latestScore}% (Best: ${item.bestScore}%)`,
                    action: "lesson"
                })),
                source: "Personalized Learning Engine"
            };
        }

        if (matched === "quiz") {
            const quizRecs = recs.filter(r => r.action === "quiz");
            const list = quizRecs.length ? quizRecs : recs.slice(0, 3);
            return {
                kind: "recommendation",
                conceptTitle: "Recommended Practice Quizzes",
                explanation: `Apni understanding check karne ke liye ye quizzes try karo:`,
                items: list.map(item => ({ ...item, action: "quiz" })),
                source: "Personalized Learning Engine"
            };
        }

        return {
            kind: "recommendation",
            conceptTitle: `Study Plan for ${profile.name}`,
            explanation: `Progress: ${completedCount}/${totalTopics} lessons complete. Tumhare interests aur performance ke hisaab se agle best steps:`,
            items: recs.slice(0, 3),
            source: "Personalized Learning Engine"
        };
    }

    // ======================================
    // CURRICULUM QUESTION ANSWERING
    // ======================================

    function stripQuestionWrappers(query) {
        return normalizeText(query)
            .replace(/^(what is the difference between|difference between|what is|what are|define|definition of|explain|tell me about|teach me|how does|how do|give me an example of|give an example of|mujhe samjhao|samjhao|kya hota hai|kya hai|example do|revision karao|important points batao)\s+/i, "")
            .replace(/\b(kya hota hai|kya hai|samjhao|batao|example do|in simple words|please)\b/gi, "")
            .replace(/[?.,!]+$/g, "")
            .replace(/\s+/g, " ")
            .trim();
    }

    function extractWords(text, dropStopwords = false) {
        const words = normalizeText(text)
            .replace(/[^a-z0-9\u0900-\u097f]+/g, " ")
            .trim()
            .split(/\s+/)
            .filter(Boolean);
        if (!dropStopwords) return words;
        return words.filter(w => !STOPWORDS.has(w) && (w.length >= 2 || w === "x"));
    }

    function scoreTopicQuery(query, topic) {
        const cleanQuery = stripQuestionWrappers(query);
        const searchTerms = cleanQuery || normalizeText(query);
        if (!searchTerms) return 0;

        const tokens = [...new Set(extractWords(searchTerms, true))];
        if (!tokens.length) return 0;

        const titleNorm = normalizeText(topic.title);
        const titleWords = new Set(extractWords(topic.title));
        const subjectWords = new Set(extractWords(topic.subject));
        const extrasList = TOPIC_EXTRA_KEYWORDS[topic.id] || [];
        const extraWords = new Set(extractWords(extrasList.join(" ")));
        const stepWords = new Set(extractWords(topic.steps.map(s => `${s.title} ${s.explanation} ${s.example}`).join(" ")));
        const questions = (quizData[topic.id] || []);
        const quizWords = new Set(extractWords(questions.map(q => `${q.question} ${q.options[q.answer]} ${q.explanation}`).join(" ")));

        let score = 0;

        if (titleNorm === searchTerms) score += 120;
        else if (titleNorm.includes(searchTerms) && searchTerms.length >= 4) score += 70;
        else if (searchTerms.includes(titleNorm)) score += 65;

        if (extrasList.some(kw => kw.includes(" ") && searchTerms.includes(kw))) {
            score += 55;
        }

        let matchedTokens = 0;

        for (const token of tokens) {
            let hit = false;
            if (titleWords.has(token)) {
                score += 26;
                hit = true;
            }
            if (extraWords.has(token)) {
                score += 20;
                hit = true;
            }
            if (subjectWords.has(token)) {
                score += 10;
                hit = true;
            }
            if (stepWords.has(token)) {
                score += 8;
                hit = true;
            }
            if (quizWords.has(token)) {
                score += 5;
                hit = true;
            }
            if (hit) matchedTokens++;
        }

        if (tokens.length > 0 && matchedTokens === tokens.length) {
            score += 22;
        }

        return score;
    }

    function buildCurriculumResponse(topic, rawQuery) {
        const cleanQuery = stripQuestionWrappers(rawQuery);
        const wantsExample = /\b(example|udaharan|sample)\b/i.test(rawQuery);
        const wantsPoints = /\b(important|points|summary|revision|revise|quick)\b/i.test(rawQuery);
        const formulas = VERIFIED_FORMULAS[topic.id] || [];

        // Check if query closely matches a specific step or quiz Q&A inside the topic
        let bestStep = topic.steps[0];
        let bestStepScore = -1;
        if (cleanQuery) {
            const tokens = cleanQuery.split(" ").filter(Boolean);
            topic.steps.forEach(step => {
                const text = normalizeText(`${step.title} ${step.explanation} ${step.example}`);
                let sc = 0;
                tokens.forEach(tok => {
                    if (normalizeText(step.title).includes(tok)) sc += 5;
                    if (text.includes(tok)) sc += 2;
                });
                if (sc > bestStepScore) {
                    bestStepScore = sc;
                    bestStep = step;
                }
            });
        }

        const importantPoints = topic.steps.map(step => `${step.title}: ${step.explanation}`);
        const examples = topic.steps.map(step => `${step.title} — ${step.example}`);

        const resp = {
            kind: "curriculum",
            conceptTitle: topic.title,
            explanation: bestStepScore > 0 && bestStep !== topic.steps[0]
                ? `${bestStep.title}: ${bestStep.explanation}`
                : topic.steps.slice(0, 2).map(s => `${s.title}: ${s.explanation}`).join(" "),
            importantPoints: wantsPoints ? importantPoints : importantPoints.slice(0, 4),
            steps: topic.steps.map((s, idx) => `Step ${idx + 1} (${s.title}): ${s.explanation}`),
            example: wantsExample ? examples.join(" | ") : (bestStep?.example || topic.steps[0].example),
            formula: formulas.length ? formulas.join("\n") : null,
            topicId: topic.id,
            subject: topic.subject,
            level: topic.level,
            source: `${topic.subject} · ${topic.level} · ${topic.title}`
        };

        return resp;
    }

    function queryCurriculum(rawQuery) {
        const clean = stripQuestionWrappers(rawQuery);
        const contentQuery = extractWords(clean || rawQuery, true).join(" ");
        const topics = getAllTopics();
        if (!contentQuery || contentQuery.length < 2) {
            return { match: null, alternatives: topics.slice(0, 3) };
        }

        // Combine direct scoring + Universal Search Engine if loaded
        const scores = new Map();
        topics.forEach(t => {
            scores.set(t.id, scoreTopicQuery(rawQuery, t));
        });

        if (window.EduBotSearchEngine?.search) {
            const searchRes = window.EduBotSearchEngine.search(contentQuery, { filter: "all", limit: 10 });
            (searchRes.results || []).forEach(r => {
                const tid = r.topicId;
                if (tid && scores.has(tid)) {
                    scores.set(tid, scores.get(tid) + Math.min(40, Math.round((r.score || 0) / 2)));
                } else if (r.type === "subject" && r.subject) {
                    topics.filter(t => t.subject === r.subject).forEach(t => {
                        scores.set(t.id, scores.get(t.id) + 18);
                    });
                }
            });
        }

        const ranked = topics
            .map(topic => ({ topic, score: scores.get(topic.id) || 0 }))
            .sort((a, b) => b.score - a.score);

        const top = ranked[0];
        if (top && top.score >= MIN_CONFIDENCE) {
            return {
                match: buildCurriculumResponse(top.topic, rawQuery),
                alternatives: ranked.slice(1, 4).filter(x => x.score > 0).map(x => x.topic)
            };
        }

        const alternatives = ranked.filter(x => x.score > 4).slice(0, 3).map(x => x.topic);
        return {
            match: null,
            alternatives: alternatives.length ? alternatives : topics.slice(0, 3)
        };
    }

    // ======================================
    // PUBLIC ANSWER ENTRYPOINT
    // ======================================

    /**
     * Resolve a student question offline using deterministic math solvers and curriculum matching.
     * Rejects unsafe characters or oversized queries without executing arbitrary code.
     * @param {string} rawQuery Student prompt text.
     * @returns {object} Structured response payload (math, curriculum, guidance, or fallback).
     */
    function answer(rawQuery) {
        const query = String(rawQuery ?? "").trim();
        if (!query) {
            return {
                kind: "fallback",
                conceptTitle: "Ask a Question",
                explanation: "Type a topic question, ask what to study next, or enter a math problem like '20% of 500' or 'Solve 2x + 5 = 15'.",
                alternatives: getAllTopics().slice(0, 3)
            };
        }

        if (query.length > 300) {
            return mathErrorResponse("Input Too Long", "Please keep your question under 300 characters.");
        }

        // Check linear equations first (if it contains '=' and a variable)
        const linearResult = trySolveLinearEquation(query);
        if (linearResult) return linearResult;

        // Check applied math / arithmetic solver
        const mathResult = trySolveAppliedMath(query);
        if (mathResult) return mathResult;

        // Check personalized study recommendation queries
        const recResult = tryPersonalRecommendation(query);
        if (recResult) return recResult;

        // Check curriculum QA
        const qa = queryCurriculum(query);
        if (qa.match) {
            qa.match.alternatives = qa.alternatives;
            return qa.match;
        }

        return {
            kind: "fallback",
            conceptTitle: "Offline Answer Not Available",
            explanation: "I couldn't find a reliable offline answer for this question. Try selecting a related subject or asking about an available topic.",
            alternatives: qa.alternatives
        };
    }

    function getSuggestedQuestions() {
        const base = [
            "Explain percentages.",
            "What is artificial intelligence?",
            "Teach me Python loops.",
            "Explain photosynthesis.",
            "Help me revise my weak topics.",
            "Calculate 20% of 500.",
            "What should I study next?",
            "Solve 2x + 5 = 15"
        ];

        const recs = window.EduBotPersonalization?.getRecommendations(2) || [];
        recs.forEach(item => {
            const prompt = `Explain ${item.title}`;
            if (!base.includes(prompt)) base.push(prompt);
        });

        return base.slice(0, 10);
    }

    window.EduBotTutorEngine = Object.freeze({
        answer,
        getSuggestedQuestions,
        evaluateArithmetic,
        getVerifiedFormulas: topicId => VERIFIED_FORMULAS[topicId] ? [...VERIFIED_FORMULAS[topicId]] : [],
        listSupportedMathOperations: () => [
            "Addition, subtraction, multiplication, division & parentheses (BODMAS/PEMDAS)",
            "Percentages (e.g., 20% of 500, X out of Y percent)",
            "Percentage increase and decrease",
            "Profit and loss (CP & SP)",
            "Simple interest & Compound interest",
            "Average / Arithmetic mean",
            "Ratio simplification & ratio division",
            "Linear equations in one variable (e.g., 2x + 5 = 15)"
        ]
    });

    console.log("EduBot Smart Tutor Engine loaded.");
})();
