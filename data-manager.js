(function () {
    "use strict";

    if (window.EduBotDataManager) return;

    const backup = window.EduBotBackup;
    const profiles = window.EduBotProfiles;
    const progress = window.EduBotProfileProgress;
    const integration = window.EduBotIntegration;

    if (!backup || !profiles || !progress || !integration) {
        throw new Error("Data manager dependencies missing.");
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");

    if (!main) {
        throw new Error("Application workspace missing.");
    }

    let busy = false;
    let pendingImport = null;
    let pendingDelete = null;
    let renderVersion = 0;

    let status = {
        message: "",
        error: false
    };

    const page = document.createElement("section");

    page.id = "data-manager-page";
    page.className = "page data-manager-page";
    page.hidden = true;

    main.appendChild(page);

    const dialog = document.createElement("dialog");

    dialog.id = "dm-confirm-dialog";
    dialog.className = "dm-dialog";

    dialog.setAttribute(
        "aria-labelledby",
        "dm-dialog-title"
    );

    document.body.appendChild(dialog);

    function formatBytes(bytes) {

        if (!Number.isFinite(bytes)) {
            return "Unavailable";
        }

        if (bytes === 0) return "0 B";

        const units = ["B", "KB", "MB", "GB", "TB"];

        const index = Math.min(
            units.length - 1,
            Math.max(
                0,
                Math.floor(
                    Math.log(bytes) / Math.log(1024)
                )
            )
        );

        return (
            bytes / Math.pow(1024, index)
        ).toFixed(index === 0 ? 0 : 1) +
            " " + units[index];

    }

    function formatDate(value) {

        const date = new Date(value);

        return Number.isFinite(date.getTime())
            ? date.toLocaleString()
            : "Unknown date";

    }

    function setStatus(message, error = false) {

        status = {
            message: String(message),
            error
        };

        const element = page.querySelector("#dm-status");

        if (element) {

            element.textContent = status.message;

            element.hidden = !status.message;

            element.classList.toggle(
                "error",
                error
            );

        }

        window.EduBotLayout?.showToast(
            status.message
        );

    }

    function setBusy(value) {

        busy = value;

        page.querySelectorAll(
            "button, input"
        ).forEach(element => {

            if (value) {

                element.dataset.dmWasDisabled =
                    String(element.disabled);

                element.disabled = true;

            } else if (
                element.dataset.dmWasDisabled !== undefined
            ) {

                element.disabled =
                    element.dataset.dmWasDisabled === "true";

                delete element.dataset.dmWasDisabled;

            }

        });

    }

    function statHTML(icon, value, label) {

        return `
            <div class="dm-stat">
                <div class="dm-stat-icon">${icon}</div>
                <strong>${escape(String(value))}</strong>
                <span>${escape(label)}</span>
            </div>
        `;

    }

    function studentHTML(student, summary, protectedId) {

        const active =
            student.id === profiles.getActiveId();

        const protectedProfile =
            student.id === protectedId;

        return `
            <div class="dm-student-row">

                <div class="dm-avatar">
                    ${escape(student.avatar || "👤")}
                </div>

                <div class="dm-student-info">

                    <strong>
                        ${escape(student.name)}
                    </strong>

                    <small>
                        ${summary.completedTopics} lessons
                        · ${summary.quizAttempts} quizzes
                        ${active ? " · Active" : ""}
                        ${protectedProfile
                            ? " · Original profile"
                            : ""}
                    </small>

                </div>

                <div class="dm-row-actions">

                    <button
                        type="button"
                        class="dm-button"
                        data-dm-action="export-student"
                        data-student-id="${escape(student.id)}"
                    >
                        Export
                    </button>

                    <button
                        type="button"
                        class="dm-button dm-danger"
                        data-dm-action="delete-student"
                        data-student-id="${escape(student.id)}"
                        ${active || protectedProfile
                            ? "disabled"
                            : ""}
                    >
                        Delete
                    </button>

                </div>

            </div>
        `;

    }

    function historyHTML(history) {

        if (!history.length) {

            return `
                <p class="dm-description">
                    No backup operations recorded yet.
                </p>
            `;

        }

        return history.map(item => {

            const labels = {
                export: "Backup export requested",
                import: "Backup imported",
                delete: "Student deleted"
            };

            return `
                <div class="dm-history-row">

                    <div class="dm-avatar">
                        ${item.type === "export"
                            ? "📤"
                            : item.type === "import"
                                ? "📥"
                                : "🗑️"}
                    </div>

                    <div class="dm-student-info">

                        <strong>
                            ${escape(
                                labels[item.type] ||
                                "Data operation"
                            )}
                        </strong>

                        <small>
                            ${escape(formatDate(item.date))}
                            · ${Number(item.profiles) || 0}
                            profile(s)
                            ${item.bytes
                                ? " · " +
                                  formatBytes(item.bytes)
                                : ""}
                        </small>

                        ${item.filename
                            ? `<small>
                                ${escape(item.filename)}
                               </small>`
                            : ""}

                    </div>

                </div>
            `;

        }).join("");

    }

    async function render() {

        const version = ++renderVersion;

        page.innerHTML = `
            <div class="dm-panel">
                Loading data management...
            </div>
        `;

        try {

            await window.EduBotProgressBridge.flush();

            const students = await profiles.list();

            const summaries = await Promise.all(
                students.map(student =>
                    progress.getSummary(student.id)
                )
            );

            const storage = await backup.getStorageInfo()
                .catch(() => ({
                    usage: null,
                    quota: null,
                    persistent: null
                }));

            const history = await backup.getHistory();

            const migration =
                await progress.getMigrationStatus();

            if (version !== renderVersion) return;

            const completed = summaries.reduce(
                (sum, item) =>
                    sum + item.completedTopics,
                0
            );

            const attempts = summaries.reduce(
                (sum, item) =>
                    sum + item.quizAttempts,
                0
            );

            const storagePercent =
                storage.quota > 0 &&
                Number.isFinite(storage.usage)
                    ? Math.min(
                        100,
                        storage.usage /
                        storage.quota * 100
                    )
                    : 0;

            page.innerHTML = `

                <header class="dm-heading">

                    <h2>Data Management</h2>

                    <p class="dm-description">
                        Backup, restore and manage your
                        offline learning data.
                    </p>

                </header>

                <div
                    id="dm-status"
                    class="dm-status ${
                        status.error ? "error" : ""
                    }"
                    role="status"
                    ${status.message ? "" : "hidden"}
                >
                    ${escape(status.message)}
                </div>

                <div class="dm-stats">

                    ${statHTML(
                        "👥",
                        students.length,
                        "Student profiles"
                    )}

                    ${statHTML(
                        "📚",
                        completed,
                        "Completed lessons"
                    )}

                    ${statHTML(
                        "📝",
                        attempts,
                        "Quiz attempts"
                    )}

                    ${statHTML(
                        "💾",
                        formatBytes(storage.usage),
                        "Browser origin storage"
                    )}

                </div>

                <div class="dm-grid">

                    <section class="dm-panel">

                        <h3>📤 Export Backup</h3>

                        <p class="dm-description">
                            Save your student profiles and
                            learning progress in a JSON file.
                        </p>

                        <div class="dm-export-options">

                            <label class="dm-option">

                                <input
                                    type="radio"
                                    name="dm-export-scope"
                                    value="all"
                                    checked
                                >

                                All student profiles

                            </label>

                            <label class="dm-option">

                                <input
                                    type="radio"
                                    name="dm-export-scope"
                                    value="current"
                                    ${profiles.getActiveId()
                                        ? ""
                                        : "disabled"}
                                >

                                Current student only

                            </label>

                        </div>

                        <button
                            type="button"
                            class="dm-button dm-primary dm-block"
                            data-dm-action="export"
                            ${students.length
                                ? ""
                                : "disabled"}
                        >
                            Download Complete Backup
                        </button>

                        <button
                            type="button"
                            class="dm-button dm-block dm-metadata-btn"
                            data-dm-action="export-metadata"
                            ${students.length
                                ? ""
                                : "disabled"}
                        >
                            Download Metadata-Only Backup (No Files)
                        </button>

                        <p class="dm-note">
                            Keep your backup somewhere safe.
                            JSON backups are not encrypted.
                        </p>

                    </section>

                    <section class="dm-panel">

                        <h3>📥 Restore Backup</h3>

                        <p class="dm-description">
                            Import an EduBot JSON backup
                            without overwriting current students.
                        </p>

                        <label
                            class="dm-upload"
                            for="dm-import-file"
                        >

                            <div class="dm-upload-icon">
                                📄
                            </div>

                            <strong>
                                Select Backup File
                            </strong>

                            <span>
                                JSON · Maximum 10 MB
                            </span>

                        </label>

                        <input
                            type="file"
                            id="dm-import-file"
                            class="dm-file-input"
                            accept=".json,application/json"
                        >

                        <p class="dm-note">
                            Imported students receive new
                            local profile IDs.
                        </p>

                    </section>

                </div>

                <section class="dm-panel">

                    <h3>👥 Manage Student Profiles</h3>

                    <div class="dm-student-list">

                        ${students.map(
                            (student, index) =>
                                studentHTML(
                                    student,
                                    summaries[index],
                                    migration?.ownerProfileId
                                )
                        ).join("")}

                    </div>

                    <p class="dm-note">
                        Switch to another student before
                        deleting the active profile.
                        The original migration profile is
                        protected in this version.
                    </p>

                </section>

                <section class="dm-panel">

                    <h3>💾 Browser Storage</h3>

                    <p class="dm-description">
                        Estimated usage:
                        ${formatBytes(storage.usage)}
                        /
                        ${formatBytes(storage.quota)}
                    </p>

                    <div
                        class="dm-storage-track"
                        role="progressbar"
                        aria-label="Browser storage usage"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        aria-valuenow="${Math.round(
                            storagePercent
                        )}"
                    >

                        <div
                            class="dm-storage-fill"
                            style="width:${storagePercent}%"
                        ></div>

                    </div>

                    <p class="dm-description">
                        Persistent storage:
                        ${storage.persistent === true
                            ? "Granted"
                            : storage.persistent === false
                                ? "Not granted"
                                : "Unavailable"}
                    </p>

                    <button
                        type="button"
                        class="dm-button dm-block"
                        data-dm-action="persist"
                        ${storage.persistent === true
                            ? "disabled"
                            : ""}
                    >
                        Request Persistent Storage
                    </button>

                    <p class="dm-note">
                        Browser estimates cover this origin,
                        not only EduBot learning records.
                        Persistent storage does not protect
                        against manual browser data deletion.
                    </p>

                </section>

                <section class="dm-panel">

                    <h3>🛟 Legacy Data Recovery</h3>

                    <p class="dm-description">
                        Export the original learning data
                        preserved during Step 2.4 migration.
                    </p>

                    <button
                        type="button"
                        class="dm-button dm-block"
                        data-dm-action="legacy"
                    >
                        Export Legacy Recovery File
                    </button>

                    <p class="dm-note">
                        Recovery files are intended for
                        manual recovery and are not regular
                        student backup files.
                    </p>

                </section>

                <section class="dm-panel">

                    <h3>🕒 Backup History</h3>

                    <div class="dm-history-list">
                        ${historyHTML(history)}
                    </div>

                </section>

                <section class="dm-panel">

                    <h3>🔒 Data Privacy</h3>

                    <p class="dm-description">
                        EduBot stores student information
                        locally in your browser. Backup files
                        are generated on your device.
                        No information is uploaded to a server.
                    </p>

                </section>

            `;

        } catch (error) {

            if (version !== renderVersion) return;

            page.innerHTML = `
                <div class="dm-panel">

                    <h3>Unable to load data</h3>

                    <p class="dm-description">
                        ${escape(error.message)}
                    </p>

                    <button
                        type="button"
                        class="dm-button dm-block"
                        data-dm-action="refresh"
                    >
                        Retry
                    </button>

                </div>
            `;

        }

    }

    // =====================================
    // IMPORT PREVIEW
    // =====================================

    async function previewImport(file) {

        if (busy || dialog.open) return;

        setBusy(true);

        try {

            const validated =
                await backup.readFile(file);

            const preview =
                await backup.inspectBackup(validated);

            pendingImport = validated;
            pendingDelete = null;

            const canImport =
                preview.profiles <= preview.availableSlots;

            dialog.innerHTML = `

                <h3 id="dm-dialog-title">
                    Restore Backup
                </h3>

                <p class="dm-description">
                    Created:
                    ${escape(formatDate(preview.createdAt))}
                </p>

                <p class="dm-description">
                    ${preview.profiles} student profile(s)
                    · ${preview.duplicateIds} matching IDs
                </p>

                ${preview.students.map(student => `

                    <div class="dm-preview-student">

                        <strong>
                            ${escape(student.avatar)}
                            ${escape(student.name)}
                        </strong>

                        <p>
                            ${student.completedTopics} lessons
                            · ${student.quizAttempts} quizzes
                        </p>

                        ${student.duplicate
                            ? "<small>Existing ID — import as copy</small>"
                            : ""}

                    </div>

                `).join("")}

                <p class="dm-note">

                    ${canImport
                        ? "All imported students will be added as separate profiles. Existing data will remain unchanged."
                        : "Not enough profile slots. Export and remove an inactive test profile first."}

                </p>

                <div class="dm-dialog-actions">

                    <button
                        type="button"
                        class="dm-button"
                        data-dm-dialog="cancel"
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        class="dm-button dm-primary"
                        data-dm-dialog="import"
                        ${canImport ? "" : "disabled"}
                    >
                        Import Students
                    </button>

                </div>

            `;

            dialog.showModal();

        } catch (error) {

            pendingImport = null;

            setStatus(error.message, true);

        } finally {

            setBusy(false);

            const input = page.querySelector(
                "#dm-import-file"
            );

            if (input) input.value = "";

        }

    }

    // =====================================
    // DELETE CONFIRMATION
    // =====================================

    async function previewDelete(profileId) {

        if (busy || dialog.open) return;

        const students = await profiles.list();

        const student = students.find(
            item => item.id === profileId
        );

        if (!student) {
            throw new Error("Student not found.");
        }

        if (student.id === profiles.getActiveId()) {

            throw new Error(
                "Switch to another student first."
            );

        }

        pendingDelete = student.id;
        pendingImport = null;

        dialog.innerHTML = `

            <h3 id="dm-dialog-title">
                Delete Student Profile
            </h3>

            <p class="dm-description">

                Permanently delete
                <strong>${escape(student.name)}</strong>
                and their saved learning progress?

            </p>

            <p class="dm-note">
                Export a backup before deleting.
                This operation cannot be undone without
                a backup file.
            </p>

            <label
                class="dm-description"
                for="dm-delete-confirm"
            >
                Type DELETE to confirm.
            </label>

            <input
                type="text"
                id="dm-delete-confirm"
                class="dm-delete-input"
                autocomplete="off"
                placeholder="DELETE"
            >

            <div class="dm-dialog-actions">

                <button
                    type="button"
                    class="dm-button"
                    data-dm-dialog="cancel"
                >
                    Cancel
                </button>

                <button
                    type="button"
                    class="dm-button dm-danger"
                    data-dm-dialog="delete"
                    disabled
                >
                    Delete Permanently
                </button>

            </div>

        `;

        dialog.showModal();

    }

    dialog.addEventListener("input", event => {

        if (event.target.id !== "dm-delete-confirm") {
            return;
        }

        const button = dialog.querySelector(
            '[data-dm-dialog="delete"]'
        );

        button.disabled =
            event.target.value !== "DELETE";

    });

    dialog.addEventListener("cancel", event => {

        if (busy) event.preventDefault();

    });

    dialog.addEventListener("close", () => {

        pendingImport = null;
        pendingDelete = null;

    });

    dialog.addEventListener("click", async event => {

        const button = event.target.closest(
            "[data-dm-dialog]"
        );

        if (!button || busy) return;

        const action = button.dataset.dmDialog;

        if (action === "cancel") {

            dialog.close();
            return;

        }

        setBusy(true);

        dialog.querySelectorAll("button")
            .forEach(item => item.disabled = true);

        try {

            if (action === "import" && pendingImport) {

                const imported =
                    await backup.importBackup(
                        pendingImport
                    );

                dialog.close();

                setStatus(
                    `${imported.length} student profile(s) imported.`
                );

            } else if (
                action === "delete" &&
                pendingDelete
            ) {

                const confirmation =
                    dialog.querySelector(
                        "#dm-delete-confirm"
                    );

                if (confirmation?.value !== "DELETE") {

                    throw new Error(
                        "Deletion confirmation required."
                    );

                }

                const deleted =
                    await backup.deleteProfile(
                        pendingDelete
                    );

                dialog.close();

                setStatus(
                    `${deleted.name} was deleted.`
                );

            }

            await render();

        } catch (error) {

            dialog.close();

            setStatus(error.message, true);

        } finally {

            setBusy(false);

        }

    });

    // =====================================
    // PAGE ACTIONS
    // =====================================

    page.addEventListener("change", event => {

        if (event.target.id !== "dm-import-file") {
            return;
        }

        const file = event.target.files?.[0];

        if (file) previewImport(file);

    });

    page.addEventListener("click", async event => {

        const button = event.target.closest(
            "[data-dm-action]"
        );

        if (!button || busy) return;

        const action = button.dataset.dmAction;

        if (action === "delete-student") {

            try {

                await previewDelete(
                    button.dataset.studentId
                );

            } catch (error) {

                setStatus(error.message, true);

            }

            return;

        }

        setBusy(true);

        try {

            switch (action) {

                case "export":
                case "export-metadata": {

                    const scope = page.querySelector(
                        '[name="dm-export-scope"]:checked'
                    )?.value;

                    const id = scope === "current"
                        ? profiles.getActiveId()
                        : null;

                    if (scope === "current" && !id) {
                        throw new Error(
                            "No active student selected."
                        );
                    }

                    const result = action === "export-metadata"
                        ? await backup.exportMetadataBackup(id)
                        : await backup.exportBackup(id);

                    setStatus(
                        `Backup download requested: ${
                            result.filename
                        }`
                    );

                    break;

                }

                case "export-student": {

                    const result =
                        await backup.exportBackup(
                            button.dataset.studentId
                        );

                    setStatus(
                        `Student backup requested: ${
                            result.filename
                        }`
                    );

                    break;

                }

                case "persist": {

                    const result =
                        await backup.requestPersistence();

                    setStatus(

                        !result.supported
                            ? "Persistent storage is not supported."
                            : result.granted
                                ? "Persistent storage granted."
                                : "Browser did not grant persistent storage."

                    );

                    break;

                }

                case "legacy":

                    await backup.exportLegacyBackup();

                    setStatus(
                        "Legacy recovery download requested."
                    );

                    break;

                case "refresh":
                    break;

            }

            await render();

        } catch (error) {

            setStatus(error.message, true);

        } finally {

            setBusy(false);

        }

    });

    // =====================================
    // NAVIGATION
    // =====================================

    function open() {

        window.EduBotLayout?.closeSidebar(false);

        integration.navigate("data-manager");

    }

    function mountNavigation() {

        if (document.getElementById("dm-nav")) return;

        const sidebar = document.querySelector(
            "#app-sidebar .sidebar-nav"
        ) || document.querySelector(
            "#app-sidebar .sidebar-content"
        );

        if (!sidebar) return;

        const button = document.createElement("button");

        button.type = "button";
        button.id = "dm-nav";
        button.className = "sidebar-link nav-btn";
        button.dataset.page = "data-manager";

        button.innerHTML = `
            <span class="sidebar-icon">💾</span>
            <span>Data Management</span>
        `;

        button.addEventListener("click", open);

        const settings = sidebar.querySelector(
            '[data-page="settings"]'
        );

        if (settings) {

            settings.after(button);

        } else {

            sidebar.appendChild(button);

        }

    }

    function mountSettingsShortcut() {

        const settings = document.getElementById(
            "settings-page"
        );

        if (!settings ||
            settings.querySelector("#dm-settings-link")) {
            return;
        }

        const button = document.createElement("button");

        button.type = "button";
        button.id = "dm-settings-link";
        button.className = "dm-button dm-block";
        button.textContent = "Backup & Data Management";

        button.addEventListener("click", open);

        settings.appendChild(button);

    }

    integration.on("pagechange", event => {

        const nav = document.getElementById("dm-nav");

        if (nav) {

            const active =
                event.page === "data-manager";

            nav.classList.toggle("active", active);

            if (active) {

                nav.setAttribute("aria-current", "page");

            } else {

                nav.removeAttribute("aria-current");

            }

        }

        if (event.page === "data-manager") {

            render();

        }

        if (event.page === "settings") {

            mountSettingsShortcut();

        }

    });

    window.addEventListener("edubot:settingschange", mountSettingsShortcut);
    window.addEventListener("edubot:themechange", mountSettingsShortcut);

    window.EduBotDataManager = Object.freeze({

        open,

        refresh: render,

        isBusy: () => busy

    });

    mountNavigation();
    mountSettingsShortcut();

    console.log("EduBot Data Manager loaded.");

})();
