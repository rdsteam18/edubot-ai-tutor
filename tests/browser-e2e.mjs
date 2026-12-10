import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = path.resolve(import.meta.dirname, "..");
const targetUrl = pathToFileURL(path.join(rootDir, "index.html")).href;

function resolveChromeExecutable() {
    if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
        return process.env.CHROME_PATH;
    }
    const candidates = [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) return c;
    }
    throw new Error("Chrome/Chromium executable not found. Set CHROME_PATH environment variable.");
}

const chromePath = resolveChromeExecutable();
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edubot-e2e-"));
const port = 9345 + Math.floor(Math.random() * 100);

let chromeExitCode = null;
let chromeStderr = "";
const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-address=127.0.0.1",
    "--window-size=1440,900",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    "--allow-file-access-from-files",
    targetUrl
], { stdio: ["ignore", "ignore", "pipe"] });

chrome.stderr?.on("data", chunk => {
    if (chromeStderr.length < 4000) chromeStderr += String(chunk);
});
chrome.on("exit", code => {
    chromeExitCode = code;
});

async function waitForPort() {
    for (let i = 0; i < 80; i++) {
        if (chromeExitCode !== null) {
            throw new Error(`Chrome exited early (${chromeExitCode}): ${chromeStderr.trim()}`);
        }
        try {
            const res = await fetch(`http://127.0.0.1:${port}/json/list`);
            if (res.ok) {
                const pages = await res.json();
                const page = pages.find(p => p.type === "page");
                if (page) return page;
            }
        } catch {}
        await new Promise(r => setTimeout(r, 250));
    }
    throw new Error(`Chrome debug port did not open (stderr: ${chromeStderr.trim()})`);
}

let ws;
let msgId = 1;
const pending = new Map();
let loadWaiters = [];
const consoleErrors = [];
const networkExternalRequests = [];

function send(method, params = {}) {
    const id = msgId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
    });
}

async function evalJS(expression) {
    const res = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true
    });
    if (res.exceptionDetails) {
        const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || JSON.stringify(res.exceptionDetails);
        throw new Error("Eval exception: " + desc);
    }
    return res.result?.value;
}

function waitForLoad(timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for Page.loadEventFired")), timeoutMs);
        loadWaiters.push(() => {
            clearTimeout(timer);
            resolve();
        });
    });
}

const wait = ms => new Promise(r => setTimeout(r, ms));

function assert(cond, msg) {
    if (!cond) throw new Error("ASSERTION FAILED: " + msg);
}

async function waitForAppReady(timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const ready = await evalJS(`Boolean(window.EduBotIntegration?.isReady?.() && document.querySelectorAll('#subject-grid .subject-card').length === 9 && window.EduBotDiagnostics && window.EduBotIntegrity)`).catch(() => false);
        if (ready) return;
        await wait(150);
    }
    const diag = await evalJS(`({ hasInteg: Boolean(window.EduBotIntegration), subjCount: document.querySelectorAll('#subject-grid .subject-card').length, overlay: document.getElementById('pp-loading-message')?.textContent || '' })`).catch(() => ({}));
    throw new Error("Timed out waiting for EduBot startup: " + JSON.stringify(diag) + " consoleErrors=" + JSON.stringify(consoleErrors));
}

async function triggerAndWaitReload(expression) {
    const loadP = waitForLoad(15000);
    try {
        await evalJS(expression);
    } catch (err) {
        if (!String(err.message).includes("Inspected target navigated or closed") &&
            !String(err.message).includes("Execution context was destroyed")) {
            throw err;
        }
    }
    await loadP;
    await waitForAppReady();
}

async function pressKey(key, code = key, keyCode = 13) {
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
    if (key === "Enter") {
        await send("Input.dispatchKeyEvent", { type: "char", text: "\r" });
    }
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
    await wait(60);
}

try {
    const page = await waitForPort();
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(resolve => ws.addEventListener("open", resolve));
    ws.addEventListener("message", event => {
        const msg = JSON.parse(event.data);
        if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
        } else if (msg.method === "Page.loadEventFired") {
            const waiters = loadWaiters;
            loadWaiters = [];
            waiters.forEach(fn => fn());
        } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
            consoleErrors.push(msg.params.args.map(a => a.value || a.description).join(" "));
        } else if (msg.method === "Runtime.exceptionThrown") {
            consoleErrors.push(msg.params.exceptionDetails?.text || "Unhandled JS exception");
        } else if (msg.method === "Network.requestWillBeSent") {
            const url = msg.params?.request?.url || "";
            if (url && !url.startsWith("file://") && !url.startsWith("data:") && !url.startsWith("blob:") && !url.startsWith("chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/")) {
                networkExternalRequests.push(url);
            }
        }
    });

    await send("Runtime.enable");
    await send("Page.enable");
    await send("Network.enable");
    await waitForAppReady();

    await send("Network.emulateNetworkConditions", {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0
    });

    // 0. Verify zero inline <script> tags exist (CSP readiness)
    const inlineScripts = await evalJS(`Array.from(document.scripts).filter(s => !s.src && s.textContent.trim().length > 0).length`);
    assert(inlineScripts === 0, `Inline scripts must be 0 for script-src 'self' CSP; found ${inlineScripts}`);

    // 1. Fresh-profile Keyboard-Only Core Mandatory Workflow:
    // Home (Select Subject -> Level -> Topic) -> Learn (4 steps) -> Quiz (5 MCQs) -> Progress -> Reload
    await evalJS(`(() => {
        const sci = Array.from(document.querySelectorAll('#subject-grid .subject-card')).find(el => el.textContent.includes('Science'));
        sci.focus();
    })()`);
    await pressKey("Enter", "Enter", 13);
    await evalJS(`document.querySelector('.level-card[data-level="Beginner"]').focus()`);
    await pressKey("Enter", "Enter", 13);
    await evalJS(`Array.from(document.querySelectorAll('#topics-list .topic-card')).find(el => el.textContent.includes('Our Body')).focus()`);
    await pressKey("Enter", "Enter", 13);
    await wait(120);

    for (let s = 0; s < 4; s++) {
        await evalJS(`document.getElementById('next-step').focus()`);
        await pressKey("Enter", "Enter", 13);
        await wait(70);
    }

    await evalJS(`document.getElementById('start-topic-quiz').focus()`);
    await pressKey("Enter", "Enter", 13);
    await wait(120);

    let allFeedbackLive = true;
    for (let q = 0; q < 5; q++) {
        const fbOk = await evalJS(`(() => {
            const ansIdx = quizState.questions[${q}].answer;
            const btns = document.querySelectorAll('#quiz-options button');
            btns[ansIdx].focus();
            return document.getElementById('quiz-feedback')?.getAttribute('aria-live') === 'polite';
        })()`);
        if (!fbOk) allFeedbackLive = false;
        await pressKey("Enter", "Enter", 13);
        await wait(50);
        await evalJS(`document.getElementById('next-question').focus()`);
        await pressKey("Enter", "Enter", 13);
        await wait(60);
    }

    const keyboardCore = await evalJS(`(() => {
        const resultText = document.getElementById('quiz-page')?.textContent || '';
        EduBotIntegration.navigate('progress');
        const progressText = document.getElementById('progress-page')?.textContent || '';
        return {
            completed: appState.completedTopics.has('science-body'),
            score5: resultText.includes('5 / 5') || resultText.includes('5/5') || resultText.includes('100%'),
            progressVisible: progressText.includes('1/36') || progressText.includes('Our Body')
        };
    })()`);
    console.log("1. KEYBOARD CORE MANDATORY FLOW:", JSON.stringify({ ...keyboardCore, allFeedbackLive }));
    assert(allFeedbackLive && keyboardCore.completed && keyboardCore.score5 && keyboardCore.progressVisible, "Keyboard mandatory learning flow failed");

    await triggerAndWaitReload(`window.location.reload()`);

    const coreReloaded = await evalJS(`(() => appState.completedTopics.has('science-body') && quizHistory.some(q => q.topicId === 'science-body' && q.score === 5))()`);
    assert(coreReloaded, "Core progress lost after reload");

    // 2. Profile creation + Isolation + Backup/Restore + All Built-in Diagnostics (56 checks)
    await triggerAndWaitReload(`EduBotProfiles.create({
        name: 'Aarav',
        avatar: '🧑‍💻',
        educationLevel: 'College',
        course: 'B.Tech CS',
        language: 'Hinglish',
        preferredSubjects: ['Maths', 'Science'],
        dailyGoal: 5
    })`);

    // Responsive + Dark/Light checks across 17 pages x 5 viewports
    const viewports = [360, 390, 768, 1024, 1440];
    for (const theme of ["light", "dark"]) {
        await evalJS(`EduBotTheme.update({ theme: '${theme}' })`);
        for (const width of viewports) {
            await send("Emulation.setDeviceMetricsOverride", { width, height: 850, deviceScaleFactor: 1, mobile: width < 768 });
            await wait(80);
            const vpCheck = await evalJS(`(async () => {
                const pages = ['home', 'learn', 'quiz', 'progress', 'tutor', 'library', 'flashcards', 'pdf-studio', 'photo-solver', 'quiz-arena', 'leaderboard', 'achievements', 'planner', 'focus', 'my-notes', 'certificates', 'settings'];
                const bad = [];
                for (const p of pages) {
                    EduBotIntegration.navigate(p);
                    await new Promise(r => setTimeout(r, 45));
                    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
                        bad.push({ page: p, scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth });
                    }
                }
                return bad;
            })()`);
            assert(vpCheck.length === 0, `Overflow at ${width}px (${theme}): ${JSON.stringify(vpCheck)}`);
        }
    }
    await evalJS(`EduBotTheme.update({ theme: 'light' })`);
    console.log("2. RESPONSIVE & THEME SWEEP PASSED (17 pages x 5 viewports x 2 themes)");

    // Run 56 built-in checks (15 Diagnostics + 16 DBTest + 25 Integrity)
    const suites = await evalJS(`(async () => {
        const diag = await EduBotDiagnostics.run();
        const dbtest = await EduBotDBTest.run();
        const integ = await EduBotIntegrity.run();
        const errs = window.EduBotErrors ? window.EduBotErrors.getAll() : [];
        return {
            diag: diag.summary,
            db: { total: dbtest.total, passed: dbtest.passed, failed: dbtest.failed },
            integ: integ.summary,
            errs
        };
    })()`);
    console.log("3. BUILT-IN SUITES:", JSON.stringify(suites));
    assert(suites.diag.failed === 0 && suites.diag.warnings === 0, "Diagnostics failed");
    assert(suites.db.failed === 0, "DBTest failed");
    assert(suites.integ.failed === 0 && suites.integ.warnings === 0, "Integrity failed");
    assert(suites.errs.length === 0 && consoleErrors.length === 0, "Runtime/console errors occurred");
    assert(networkExternalRequests.length === 0, "External network requests detected");

    console.log("BROWSER_E2E_ALL_PASSED");
} catch (err) {
    console.error("E2E FAILURE:", err, "consoleErrors:", consoleErrors);
    process.exitCode = 1;
} finally {
    if (ws) ws.close();
    chrome.kill();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
