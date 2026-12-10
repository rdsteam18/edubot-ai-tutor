(function () {
    "use strict";

    if (window.EduBotSession) return;

    const LOCK_NAME = "edubot-exclusive-session-v1";

    let protectedSession = false;
    let started = false;
    let startupPromise = null;

    function showBlockedScreen() {

        const render = () => {

            const overlay =
                document.createElement("div");

            overlay.id = "edubot-session-blocked";

            Object.assign(overlay.style, {

                position: "fixed",
                inset: "0",
                zIndex: "999999",
                background: "#111827",
                color: "#ffffff",
                display: "grid",
                placeItems: "center",
                padding: "24px"

            });

            overlay.innerHTML = `
                <div style="
                    max-width:440px;
                    text-align:center;
                    line-height:1.7;
                    font-family:system-ui,sans-serif;
                ">

                    <div style="font-size:48px">
                        🔒
                    </div>

                    <h2>
                        EduBot is already open
                    </h2>

                    <p>
                        Another browser tab is currently
                        using your learning workspace.
                    </p>

                    <p>
                        Close the other EduBot tab and
                        retry to protect student data.
                    </p>

                    <button
                        id="edubot-session-retry"
                        type="button"
                        style="
                            margin-top:20px;
                            padding:12px 24px;
                            border:0;
                            border-radius:10px;
                            background:#16a34a;
                            color:white;
                            cursor:pointer;
                        "
                    >
                        Retry
                    </button>

                </div>
            `;

            Array.from(document.body.children)
                .forEach(element => {
                    element.inert = true;
                });

            document.body.appendChild(overlay);

            overlay.querySelector("button")
                .addEventListener("click", () => {

                    location.reload();

                });

            overlay.querySelector("button").focus();

        };

        if (document.body) {

            render();

        } else {

            document.addEventListener(
                "DOMContentLoaded",
                render,
                { once: true }
            );

        }

    }

    function acquire() {

        if (startupPromise) {

            return startupPromise;

        }

        startupPromise = new Promise(resolve => {

            if (!navigator.locks?.request) {

                console.warn(
                    "Web Locks unavailable. " +
                    "Use EduBot in a single tab."
                );

                resolve(true);

                return;

            }

            navigator.locks.request(

                LOCK_NAME,

                {
                    mode: "exclusive",
                    ifAvailable: true
                },

                async lock => {

                    if (!lock) {

                        showBlockedScreen();

                        resolve(false);

                        return;

                    }

                    protectedSession = true;

                    resolve(true);

                    // Hold the lock for the lifetime
                    // of this document.
                    // Browser releases it when the
                    // document is destroyed.

                    await new Promise(() => {});

                }

            ).catch(error => {

                if (
                    error?.name === "SecurityError" ||
                    error?.name === "NotSupportedError"
                ) {

                    console.warn(
                        "Web Locks unavailable in this context. " +
                        "Continuing in single-tab mode."
                    );

                    resolve(true);

                    return;

                }

                console.error(
                    "Session lock failed.",
                    error
                );

                showBlockedScreen();

                resolve(false);

            });

        });

        return startupPromise;

    }

    async function start(initializer) {

        if (started) return false;

        if (typeof initializer !== "function") {

            throw new Error(
                "Invalid application initializer."
            );

        }

        started = true;

        const allowed = await acquire();

        if (!allowed) return false;

        await initializer();

        return true;

    }

    window.EduBotSession = Object.freeze({

        acquire,

        start,

        isProtected: () => protectedSession,

        isSupported: () =>
            Boolean(navigator.locks?.request)

    });

})();
