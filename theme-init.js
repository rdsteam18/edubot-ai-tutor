// ==========================================
// EDUBOT 2.0 - EARLY THEME INITIALIZATION
// ==========================================

(function () {
    "use strict";

    const STORAGE_KEY = "edubot_settings_v1";

    const defaults = {
        version: 1,
        theme: "system",
        accent: "green",
        fontSize: "default",
        reducedMotion: false
    };

    const palettes = {
        green: {
            primary: "#15803d",
            dark: "#14532d",
            light: "#dcfce7",
            bright: "#4ade80",
            tint: "#173526"
        },
        blue: {
            primary: "#2563eb",
            dark: "#1e40af",
            light: "#dbeafe",
            bright: "#60a5fa",
            tint: "#172d4b"
        },
        purple: {
            primary: "#7e22ce",
            dark: "#581c87",
            light: "#f3e8ff",
            bright: "#c084fc",
            tint: "#332044"
        },
        teal: {
            primary: "#0f766e",
            dark: "#134e4a",
            light: "#ccfbf1",
            bright: "#2dd4bf",
            tint: "#143b38"
        },
        orange: {
            primary: "#c2410c",
            dark: "#9a3412",
            light: "#ffedd5",
            bright: "#fb923c",
            tint: "#42291c"
        }
    };

    const systemTheme = window.matchMedia(
        "(prefers-color-scheme: dark)"
    );

    const systemMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    );

    function validateSettings(value) {

        const source =
            value && typeof value === "object"
                ? value
                : {};

        return {
            version: 1,

            theme: ["light", "dark", "system"]
                .includes(source.theme)
                    ? source.theme
                    : defaults.theme,

            accent: Object.prototype.hasOwnProperty.call(
                palettes, source.accent
            )
                ? source.accent
                : defaults.accent,

            fontSize: ["small", "default", "large"]
                .includes(source.fontSize)
                    ? source.fontSize
                    : defaults.fontSize,

            reducedMotion:
                source.reducedMotion === true
        };
    }

    function loadSettings() {
        try {
            const raw = localStorage.getItem(
                STORAGE_KEY
            );

            return validateSettings(
                raw ? JSON.parse(raw) : defaults
            );

        } catch (error) {
            return { ...defaults };
        }
    }

    let settings = loadSettings();

    function resolvedTheme() {

        if (settings.theme === "system") {
            return systemTheme.matches
                ? "dark"
                : "light";
        }

        return settings.theme;
    }

    function applyTheme() {

        const root = document.documentElement;

        const mode = resolvedTheme();

        const dark = mode === "dark";

        const palette = palettes[settings.accent];

        root.dataset.theme = mode;
        root.dataset.themePreference = settings.theme;
        root.dataset.accent = settings.accent;
        root.dataset.fontSize = settings.fontSize;

        root.dataset.reducedMotion = String(
            settings.reducedMotion ||
            systemMotion.matches
        );

        root.style.colorScheme = mode;

        root.style.setProperty(
            "--theme-accent", palette.primary
        );

        root.style.setProperty(
            "--theme-accent-text",
            dark ? palette.bright : palette.dark
        );

        root.style.setProperty(
            "--theme-accent-soft",
            dark ? palette.tint : palette.light
        );

        root.style.setProperty(
            "--theme-accent-dark", palette.dark
        );

        root.style.setProperty(
            "--theme-accent-bright", palette.bright
        );

        const meta = document.querySelector(
            'meta[name="theme-color"]'
        );

        if (meta) {
            meta.content = dark
                ? "#101713"
                : palette.dark;
        }
    }

    function updateSettings(changes) {

        settings = validateSettings({
            ...settings,
            ...changes
        });

        applyTheme();

        let saved = true;

        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(settings)
            );
        } catch (error) {
            saved = false;
        }

        window.dispatchEvent(
            new CustomEvent("edubot:settingschange", {
                detail: {
                    ...settings,
                    resolvedTheme: resolvedTheme(),
                    saved
                }
            })
        );

        return saved;
    }

    function handleSystemChange() {

        applyTheme();

        window.dispatchEvent(
            new CustomEvent("edubot:themechange")
        );
    }

    [systemTheme, systemMotion].forEach(query => {

        if (query.addEventListener) {
            query.addEventListener(
                "change", handleSystemChange
            );
        } else {
            query.addListener(handleSystemChange);
        }
    });

    window.EduBotTheme = Object.freeze({

        getSettings: () => ({ ...settings }),

        getResolvedTheme: resolvedTheme,

        update: updateSettings,

        reset: () => updateSettings(defaults),

        apply: applyTheme,

        getPalettes: () =>
            JSON.parse(JSON.stringify(palettes))
    });

    applyTheme();

})();
