// ==========================================
// EDUBOT 2.0 - SETTINGS MODULE
// ==========================================

(function () {
    "use strict";

    const engine = window.EduBotTheme;

    if (!engine) {
        console.error("EduBot theme engine missing.");
        return;
    }

    const main = document.querySelector(".app-main");

    const settingsPage = document.createElement("section");

    settingsPage.id = "settings-page";
    settingsPage.className = "page";
    settingsPage.hidden = true;

    main.appendChild(settingsPage);

    const palettes = engine.getPalettes();

    let lastSaveSuccessful = true;


    // ======================================
    // HEADER THEME TOGGLE
    // ======================================

    const themeToggle = document.createElement("button");

    themeToggle.id = "theme-toggle";
    themeToggle.type = "button";
    themeToggle.className = "theme-toggle";

    const avatar = document.querySelector(
        ".profile-avatar"
    );

    avatar.before(themeToggle);

    function updateThemeToggle() {

        const dark =
            engine.getResolvedTheme() === "dark";

        themeToggle.textContent = dark ? "☀" : "☾";

        const label = dark
            ? "Switch to light mode"
            : "Switch to dark mode";

        themeToggle.title = label;

        themeToggle.setAttribute(
            "aria-label", label
        );
    }

    themeToggle.addEventListener("click", function () {

        engine.update({
            theme: engine.getResolvedTheme() === "dark"
                ? "light"
                : "dark"
        });

    });


    // ======================================
    // ACTIVATE SETTINGS SIDEBAR BUTTON
    // ======================================

    const settingsLink = document.querySelector(
        '[data-feature="Settings"]'
    );

    // Clone the button to remove its old
    // Coming Soon event listener.

    const activeSettingsLink =
        settingsLink.cloneNode(true);

    activeSettingsLink.classList.remove(
        "future-link"
    );

    activeSettingsLink.classList.add("nav-btn");

    activeSettingsLink.dataset.page = "settings";

    delete activeSettingsLink.dataset.feature;

    const soonBadge =
        activeSettingsLink.querySelector("small");

    if (soonBadge) {
        soonBadge.remove();
    }

    settingsLink.replaceWith(activeSettingsLink);

    activeSettingsLink.addEventListener(
        "click",
        () => showPage("settings")
    );


    // ======================================
    // SETTINGS PAGE NAVIGATION
    // ======================================

    const previousShowPage = showPage;

    showPage = function (pageName) {

        previousShowPage(pageName);

        const selected = pageName === "settings";

        activeSettingsLink.classList.toggle(
            "active", selected
        );

        if (selected) {

            activeSettingsLink.setAttribute(
                "aria-current", "page"
            );

            renderSettings();

        } else {

            activeSettingsLink.removeAttribute(
                "aria-current"
            );

        }
    };


    // ======================================
    // THEME PREVIEW MARKUP
    // ======================================

    function themePreview(mode) {

        return `
            <div class="theme-mini ${mode}"
                 aria-hidden="true">

                <div class="theme-mini-sidebar">
                    <i></i>
                    <i></i>
                    <i></i>
                </div>

                <div class="theme-mini-content">
                    <i></i>
                    <i></i>
                    <i></i>
                </div>

            </div>
        `;
    }


    // ======================================
    // RENDER SETTINGS PAGE
    // ======================================

    function renderSettings() {

        const settings = engine.getSettings();

        const themes = [
            { id: "light", name: "Light" },
            { id: "dark", name: "Dark" },
            { id: "system", name: "System" }
        ];

        const fonts = [
            { id: "small", name: "Small" },
            { id: "default", name: "Default" },
            { id: "large", name: "Large" }
        ];

        settingsPage.innerHTML = `

            <div class="settings-page-heading">

                <h2>Settings</h2>

                <p>
                    Customize your EduBot experience.
                    All preferences stay on this device.
                </p>

            </div>


            <!-- APPEARANCE -->

            <section class="settings-panel">

                <h3>🎨 Appearance</h3>

                <p class="settings-description">
                    Choose a comfortable environment
                    for your learning sessions.
                </p>

                <span class="settings-label">
                    Color theme
                </span>

                <div class="theme-choice-grid">

                    ${themes.map(theme => `

                        <button
                            type="button"
                            class="theme-choice ${
                                settings.theme === theme.id
                                    ? "active"
                                    : ""
                            }"
                            data-setting="theme"
                            data-value="${theme.id}"
                            aria-pressed="${
                                settings.theme === theme.id
                            }"
                        >

                            ${themePreview(theme.id)}

                            <strong>${theme.name}</strong>

                        </button>

                    `).join("")}

                </div>

                <p class="settings-status">
                    Active theme:
                    ${engine.getResolvedTheme() === "dark"
                        ? "Dark"
                        : "Light"}.
                    System mode follows your device.
                </p>

                <span class="settings-label">
                    Accent color
                </span>

                <div class="accent-options">

                    ${Object.entries(palettes).map(
                        ([name, palette]) => `

                        <button
                            type="button"
                            class="accent-choice ${
                                settings.accent === name
                                    ? "active"
                                    : ""
                            }"
                            data-setting="accent"
                            data-value="${name}"
                            aria-pressed="${
                                settings.accent === name
                            }"
                            aria-label="${name} accent"
                        >

                            <span
                                class="accent-swatch"
                                style="background:${palette.primary}"
                            >
                                ${settings.accent === name
                                    ? "✓"
                                    : ""}
                            </span>

                            <span>
                                ${name.charAt(0).toUpperCase()
                                    + name.slice(1)}
                            </span>

                        </button>

                    `).join("")}

                </div>

            </section>


            <!-- READING PREFERENCES -->

            <section class="settings-panel">

                <h3>📖 Reading Preferences</h3>

                <p class="settings-description">
                    Adjust text for comfortable reading.
                </p>

                <span class="settings-label">
                    Learning text size
                </span>

                <div class="settings-segment">

                    ${fonts.map(font => `

                        <button
                            type="button"
                            class="${
                                settings.fontSize === font.id
                                    ? "active"
                                    : ""
                            }"
                            data-setting="fontSize"
                            data-value="${font.id}"
                            aria-pressed="${
                                settings.fontSize === font.id
                            }"
                        >
                            ${font.name}
                        </button>

                    `).join("")}

                </div>

                <div class="font-preview">

                    <strong>Reading Preview</strong>

                    <p>
                        Learning becomes easier when
                        you understand one concept at
                        a time. Practice regularly and
                        revise what you have learned.
                    </p>

                </div>

                <div class="settings-row">

                    <div>

                        <strong>Reduce animations</strong>

                        <p>
                            Disable unnecessary motion.
                            Device accessibility preferences
                            are always respected.
                        </p>

                    </div>

                    <button
                        type="button"
                        class="settings-switch"
                        role="switch"
                        aria-label="Reduce animations"
                        aria-checked="${settings.reducedMotion}"
                        data-action="motion"
                    >
                        <span></span>
                    </button>

                </div>

            </section>


            <!-- STUDENT PREFERENCES -->

            <section class="settings-panel">

                <h3>👤 Student Preferences</h3>

                <p class="settings-description">
                    Manage your personal learning settings.
                </p>

                <div class="settings-row">

                    <div>

                        <strong>Student name and daily goal</strong>

                        <p>
                            Update your dashboard preferences.
                        </p>

                    </div>

                    <button
                        type="button"
                        class="settings-action"
                        data-action="profile"
                    >
                        Edit
                    </button>

                </div>

            </section>


            <!-- DATA AND PRIVACY -->

            <section class="settings-panel">

                <h3>🔒 Data & Privacy</h3>

                <p class="settings-description">
                    EduBot stores your learning data locally.
                    No account or server is required.
                </p>

                <div class="settings-row">

                    <div>

                        <strong>Learning progress</strong>

                        <p>
                            View quiz scores, completed lessons
                            and progress management options.
                        </p>

                    </div>

                    <button
                        type="button"
                        class="settings-action"
                        data-action="progress"
                    >
                        View Progress
                    </button>

                </div>

                <div class="settings-row">

                    <div>

                        <strong>Reset appearance</strong>

                        <p>
                            Restore default theme, accent,
                            text size and motion preferences.
                            Learning progress will not be deleted.
                        </p>

                    </div>

                    <button
                        type="button"
                        class="settings-action"
                        data-action="reset"
                    >
                        Reset
                    </button>

                </div>

                <p class="settings-status" role="status">

                    ${lastSaveSuccessful
                        ? "Preferences are stored on this device when changed."
                        : "Storage unavailable. Recent changes may not survive a refresh."}

                </p>

            </section>


            <!-- ABOUT EDUBOT -->

            <section class="settings-panel">

                <h3>ℹ️ About EduBot</h3>

                <div class="settings-row">

                    <div>
                        <strong>Application version</strong>
                        <p>EduBot 2.0 — Offline Learning Platform</p>
                    </div>

                    <span>2.0</span>

                </div>

                <div class="settings-row">

                    <div>
                        <strong>Architecture</strong>
                        <p>HTML, CSS and JavaScript</p>
                    </div>

                </div>

                <div class="settings-row">

                    <div>
                        <strong>Learning mode</strong>
                        <p>Local, offline-first learning</p>
                    </div>

                </div>

                <div class="settings-row">

                    <div>
                        <strong>Project</strong>
                        <p>Prompt Wars × 7Blocks 2026</p>
                    </div>

                </div>

            </section>

        `;
    }


    // ======================================
    // SETTINGS EVENT DELEGATION
    // ======================================

    settingsPage.addEventListener(
        "click",
        function (event) {

            const settingButton = event.target.closest(
                "[data-setting]"
            );

            if (settingButton) {

                const key =
                    settingButton.dataset.setting;

                const value =
                    settingButton.dataset.value;

                if (
                    ["theme", "accent", "fontSize"]
                        .includes(key)
                ) {

                    engine.update({
                        [key]: value
                    });

                    // Restore keyboard focus after render.

                    const replacement =
                        settingsPage.querySelector(
                            `[data-setting="${key}"]` +
                            `[data-value="${value}"]`
                        );

                    if (replacement) {
                        replacement.focus();
                    }
                }

                return;
            }

            const actionButton = event.target.closest(
                "[data-action]"
            );

            if (!actionButton) return;

            switch (actionButton.dataset.action) {

                case "motion":

                    engine.update({
                        reducedMotion:
                            !engine.getSettings().reducedMotion
                    });

                    settingsPage.querySelector(
                        '[data-action="motion"]'
                    )?.focus();

                    break;

                case "profile":

                    window.EduBotDashboard
                        .openPreferences();

                    break;

                case "progress":

                    showPage("progress");

                    break;

                case "reset":

                    if (window.confirm(
                        "Reset appearance preferences? " +
                        "Your learning progress will remain unchanged."
                    )) {

                        const saved = engine.reset();

                        if (saved) {

                            window.EduBotLayout.showToast(
                                "Default appearance restored."
                            );

                        }
                    }

                    break;
            }
        }
    );


    // ======================================
    // SETTINGS CHANGE LISTENERS
    // ======================================

    window.addEventListener(
        "edubot:settingschange",
        function (event) {

            lastSaveSuccessful =
                event.detail.saved;

            updateThemeToggle();

            if (!settingsPage.hidden) {
                renderSettings();
            }

            if (!lastSaveSuccessful) {

                window.EduBotLayout.showToast(
                    "Settings could not be saved locally."
                );

            }
        }
    );

    window.addEventListener(
        "edubot:themechange",
        function () {

            updateThemeToggle();

            if (!settingsPage.hidden) {
                renderSettings();
            }
        }
    );


    // ======================================
    // PUBLIC SETTINGS API
    // ======================================

    window.EduBotSettings = Object.freeze({

        open: function () {
            showPage("settings");
        },

        refresh: renderSettings,

        get: engine.getSettings

    });


    // ======================================
    // INITIALIZATION
    // ======================================

    engine.apply();

    updateThemeToggle();

    renderSettings();

    console.log(
        "EduBot theme engine and settings initialized."
    );

})();
