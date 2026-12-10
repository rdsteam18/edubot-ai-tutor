(function () {
    "use strict";

    const coreServices = [
        "db-schema.js",
        "db-engine.js",
        "profile-service.js",
        "profile-progress.js",
        "profile-progress-bootstrap.js"
    ];

    const scripts = [
        "quiz.js",
        "app.js",
        "progress.js",
        "layout.js",
        "dashboard.js",
        "settings.js",
        "search-engine.js",
        "search.js",
        "mobile.js",
        "integration.js",
        "diagnostics.js",
        "db-test.js",
        "profile.js",
        "profile-manager.js",

        // Personalized Student Workspace
        "personalization-engine.js",
        "student-workspace.js",

        // Step 3: Smart Learning System
        "smart-tutor-engine.js",
        "smart-tutor.js",
        "study-library.js",
        "flashcards.js",

        // Step 4: PDF Studio & Photo Solver
        "pdf-studio.js",
        "photo-solver.js",

        // Step 5: Compete & Grow System
        "gamification-engine.js",
        "quiz-arena.js",
        "leaderboard.js",
        "achievements.js",

        // Step 6: Final Productivity System
        "study-planner.js",
        "focus-tools.js",
        "my-notes.js",
        "certificates.js",

        // Backup, Restore & Data Management
        "backup-engine.js",
        "data-manager.js",

        // Final Database Integrity Testing
        "database-integrity.js"
    ];

    /**
     * Load a sequential local script tag without inline execution.
     * @param {string} source Relative local JavaScript filename.
     * @returns {Promise<Event>} Resolves when the script finishes loading.
     */
    function loadScript(source) {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = source;
            script.async = false;
            script.onload = resolve;
            script.onerror = () => reject(new Error("Unable to load " + source));
            document.body.appendChild(script);
        });
    }

    function reportStartupFailure(error) {
        console.error("EduBot startup failed:", error);
        const overlay = document.getElementById("profile-progress-overlay");
        if (overlay) {
            overlay.hidden = false;
            const msgEl = document.getElementById("pp-loading-message");
            if (msgEl) msgEl.textContent = error.message;
            const retryEl = document.getElementById("pp-retry");
            if (retryEl) retryEl.hidden = false;
        } else {
            alert("EduBot could not start. " + error.message);
        }
    }

    EduBotSession.start(async function () {
        try {
            for (const source of coreServices) {
                await loadScript(source);
            }
            await EduBotProgressBridge.boot();
            for (const source of scripts) {
                await loadScript(source);
            }
            console.log("EduBot profile-aware application ready.");
        } catch (error) {
            reportStartupFailure(error);
        }
    }).catch(reportStartupFailure);
})();
