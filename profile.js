// ==========================================
// EDUBOT 2.0 - STUDENT PROFILE INTERFACE
// ==========================================

(function () {

    "use strict";

    if (window.EduBotProfileUI) return;

    const service = window.EduBotProfiles;

    const integration = window.EduBotIntegration;

    if (!service || !integration) {

        throw new Error(
            "Profile dependencies are unavailable."
        );

    }

    const main = document.querySelector(".app-main");

    if (!main) {
        throw new Error("Application workspace missing.");
    }

    const DASHBOARD_KEY = "edubot_dashboard_v1";

    let initialized = false;
    let initializationError = null;
    let saving = false;
    let draft = null;

    const escape = integration.escapeHTML;

    // ======================================
    // CREATE PROFILE PAGE
    // ======================================

    const page = document.createElement("section");

    page.id = "profile-page";

    page.className = "page student-profile-page";

    page.hidden = true;

    main.appendChild(page);

    // ======================================
    // LEGACY DASHBOARD INFORMATION
    // ======================================

    function getLegacyPreferences() {

        try {

            const saved = JSON.parse(
                localStorage.getItem(DASHBOARD_KEY)
                || "{}"
            );

            return {

                name:
                    typeof saved.studentName === "string" &&
                    saved.studentName !== "Student"
                        ? saved.studentName.slice(0, 40)
                        : "",

                dailyGoal:
                    [3, 5, 10].includes(saved.dailyGoal)
                        ? saved.dailyGoal
                        : 5

            };

        } catch (_) {

            return {
                name: "",
                dailyGoal: 5
            };

        }

    }

    // ======================================
    // DEFAULT PROFILE DRAFT
    // ======================================

    function createDraft() {

        const profile = service.getActive();

        if (profile) return profile;

        const legacy = getLegacyPreferences();

        return {

            name: legacy.name,

            avatar: "👨‍🎓",

            educationLevel: "Independent Learner",

            course: "",

            language: "Hinglish",

            preferredSubjects: [],

            dailyGoal: legacy.dailyGoal

        };

    }

    // ======================================
    // UPDATE HEADER PROFILE AVATAR
    // ======================================

    function updateHeader() {

        const profile = service.getActive();

        const headerAvatar = document.querySelector(
            ".app-header .profile-avatar"
        );

        if (!headerAvatar) return;

        headerAvatar.classList.add(
            "student-profile-header-button"
        );

        headerAvatar.textContent =
            profile?.avatar || "👤";

        headerAvatar.title =
            profile?.name || "Create student profile";

        headerAvatar.setAttribute(
            "aria-label",
            profile
                ? `Open profile for ${profile.name}`
                : "Create student profile"
        );

        if (headerAvatar.tagName !== "BUTTON") {

            headerAvatar.setAttribute("role", "button");

            headerAvatar.tabIndex = 0;

        }

        if (!headerAvatar.dataset.profileBound) {

            headerAvatar.dataset.profileBound = "true";

            headerAvatar.addEventListener(
                "click",
                openProfile
            );

            if (headerAvatar.tagName !== "BUTTON") {

                headerAvatar.addEventListener(

                    "keydown",

                    event => {

                        if (
                            event.key === "Enter" ||
                            event.key === " "
                        ) {

                            event.preventDefault();

                            openProfile();

                        }

                    }

                );

            }

        }

    }

    // ======================================
    // PERSONALIZED DASHBOARD DISPLAY
    // ======================================

    function updateDashboardIdentity() {

        const profile = service.getActive();

        if (!profile) return;

        const greeting = document.querySelector(
            "#personal-dashboard .personal-greeting h2"
        );

        if (greeting) {

            const hour = new Date().getHours();

            const timeGreeting =
                hour < 12
                    ? "Good morning"
                    : hour < 17
                        ? "Good afternoon"
                        : "Good evening";

            greeting.textContent =
                `${timeGreeting}, ${profile.name}!`;

        }

        updateHeader();

    }

    // ======================================
    // AVATAR OPTIONS
    // ======================================

    function avatarHTML() {

        return service.getAvatars().map(

            (avatar, index) => `

                <button
                    type="button"
                    class="student-avatar-option ${
                        draft.avatar === avatar
                            ? "selected"
                            : ""
                    }"
                    data-profile-avatar="${escape(avatar)}"
                    aria-label="Avatar ${index + 1}"
                    aria-pressed="${
                        draft.avatar === avatar
                    }"
                >
                    ${escape(avatar)}
                </button>

            `

        ).join("");

    }

    // ======================================
    // LANGUAGE OPTIONS
    // ======================================

    function languageHTML() {

        const labels = {

            English: "English",

            Hindi: "हिन्दी",

            Hinglish: "Hindi + English"

        };

        return service.getLanguages().map(

            language => `

                <button
                    type="button"
                    class="student-choice ${
                        draft.language === language
                            ? "selected"
                            : ""
                    }"
                    data-profile-language="${
                        escape(language)
                    }"
                    aria-pressed="${
                        draft.language === language
                    }"
                >

                    <span class="student-choice-icon">
                        🌐
                    </span>

                    <strong>
                        ${escape(language)}
                    </strong>

                    <small>
                        ${escape(labels[language])}
                    </small>

                </button>

            `

        ).join("");

    }

    // ======================================
    // SUBJECT INTERESTS
    // ======================================

    function subjectsHTML() {

        return service.getSubjects().map(subject => {

            const selected =
                draft.preferredSubjects.includes(subject);

            const icon =
                subjectMeta[subject]?.icon || "📘";

            return `

                <button
                    type="button"
                    class="student-interest ${
                        selected ? "selected" : ""
                    }"
                    data-profile-subject="${escape(subject)}"
                    aria-pressed="${selected}"
                >

                    <span class="student-interest-icon">
                        ${escape(icon)}
                    </span>

                    <span class="student-interest-name">
                        ${escape(subject)}
                    </span>

                    <span
                        class="student-interest-check"
                        aria-hidden="true"
                    >
                        ✓
                    </span>

                </button>

            `;

        }).join("");

    }

    // ======================================
    // DAILY LEARNING GOALS
    // ======================================

    function goalsHTML() {

        const goals = [

            {
                value: 3,
                title: "Casual",
                icon: "🌱"
            },

            {
                value: 5,
                title: "Regular",
                icon: "🎯"
            },

            {
                value: 10,
                title: "Intensive",
                icon: "🔥"
            }

        ];

        return goals.map(goal => `

            <button
                type="button"
                class="student-choice ${
                    draft.dailyGoal === goal.value
                        ? "selected"
                        : ""
                }"
                data-profile-goal="${goal.value}"
                aria-pressed="${
                    draft.dailyGoal === goal.value
                }"
            >

                <span class="student-choice-icon">
                    ${goal.icon}
                </span>

                <strong>${goal.title}</strong>

                <small>
                    ${goal.value} activities/day
                </small>

            </button>

        `).join("");

    }

    // ======================================
    // RENDER STUDENT PROFILE PAGE
    // ======================================

    function render() {

        if (saving) return;

        if (initializationError) {

            page.innerHTML = `

                <div class="student-profile-card">

                    <h3>Profile storage unavailable</h3>

                    <p class="student-profile-description">
                        ${escape(initializationError)}
                    </p>

                    <button
                        type="button"
                        class="student-profile-save"
                        id="profile-retry"
                    >
                        Retry
                    </button>

                </div>

            `;

            page.querySelector(
                "#profile-retry"
            ).addEventListener("click", initialize);

            return;

        }

        if (!initialized) {

            page.innerHTML = `

                <div class="student-profile-loading">
                    Loading your student profile...
                </div>

            `;

            return;

        }

        draft = createDraft();

        const existing = service.hasProfile();

        page.innerHTML = `

            <div class="student-profile-heading">

                <h2>
                    ${existing
                        ? "My Profile"
                        : "Create Student Profile"}
                </h2>

                <p>
                    Personalize your offline learning experience.
                </p>

            </div>

            <div class="student-profile-hero">

                <div
                    class="student-profile-avatar"
                    id="student-avatar-preview"
                >
                    ${escape(draft.avatar)}
                </div>

                <div class="student-profile-identity">

                    <h2 id="student-name-preview">
                        ${escape(draft.name || "New Student")}
                    </h2>

                    <p id="student-education-preview">
                        ${escape(draft.educationLevel)}
                    </p>

                    <span class="student-profile-status">
                        🔒 Local Student Profile
                    </span>

                </div>

            </div>

            <form id="student-profile-form">

                <section class="student-profile-card">

                    <h3>Choose Your Avatar</h3>

                    <p class="student-profile-description">
                        Select an avatar for your learning workspace.
                    </p>

                    <div class="student-avatar-grid">
                        ${avatarHTML()}
                    </div>

                </section>

                <section class="student-profile-card">

                    <h3>Personal Information</h3>

                    <p class="student-profile-description">
                        Tell us a little about yourself.
                    </p>

                    <div class="student-profile-fields">

                        <div class="student-profile-field">

                            <label for="student-profile-name">
                                Student Name *
                            </label>

                            <input
                                id="student-profile-name"
                                type="text"
                                minlength="2"
                                maxlength="40"
                                required
                                autocomplete="name"
                                value="${escape(draft.name)}"
                                placeholder="Enter your name"
                            >

                        </div>

                        <div class="student-profile-field">

                            <label for="student-profile-education">
                                Education Level
                            </label>

                            <select id="student-profile-education">

                                ${service.getEducationLevels()
                                    .map(level => `

                                        <option
                                            value="${escape(level)}"
                                            ${draft.educationLevel === level
                                                ? "selected"
                                                : ""}
                                        >
                                            ${escape(level)}
                                        </option>

                                    `).join("")}

                            </select>

                        </div>

                        <div class="student-profile-field">

                            <label for="student-profile-course">
                                Class / Semester / Course
                            </label>

                            <input
                                id="student-profile-course"
                                type="text"
                                maxlength="100"
                                value="${escape(draft.course)}"
                                placeholder="e.g. Class 10 or B.Tech"
                            >

                        </div>

                    </div>

                </section>

                <section class="student-profile-card">

                    <h3>Learning Language</h3>

                    <p class="student-profile-description">
                        Choose your preferred learning language.
                    </p>

                    <div class="student-language-grid">
                        ${languageHTML()}
                    </div>

                </section>

                <section class="student-profile-card">

                    <h3>Subject Interests</h3>

                    <p class="student-profile-description">
                        Select subjects you want to focus on.
                        You can still access every subject.
                    </p>

                    <div class="student-interest-grid">
                        ${subjectsHTML()}
                    </div>

                </section>

                <section class="student-profile-card">

                    <h3>Daily Learning Target</h3>

                    <p class="student-profile-description">
                        Set a target for your daily study activities.
                    </p>

                    <div class="student-goal-grid">
                        ${goalsHTML()}
                    </div>

                </section>

                <div class="student-profile-privacy">

                    🔒 Your profile stays in this browser.
                    No account registration, cloud upload
                    or internet connection is required.

                </div>

                <div
                    id="student-profile-message"
                    class="student-profile-message"
                    role="status"
                    aria-live="polite"
                    hidden
                ></div>

                <div class="student-profile-actions">

                    <button
                        type="button"
                        class="student-profile-cancel"
                        id="student-profile-cancel"
                    >
                        Cancel
                    </button>

                    <button
                        type="submit"
                        class="student-profile-save"
                        id="student-profile-save"
                    >
                        ${existing
                            ? "Save Changes"
                            : "Create Profile"}
                    </button>

                </div>

            </form>

        `;

        bindForm();

    }

    // ======================================
    // SELECTION STATE
    // ======================================

    function selectSingle(selector, attribute, value) {

        page.querySelectorAll(selector).forEach(button => {

            const selected =
                button.getAttribute(attribute) === String(value);

            button.classList.toggle("selected", selected);

            button.setAttribute(
                "aria-pressed",
                String(selected)
            );

        });

    }

    function showMessage(message, type) {

        const element = page.querySelector(
            "#student-profile-message"
        );

        if (!element) return;

        element.textContent = message;

        element.className =
            `student-profile-message ${type}`;

        element.hidden = false;

    }

    // ======================================
    // BIND FORM EVENTS
    // ======================================

    function bindForm() {

        const form = page.querySelector(
            "#student-profile-form"
        );

        const nameInput = page.querySelector(
            "#student-profile-name"
        );

        const educationInput = page.querySelector(
            "#student-profile-education"
        );

        const courseInput = page.querySelector(
            "#student-profile-course"
        );

        nameInput.addEventListener("input", () => {

            draft.name = nameInput.value;

            page.querySelector(
                "#student-name-preview"
            ).textContent =
                draft.name.trim() || "New Student";

        });

        educationInput.addEventListener("change", () => {

            draft.educationLevel = educationInput.value;

            page.querySelector(
                "#student-education-preview"
            ).textContent = draft.educationLevel;

        });

        courseInput.addEventListener("input", () => {

            draft.course = courseInput.value;

        });

        form.addEventListener("click", event => {

            if (saving) return;

            const button = event.target.closest("button");

            if (!button) return;

            if (button.dataset.profileAvatar) {

                draft.avatar =
                    button.dataset.profileAvatar;

                selectSingle(
                    "[data-profile-avatar]",
                    "data-profile-avatar",
                    draft.avatar
                );

                page.querySelector(
                    "#student-avatar-preview"
                ).textContent = draft.avatar;

            }

            if (button.dataset.profileLanguage) {

                draft.language =
                    button.dataset.profileLanguage;

                selectSingle(
                    "[data-profile-language]",
                    "data-profile-language",
                    draft.language
                );

            }

            if (button.dataset.profileGoal) {

                draft.dailyGoal = Number(
                    button.dataset.profileGoal
                );

                selectSingle(
                    "[data-profile-goal]",
                    "data-profile-goal",
                    draft.dailyGoal
                );

            }

            if (button.dataset.profileSubject) {

                const subject =
                    button.dataset.profileSubject;

                const interests = new Set(
                    draft.preferredSubjects
                );

                if (interests.has(subject)) {

                    interests.delete(subject);

                } else {

                    interests.add(subject);

                }

                draft.preferredSubjects = [...interests];

                const selected = interests.has(subject);

                button.classList.toggle(
                    "selected",
                    selected
                );

                button.setAttribute(
                    "aria-pressed",
                    String(selected)
                );

            }

        });

        page.querySelector(
            "#student-profile-cancel"
        ).addEventListener("click", () => {

            if (!saving) {

                integration.navigate("home");

            }

        });

        form.addEventListener(
            "submit",
            saveProfile
        );

    }

    // ======================================
    // SAVE PROFILE TO INDEXEDDB
    // ======================================

    async function saveProfile(event) {

        event.preventDefault();

        if (saving) return;

        saving = true;

        const saveButton = page.querySelector(
            "#student-profile-save"
        );

        const originalLabel = saveButton.textContent;

        saveButton.disabled = true;

        saveButton.textContent = "Saving...";

        try {

            const profile = await service.save(draft);

            draft = profile;

            updateHeader();

            updateDashboardIdentity();

            window.EduBotLayout?.showToast(
                "Student profile saved successfully."
            );

            saving = false;

            if (
                integration.getCurrentPage() === "profile"
            ) {

                integration.navigate("home");

            }

        } catch (error) {

            showMessage(

                error.message ||
                "Profile could not be saved.",

                "error"

            );

            window.EduBotErrors?.record(

                "Profile Error",

                error.message,

                { operation: "saveProfile" }

            );

        } finally {

            saving = false;

            saveButton.disabled = false;

            saveButton.textContent = originalLabel;

        }

    }

    // ======================================
    // OPEN PROFILE PAGE
    // ======================================

    function openProfile() {

        integration.navigate("profile");

    }

    // ======================================
    // ADD SIDEBAR NAVIGATION
    // ======================================

    function mountSidebar() {

        if (document.getElementById(
            "student-profile-nav"
        )) return;

        const sidebar = document.querySelector(
            "#app-sidebar .sidebar-nav"
        );

        if (!sidebar) return;

        const button = document.createElement("button");

        button.type = "button";

        button.id = "student-profile-nav";

        button.className = "sidebar-link nav-btn";

        button.dataset.page = "profile";

        button.innerHTML = `

            <span class="sidebar-icon">👤</span>

            <span>My Profile</span>

        `;

        button.addEventListener(
            "click",
            openProfile
        );

        sidebar.appendChild(button);

    }

    // ======================================
    // PROFILE NAVIGATION STATE
    // ======================================

    function updateNavigation(currentPage) {

        const button = document.getElementById(
            "student-profile-nav"
        );

        if (!button) return;

        const active = currentPage === "profile";

        button.classList.toggle("active", active);

        if (active) {

            button.setAttribute(
                "aria-current",
                "page"
            );

        } else {

            button.removeAttribute("aria-current");

        }

    }

    // ======================================
    // APPLICATION EVENTS
    // ======================================

    integration.on("pagechange", event => {

        updateNavigation(event.page);

        if (event.page === "profile") {

            render();

        }

        if (event.page === "home") {

            updateDashboardIdentity();

        }

        updateHeader();

    });

    document.addEventListener(

        "edubot:profilechange",

        () => {

            updateHeader();

            updateDashboardIdentity();

        }

    );

    // Dashboard can re-render independently.
    // Keep the header and greeting synchronized.

    const dashboardObserver = new MutationObserver(() => {

        const profile = service.getActive();

        if (!profile) return;

        const greeting = document.querySelector(
            "#personal-dashboard .personal-greeting h2"
        );

        if (greeting && !greeting.textContent.includes(
            profile.name
        )) {

            updateDashboardIdentity();

        }

        const avatar = document.querySelector(
            ".app-header .profile-avatar"
        );

        if (avatar && avatar.textContent !== profile.avatar) {

            updateHeader();

        }

    });

    const dashboard = document.getElementById(
        "personal-dashboard"
    );

    const header = document.querySelector(".app-header");

    if (dashboard) {

        dashboardObserver.observe(dashboard, {
            childList: true,
            subtree: true,
            characterData: true
        });

    }

    if (header) {

        dashboardObserver.observe(header, {
            childList: true,
            subtree: true,
            characterData: true
        });

    }

    // ======================================
    // INITIALIZATION
    // ======================================

    async function initialize() {

        initializationError = null;

        try {

            await service.initialize();

            initialized = true;

            updateHeader();

            updateDashboardIdentity();

            if (
                integration.getCurrentPage() === "profile"
            ) {

                render();

            }

        } catch (error) {

            initializationError =
                error.message || "Database unavailable.";

            initialized = false;

            if (
                integration.getCurrentPage() === "profile"
            ) {

                render();

            }

        }

    }

    // ======================================
    // PUBLIC PROFILE UI API
    // ======================================

    window.EduBotProfileUI = Object.freeze({

        open: openProfile,

        refresh: render,

        isReady: () => initialized

    });

    mountSidebar();

    updateHeader();

    initialize();

    console.log(
        "EduBot Student Profile Interface loaded."
    );

})();
