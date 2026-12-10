// ==========================================
// EDUBOT 2.0 - FOCUS TOOLS & STUDY TIMER
// ==========================================

(function () {
    "use strict";

    if (window.EduBotFocus) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!db || !integration) {
        console.error("Focus Tools dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");
    let page = document.getElementById("focus-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "focus-page";
        page.className = "page";
        page.hidden = true;
        main.appendChild(page);
    }
    if (!page) return;

    function localDateKey(date = new Date()) {
        const d = date instanceof Date ? date : new Date(date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
    }

    function localWeekKey(date = new Date()) {
        const d = date instanceof Date ? new Date(date) : new Date(date);
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return localDateKey(d);
    }

    function getSubjects() {
        return [...Object.keys(courseData || {}), "General"];
    }

    function timerKey(profileId) {
        return `focusTimerState:${profileId}`;
    }

    const state = {
        sessions: [],
        tasks: [],
        periodFilter: "all", // today | week | all
        subjectFilter: "All",
        muted: false,
        config: {
            mode: "pomodoro", // pomodoro | custom | stopwatch | break
            pomodoroFocusMin: 25,
            pomodoroShortMin: 5,
            pomodoroLongMin: 15,
            customMin: 45,
            breakType: "short", // short | long
            pomodoroCount: 0,
            pomodoroPhase: "focus" // focus | break
        },
        timer: {
            ownerProfileId: null,
            status: "idle", // idle | running | paused
            mode: "pomodoro",
            isBreak: false,
            subject: "Maths",
            taskId: "",
            plannedDurationMs: 25 * 60 * 1000,
            remainingMs: 25 * 60 * 1000,
            accumulatedMs: 0,
            startedAtMs: null,
            deadlineMs: null,
            segmentStartMs: null,
            restoredNote: ""
        },
        lastCompletedSummary: null,
        intervalId: null,
        finishing: false,
        loadedProfileId: null,
        loadToken: 0
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function formatClockMs(ms) {
        const totalSec = Math.max(0, Math.ceil(ms / 1000));
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        if (h > 0) {
            return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        }
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }

    function formatStopwatchMs(ms) {
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        if (h > 0) {
            return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        }
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }

    function formatMinutesLabel(ms) {
        const min = Math.round(ms / 60000);
        if (min < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
        if (min >= 60) {
            const h = Math.floor(min / 60);
            const m = min % 60;
            return m ? `${h}h ${m}m` : `${h}h`;
        }
        return `${min} min`;
    }

    function playCompletionTone() {
        if (state.muted) return;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = 660;
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.45);
            setTimeout(() => {
                ctx.close().catch(() => {});
            }, 600);
        } catch (_) {}
    }

    function clearTimerInterval() {
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }
    }

    function getConfiguredDurationMs(mode = state.config.mode) {
        if (mode === "pomodoro") {
            if (state.config.pomodoroPhase === "break") {
                const isLong = state.config.pomodoroCount > 0 && state.config.pomodoroCount % 4 === 0;
                const mins = isLong ? state.config.pomodoroLongMin : state.config.pomodoroShortMin;
                return Math.max(1, mins) * 60 * 1000;
            }
            return Math.max(1, state.config.pomodoroFocusMin) * 60 * 1000;
        }
        if (mode === "custom") {
            return Math.max(1, Math.min(180, state.config.customMin)) * 60 * 1000;
        }
        if (mode === "break") {
            const mins = state.config.breakType === "long" ? state.config.pomodoroLongMin : state.config.pomodoroShortMin;
            return Math.max(1, mins) * 60 * 1000;
        }
        return 0; // stopwatch
    }

    function computeCurrentClock() {
        const t = state.timer;
        if (t.mode === "stopwatch") {
            const elapsed = t.status === "running" && t.segmentStartMs
                ? t.accumulatedMs + Math.max(0, Date.now() - t.segmentStartMs)
                : t.accumulatedMs;
            return { isStopwatch: true, ms: elapsed };
        }
        const remaining = t.status === "running" && t.deadlineMs
            ? Math.max(0, t.deadlineMs - Date.now())
            : t.remainingMs;
        return { isStopwatch: false, ms: remaining };
    }

    async function persistTimerState(ownerId) {
        const pid = ownerId || getActiveProfile()?.id || null;
        if (!pid) return;
        try {
            await db.put("metadata", {
                key: timerKey(pid),
                value: {
                    ...state.timer,
                    ownerProfileId: pid,
                    config: { ...state.config }
                },
                updatedAt: new Date().toISOString()
            });
        } catch (error) {
            window.EduBotErrors?.record("Focus Timer Save", error.message);
        }
    }

    async function clearPersistedTimerState(ownerId) {
        const pid = ownerId || getActiveProfile()?.id || null;
        if (!pid) return;
        try {
            await db.remove("metadata", timerKey(pid));
        } catch (_) {}
    }

    function resetIdleTimer() {
        clearTimerInterval();
        const mode = state.config.mode;
        const isBreak = mode === "break" || (mode === "pomodoro" && state.config.pomodoroPhase === "break");
        const planned = getConfiguredDurationMs(mode);
        state.timer = {
            ownerProfileId: getActiveProfile()?.id || null,
            status: "idle",
            mode,
            isBreak,
            subject: state.timer.subject || getSubjects()[0] || "Maths",
            taskId: state.timer.taskId || "",
            plannedDurationMs: planned,
            remainingMs: planned,
            accumulatedMs: 0,
            startedAtMs: null,
            deadlineMs: null,
            segmentStartMs: null,
            restoredNote: ""
        };
    }

    async function recordCompletedSession(sessionPayload) {
        const pid = sessionPayload.profileId;
        if (!pid) return null;
        if (sessionPayload.isBreak) {
            // Break durations never count toward focused study history/analytics
            return null;
        }
        const record = {
            id: db.createId("fsess"),
            profileId: pid,
            mode: sessionPayload.mode,
            isBreak: false,
            subject: sessionPayload.subject || "General",
            taskId: sessionPayload.taskId || null,
            taskTitle: sessionPayload.taskTitle || "",
            plannedDurationMs: sessionPayload.plannedDurationMs || 0,
            actualDurationMs: Math.max(1000, Math.round(sessionPayload.actualDurationMs || 0)),
            date: localDateKey(sessionPayload.endedAtMs || Date.now()),
            startedAt: new Date(sessionPayload.startedAtMs || Date.now()).toISOString(),
            endedAt: new Date(sessionPayload.endedAtMs || Date.now()).toISOString(),
            status: sessionPayload.status || "completed"
        };

        await db.add("studySessions", record);
        if (getActiveProfile()?.id === pid) {
            state.sessions.unshift(record);
            integration.emit("productivityupdate", { source: "focus" });
        }
        return record;
    }

    async function finishTimer(autoCompleted = false) {
        if (state.finishing || state.timer.status === "idle") return null;
        state.finishing = true;
        clearTimerInterval();

        try {
            const t = state.timer;
            const ownerId = t.ownerProfileId || getActiveProfile()?.id || null;
            const nowMs = Date.now();
            let actualMs = 0;

            if (t.mode === "stopwatch") {
                actualMs = t.status === "running" && t.segmentStartMs
                    ? t.accumulatedMs + Math.max(0, nowMs - t.segmentStartMs)
                    : t.accumulatedMs;
            } else {
                const rem = t.status === "running" && t.deadlineMs
                    ? Math.max(0, t.deadlineMs - nowMs)
                    : t.remainingMs;
                actualMs = autoCompleted
                    ? t.plannedDurationMs
                    : Math.max(0, t.plannedDurationMs - rem);
            }

            const linkedTask = t.taskId ? state.tasks.find(x => x.id === t.taskId) : null;
            const endedMs = autoCompleted && t.deadlineMs ? t.deadlineMs : nowMs;

            let saved = null;
            if (ownerId && actualMs >= 1000 && !t.isBreak) {
                saved = await recordCompletedSession({
                    profileId: ownerId,
                    mode: t.mode,
                    subject: t.subject,
                    taskId: linkedTask?.id || null,
                    taskTitle: linkedTask?.title || "",
                    plannedDurationMs: t.plannedDurationMs,
                    actualDurationMs: actualMs,
                    startedAtMs: t.startedAtMs || (endedMs - actualMs),
                    endedAtMs: endedMs,
                    status: autoCompleted ? "completed" : "ended-early",
                    isBreak: false
                });
            }

            if (t.mode === "pomodoro" && !t.isBreak && autoCompleted) {
                state.config.pomodoroCount++;
                state.config.pomodoroPhase = "break";
            } else if (t.mode === "pomodoro" && t.isBreak) {
                state.config.pomodoroPhase = "focus";
            }

            state.lastCompletedSummary = {
                mode: t.mode,
                isBreak: t.isBreak,
                subject: t.subject,
                actualDurationMs: actualMs,
                suggestBreak: !t.isBreak,
                saved
            };

            resetIdleTimer();
            await clearPersistedTimerState(ownerId);

            if (getActiveProfile()?.id === ownerId) {
                if (autoCompleted) {
                    playCompletionTone();
                    window.EduBotLayout?.showToast(
                        t.isBreak ? "Break complete! Ready to resume studying." : `Focus session complete (${formatMinutesLabel(actualMs)})!`
                    );
                } else if (saved) {
                    window.EduBotLayout?.showToast(`Session saved (${formatMinutesLabel(actualMs)}).`);
                }
                render();
            }
            return saved;
        } finally {
            state.finishing = false;
        }
    }

    function updateTimerDOM() {
        const clockEl = document.getElementById("ft-clock-display");
        if (!clockEl) return;
        const clock = computeCurrentClock();
        clockEl.textContent = clock.isStopwatch ? formatStopwatchMs(clock.ms) : formatClockMs(clock.ms);
    }

    function startTickerLoop() {
        clearTimerInterval();
        if (state.timer.status !== "running") return;
        state.intervalId = setInterval(() => {
            if (state.timer.status !== "running") {
                clearTimerInterval();
                return;
            }
            updateTimerDOM();
            if (state.timer.mode !== "stopwatch" && state.timer.deadlineMs && Date.now() >= state.timer.deadlineMs) {
                finishTimer(true);
            }
        }, 400);
    }

    async function startTimer() {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile to track focus sessions.");
            window.EduBotProfileUI?.open();
            return false;
        }
        const t = state.timer;
        if (t.status === "running") return true;

        state.lastCompletedSummary = null;
        const nowMs = Date.now();
        t.ownerProfileId = pid;
        t.restoredNote = "";

        if (t.status === "idle") {
            const planned = getConfiguredDurationMs(t.mode);
            t.isBreak = t.mode === "break" || (t.mode === "pomodoro" && state.config.pomodoroPhase === "break");
            t.plannedDurationMs = planned;
            t.remainingMs = planned;
            t.accumulatedMs = 0;
            t.startedAtMs = nowMs;
        }

        if (t.mode === "stopwatch") {
            t.segmentStartMs = nowMs;
            t.deadlineMs = null;
        } else {
            t.deadlineMs = nowMs + t.remainingMs;
            t.segmentStartMs = null;
        }
        t.status = "running";

        await persistTimerState(pid);
        startTickerLoop();
        render();
        return true;
    }

    async function pauseTimer() {
        const t = state.timer;
        if (t.status !== "running") return false;
        const nowMs = Date.now();

        if (t.mode === "stopwatch") {
            t.accumulatedMs += Math.max(0, nowMs - (t.segmentStartMs || nowMs));
            t.segmentStartMs = null;
        } else {
            t.remainingMs = Math.max(0, (t.deadlineMs || nowMs) - nowMs);
            t.deadlineMs = null;
        }
        t.status = "paused";
        clearTimerInterval();
        await persistTimerState(t.ownerProfileId);
        render();
        return true;
    }

    async function resetTimer() {
        const pid = state.timer.ownerProfileId || getActiveProfile()?.id || null;
        resetIdleTimer();
        state.lastCompletedSummary = null;
        await clearPersistedTimerState(pid);
        render();
        return true;
    }

    async function loadFocusData(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            clearTimerInterval();
            state.sessions = [];
            state.tasks = [];
            state.loadedProfileId = null;
            resetIdleTimer();
            if (!page.hidden) render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const [sessions, tasks, timerRec] = await Promise.all([
                db.getProfileRecords("studySessions", pid),
                db.getProfileRecords("tasks", pid),
                db.get("metadata", timerKey(pid))
            ]);
            if (token !== state.loadToken || getActiveProfile()?.id !== pid) return;

            state.sessions = (sessions || [])
                .filter(s => s && s.profileId === pid && !s.isBreak)
                .sort((a, b) => Date.parse(b.endedAt || b.startedAt) - Date.parse(a.endedAt || a.startedAt));
            state.tasks = (tasks || []).filter(t => t && t.profileId === pid && t.status !== "completed");
            state.loadedProfileId = pid;

            if (timerRec?.value && timerRec.value.ownerProfileId === pid) {
                const saved = timerRec.value;
                if (saved.config) Object.assign(state.config, saved.config);
                state.timer = {
                    ...state.timer,
                    ...saved,
                    ownerProfileId: pid
                };

                if (saved.status === "running") {
                    if (saved.mode !== "stopwatch" && saved.deadlineMs && Date.now() >= saved.deadlineMs) {
                        // Countdown expired while app was closed/reloading -> record actual planned duration cleanly
                        await finishTimer(true);
                    } else {
                        state.timer.restoredNote = saved.mode === "stopwatch"
                            ? "Stopwatch restored from saved start timestamp."
                            : "Timer restored from saved deadline timestamp.";
                        startTickerLoop();
                    }
                } else if (saved.status === "paused") {
                    state.timer.restoredNote = "Paused timer restored from saved session.";
                }
            } else {
                resetIdleTimer();
            }
        } catch (error) {
            window.EduBotErrors?.record("Focus Tools Load", error.message);
        }

        if (token === state.loadToken && !page.hidden) render();
    }

    async function deleteSession(sessionId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const sess = state.sessions.find(s => s.id === sessionId && s.profileId === pid);
        if (!sess) return false;

        await db.remove("studySessions", sess.id);
        if (getActiveProfile()?.id !== pid) return false;
        state.sessions = state.sessions.filter(s => s.id !== sess.id);
        integration.emit("productivityupdate", { source: "focus" });
        window.EduBotLayout?.showToast("Study session deleted.");
        render();
        return true;
    }

    function computeAnalytics() {
        const today = localDateKey();
        const weekStart = localWeekKey();
        const valid = state.sessions.filter(s => !s.isBreak);

        let todayMs = 0;
        let weekMs = 0;
        let totalMs = 0;
        const bySubject = new Map();
        const byDay = new Map();

        valid.forEach(s => {
            const ms = Number(s.actualDurationMs) || 0;
            const dKey = s.date || localDateKey(s.endedAt || s.startedAt);
            totalMs += ms;
            if (dKey === today) todayMs += ms;
            if (dKey >= weekStart) weekMs += ms;
            const subj = s.subject || "General";
            bySubject.set(subj, (bySubject.get(subj) || 0) + ms);
            byDay.set(dKey, (byDay.get(dKey) || 0) + ms);
        });

        let topSubject = "None yet";
        let topMs = 0;
        bySubject.forEach((ms, subj) => {
            if (ms > topMs) {
                topMs = ms;
                topSubject = subj;
            }
        });

        const last7 = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - i);
            const key = localDateKey(d);
            const mins = Math.round((byDay.get(key) || 0) / 60000);
            last7.push({
                dateKey: key,
                label: d.toLocaleDateString("en-IN", { weekday: "short" }),
                minutes: mins
            });
        }
        const maxMin = Math.max(10, ...last7.map(x => x.minutes));

        return {
            todayMinutes: Math.round(todayMs / 60000),
            weekMinutes: Math.round(weekMs / 60000),
            totalHours: (totalMs / 3600000).toFixed(1),
            sessionCount: valid.length,
            topSubject,
            last7,
            maxMin
        };
    }

    function filteredSessions() {
        const today = localDateKey();
        const weekStart = localWeekKey();
        return state.sessions.filter(s => {
            if (state.subjectFilter !== "All" && s.subject !== state.subjectFilter) return false;
            const dKey = s.date || localDateKey(s.endedAt || s.startedAt);
            if (state.periodFilter === "today" && dKey !== today) return false;
            if (state.periodFilter === "week" && dKey < weekStart) return false;
            return true;
        });
    }

    function render() {
        const profile = getActiveProfile();
        const t = state.timer;
        const clock = computeCurrentClock();
        const clockStr = clock.isStopwatch ? formatStopwatchMs(clock.ms) : formatClockMs(clock.ms);
        const analytics = computeAnalytics();
        const history = filteredSessions();
        const subjects = getSubjects();
        const lockedConfig = t.status !== "idle";

        const modeLabel = t.mode === "pomodoro"
            ? (state.config.pomodoroPhase === "break" ? "Pomodoro · Break Time" : `Pomodoro · Focus Session #${state.config.pomodoroCount + 1}`)
            : t.mode === "custom"
                ? "Custom Study Timer"
                : t.mode === "break"
                    ? `${state.config.breakType === "long" ? "Long Break" : "Short Break"} (Not counted as study)`
                    : "Study Stopwatch";

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">OFFLINE STUDY TIMER &amp; TRACKER</p>
                    <h2>⏱️ Focus Tools</h2>
                    <p>Stay focused with Pomodoro cycles, custom countdowns, or a stopwatch tracked reliably via system timestamps.</p>
                </div>
                <div class="sl-header-actions">
                    <button type="button" class="sl-btn-sm" id="ft-toggle-mute" aria-pressed="${state.muted}">
                        ${state.muted ? "🔇 Muted" : "🔔 Chime On"}
                    </button>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>Create or select a student profile to start focus timers and track your study minutes.</span>
                    <button type="button" class="sl-btn-sm" id="ft-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="ft-mode-tabs" role="group" aria-label="Timer modes">
                ${[
                    { id: "pomodoro", label: "🍅 Pomodoro" },
                    { id: "custom", label: "⏳ Custom Timer" },
                    { id: "stopwatch", label: "⏱️ Stopwatch" },
                    { id: "break", label: "☕ Break Timer" }
                ].map(m => `
                    <button
                        type="button"
                        class="sl-chip-btn ${state.config.mode === m.id ? "active" : ""}"
                        data-ft-mode="${m.id}"
                        ${lockedConfig ? "disabled" : ""}
                    >
                        ${m.label}
                    </button>
                `).join("")}
            </div>

            <div class="ft-workspace-grid">
                <section class="ft-timer-card" aria-label="Active study timer">
                    <span class="sl-badge ${t.isBreak ? "sl-badge-neutral" : ""}">${escape(modeLabel)}</span>

                    <div id="ft-clock-display" class="ft-clock-display" aria-live="off">${clockStr}</div>

                    ${t.restoredNote ? `<p class="ft-restored-note">${escape(t.restoredNote)}</p>` : ""}

                    <div class="ft-timer-controls">
                        ${t.status === "idle" ? `<button type="button" class="btn-primary" id="ft-start">▶ Start</button>` : ""}
                        ${t.status === "running" ? `<button type="button" class="sl-btn" id="ft-pause">⏸ Pause</button>` : ""}
                        ${t.status === "paused" ? `<button type="button" class="btn-primary" id="ft-resume">▶ Resume</button>` : ""}
                        <button type="button" class="sl-btn" id="ft-reset" ${t.status === "idle" ? "disabled" : ""}>↺ Reset</button>
                        <button type="button" class="sl-btn sl-btn-primary" id="ft-end-save" ${t.status === "idle" ? "disabled" : ""}>
                            ✓ ${t.isBreak ? "End Break" : "End & Save"}
                        </button>
                    </div>

                    <div class="ft-session-setup">
                        <div class="fc-form-row">
                            <label for="ft-subject">Study Subject</label>
                            <select id="ft-subject" ${lockedConfig ? "disabled" : ""}>
                                ${subjects.map(s => `<option value="${escape(s)}" ${t.subject === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                            </select>
                        </div>
                        <div class="fc-form-row">
                            <label for="ft-task">Linked Planner Task (Optional)</label>
                            <select id="ft-task" ${lockedConfig ? "disabled" : ""}>
                                <option value="">No linked task</option>
                                ${state.tasks.map(task => `<option value="${escape(task.id)}" ${t.taskId === task.id ? "selected" : ""}>${escape(task.title)}</option>`).join("")}
                            </select>
                        </div>
                    </div>

                    ${state.config.mode === "pomodoro" ? `
                        <div class="ft-custom-durations">
                            <div class="fc-form-row">
                                <label for="ft-pomo-focus">Focus (min)</label>
                                <input id="ft-pomo-focus" type="number" min="5" max="90" value="${state.config.pomodoroFocusMin}" ${lockedConfig ? "disabled" : ""}>
                            </div>
                            <div class="fc-form-row">
                                <label for="ft-pomo-short">Short Break</label>
                                <input id="ft-pomo-short" type="number" min="1" max="30" value="${state.config.pomodoroShortMin}" ${lockedConfig ? "disabled" : ""}>
                            </div>
                            <div class="fc-form-row">
                                <label for="ft-pomo-long">Long Break</label>
                                <input id="ft-pomo-long" type="number" min="5" max="60" value="${state.config.pomodoroLongMin}" ${lockedConfig ? "disabled" : ""}>
                            </div>
                        </div>
                    ` : ""}

                    ${state.config.mode === "custom" ? `
                        <div class="ft-custom-durations">
                            <div class="fc-form-row">
                                <label for="ft-custom-min">Custom Duration (1–180 min)</label>
                                <input id="ft-custom-min" type="number" min="1" max="180" value="${state.config.customMin}" ${lockedConfig ? "disabled" : ""}>
                            </div>
                        </div>
                    ` : ""}

                    ${state.config.mode === "break" ? `
                        <div class="ft-break-toggle">
                            <button type="button" class="sl-chip-btn ${state.config.breakType === "short" ? "active" : ""}" data-ft-break="short" ${lockedConfig ? "disabled" : ""}>Short Break (${state.config.pomodoroShortMin}m)</button>
                            <button type="button" class="sl-chip-btn ${state.config.breakType === "long" ? "active" : ""}" data-ft-break="long" ${lockedConfig ? "disabled" : ""}>Long Break (${state.config.pomodoroLongMin}m)</button>
                        </div>
                    ` : ""}

                    <p class="fc-disclaimer">Timers continue while you switch EduBot pages. Break sessions do not add to focused study totals.</p>
                </section>

                <section class="ft-analytics-card" aria-label="Study focus analytics">
                    <h3>Focus Analytics</h3>
                    <div class="ft-stats-grid">
                        <div class="fc-stat-card"><span>Today's Focus</span><strong>${analytics.todayMinutes} min</strong></div>
                        <div class="fc-stat-card"><span>This Week</span><strong>${analytics.weekMinutes} min</strong></div>
                        <div class="fc-stat-card"><span>Total Focused Hours</span><strong>${analytics.totalHours} h</strong></div>
                        <div class="fc-stat-card"><span>Sessions · Top Subject</span><strong>${analytics.sessionCount} · ${escape(analytics.topSubject)}</strong></div>
                    </div>

                    <div class="ft-chart-panel">
                        <h4>Last 7 Days (Focused Minutes)</h4>
                        <div class="ft-bar-chart" role="img" aria-label="Focused study minutes over the previous 7 days">
                            ${analytics.last7.map(day => {
                                const hPct = day.minutes > 0 ? Math.max(8, Math.round((day.minutes / analytics.maxMin) * 100)) : 2;
                                return `
                                    <div class="ft-bar-col">
                                        <span class="ft-bar-val">${day.minutes}m</span>
                                        <div class="ft-bar-track">
                                            <div class="ft-bar-fill ${day.minutes === 0 ? "is-zero" : ""}" style="height:${hPct}%"></div>
                                        </div>
                                        <span class="ft-bar-day">${escape(day.label)}</span>
                                    </div>
                                `;
                            }).join("")}
                        </div>
                    </div>

                    ${state.lastCompletedSummary ? `
                        <div class="ft-summary-banner">
                            <strong>${state.lastCompletedSummary.isBreak ? "Break finished" : `Saved ${formatMinutesLabel(state.lastCompletedSummary.actualDurationMs)} of ${escape(state.lastCompletedSummary.subject)} study!`}</strong>
                            <div class="tutor-shortcut-row">
                                ${state.lastCompletedSummary.suggestBreak ? `<button type="button" class="sl-btn-sm" id="ft-quick-break">☕ Take 5m Break</button>` : ""}
                                <button type="button" class="sl-btn-sm" id="ft-start-another">▶ Start Another</button>
                            </div>
                        </div>
                    ` : ""}
                </section>
            </div>

            <section class="qa-history-section">
                <div class="fc-section-head">
                    <h3>Focus Session History (${history.length})</h3>
                    <div class="sl-header-actions">
                        <div class="lb-filter-group">
                            ${[
                                { id: "today", label: "Today" },
                                { id: "week", label: "This Week" },
                                { id: "all", label: "All Time" }
                            ].map(f => `<button type="button" class="sl-chip-btn ${state.periodFilter === f.id ? "active" : ""}" data-ft-period="${f.id}">${f.label}</button>`).join("")}
                        </div>
                        <select id="ft-hist-subject" class="lib-select" aria-label="Filter session history by subject">
                            <option value="All" ${state.subjectFilter === "All" ? "selected" : ""}>All Subjects</option>
                            ${subjects.map(s => `<option value="${escape(s)}" ${state.subjectFilter === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                        </select>
                    </div>
                </div>

                ${!history.length ? `
                    <div class="sl-empty"><p>No focus sessions recorded for this filter yet.</p></div>
                ` : `
                    <div class="mobile-table-scroll">
                        <table class="cg-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Subject</th>
                                    <th>Mode</th>
                                    <th>Duration</th>
                                    <th>Linked Task</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${history.slice(0, 25).map(s => `
                                    <tr>
                                        <td>${escape(s.date)}</td>
                                        <td><strong>${escape(s.subject)}</strong></td>
                                        <td>${escape(s.mode)}</td>
                                        <td>${formatMinutesLabel(s.actualDurationMs)}</td>
                                        <td>${s.taskTitle ? escape(s.taskTitle) : "—"}</td>
                                        <td>${escape(s.status)}</td>
                                        <td><button type="button" class="sl-btn-text sl-btn-danger-text" data-ft-del-sess="${escape(s.id)}">Delete</button></td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                `}
            </section>
        `;
    }

    // Event delegation
    page.addEventListener("change", async event => {
        const el = event.target;
        if (el.id === "ft-subject") {
            state.timer.subject = el.value;
        } else if (el.id === "ft-task") {
            state.timer.taskId = el.value;
            const linked = state.tasks.find(x => x.id === el.value);
            if (linked && getSubjects().includes(linked.subject)) {
                state.timer.subject = linked.subject;
                render();
            }
        } else if (el.id === "ft-pomo-focus") {
            state.config.pomodoroFocusMin = Math.max(5, Math.min(90, Number(el.value) || 25));
            if (state.timer.status === "idle") resetIdleTimer();
            render();
        } else if (el.id === "ft-pomo-short") {
            state.config.pomodoroShortMin = Math.max(1, Math.min(30, Number(el.value) || 5));
            if (state.timer.status === "idle") resetIdleTimer();
            render();
        } else if (el.id === "ft-pomo-long") {
            state.config.pomodoroLongMin = Math.max(5, Math.min(60, Number(el.value) || 15));
            if (state.timer.status === "idle") resetIdleTimer();
            render();
        } else if (el.id === "ft-custom-min") {
            state.config.customMin = Math.max(1, Math.min(180, Number(el.value) || 45));
            if (state.timer.status === "idle") resetIdleTimer();
            render();
        } else if (el.id === "ft-hist-subject") {
            state.subjectFilter = el.value;
            render();
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "ft-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }
        if (btn.id === "ft-toggle-mute") {
            state.muted = !state.muted;
            render();
            return;
        }
        if (btn.dataset.ftMode && state.timer.status === "idle") {
            state.config.mode = btn.dataset.ftMode;
            if (state.config.mode === "pomodoro") state.config.pomodoroPhase = "focus";
            resetIdleTimer();
            render();
            return;
        }
        if (btn.dataset.ftBreak && state.timer.status === "idle") {
            state.config.breakType = btn.dataset.ftBreak;
            resetIdleTimer();
            render();
            return;
        }
        if (btn.id === "ft-start" || btn.id === "ft-resume") {
            await startTimer();
            return;
        }
        if (btn.id === "ft-pause") {
            await pauseTimer();
            return;
        }
        if (btn.id === "ft-reset") {
            await resetTimer();
            return;
        }
        if (btn.id === "ft-end-save") {
            await finishTimer(false);
            return;
        }
        if (btn.id === "ft-quick-break" && state.timer.status === "idle") {
            state.config.mode = "break";
            state.config.breakType = "short";
            resetIdleTimer();
            await startTimer();
            return;
        }
        if (btn.id === "ft-start-another" && state.timer.status === "idle") {
            state.lastCompletedSummary = null;
            if (state.config.mode === "pomodoro") state.config.pomodoroPhase = "focus";
            resetIdleTimer();
            await startTimer();
            return;
        }
        if (btn.dataset.ftPeriod) {
            state.periodFilter = btn.dataset.ftPeriod;
            render();
            return;
        }
        if (btn.dataset.ftDelSess) {
            if (!window.confirm("Delete this recorded study session?")) return;
            await deleteSession(btn.dataset.ftDelSess);
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "focus") {
            loadFocusData(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        clearTimerInterval();
        state.loadedProfileId = null;
        state.sessions = [];
        state.tasks = [];
        state.lastCompletedSummary = null;
        resetIdleTimer();
        if (integration.getCurrentPage() === "focus") {
            loadFocusData(true);
        }
    });

    if (getActiveProfile()?.id) {
        loadFocusData(false);
    }

    window.EduBotFocus = Object.freeze({
        open: () => {
            integration.navigate("focus");
            return loadFocusData(false);
        },
        openWithTask: (taskId, subject) => {
            if (state.timer.status === "idle") {
                state.timer.taskId = taskId || "";
                if (subject && getSubjects().includes(subject)) state.timer.subject = subject;
            }
            integration.navigate("focus");
            return loadFocusData(false).then(() => render());
        },
        startTimer,
        pauseTimer,
        resetTimer,
        finishTimer,
        deleteSession,
        getTimerState: () => ({ ...state.timer, clock: computeCurrentClock() }),
        getSessions: () => [...state.sessions],
        getAnalytics: computeAnalytics,
        getTodayMinutes: async profileId => {
            const pid = profileId || getActiveProfile()?.id;
            if (!pid) return 0;
            const recs = await db.getProfileRecords("studySessions", pid);
            const today = localDateKey();
            const ms = (recs || [])
                .filter(s => s && !s.isBreak && (s.date === today || localDateKey(s.endedAt || s.startedAt) === today))
                .reduce((sum, s) => sum + (Number(s.actualDurationMs) || 0), 0);
            return Math.round(ms / 60000);
        }
    });

    console.log("EduBot Focus Tools module loaded.");
})();
