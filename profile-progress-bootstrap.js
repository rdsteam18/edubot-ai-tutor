(function () {
    "use strict";

    if (window.EduBotProgressBridge) return;

    const engine = window.EduBotProfileProgress;
    const profiles = window.EduBotProfiles;
    const db = window.EduBotDB;

    if (!engine || !profiles || !db) {
        throw new Error(
            "Profile progress bridge dependencies missing."
        );
    }

    const PROGRESS_KEY = "edubot_progress_v1";
    const DASHBOARD_KEY = "edubot_dashboard_v1";

    const CACHE_OWNER_KEY =
        "edubot_learning_cache_owner_v1";

    const nativeGet = Storage.prototype.getItem;
    const nativeSet = Storage.prototype.setItem;
    const nativeRemove = Storage.prototype.removeItem;

    const protectedKeys = new Set([
        PROGRESS_KEY,
        DASHBOARD_KEY
    ]);

    let ownerId = null;
    let ready = false;
    let switching = false;
    let dirty = false;
    let saveQueue = Promise.resolve();
    let bootPromise = null;
    let lastError = null;

    function getLocal(key) {

        const raw = nativeGet.call(
            localStorage,
            key
        );

        return raw === null
            ? null
            : JSON.parse(raw);

    }

    function setLocal(key, value) {

        nativeSet.call(
            localStorage,
            key,
            JSON.stringify(value)
        );

    }

    // ======================================
    // APPLICATION LOADING OVERLAY
    // ======================================

    const overlay = document.createElement("div");

    overlay.id = "profile-progress-overlay";

    overlay.className = "profile-progress-overlay";

    overlay.setAttribute("role", "status");

    overlay.setAttribute("aria-live", "polite");

    overlay.innerHTML = `
        <div class="pp-loading-card">
            <div class="pp-spinner"></div>
            <h2>Preparing your workspace</h2>
            <p id="pp-loading-message">
                Loading student progress...
            </p>
            <button
                type="button"
                id="pp-retry"
                hidden
            >
                Reload EduBot
            </button>
        </div>
    `;

    document.body.appendChild(overlay);

    overlay.querySelector("#pp-retry")
        .addEventListener("click", () => {
            location.reload();
        });

    function showOverlay(message) {

        overlay.hidden = false;

        overlay.querySelector(
            "#pp-loading-message"
        ).textContent = message;

    }

    function hideOverlay() {
        overlay.hidden = true;
    }

    function report(error) {

        lastError = error.message || String(error);

        console.error(
            "EduBot Profile Progress:",
            error
        );

        window.EduBotLayout?.showToast(
            "Progress could not be saved. " +
            "Local recovery data has been retained."
        );

    }

    function failClosed(error) {

        report(error);

        showOverlay(
            "Unable to load student progress safely. " +
            lastError
        );

        overlay.querySelector(
            "#pp-retry"
        ).hidden = false;

    }

    // ======================================
    // CAPTURE AND SAVE CURRENT STUDENT
    // ======================================

    function capture() {

        return {

            progress:
                getLocal(PROGRESS_KEY) ||
                engine.emptyProgress(),

            dashboard:
                getLocal(DASHBOARD_KEY) ||
                engine.emptyDashboard(
                    profiles.getActive()
                )

        };

    }

    function persist() {

        if (!ready || !ownerId) {
            return Promise.resolve();
        }

        let captured;

        try {
            captured = capture();
        } catch (error) {
            report(error);
            return Promise.reject(error);
        }

        const capturedOwner = ownerId;

        dirty = true;

        const operation = saveQueue.then(async () => {

            await engine.saveSnapshot(

                capturedOwner,

                captured.progress,

                captured.dashboard

            );

            lastError = null;

            // Only mark clean if this snapshot still
            // matches the current local cache.

            if (ownerId === capturedOwner) {

                const current = capture();

                dirty =
                    JSON.stringify(current) !==
                    JSON.stringify(captured);

            }

        });

        saveQueue = operation.catch(report);

        return operation;

    }

    // ======================================
    // INTERCEPT LEGACY STORAGE WRITES
    // ======================================

    function installStorageBridge() {

        Storage.prototype.setItem = function (
            key,
            value
        ) {

            key = String(key);

            if (
                this === localStorage &&
                protectedKeys.has(key)
            ) {

                if (switching) {
                    throw new Error(
                        "Student profile is switching."
                    );
                }

                nativeSet.call(this, key, value);

                if (ready && ownerId) {
                    persist().catch(() => {});
                }

                return;

            }

            return nativeSet.call(this, key, value);

        };

        Storage.prototype.removeItem = function (key) {

            key = String(key);

            if (
                this === localStorage &&
                protectedKeys.has(key)
            ) {

                if (switching) {
                    throw new Error(
                        "Student profile is switching."
                    );
                }

                nativeRemove.call(this, key);

                if (ready && ownerId) {
                    persist().catch(() => {});
                }

                return;

            }

            return nativeRemove.call(this, key);

        };

    }

    // ======================================
    // HYDRATE LOCAL COMPATIBILITY CACHE
    // ======================================

    async function hydrate(profile) {

        const snapshot = await engine.getSnapshot(
            profile.id
        );

        setLocal(
            PROGRESS_KEY,
            snapshot.progress
        );

        setLocal(
            DASHBOARD_KEY,
            snapshot.dashboard
        );

        nativeSet.call(
            localStorage,
            CACHE_OWNER_KEY,
            profile.id
        );

        ownerId = profile.id;

    }

    // ======================================
    // RECOVER UNSAVED LOCAL PROGRESS
    // ======================================

    async function recoverCache() {

        const cachedOwner = nativeGet.call(
            localStorage,
            CACHE_OWNER_KEY
        );

        if (!cachedOwner) return;

        const student = await db.get(
            "profiles",
            cachedOwner
        );

        if (!student) return;

        const progress = getLocal(PROGRESS_KEY);
        const dashboard = getLocal(DASHBOARD_KEY);

        if (!progress || !dashboard) return;

        await engine.saveSnapshot(

            cachedOwner,

            progress,

            dashboard

        );

    }

    // ======================================
    // PROFILE SWITCH HANDLING
    // ======================================

    async function handleProfileChange(event) {

        if (!ready || switching) return;

        const nextProfile = event.detail?.profile;

        if (!nextProfile) return;

        // Editing the same profile does not
        // require a page reload.

        if (nextProfile.id === ownerId) return;

        switching = true;

        showOverlay(
            `Opening ${nextProfile.name}'s workspace...`
        );

        try {

            // Flush any pending unsaved personal note edits before switching & reloading.

            if (typeof window.EduBotNotes?.flushPendingAutosave === "function") {
                try {
                    await window.EduBotNotes.flushPendingAutosave();
                } catch (_) {}
            }

            // Persist the previous student's data
            // before loading another student.

            if (ownerId) {

                await persist();

                await saveQueue;

                if (lastError) {
                    throw new Error(lastError);
                }

            } else {

                await engine.migrate();

            }

            await hydrate(nextProfile);

            // All old in-memory application state
            // is discarded through a full reload.

            location.reload();

        } catch (error) {

            failClosed(error);

        }

    }

    // ======================================
    // BOOTSTRAP BEFORE APPLICATION SCRIPTS
    // ======================================

    function boot() {

        if (bootPromise) return bootPromise;

        bootPromise = (async () => {

            showOverlay(
                "Restoring your learning workspace..."
            );

            await db.open();

            await profiles.initialize();

            const migration = await engine.migrate();

            if (migration.completed) {

                await recoverCache();

            }

            const active = profiles.getActive();

            if (active) {

                await hydrate(active);

            }

            installStorageBridge();

            ready = true;

            document.addEventListener(

                "edubot:profilechange",

                handleProfileChange

            );

            hideOverlay();

            return true;

        })().catch(error => {

            failClosed(error);

            throw error;

        });

        return bootPromise;

    }

    // ======================================
    // PUBLIC BRIDGE API
    // ======================================

    window.EduBotProgressBridge = Object.freeze({

        boot,

        persist,

        isReady: () => ready,

        getOwnerId: () => ownerId,

        getStatus: () => ({

            ready,

            switching,

            dirty,

            ownerId,

            lastError

        }),

        flush: async () => {

            await saveQueue;

            if (lastError) {
                throw new Error(lastError);
            }

        }

    });

})();
