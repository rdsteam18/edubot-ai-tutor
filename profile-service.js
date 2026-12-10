(function () {
    "use strict";

    if (window.EduBotProfiles) return;

    const db = window.EduBotDB;

    if (!db) {
        throw new Error("EduBot database unavailable.");
    }

    const ACTIVE_KEY = "activeProfileId";
    const MAX_PROFILES = 20;

    const AVATARS = Object.freeze([
        "👨‍🎓", "👩‍🎓", "🧑‍💻", "👨‍💻",
        "👩‍💻", "🧑‍🔬", "👨‍🔬", "👩‍🔬",
        "🦊", "🐼", "🦁", "🐯",
        "🤖", "🚀", "🦉", "🐱"
    ]);

    const EDUCATION_LEVELS = Object.freeze([
        "School",
        "College",
        "Independent Learner"
    ]);

    const LANGUAGES = Object.freeze([
        "English", "Hindi", "Hinglish"
    ]);

    const GOALS = Object.freeze([3, 5, 10]);

    let activeProfile = null;
    let initialization = null;
    let operationQueue = Promise.resolve();

    function clone(value) {
        return value == null
            ? null
            : JSON.parse(JSON.stringify(value));
    }

    function getSubjects() {
        return Object.keys(courseData);
    }

    // Prevent simultaneous profile operations.

    function enqueue(operation) {

        const result = operationQueue.then(operation);

        operationQueue = result.catch(() => {});

        return result;

    }

    // Profile validation

    function validate(input) {

        if (!input || typeof input !== "object") {
            throw new Error("Invalid profile information.");
        }

        const name = String(input.name ?? "").trim();
        const course = String(input.course ?? "").trim();

        if (name.length < 2 || name.length > 40) {
            throw new Error(
                "Name must contain 2 to 40 characters."
            );
        }

        if (course.length > 100) {
            throw new Error(
                "Course must not exceed 100 characters."
            );
        }

        const subjects = getSubjects();

        const preferredSubjects =
            Array.isArray(input.preferredSubjects)
                ? [...new Set(
                    input.preferredSubjects.filter(
                        subject => subjects.includes(subject)
                    )
                )]
                : [];

        return {
            name,
            course,

            avatar: AVATARS.includes(input.avatar)
                ? input.avatar
                : "👨‍🎓",

            educationLevel:
                EDUCATION_LEVELS.includes(input.educationLevel)
                    ? input.educationLevel
                    : "Independent Learner",

            language: LANGUAGES.includes(input.language)
                ? input.language
                : "Hinglish",

            preferredSubjects,

            dailyGoal: GOALS.includes(Number(input.dailyGoal))
                ? Number(input.dailyGoal)
                : 5
        };

    }

    function notify(reason, previousProfileId = null) {

        document.dispatchEvent(
            new CustomEvent("edubot:profilechange", {
                detail: {
                    profile: clone(activeProfile),
                    previousProfileId,
                    reason
                }
            })
        );

    }

    // Restore active profile.

    function initialize() {

        if (initialization) {
            return initialization;
        }

        initialization = (async () => {

            await db.open();

            const metadata = await db.get(
                "metadata",
                ACTIVE_KEY
            );

            if (metadata?.value) {

                activeProfile = await db.get(
                    "profiles",
                    metadata.value
                ) || null;

            }

            // Recover if active metadata is missing.

            if (!activeProfile) {

                const profiles = (
                    await db.getAll("profiles")
                ).filter(profile => !profile.diagnostic);

                profiles.sort((a, b) =>
                    String(a.createdAt || "").localeCompare(
                        String(b.createdAt || "")
                    )
                );

                if (profiles.length) {

                    const recovered = profiles[0];

                    await db.put("metadata", {
                        key: ACTIVE_KEY,
                        value: recovered.id,
                        updatedAt: new Date().toISOString()
                    });

                    activeProfile = recovered;

                }

            }

            notify("initialize");

            return clone(activeProfile);

        })().catch(error => {

            initialization = null;

            throw error;

        });

        return initialization;

    }

    // List all local profiles.

    async function list() {

        await initialize();

        const profiles = (
            await db.getAll("profiles")
        ).filter(profile => !profile.diagnostic);

        return profiles.sort((a, b) =>
            String(a.createdAt || "").localeCompare(
                String(b.createdAt || "")
            )
        );

    }

    // Create additional student profiles.

    async function createInternal(input, activate = true) {

        await initialize();

        const validated = validate(input);
        const timestamp = new Date().toISOString();

        const profile = {
            ...validated,
            id: db.createId("student"),
            createdAt: timestamp,
            updatedAt: timestamp
        };

        const shouldActivate =
            activate || !activeProfile;

        const previousId = activeProfile?.id || null;

        let limitReached = false;

        try {

            await db.transaction(
                ["profiles", "metadata"],
                "readwrite",
                (stores, setResult, tx) => {

                    const request = stores.profiles.getAll();

                    request.onsuccess = () => {

                        const count = request.result.filter(
                            item => !item.diagnostic
                        ).length;

                        if (count >= MAX_PROFILES) {

                            limitReached = true;
                            tx.abort();
                            return;

                        }

                        stores.profiles.add(profile);

                        if (shouldActivate) {

                            stores.metadata.put({
                                key: ACTIVE_KEY,
                                value: profile.id,
                                updatedAt: timestamp
                            });

                        }

                        setResult(profile);

                    };

                }
            );

        } catch (error) {

            if (limitReached) {

                throw new Error(
                    `Maximum ${MAX_PROFILES} profiles allowed.`
                );

            }

            throw error;

        }

        if (shouldActivate) {
            activeProfile = profile;
        }

        notify("create", previousId);

        return clone(profile);

    }

    function create(input, activate = true) {

        return enqueue(() =>
            createInternal(input, activate)
        );

    }

    // Switch active student atomically.

    async function switchInternal(profileId) {

        await initialize();

        if (
            typeof profileId !== "string" ||
            !profileId.trim()
        ) {
            throw new Error("Invalid student profile ID.");
        }

        const previousId = activeProfile?.id || null;

        if (previousId === profileId) {
            return clone(activeProfile);
        }

        const profile = await db.transaction(
            ["profiles", "metadata"],
            "readwrite",
            (stores, setResult) => {

                const request = stores.profiles.get(profileId);

                request.onsuccess = () => {

                    const student = request.result;

                    if (!student || student.diagnostic) {
                        setResult(null);
                        return;
                    }

                    stores.metadata.put({
                        key: ACTIVE_KEY,
                        value: student.id,
                        updatedAt: new Date().toISOString()
                    });

                    setResult(student);

                };

            }
        );

        if (!profile) {
            throw new Error("Student profile not found.");
        }

        activeProfile = profile;

        notify("switch", previousId);

        return clone(profile);

    }

    function switchProfile(profileId) {

        return enqueue(() =>
            switchInternal(profileId)
        );

    }

    // Update the active student.

    async function updateInternal(input) {

        await initialize();

        if (!activeProfile) {
            throw new Error("No active student profile.");
        }

        const profileId = activeProfile.id;

        const validated = validate({
            ...activeProfile,
            ...input
        });

        const updated = await db.update(
            "profiles",
            profileId,
            validated
        );

        if (!updated) {
            throw new Error("Profile no longer exists.");
        }

        activeProfile = updated;

        notify("update", profileId);

        return clone(updated);

    }

    function update(input) {

        return enqueue(() =>
            updateInternal(input)
        );

    }

    function save(input) {

        return enqueue(async () => {

            await initialize();

            return activeProfile
                ? updateInternal(input)
                : createInternal(input, true);

        });

    }

    // Public profile API

    window.EduBotProfiles = Object.freeze({

        initialize,
        create,
        update,
        save,
        validate,
        list,
        switchProfile,

        getActive: () => clone(activeProfile),

        getActiveId: () =>
            activeProfile?.id || null,

        hasProfile: () =>
            Boolean(activeProfile),

        getSubjects,

        getAvatars: () => [...AVATARS],

        getEducationLevels: () =>
            [...EDUCATION_LEVELS],

        getLanguages: () =>
            [...LANGUAGES],

        getGoals: () => [...GOALS],

        getMaxProfiles: () => MAX_PROFILES

    });

    console.log(
        "EduBot Multiple Profile Service loaded."
    );

})();
