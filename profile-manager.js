(function () {
    "use strict";

    if (window.EduBotProfileManager) return;

    const service = window.EduBotProfiles;
    const integration = window.EduBotIntegration;

    if (!service || !integration) {
        throw new Error("Profile manager dependencies missing.");
    }

    const escape = integration.escapeHTML;

    const main = document.querySelector(".app-main");

    if (!main) {
        throw new Error("Application workspace missing.");
    }

    let busy = false;
    let selectedAvatar = "👨‍🎓";
    let renderVersion = 0;

    // Create profile selection page.

    const page = document.createElement("section");

    page.id = "profiles-page";
    page.className = "page profile-manager-page";
    page.hidden = true;

    main.appendChild(page);

    // Create add student dialog.

    const dialog = document.createElement("dialog");

    dialog.id = "pm-create-dialog";
    dialog.className = "pm-dialog";

    dialog.setAttribute("aria-modal", "true");

    dialog.setAttribute(
        "aria-labelledby",
        "pm-dialog-title"
    );

    dialog.innerHTML = `
        <h2 id="pm-dialog-title">Add Student</h2>

        <p class="pm-dialog-description">
            Create another local student profile.
        </p>

        <form id="pm-create-form">

            <div class="pm-field-label">
                Choose Avatar
            </div>

            <div
                class="pm-avatar-grid"
                id="pm-avatar-options"
            ></div>

            <div class="pm-field">
                <label for="pm-name">Student Name *</label>

                <input
                    id="pm-name"
                    type="text"
                    minlength="2"
                    maxlength="40"
                    required
                    autocomplete="off"
                    placeholder="Enter student name"
                >
            </div>

            <div class="pm-field">
                <label for="pm-education">
                    Education Level
                </label>

                <select id="pm-education">
                    ${service.getEducationLevels()
                        .map(level => `
                            <option value="${escape(level)}">
                                ${escape(level)}
                            </option>
                        `).join("")}
                </select>
            </div>

            <div class="pm-field">
                <label for="pm-course">
                    Class / Semester / Course
                </label>

                <input
                    id="pm-course"
                    type="text"
                    maxlength="100"
                    placeholder="e.g. Class 10 or B.Tech"
                >
            </div>

            <div class="pm-field">
                <label for="pm-language">
                    Preferred Language
                </label>

                <select id="pm-language">
                    ${service.getLanguages()
                        .map(language => `
                            <option value="${escape(language)}">
                                ${escape(language)}
                            </option>
                        `).join("")}
                </select>
            </div>

            <div class="pm-field">
                <label for="pm-goal">
                    Daily Learning Target
                </label>

                <select id="pm-goal">
                    ${service.getGoals()
                        .map(goal => `
                            <option value="${goal}">
                                ${goal} activities/day
                            </option>
                        `).join("")}
                </select>
            </div>

            <div
                class="pm-error"
                id="pm-create-error"
                role="alert"
                hidden
            ></div>

            <div class="pm-dialog-actions">

                <button
                    type="button"
                    class="pm-edit"
                    id="pm-cancel"
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    class="pm-select"
                    id="pm-create-submit"
                >
                    Create Student
                </button>

            </div>

        </form>
    `;

    document.body.appendChild(dialog);

    const form = dialog.querySelector("#pm-create-form");

    function toast(message) {
        window.EduBotLayout?.showToast(message);
    }

    function report(error) {

        console.error("EduBot Profile Manager:", error);

        window.EduBotErrors?.record(
            "Profile Manager Error",
            error.message || String(error),
            { operation: "profile-manager" }
        );

    }

    function open() {

        window.EduBotLayout?.closeSidebar(false);

        integration.navigate("profiles");

    }

    // Render profile cards.

    function profileCard(profile, activeId) {

        const active = profile.id === activeId;

        return `
            <article class="pm-card ${active ? "active" : ""}">

                <div class="pm-avatar">
                    ${escape(profile.avatar || "👤")}
                </div>

                <div class="pm-card-info">

                    <h3>${escape(profile.name)}</h3>

                    <p>
                        ${escape(
                            profile.course ||
                            profile.educationLevel ||
                            "Student"
                        )}
                    </p>

                    ${active
                        ? `
                            <span class="pm-active-label">
                                ✓ Active Profile
                            </span>
                        `
                        : ""}

                </div>

                <button
                    type="button"
                    class="pm-select"
                    data-pm-action="select"
                    data-profile-id="${escape(profile.id)}"
                >
                    ${active ? "Continue" : "Switch Profile"}
                </button>

                <button
                    type="button"
                    class="pm-edit"
                    data-pm-action="edit"
                    data-profile-id="${escape(profile.id)}"
                >
                    Edit Profile
                </button>

            </article>
        `;

    }

    async function render() {

        const version = ++renderVersion;

        page.innerHTML = `
            <div class="pm-loading">
                Loading student profiles...
            </div>
        `;

        try {

            const profiles = await service.list();

            if (version !== renderVersion) return;

            const activeId = service.getActiveId();

            const limit = service.getMaxProfiles();

            page.innerHTML = `
                <div class="pm-heading">

                    <div class="pm-brand">🎓</div>

                    <h2>Who's learning today?</h2>

                    <p>
                        Choose your personal EduBot profile.
                    </p>

                </div>

                <div class="pm-count">
                    ${profiles.length} of ${limit} local profiles
                </div>

                <div class="pm-privacy">
                    <strong>Personal Learning Workspace</strong>
                    <p>
                        Every student has separate completed lessons,
                        quiz scores and learning activity.
                        Your progress is saved locally on this device.
                    </p>
                </div>

                <div class="pm-grid">

                    ${profiles.map(profile =>
                        profileCard(profile, activeId)
                    ).join("")}

                    ${profiles.length < limit
                        ? `
                            <button
                                type="button"
                                class="pm-card pm-add-card"
                                data-pm-action="add"
                            >
                                <span class="pm-add-icon">+</span>
                                <strong>Add Student</strong>
                                <p>Create another local profile</p>
                            </button>
                        `
                        : ""}

                </div>

                <div class="pm-privacy">

                    <strong>🔒 Offline Student Profiles</strong>

                    <p>
                        All student profiles are stored locally
                        in this browser. No online account or
                        cloud connection is required.
                    </p>

                    <p>
                        These profiles are not password-protected
                        accounts.
                    </p>

                </div>
            `;

        } catch (error) {

            if (version !== renderVersion) return;

            page.innerHTML = `
                <div class="student-profile-card">

                    <h3>Unable to load profiles</h3>

                    <p class="pm-error">
                        ${escape(error.message)}
                    </p>

                    <button
                        type="button"
                        class="pm-switch-shortcut"
                        data-pm-action="retry"
                    >
                        Retry
                    </button>

                </div>
            `;

            report(error);

        }

    }

    // Avatar selection

    function renderAvatars() {

        dialog.querySelector(
            "#pm-avatar-options"
        ).innerHTML = service.getAvatars().map(
            (avatar, index) => `
                <button
                    type="button"
                    class="pm-avatar-choice ${
                        selectedAvatar === avatar
                            ? "selected"
                            : ""
                    }"
                    data-pm-avatar="${escape(avatar)}"
                    aria-label="Avatar ${index + 1}"
                    aria-pressed="${selectedAvatar === avatar}"
                >
                    ${escape(avatar)}
                </button>
            `
        ).join("");

    }

    function showCreateError(message) {

        const errorBox = dialog.querySelector(
            "#pm-create-error"
        );

        errorBox.textContent = message;
        errorBox.hidden = false;

    }

    function openCreate() {

        if (busy || dialog.open) return;

        form.reset();

        selectedAvatar = "👨‍🎓";

        dialog.querySelector("#pm-language").value =
            "Hinglish";

        dialog.querySelector("#pm-education").value =
            "Independent Learner";

        dialog.querySelector("#pm-goal").value = "5";

        dialog.querySelector(
            "#pm-create-error"
        ).hidden = true;

        renderAvatars();

        dialog.showModal();

        dialog.querySelector("#pm-name").focus();

    }

    dialog.addEventListener("click", event => {

        if (busy) return;

        const button = event.target.closest(
            "[data-pm-avatar]"
        );

        if (!button) return;

        selectedAvatar = button.dataset.pmAvatar;

        dialog.querySelectorAll(
            "[data-pm-avatar]"
        ).forEach(item => {

            const selected =
                item.dataset.pmAvatar === selectedAvatar;

            item.classList.toggle("selected", selected);

            item.setAttribute(
                "aria-pressed",
                String(selected)
            );

        });

    });

    dialog.querySelector(
        "#pm-cancel"
    ).addEventListener("click", () => {

        if (!busy) dialog.close();

    });

    dialog.addEventListener("cancel", event => {

        if (busy) event.preventDefault();

    });

    // Warn before discarding unfinished quiz state.

    function confirmQuizExit() {

        if (
            typeof quizState !== "undefined" &&
            quizState.topic &&
            !quizState.finished
        ) {

            return window.confirm(
                "An unfinished quiz is open. " +
                "Switching students will discard this " +
                "unfinished attempt. Continue?"
            );

        }

        return true;

    }

    function clearTransientLearningState() {

        if (typeof quizState !== "undefined") {

            quizState.topic = null;
            quizState.questions = [];
            quizState.currentQuestion = 0;
            quizState.answers = [];
            quizState.score = 0;
            quizState.finished = false;

        }

        if (typeof appState !== "undefined") {

            appState.selectedTopic = null;
            appState.currentStep = 0;

        }

        // Completed topics and saved quiz history
        // are deliberately preserved until Step 2.4.

    }

    // Create additional profile.

    form.addEventListener("submit", async event => {

        event.preventDefault();

        if (busy) return;

        if (!confirmQuizExit()) return;

        busy = true;

        const submit = dialog.querySelector(
            "#pm-create-submit"
        );

        submit.disabled = true;
        submit.textContent = "Creating...";

        const previousId = service.getActiveId();

        try {

            const profile = await service.create({

                name: dialog.querySelector("#pm-name").value,

                avatar: selectedAvatar,

                educationLevel:
                    dialog.querySelector("#pm-education").value,

                course:
                    dialog.querySelector("#pm-course").value,

                language:
                    dialog.querySelector("#pm-language").value,

                dailyGoal: Number(
                    dialog.querySelector("#pm-goal").value
                ),

                preferredSubjects: []

            }, true);

            if (previousId !== profile.id) {
                clearTransientLearningState();
            }

            dialog.close();

            toast("Student profile created.");

            integration.navigate("profile");

        } catch (error) {

            showCreateError(
                error.message || "Unable to create profile."
            );

            report(error);

        } finally {

            busy = false;

            submit.disabled = false;
            submit.textContent = "Create Student";

        }

    });

    // Switch or edit profile.

    async function selectProfile(profileId, edit = false) {

        if (busy) return;

        const previousId = service.getActiveId();

        const changing = previousId !== profileId;

        if (changing && !confirmQuizExit()) return;

        busy = true;

        try {

            const profile = await service.switchProfile(
                profileId
            );

            if (changing) {

                clearTransientLearningState();

                toast(`Switched to ${profile.name}`);

            }

            integration.navigate(
                edit ? "profile" : "home"
            );

        } catch (error) {

            toast(error.message || "Profile switch failed.");

            report(error);

        } finally {

            busy = false;

        }

    }

    page.addEventListener("click", event => {

        const button = event.target.closest(
            "[data-pm-action]"
        );

        if (!button || busy) return;

        switch (button.dataset.pmAction) {

            case "add":
                openCreate();
                break;

            case "select":
                selectProfile(button.dataset.profileId);
                break;

            case "edit":
                selectProfile(
                    button.dataset.profileId,
                    true
                );
                break;

            case "retry":
                render();
                break;

        }

    });

    // Add sidebar shortcut.

    function mountNavigation() {

        if (document.getElementById("pm-nav")) return;

        const sidebar = document.querySelector(
            "#app-sidebar .sidebar-nav"
        );

        if (!sidebar) return;

        const button = document.createElement("button");

        button.type = "button";
        button.id = "pm-nav";
        button.className = "sidebar-link nav-btn";
        button.dataset.page = "profiles";

        button.innerHTML = `
            <span class="sidebar-icon">👥</span>
            <span>Switch Student</span>
        `;

        button.addEventListener("click", open);

        const profileNav = document.getElementById(
            "student-profile-nav"
        );

        if (profileNav) {
            profileNav.after(button);
        } else {
            sidebar.appendChild(button);
        }

    }

    // Header avatar opens the profile selector.
    // Capture phase prevents the old profile click handler.

    function mountHeaderShortcut() {

        const avatar = document.querySelector(
            ".app-header .profile-avatar"
        );

        if (!avatar || avatar.dataset.pmBound) return;

        avatar.dataset.pmBound = "true";

        avatar.classList.add("pm-header-switch");

        avatar.addEventListener("click", event => {

            event.preventDefault();
            event.stopImmediatePropagation();

            open();

        }, true);

        avatar.addEventListener("keydown", event => {

            if (
                event.key !== "Enter" &&
                event.key !== " "
            ) return;

            event.preventDefault();
            event.stopImmediatePropagation();

            open();

        }, true);

    }

    // Add switch shortcut to existing profile editor.

    function mountEditorShortcut() {

        const heading = document.querySelector(
            "#profile-page .student-profile-heading"
        );

        if (
            !heading ||
            heading.querySelector("#pm-editor-switch")
        ) return;

        const button = document.createElement("button");

        button.type = "button";
        button.id = "pm-editor-switch";
        button.className = "pm-switch-shortcut";
        button.textContent = "← Switch Student";

        button.style.marginTop = "14px";

        button.addEventListener("click", open);

        heading.appendChild(button);

    }

    // Navigation events

    integration.on("pagechange", event => {

        const nav = document.getElementById("pm-nav");

        const active = event.page === "profiles";

        if (nav) {

            nav.classList.toggle("active", active);

            if (active) {
                nav.setAttribute("aria-current", "page");
            } else {
                nav.removeAttribute("aria-current");
            }

        }

        if (active) {
            render();
        }

        if (event.page === "profile") {
            mountEditorShortcut();
        }

        mountHeaderShortcut();

    });

    document.addEventListener(
        "edubot:profilechange",
        () => {

            if (
                integration.getCurrentPage() === "profiles"
            ) {
                render();
            }

        }
    );

    // Restore editor shortcut after async profile rendering.

    const editor = document.getElementById("profile-page");

    if (editor) {

        const observer = new MutationObserver(() => {

            if (!editor.hidden) {
                mountEditorShortcut();
            }

        });

        observer.observe(editor, {
            childList: true,
            subtree: true
        });

    }

    window.EduBotProfileManager = Object.freeze({

        open,
        refresh: render,
        openCreate,
        selectProfile

    });

    mountNavigation();
    mountHeaderShortcut();

    service.initialize().catch(report);

    console.log(
        "EduBot Multiple Profile Manager initialized."
    );

})();
