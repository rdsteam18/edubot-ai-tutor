// ==========================================
// EDUBOT 2.0 - ERROR MONITOR
// ==========================================

(function () {

    "use strict";

    const errors = [];
    const MAX_ERRORS = 50;

    function recordError(type, message, details = {}) {

        const entry = {
            type: String(type),
            message: String(message).slice(0, 1000),
            details,
            timestamp: new Date().toISOString()
        };

        errors.push(entry);

        if (errors.length > MAX_ERRORS) {
            errors.shift();
        }

        return entry;

    }

    // JAVASCRIPT AND RESOURCE ERRORS

    window.addEventListener("error", function (event) {

        if (event instanceof ErrorEvent) {

            recordError(
                "JavaScript Error",
                event.message || "Unknown error",
                {
                    file: event.filename
                        ? event.filename.split("/").pop()
                        : "Unknown",

                    line: event.lineno || 0,

                    column: event.colno || 0
                }
            );

        } else {

            const target = event.target;

            if (target && target !== window) {

                recordError(
                    "Resource Error",
                    "A resource failed to load.",
                    {
                        tag: target.tagName || "Unknown",
                        resource: (
                            target.getAttribute?.("src") ||
                            target.getAttribute?.("href") ||
                            ""
                        ).slice(0, 300)
                    }
                );

            }

        }

    }, true);

    // UNHANDLED ASYNC ERRORS

    window.addEventListener(
        "unhandledrejection",
        function (event) {

            const reason = event.reason;

            recordError(
                "Unhandled Promise",
                reason instanceof Error
                    ? reason.message
                    : String(reason)
            );

        }
    );

    // PUBLIC API

    window.EduBotErrors = Object.freeze({

        record: recordError,

        getAll: () => errors.map(
            error => ({
                ...error,
                details: { ...error.details }
            })
        ),

        count: () => errors.length,

        clear: () => {
            errors.length = 0;
        }

    });

    console.log("EduBot Error Monitor initialized.");

})();
