// ==========================================
// EDUBOT 2.0 - STUDY PLANNER (OFFLINE)
// ==========================================

(function () {
    "use strict";

    if (window.EduBotPlanner) return;

    const db = window.EduBotDB;
    const profiles = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!db || !integration) {
        console.error("Study Planner dependencies missing.");
        return;
    }

    const escape = integration.escapeHTML;
    const PRIORITIES = ["High", "Medium", "Low"];
    const PRIORITY_WEIGHT = { High: 3, Medium: 2, Low: 1 };

    const main = document.querySelector(".app-main");
    let page = document.getElementById("planner-page");
    if (!page && main) {
        page = document.createElement("section");
        page.id = "planner-page";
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

    function localTimeHM(date = new Date()) {
        const h = String(date.getHours()).padStart(2, "0");
        const m = String(date.getMinutes()).padStart(2, "0");
        return `${h}:${m}`;
    }

    function getSubjects() {
        return [...Object.keys(courseData || {}), "General"];
    }

    const now = new Date();
    const state = {
        tasks: [],
        viewMode: "list", // list | calendar
        calendarYear: now.getFullYear(),
        calendarMonth: now.getMonth(), // 0-11
        selectedDate: null, // null or YYYY-MM-DD
        search: "",
        subjectFilter: "All",
        priorityFilter: "All",
        statusFilter: "all", // all | today | upcoming | overdue | completed
        sort: "deadline", // deadline | priority
        showForm: false,
        editTaskId: null,
        formDefaults: null,
        loadedProfileId: null,
        loadToken: 0,
        registeredSearchIds: new Set()
    };

    function getActiveProfile() {
        return profiles?.getActive() || null;
    }

    function isOverdue(task, today = localDateKey(), nowHM = localTimeHM()) {
        if (!task || task.status === "completed") return false;
        if (!task.dueDate) return false;
        if (task.dueDate < today) return true;
        if (task.dueDate === today && task.dueTime && task.dueTime < nowHM) return true;
        return false;
    }

    function clearSearchEntries() {
        const searchEngine = window.EduBotSearchEngine;
        if (!searchEngine?.remove) return;
        state.registeredSearchIds.forEach(id => searchEngine.remove(id));
        state.registeredSearchIds.clear();
    }

    function syncSearchEntries() {
        clearSearchEntries();
        const searchEngine = window.EduBotSearchEngine;
        const pid = getActiveProfile()?.id || null;
        if (!searchEngine?.register || !pid || state.loadedProfileId !== pid) return;

        state.tasks.forEach(task => {
            const sid = `task:${task.id}`;
            searchEngine.register({
                id: sid,
                type: "planner-task",
                title: task.title,
                subject: task.subject,
                taskId: task.id,
                description: `${task.priority} priority · Due ${task.dueDate}${task.status === "completed" ? " · Completed" : ""}`,
                keywords: `${task.title} ${task.subject} ${task.description || ""} ${task.priority}`,
                icon: "📅"
            });
            state.registeredSearchIds.add(sid);
        });
    }

    async function loadTasks(force = false) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            clearSearchEntries();
            state.tasks = [];
            state.loadedProfileId = null;
            if (!page.hidden) render();
            return;
        }
        if (!force && state.loadedProfileId === pid) return;

        const token = ++state.loadToken;
        try {
            const records = await db.getProfileRecords("tasks", pid);
            if (token !== state.loadToken || getActiveProfile()?.id !== pid) return;
            state.tasks = (records || []).filter(t => t && t.profileId === pid);
            state.loadedProfileId = pid;
            syncSearchEntries();
        } catch (error) {
            window.EduBotErrors?.record("Study Planner Load", error.message);
        }
        if (token === state.loadToken && !page.hidden) render();
    }

    function validateTaskInput(input) {
        const title = String(input.title ?? "").trim();
        if (title.length < 2 || title.length > 120) {
            throw new Error("Task title must be 2 to 120 characters.");
        }
        const dueDate = String(input.dueDate ?? "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
            throw new Error("Please select a valid due date (YYYY-MM-DD).");
        }
        const [yy, mm, dd] = dueDate.split("-").map(Number);
        const testDate = new Date(yy, mm - 1, dd);
        if (testDate.getFullYear() !== yy || testDate.getMonth() !== mm - 1 || testDate.getDate() !== dd) {
            throw new Error("Invalid calendar date.");
        }

        const dueTime = String(input.dueTime ?? "").trim();
        if (dueTime && !/^\d{2}:\d{2}$/.test(dueTime)) {
            throw new Error("Invalid time format (HH:MM).");
        }

        const estRaw = Number(input.estimatedMinutes ?? 30);
        const estimatedMinutes = Number.isFinite(estRaw) ? Math.max(5, Math.min(300, Math.round(estRaw))) : 30;

        const subject = getSubjects().includes(input.subject) ? input.subject : "General";
        const priority = PRIORITIES.includes(input.priority) ? input.priority : "Medium";
        const description = String(input.description ?? "").trim().slice(0, 400);
        const topicId = input.topicId && integration.findTopic(input.topicId) ? input.topicId : null;

        return { title, subject, topicId, description, dueDate, dueTime, estimatedMinutes, priority };
    }

    async function saveTask(input) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile to save study tasks.");
            window.EduBotProfileUI?.open();
            return null;
        }

        let clean;
        try {
            clean = validateTaskInput(input);
        } catch (err) {
            window.EduBotLayout?.showToast(err.message);
            return null;
        }

        const nowIso = new Date().toISOString();
        if (input.id) {
            const existing = state.tasks.find(t => t.id === input.id && t.profileId === pid);
            if (!existing) return null;
            const nextStatus = input.status === "completed" ? "completed" : "pending";
            const updated = await db.update("tasks", existing.id, {
                ...clean,
                status: nextStatus,
                completedAt: nextStatus === "completed" ? (existing.completedAt || nowIso) : null
            });
            if (getActiveProfile()?.id !== pid) return null;
            if (updated) Object.assign(existing, updated);
            state.showForm = false;
            state.editTaskId = null;
            syncSearchEntries();
            integration.emit("productivityupdate", { source: "planner" });
            window.EduBotLayout?.showToast("Study task updated.");
            render();
            return existing;
        }

        const record = {
            id: db.createId("task"),
            profileId: pid,
            ...clean,
            status: input.status === "completed" ? "completed" : "pending",
            createdAt: nowIso,
            updatedAt: nowIso,
            completedAt: input.status === "completed" ? nowIso : null
        };
        await db.add("tasks", record);
        if (getActiveProfile()?.id !== pid) return null;
        state.tasks.unshift(record);
        state.showForm = false;
        state.editTaskId = null;
        syncSearchEntries();
        integration.emit("productivityupdate", { source: "planner" });
        window.EduBotLayout?.showToast("Study task added.");
        render();
        return record;
    }

    async function toggleTaskStatus(taskId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const task = state.tasks.find(t => t.id === taskId && t.profileId === pid);
        if (!task) return false;

        const nextStatus = task.status === "completed" ? "pending" : "completed";
        const updated = await db.update("tasks", task.id, {
            status: nextStatus,
            completedAt: nextStatus === "completed" ? new Date().toISOString() : null
        });
        if (getActiveProfile()?.id !== pid) return false;
        if (updated) Object.assign(task, updated);
        syncSearchEntries();
        integration.emit("productivityupdate", { source: "planner" });
        window.EduBotLayout?.showToast(nextStatus === "completed" ? "Task marked complete!" : "Task marked pending.");
        render();
        return true;
    }

    async function deleteTask(taskId) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) return false;
        const task = state.tasks.find(t => t.id === taskId && t.profileId === pid);
        if (!task) return false;

        await db.remove("tasks", task.id);
        if (getActiveProfile()?.id !== pid) return false;
        state.tasks = state.tasks.filter(t => t.id !== task.id);
        syncSearchEntries();
        integration.emit("productivityupdate", { source: "planner" });
        window.EduBotLayout?.showToast("Study task deleted.");
        render();
        return true;
    }

    function getRecommendedSuggestions() {
        const recs = window.EduBotPersonalization?.getRecommendations(4) || [];
        const list = recs.map(r => ({
            key: `topic:${r.topicId}`,
            title: `${r.action === "quiz" ? "Practice Quiz" : r.category === "revision" ? "Revise" : "Study"}: ${r.title}`,
            subject: r.subject,
            topicId: r.topicId,
            reason: r.reason,
            priority: r.category === "revision" ? "High" : "Medium",
            estimatedMinutes: 20
        }));

        const pendingTitles = new Set(
            state.tasks.filter(t => t.status !== "completed").map(t => `${t.topicId || ""}|${t.title.toLowerCase()}`)
        );
        return list.map(item => ({
            ...item,
            alreadyAdded: pendingTitles.has(`${item.topicId || ""}|${item.title.toLowerCase()}`)
        }));
    }

    async function addRecommendedTask(rec) {
        const pid = getActiveProfile()?.id || null;
        if (!pid) {
            window.EduBotLayout?.showToast("Create or select a student profile first.");
            window.EduBotProfileUI?.open();
            return null;
        }
        const dup = state.tasks.find(
            t => t.status !== "completed" && (
                (rec.topicId && t.topicId === rec.topicId && t.title.toLowerCase() === rec.title.toLowerCase()) ||
                t.title.toLowerCase() === rec.title.toLowerCase()
            )
        );
        if (dup) {
            window.EduBotLayout?.showToast("This recommended task is already pending in your planner.");
            return null;
        }
        return saveTask({
            title: rec.title,
            subject: rec.subject,
            topicId: rec.topicId,
            description: rec.reason || "Suggested from your learning progress",
            dueDate: state.selectedDate || localDateKey(),
            dueTime: "",
            estimatedMinutes: rec.estimatedMinutes || 20,
            priority: rec.priority || "Medium"
        });
    }

    function getDaysInMonth(year, monthIndex) {
        return new Date(year, monthIndex + 1, 0).getDate();
    }

    function buildCalendarGrid(year, monthIndex) {
        const firstDay = new Date(year, monthIndex, 1).getDay(); // 0=Sun
        const totalDays = getDaysInMonth(year, monthIndex);
        const cells = [];
        for (let i = 0; i < firstDay; i++) cells.push(null);
        for (let d = 1; d <= totalDays; d++) {
            const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            cells.push({ day: d, dateKey: key });
        }
        return cells;
    }

    function getFilteredTasks() {
        const today = localDateKey();
        const nowHM = localTimeHM();
        const q = state.search.trim().toLowerCase();

        const list = state.tasks.filter(t => {
            if (state.selectedDate && t.dueDate !== state.selectedDate) return false;
            if (state.subjectFilter !== "All" && t.subject !== state.subjectFilter) return false;
            if (state.priorityFilter !== "All" && t.priority !== state.priorityFilter) return false;
            if (state.statusFilter === "completed" && t.status !== "completed") return false;
            if (state.statusFilter === "today" && (t.dueDate !== today || t.status === "completed")) return false;
            if (state.statusFilter === "upcoming" && (t.dueDate <= today || t.status === "completed")) return false;
            if (state.statusFilter === "overdue" && !isOverdue(t, today, nowHM)) return false;
            if (q) {
                const hay = `${t.title} ${t.subject} ${t.description || ""}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        return list.sort((a, b) => {
            if (state.sort === "priority") {
                const pw = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
                if (pw !== 0) return pw;
            }
            if (a.status !== b.status) return a.status === "completed" ? 1 : -1;
            const dCmp = (a.dueDate || "").localeCompare(b.dueDate || "");
            if (dCmp !== 0) return dCmp;
            return (a.dueTime || "23:59").localeCompare(b.dueTime || "23:59");
        });
    }

    function renderForm() {
        const editing = state.editTaskId ? state.tasks.find(t => t.id === state.editTaskId) : null;
        const init = editing || state.formDefaults || {
            title: "",
            subject: getSubjects()[0] || "Maths",
            topicId: "",
            description: "",
            dueDate: state.selectedDate || localDateKey(),
            dueTime: "",
            estimatedMinutes: 30,
            priority: "Medium"
        };
        const topics = integration.getTopics();

        return `
            <form id="sp-task-form" class="prod-form-card">
                <div class="fc-section-head">
                    <h3>${editing ? "Edit Study Task" : "Create Study Task"}</h3>
                    <button type="button" class="sl-btn-text" id="sp-close-form">✕ Close</button>
                </div>
                <div class="prod-form-grid">
                    <div class="fc-form-row">
                        <label for="sp-title">Task Title *</label>
                        <input id="sp-title" type="text" maxlength="120" required value="${escape(init.title)}" placeholder="e.g. Practice Percentage problems">
                    </div>
                    <div class="fc-form-row">
                        <label for="sp-subject">Subject</label>
                        <select id="sp-subject">
                            ${getSubjects().map(s => `<option value="${escape(s)}" ${init.subject === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                        </select>
                    </div>
                    <div class="fc-form-row">
                        <label for="sp-topic">Related Curriculum Topic (Optional)</label>
                        <select id="sp-topic">
                            <option value="">Custom task (no topic linked)</option>
                            ${topics.map(t => `<option value="${escape(t.id)}" ${init.topicId === t.id ? "selected" : ""}>${escape(t.subject)} · ${escape(t.title)}</option>`).join("")}
                        </select>
                    </div>
                    <div class="fc-form-row">
                        <label for="sp-priority">Priority</label>
                        <select id="sp-priority">
                            ${PRIORITIES.map(p => `<option value="${p}" ${init.priority === p ? "selected" : ""}>${p}</option>`).join("")}
                        </select>
                    </div>
                    <div class="fc-form-row">
                        <label for="sp-date">Due Date *</label>
                        <input id="sp-date" type="date" required value="${escape(init.dueDate)}">
                    </div>
                    <div class="fc-form-row">
                        <label for="sp-time">Due Time (Optional)</label>
                        <input id="sp-time" type="time" value="${escape(init.dueTime || "")}">
                    </div>
                    <div class="fc-form-row">
                        <label for="sp-minutes">Estimated Duration (minutes)</label>
                        <input id="sp-minutes" type="number" min="5" max="300" value="${Number(init.estimatedMinutes || 30)}">
                    </div>
                </div>
                <div class="fc-form-row">
                    <label for="sp-desc">Description / Notes (Optional)</label>
                    <input id="sp-desc" type="text" maxlength="400" value="${escape(init.description || "")}" placeholder="Optional checklist or study goal...">
                </div>
                <div class="fc-form-actions">
                    <button type="submit" class="sl-btn sl-btn-primary">${editing ? "Save Task" : "Add Task"}</button>
                    <button type="button" class="sl-btn" id="sp-cancel-form">Cancel</button>
                </div>
            </form>
        `;
    }

    function renderCalendar() {
        const monthDate = new Date(state.calendarYear, state.calendarMonth, 1);
        const label = monthDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
        const today = localDateKey();
        const cells = buildCalendarGrid(state.calendarYear, state.calendarMonth);

        const countByDate = new Map();
        state.tasks.forEach(t => {
            if (!t.dueDate) return;
            const prev = countByDate.get(t.dueDate) || { total: 0, pending: 0 };
            prev.total++;
            if (t.status !== "completed") prev.pending++;
            countByDate.set(t.dueDate, prev);
        });

        return `
            <section class="sp-calendar-card" aria-label="Monthly calendar">
                <div class="sp-cal-head">
                    <h3>${escape(label)}</h3>
                    <div class="sl-header-actions">
                        <button type="button" class="sl-btn-sm" id="sp-cal-prev">← Prev</button>
                        <button type="button" class="sl-btn-sm" id="sp-cal-today">Today</button>
                        <button type="button" class="sl-btn-sm" id="sp-cal-next">Next →</button>
                        ${state.selectedDate ? `<button type="button" class="sl-btn-sm sl-btn-primary" id="sp-add-for-date">+ Add Task (${escape(state.selectedDate)})</button>` : ""}
                        ${state.selectedDate ? `<button type="button" class="sl-btn-sm" id="sp-clear-date">Show All Dates</button>` : ""}
                    </div>
                </div>
                <div class="sp-cal-weekdays">
                    <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
                </div>
                <div class="sp-cal-grid">
                    ${cells.map(c => {
                        if (!c) return `<div class="sp-cal-empty"></div>`;
                        const info = countByDate.get(c.dateKey);
                        const isToday = c.dateKey === today;
                        const isSel = c.dateKey === state.selectedDate;
                        return `
                            <button
                                type="button"
                                class="sp-cal-day ${isToday ? "is-today" : ""} ${isSel ? "is-selected" : ""}"
                                data-sp-date="${c.dateKey}"
                                aria-pressed="${isSel}"
                            >
                                <span class="sp-cal-num">${c.day}</span>
                                ${info ? `<span class="sp-cal-badge">${info.pending > 0 ? `${info.pending} due` : `${info.total} done`}</span>` : ""}
                            </button>
                        `;
                    }).join("")}
                </div>
            </section>
        `;
    }

    function render() {
        const profile = getActiveProfile();
        const today = localDateKey();
        const nowHM = localTimeHM();

        const todayTasks = state.tasks.filter(t => t.dueDate === today);
        const todayDone = todayTasks.filter(t => t.status === "completed").length;
        const todayPct = todayTasks.length ? Math.round((todayDone / todayTasks.length) * 100) : 0;
        const overdueCount = state.tasks.filter(t => isOverdue(t, today, nowHM)).length;
        const upcomingCount = state.tasks.filter(t => t.status !== "completed" && t.dueDate > today).length;
        const completedCount = state.tasks.filter(t => t.status === "completed").length;

        const filtered = getFilteredTasks();
        const recs = getRecommendedSuggestions();

        page.innerHTML = `
            <div class="sl-page-header">
                <div>
                    <p class="page-eyebrow">OFFLINE STUDY SCHEDULE · ${escape(today)}</p>
                    <h2>📅 Study Planner</h2>
                    <p>Organize study goals, track deadlines on your local calendar, and turn recommendations into scheduled tasks.</p>
                </div>
                <div class="sl-header-actions">
                    <button type="button" class="sl-btn ${state.viewMode === "list" ? "sl-btn-active" : ""}" id="sp-view-list">List View</button>
                    <button type="button" class="sl-btn ${state.viewMode === "calendar" ? "sl-btn-active" : ""}" id="sp-view-cal">Calendar View</button>
                    <button type="button" class="sl-btn sl-btn-primary" id="sp-new-task">+ Add Task</button>
                </div>
            </div>

            ${!profile ? `
                <div class="sl-notice-banner">
                    <span>Create or select a student profile to create and save study planner tasks.</span>
                    <button type="button" class="sl-btn-sm" id="sp-open-profile">Create Profile</button>
                </div>
            ` : ""}

            <div class="fc-stats-grid">
                <article class="fc-stat-card"><span>Today's Progress</span><strong>${todayDone}/${todayTasks.length} (${todayPct}%)</strong></article>
                <article class="fc-stat-card"><span>Overdue Tasks</span><strong>${overdueCount}</strong></article>
                <article class="fc-stat-card"><span>Upcoming Tasks</span><strong>${upcomingCount}</strong></article>
                <article class="fc-stat-card"><span>Completed Total</span><strong>${completedCount}</strong></article>
            </div>

            <div class="fc-progress-track sp-day-track" aria-label="Daily task completion">
                <div class="fc-progress-fill" style="width:${todayPct}%"></div>
            </div>

            ${state.showForm ? renderForm() : ""}
            ${state.viewMode === "calendar" ? renderCalendar() : ""}

            ${recs.length ? `
                <section class="sp-rec-section">
                    <h3>Recommended Study Tasks</h3>
                    <div class="sp-rec-grid">
                        ${recs.map((rec, idx) => `
                            <article class="sp-rec-card">
                                <div>
                                    <span class="sl-badge">${escape(rec.subject)}</span>
                                    <strong>${escape(rec.title)}</strong>
                                    <small>${escape(rec.reason)}</small>
                                </div>
                                <button type="button" class="sl-btn-sm ${rec.alreadyAdded ? "" : "sl-btn-primary"}" data-sp-add-rec="${idx}" ${rec.alreadyAdded ? "disabled" : ""}>
                                    ${rec.alreadyAdded ? "✓ In Planner" : "+ Add to Planner"}
                                </button>
                            </article>
                        `).join("")}
                    </div>
                </section>
            ` : ""}

            <div class="lib-controls-panel">
                <div class="sp-filter-row">
                    <label for="sp-search" class="sr-only">Search study tasks</label>
                    <input id="sp-search" type="search" class="lib-search-input" maxlength="100" placeholder="Search tasks..." value="${escape(state.search)}">
                    <label for="sp-filter-subj" class="sr-only">Filter by subject</label>
                    <select id="sp-filter-subj" class="lib-select">
                        <option value="All" ${state.subjectFilter === "All" ? "selected" : ""}>All Subjects</option>
                        ${getSubjects().map(s => `<option value="${escape(s)}" ${state.subjectFilter === s ? "selected" : ""}>${escape(s)}</option>`).join("")}
                    </select>
                    <label for="sp-filter-pri" class="sr-only">Filter by priority</label>
                    <select id="sp-filter-pri" class="lib-select">
                        <option value="All" ${state.priorityFilter === "All" ? "selected" : ""}>All Priorities</option>
                        ${PRIORITIES.map(p => `<option value="${p}" ${state.priorityFilter === p ? "selected" : ""}>${p}</option>`).join("")}
                    </select>
                    <label for="sp-sort" class="sr-only">Sort tasks</label>
                    <select id="sp-sort" class="lib-select">
                        <option value="deadline" ${state.sort === "deadline" ? "selected" : ""}>Sort: Deadline</option>
                        <option value="priority" ${state.sort === "priority" ? "selected" : ""}>Sort: Priority</option>
                    </select>
                </div>
                <div class="lib-category-pills" role="group" aria-label="Task status filter">
                    ${[
                        { id: "all", label: `All (${state.tasks.length})` },
                        { id: "today", label: "Today Pending" },
                        { id: "upcoming", label: "Upcoming" },
                        { id: "overdue", label: `Overdue (${overdueCount})` },
                        { id: "completed", label: `Completed (${completedCount})` }
                    ].map(f => `
                        <button type="button" class="sl-chip-btn ${state.statusFilter === f.id ? "active" : ""}" data-sp-status="${f.id}">${f.label}</button>
                    `).join("")}
                </div>
            </div>

            ${!filtered.length ? `
                <div class="sl-empty">
                    <h3>No tasks match this view</h3>
                    <p>Add a new study task or choose one from your personalized recommendations above.</p>
                </div>
            ` : `
                <div class="sp-task-list">
                    ${filtered.map(task => {
                        const overdue = isOverdue(task, today, nowHM);
                        const done = task.status === "completed";
                        const topic = task.topicId ? integration.findTopic(task.topicId) : null;
                        return `
                            <article class="sp-task-card ${done ? "is-done" : ""} ${overdue ? "is-overdue" : ""}">
                                <div class="sp-task-main">
                                    <button
                                        type="button"
                                        class="sp-check-btn ${done ? "checked" : ""}"
                                        data-sp-toggle="${escape(task.id)}"
                                        aria-label="${done ? "Mark incomplete" : "Mark complete"}: ${escape(task.title)}"
                                    >
                                        ${done ? "✓" : ""}
                                    </button>
                                    <div class="sp-task-body">
                                        <div class="lib-card-top">
                                            <span class="sl-badge">${escape(task.subject)}</span>
                                            <span class="sl-badge sp-pri-${task.priority.toLowerCase()}">${escape(task.priority)}</span>
                                            ${overdue ? `<span class="sl-badge sp-overdue-badge">Overdue</span>` : ""}
                                        </div>
                                        <h4>${escape(task.title)}</h4>
                                        ${task.description ? `<p>${escape(task.description)}</p>` : ""}
                                        <small>
                                            Due: ${escape(task.dueDate)}${task.dueTime ? ` at ${escape(task.dueTime)}` : ""} · Est. ${task.estimatedMinutes} min
                                        </small>
                                        ${topic ? `
                                            <div class="tutor-shortcut-row">
                                                <button type="button" class="sl-btn-sm" data-sp-nav="lesson" data-topic-id="${escape(topic.id)}">📖 Lesson</button>
                                                <button type="button" class="sl-btn-sm" data-sp-nav="quiz" data-topic-id="${escape(topic.id)}">📝 Quiz</button>
                                                <button type="button" class="sl-btn-sm" data-sp-nav="library" data-topic-id="${escape(topic.id)}">📚 Notes</button>
                                                <button type="button" class="sl-btn-sm" data-sp-nav="flashcards" data-topic-id="${escape(topic.id)}">🗂️ Cards</button>
                                                <button type="button" class="sl-btn-sm" data-sp-focus-task="${escape(task.id)}">⏱️ Focus</button>
                                            </div>
                                        ` : `
                                            <div class="tutor-shortcut-row">
                                                <button type="button" class="sl-btn-sm" data-sp-focus-task="${escape(task.id)}">⏱️ Start Focus Timer</button>
                                            </div>
                                        `}
                                    </div>
                                </div>
                                <div class="sp-task-actions">
                                    <button type="button" class="sl-btn-sm" data-sp-edit="${escape(task.id)}">Edit</button>
                                    <button type="button" class="sl-btn-sm sl-btn-danger-outline" data-sp-delete="${escape(task.id)}">Delete</button>
                                </div>
                            </article>
                        `;
                    }).join("")}
                </div>
            `}
        `;
    }

    // Event delegation
    page.addEventListener("input", event => {
        if (event.target.id === "sp-search") {
            state.search = event.target.value;
            render();
            const restored = page.querySelector("#sp-search");
            if (restored) {
                restored.focus();
                restored.setSelectionRange(restored.value.length, restored.value.length);
            }
        }
    });

    page.addEventListener("change", event => {
        if (event.target.id === "sp-filter-subj") {
            state.subjectFilter = event.target.value;
            render();
        } else if (event.target.id === "sp-filter-pri") {
            state.priorityFilter = event.target.value;
            render();
        } else if (event.target.id === "sp-sort") {
            state.sort = event.target.value;
            render();
        }
    });

    page.addEventListener("submit", async event => {
        if (event.target.id === "sp-task-form") {
            event.preventDefault();
            await saveTask({
                id: state.editTaskId,
                title: page.querySelector("#sp-title")?.value,
                subject: page.querySelector("#sp-subject")?.value,
                topicId: page.querySelector("#sp-topic")?.value,
                priority: page.querySelector("#sp-priority")?.value,
                dueDate: page.querySelector("#sp-date")?.value,
                dueTime: page.querySelector("#sp-time")?.value,
                estimatedMinutes: page.querySelector("#sp-minutes")?.value,
                description: page.querySelector("#sp-desc")?.value
            });
        }
    });

    page.addEventListener("click", async event => {
        const btn = event.target.closest("button");
        if (!btn) return;

        if (btn.id === "sp-open-profile") {
            window.EduBotProfileUI?.open();
            return;
        }
        if (btn.id === "sp-view-list") {
            state.viewMode = "list";
            state.selectedDate = null;
            render();
            return;
        }
        if (btn.id === "sp-view-cal") {
            state.viewMode = "calendar";
            render();
            return;
        }
        if (btn.id === "sp-new-task" || btn.id === "sp-add-for-date") {
            if (!getActiveProfile()) {
                window.EduBotLayout?.showToast("Create or select a student profile first.");
                window.EduBotProfileUI?.open();
                return;
            }
            state.editTaskId = null;
            state.formDefaults = {
                title: "",
                subject: getSubjects()[0] || "Maths",
                topicId: "",
                description: "",
                dueDate: state.selectedDate || localDateKey(),
                dueTime: "",
                estimatedMinutes: 30,
                priority: "Medium"
            };
            state.showForm = true;
            render();
            return;
        }
        if (btn.id === "sp-close-form" || btn.id === "sp-cancel-form") {
            state.showForm = false;
            state.editTaskId = null;
            render();
            return;
        }
        if (btn.id === "sp-cal-prev") {
            state.calendarMonth--;
            if (state.calendarMonth < 0) {
                state.calendarMonth = 11;
                state.calendarYear--;
            }
            render();
            return;
        }
        if (btn.id === "sp-cal-next") {
            state.calendarMonth++;
            if (state.calendarMonth > 11) {
                state.calendarMonth = 0;
                state.calendarYear++;
            }
            render();
            return;
        }
        if (btn.id === "sp-cal-today") {
            const d = new Date();
            state.calendarYear = d.getFullYear();
            state.calendarMonth = d.getMonth();
            state.selectedDate = localDateKey(d);
            render();
            return;
        }
        if (btn.id === "sp-clear-date") {
            state.selectedDate = null;
            render();
            return;
        }
        if (btn.dataset.spDate) {
            state.selectedDate = state.selectedDate === btn.dataset.spDate ? null : btn.dataset.spDate;
            render();
            return;
        }
        if (btn.dataset.spStatus) {
            state.statusFilter = btn.dataset.spStatus;
            render();
            return;
        }
        if (btn.dataset.spToggle) {
            await toggleTaskStatus(btn.dataset.spToggle);
            return;
        }
        if (btn.dataset.spEdit) {
            state.editTaskId = btn.dataset.spEdit;
            state.showForm = true;
            render();
            return;
        }
        if (btn.dataset.spDelete) {
            const t = state.tasks.find(x => x.id === btn.dataset.spDelete);
            if (!t || !window.confirm(`Delete task "${t.title}"?`)) return;
            await deleteTask(t.id);
            return;
        }
        if (btn.dataset.spAddRec !== undefined) {
            const recs = getRecommendedSuggestions();
            const rec = recs[Number(btn.dataset.spAddRec)];
            if (rec) await addRecommendedTask(rec);
            return;
        }
        if (btn.dataset.spFocusTask) {
            const t = state.tasks.find(x => x.id === btn.dataset.spFocusTask);
            if (window.EduBotFocus?.openWithTask && t) {
                window.EduBotFocus.openWithTask(t.id, t.subject);
            } else {
                integration.navigate("focus");
            }
            return;
        }
        if (btn.dataset.spNav && btn.dataset.topicId) {
            const topic = integration.findTopic(btn.dataset.topicId);
            if (!topic) return;
            if (btn.dataset.spNav === "lesson") openTopic(topic);
            else if (btn.dataset.spNav === "quiz") startQuiz(topic);
            else if (btn.dataset.spNav === "library") window.EduBotStudyLibrary?.openResource(topic.id);
            else if (btn.dataset.spNav === "flashcards") window.EduBotFlashcards?.practiceTopic(topic.id);
        }
    });

    integration.on("pagechange", detail => {
        if (detail?.page === "planner") {
            loadTasks(false).then(() => render());
        }
    });

    document.addEventListener("edubot:profilechange", () => {
        clearSearchEntries();
        state.loadedProfileId = null;
        state.tasks = [];
        state.showForm = false;
        state.editTaskId = null;
        if (integration.getCurrentPage() === "planner") {
            loadTasks(true);
        }
    });

    if (getActiveProfile()?.id) {
        loadTasks(false);
    }

    window.EduBotPlanner = Object.freeze({
        open: () => {
            integration.navigate("planner");
            return loadTasks(false);
        },
        openNewTask: () => {
            state.showForm = true;
            state.editTaskId = null;
            integration.navigate("planner");
            return loadTasks(false).then(() => render());
        },
        openTaskById: taskId => {
            integration.navigate("planner");
            return loadTasks(false).then(() => {
                const t = state.tasks.find(x => x.id === taskId);
                if (t) {
                    state.editTaskId = t.id;
                    state.showForm = true;
                }
                render();
            });
        },
        saveTask,
        toggleTaskStatus,
        deleteTask,
        addRecommendedTask,
        getRecommendedSuggestions,
        getTasks: () => [...state.tasks],
        getDaysInMonth,
        isOverdue,
        getDashboardCounts: async profileId => {
            const pid = profileId || getActiveProfile()?.id;
            if (!pid) return { todayPending: 0, todayCompleted: 0 };
            const recs = await db.getProfileRecords("tasks", pid);
            const today = localDateKey();
            const todays = (recs || []).filter(t => t && t.dueDate === today);
            return {
                todayPending: todays.filter(t => t.status !== "completed").length,
                todayCompleted: todays.filter(t => t.status === "completed").length
            };
        }
    });

    console.log("EduBot Study Planner module loaded.");
})();
