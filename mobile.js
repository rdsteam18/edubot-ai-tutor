// ==========================================
// EDUBOT 2.0 - ADVANCED MOBILE EXPERIENCE
// ==========================================

(function () {

    "use strict";

    const mobileQuery = window.matchMedia(
        "(max-width: 1023px)"
    );

    const main = document.querySelector(".app-main");

    const header = document.querySelector(".app-header");

    const sidebar = document.querySelector(".app-sidebar");

    if (!main || !header) {

        console.error(
            "EduBot Mobile: Application layout not found."
        );

        return;

    }

    const state = {

        currentPage: "home",

        readingMode: false,

        previousFocus: null

    };


    // ======================================
    // LOCAL SVG ICONS
    // ======================================

    const iconPaths = {

        home:
            '<path d="m3 10 9-7 9 7v10H3z"/>' +
            '<path d="M9 20v-7h6v7"/>',

        learn:
            '<path d="M12 5v16"/>' +
            '<path d="M3 4h5a4 4 0 0 1 4 4 ' +
            '4 4 0 0 1 4-4h5v15h-5a4 4 0 0 0-4 2 ' +
            '4 4 0 0 0-4-2H3z"/>',

        quiz:
            '<circle cx="12" cy="12" r="9"/>' +
            '<path d="M9 9a3 3 0 1 1 5 2.2' +
            'c-1.4 1-2 1.3-2 3"/>' +
            '<path d="M12 17h.01"/>',

        progress:
            '<path d="M4 20V10M12 20V4M20 20v-7"/>',

        menu:
            '<path d="M4 6h16M4 12h16M4 18h16"/>',

        settings:
            '<circle cx="12" cy="12" r="3"/>' +
            '<circle cx="12" cy="12" r="9"/>',

        search:
            '<circle cx="11" cy="11" r="7"/>' +
            '<path d="m20 20-4-4"/>',

        reading:
            '<path d="M8 3H3v5M16 3h5v5' +
            'M3 16v5h5M21 16v5h-5"/>',

        exit:
            '<path d="M3 8h5V3M21 8h-5V3' +
            'M8 21v-5H3M16 21v-5h5"/>',

        up:
            '<path d="m6 15 6-6 6 6"/>',

        resource:
            '<rect x="5" y="3" width="14" ' +
            'height="18" rx="2"/>' +
            '<path d="M9 8h6M9 12h6M9 16h4"/>'

    };

    function icon(name) {

        return `
            <svg
                class="mobile-nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
            >
                ${iconPaths[name] || iconPaths.resource}
            </svg>
        `;

    }


    // ======================================
    // SAFE HTML
    // ======================================

    function safeHTML(value) {

        return String(value ?? "").replace(

            /[&<>"']/g,

            char => ({

                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"

            })[char]

        );

    }


    // ======================================
    // MOBILE NAVIGATION
    // ======================================

    const navigationItems = [

        {
            page: "home",
            label: "Home",
            icon: "home"
        },

        {
            page: "learn",
            label: "Learn",
            icon: "learn"
        },

        {
            page: "quiz",
            label: "Quiz",
            icon: "quiz"
        },

        {
            page: "progress",
            label: "Progress",
            icon: "progress"
        },

        {
            page: "more",
            label: "More",
            icon: "menu"
        }

    ];

    const bottomNav = document.createElement("nav");

    bottomNav.className = "edubot-mobile-nav";

    bottomNav.setAttribute(
        "aria-label",
        "Mobile application navigation"
    );

    bottomNav.innerHTML = navigationItems.map(

        item => `

            <button
                type="button"
                data-mobile-page="${item.page}"
                ${item.page === "more"
                    ? 'aria-haspopup="dialog"'
                    : ""}
            >

                ${icon(item.icon)}

                <span class="mobile-nav-label">
                    ${item.label}
                </span>

            </button>

        `

    ).join("");

    document.body.appendChild(bottomNav);


    // ======================================
    // MOBILE MENU BUTTON
    // ======================================

    const menuButton = document.createElement("button");

    menuButton.type = "button";

    menuButton.className = "edubot-mobile-menu";

    menuButton.setAttribute(
        "aria-label",
        "Open navigation menu"
    );

    menuButton.setAttribute(
        "aria-haspopup",
        "dialog"
    );

    menuButton.innerHTML = icon("menu");

    // Reuse an existing menu button when available.

    const existingMenu = header.querySelector(

        "#menu-toggle, " +
        "#sidebar-toggle, " +
        ".menu-toggle, " +
        ".mobile-menu-toggle, " +
        ".sidebar-toggle"

    );

    if (existingMenu) {

        // Keep the old button and its desktop behavior.
        // Hide it only on mobile through responsive JS.

        existingMenu.dataset.legacyMobileMenu = "true";

        existingMenu.before(menuButton);

    } else {

        const brand = header.querySelector(".app-brand");

        if (brand) {

            brand.before(menuButton);

        } else {

            header.prepend(menuButton);

        }

    }


    // ======================================
    // MOBILE DRAWER
    // ======================================

    const drawer = document.createElement("dialog");

    drawer.className = "edubot-mobile-drawer";

    drawer.id = "edubot-mobile-drawer";

    drawer.setAttribute("aria-modal", "true");

    drawer.setAttribute(
        "aria-label",
        "EduBot navigation menu"
    );

    drawer.innerHTML = `

        <div class="mobile-drawer-inner">

            <div class="mobile-drawer-header">

                <div class="mobile-drawer-logo">
                    🎓
                </div>

                <div class="mobile-drawer-brand">

                    <strong>EduBot.</strong>

                    <small>Learn without limits</small>

                </div>

                <button
                    type="button"
                    class="mobile-drawer-close"
                    aria-label="Close navigation menu"
                >
                    ×
                </button>

            </div>

            <div
                class="mobile-drawer-content"
                id="mobile-drawer-content"
            ></div>

            <div class="mobile-drawer-footer">

                <strong>● Offline Learning</strong>

                <br>

                EduBot 2.0 · Personal learning workspace

            </div>

        </div>

    `;

    document.body.appendChild(drawer);

    const drawerContent = drawer.querySelector(
        "#mobile-drawer-content"
    );


    // ======================================
    // DISCOVER AVAILABLE MODULES
    // ======================================

    function getModules() {

        const modules = [

            {
                page: "home",
                label: "Home / Dashboard",
                icon: "home"
            },

            {
                page: "learn",
                label: "Learn",
                icon: "learn"
            },

            {
                page: "quiz",
                label: "Quiz",
                icon: "quiz"
            },

            {
                page: "progress",
                label: "My Progress",
                icon: "progress"
            },

            {
                page: "settings",
                label: "Settings",
                icon: "settings"
            }

        ];

        const knownPages = new Set(
            modules.map(item => item.page)
        );

        // Automatically discover future active pages.

        if (sidebar) {

            sidebar.querySelectorAll(
                "[data-page]"
            ).forEach(link => {

                const page = link.dataset.page;

                if (!page || knownPages.has(page)) {
                    return;
                }

                if (
                    !document.getElementById(
                        `${page}-page`
                    )
                ) {
                    return;
                }

                const label =
                    link.getAttribute("aria-label") ||
                    link.textContent.trim();

                modules.push({

                    page,

                    label,

                    icon: "resource"

                });

                knownPages.add(page);

            });

        }

        return modules.filter(item =>

            document.getElementById(
                `${item.page}-page`
            )

        );

    }

    function getUpcomingModules() {

        if (!sidebar) return [];

        const modules = new Set();

        sidebar.querySelectorAll(
            ".future-link[data-feature]"
        ).forEach(link => {

            const label = link.dataset.feature;

            if (
                label &&
                !["Search", "Universal Search"]
                    .includes(label)
            ) {

                modules.add(label);

            }

        });

        return [...modules];

    }


    // ======================================
    // RENDER MOBILE DRAWER
    // ======================================

    function renderDrawer() {

        const modules = getModules();

        const upcoming = getUpcomingModules();

        drawerContent.innerHTML = `

            <div class="mobile-drawer-section">
                Learning workspace
            </div>

            ${modules.map(item => `

                <button
                    type="button"
                    class="mobile-drawer-link ${
                        state.currentPage === item.page
                            ? "active"
                            : ""
                    }"
                    data-drawer-page="${safeHTML(item.page)}"
                    ${state.currentPage === item.page
                        ? 'aria-current="page"'
                        : ""}
                >

                    <span>${icon(item.icon)}</span>

                    <span>${safeHTML(item.label)}</span>

                    <span aria-hidden="true">›</span>

                </button>

            `).join("")}

            <div class="mobile-drawer-section">
                Quick tools
            </div>

            <button
                type="button"
                class="mobile-drawer-link"
                data-drawer-action="search"
            >

                <span>${icon("search")}</span>

                <span>Universal Search</span>

                <span aria-hidden="true">›</span>

            </button>

            ${upcoming.length ? `

                <div class="mobile-drawer-section">
                    Upcoming modules
                </div>

                ${upcoming.map(label => `

                    <button
                        type="button"
                        class="mobile-drawer-link"
                        disabled
                    >

                        <span>${icon("resource")}</span>

                        <span>${safeHTML(label)}</span>

                        <small>Coming soon</small>

                    </button>

                `).join("")}

            ` : ""}

        `;

    }


    // ======================================
    // OPEN AND CLOSE DRAWER
    // ======================================

    function openDrawer() {

        if (drawer.open) return;

        state.previousFocus = document.activeElement;

        renderDrawer();

        drawer.showModal();

        menuButton.setAttribute(
            "aria-expanded",
            "true"
        );

        drawer.querySelector(
            ".mobile-drawer-close"
        ).focus();

    }

    function closeDrawer() {

        if (drawer.open) {

            drawer.close();

        }

    }

    drawer.addEventListener("close", function () {

        menuButton.setAttribute(
            "aria-expanded",
            "false"
        );

        if (

            !document.querySelector("dialog[open]") &&

            state.previousFocus?.isConnected &&

            state.previousFocus.getClientRects().length

        ) {

            state.previousFocus.focus();

        }

    });

    menuButton.addEventListener(
        "click",
        openDrawer
    );

    drawer.querySelector(
        ".mobile-drawer-close"
    ).addEventListener(
        "click",
        closeDrawer
    );

    drawer.addEventListener("click", function (event) {

        if (event.target !== drawer) return;

        const rect = drawer.getBoundingClientRect();

        if (

            event.clientX < rect.left ||

            event.clientX > rect.right ||

            event.clientY < rect.top ||

            event.clientY > rect.bottom

        ) {

            closeDrawer();

        }

    });


    // ======================================
    // PAGE NAVIGATION
    // ======================================

    function navigate(page) {

        if (page === "more") {

            openDrawer();

            return;

        }

        if (
            !document.getElementById(`${page}-page`)
        ) {

            return;

        }

        closeDrawer();

        showPage(page);

    }

    bottomNav.addEventListener(
        "click",
        function (event) {

            const button = event.target.closest(
                "[data-mobile-page]"
            );

            if (!button) return;

            navigate(button.dataset.mobilePage);

        }
    );

    drawerContent.addEventListener(
        "click",
        function (event) {

            const pageButton = event.target.closest(
                "[data-drawer-page]"
            );

            if (pageButton) {

                navigate(
                    pageButton.dataset.drawerPage
                );

                return;

            }

            const actionButton = event.target.closest(
                "[data-drawer-action]"
            );

            if (
                actionButton?.dataset.drawerAction
                === "search"
            ) {

                closeDrawer();

                window.EduBotSearch?.open();

            }

        }
    );


    // ======================================
    // ACTIVE NAVIGATION STATE
    // ======================================

    function updateNavigation() {

        const corePages = [
            "home",
            "learn",
            "quiz",
            "progress"
        ];

        const selectedPage = corePages.includes(
            state.currentPage
        )

            ? state.currentPage

            : "more";

        bottomNav.querySelectorAll(
            "[data-mobile-page]"
        ).forEach(button => {

            const active =
                button.dataset.mobilePage ===
                selectedPage;

            button.classList.toggle(
                "active",
                active
            );

            if (active) {

                button.setAttribute(
                    "aria-current",
                    "page"
                );

            } else {

                button.removeAttribute(
                    "aria-current"
                );

            }

        });

    }


    // ======================================
    // DISTRACTION-FREE READING MODE
    // ======================================

    const learnPage = document.getElementById(
        "learn-page"
    );

    let readingButton = null;

    function setReadingMode(enabled) {

        state.readingMode = Boolean(enabled);

        document.body.classList.toggle(

            "edubot-reading-mode",

            state.readingMode

        );

        if (readingButton) {

            readingButton.innerHTML =

                state.readingMode

                    ? `${icon("exit")} Exit Reading Mode`

                    : `${icon("reading")} Reading Mode`;

            readingButton.setAttribute(

                "aria-pressed",

                String(state.readingMode)

            );

        }

        updateBackTop();

    }

    if (learnPage) {

        const toolbar = document.createElement("div");

        toolbar.className = "mobile-reading-toolbar";

        readingButton = document.createElement("button");

        readingButton.type = "button";

        readingButton.className = "reading-mode-button";

        readingButton.innerHTML =

            `${icon("reading")} Reading Mode`;

        readingButton.setAttribute(
            "aria-pressed",
            "false"
        );

        toolbar.appendChild(readingButton);

        const lessonContent = document.getElementById(
            "lesson-content"
        );

        if (lessonContent) {

            lessonContent.before(toolbar);

        } else {

            learnPage.prepend(toolbar);

        }

        readingButton.addEventListener(
            "click",
            function () {

                setReadingMode(
                    !state.readingMode
                );

            }
        );

    }


    // ======================================
    // BACK TO TOP BUTTON
    // ======================================

    const backTop = document.createElement("button");

    backTop.type = "button";

    backTop.className = "edubot-back-top";

    backTop.hidden = true;

    backTop.innerHTML = icon("up");

    backTop.setAttribute(
        "aria-label",
        "Scroll back to top"
    );

    document.body.appendChild(backTop);

    function updateBackTop() {

        const scrollPosition = Math.max(

            window.scrollY || 0,

            main.scrollTop || 0

        );

        backTop.hidden =

            scrollPosition < 400 ||

            state.readingMode;

    }

    function scrollToTop() {

        const reducedMotion =

            document.documentElement.dataset
                .reducedMotion === "true" ||

            window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches;

        const behavior = reducedMotion

            ? "auto"

            : "smooth";

        window.scrollTo({
            top: 0,
            behavior
        });

        main.scrollTo({
            top: 0,
            behavior
        });

    }

    backTop.addEventListener(
        "click",
        scrollToTop
    );

    window.addEventListener(
        "scroll",
        updateBackTop,
        { passive: true }
    );

    main.addEventListener(
        "scroll",
        updateBackTop,
        { passive: true }
    );


    // ======================================
    // RESPONSIVE TABLES
    // ======================================

    function enhanceTables() {

        main.querySelectorAll("table").forEach(table => {

            if (
                table.closest(".mobile-table-scroll")
            ) {
                return;
            }

            const wrapper = document.createElement("div");

            wrapper.className = "mobile-table-scroll";

            wrapper.tabIndex = 0;

            wrapper.setAttribute(
                "role",
                "region"
            );

            wrapper.setAttribute(
                "aria-label",
                "Scrollable table"
            );

            table.before(wrapper);

            wrapper.appendChild(table);

        });

    }


    // ======================================
    // RESPONSIVE STATE
    // ======================================

    function updateResponsiveState() {

        const mobile = mobileQuery.matches;

        document.body.classList.toggle(
            "edubot-mobile-viewport",
            mobile
        );

        if (existingMenu) {

            existingMenu.classList.toggle(
                "edubot-hide-legacy-menu",
                mobile
            );

        }

        if (!mobile && drawer.open) {

            closeDrawer();

        }

        updateNavigation();

    }

    const responsiveStyle = document.createElement(
        "style"
    );

    responsiveStyle.textContent = `

        .edubot-hide-legacy-menu {
            display: none !important;
        }

    `;

    document.head.appendChild(responsiveStyle);

    if (mobileQuery.addEventListener) {

        mobileQuery.addEventListener(
            "change",
            updateResponsiveState
        );

    } else {

        mobileQuery.addListener(
            updateResponsiveState
        );

    }


    // ======================================
    // KEYBOARD ACCESSIBILITY
    // ======================================

    document.addEventListener(
        "keydown",
        function (event) {

            if (

                event.key === "Escape" &&

                state.readingMode &&

                !document.querySelector("dialog[open]")

            ) {

                setReadingMode(false);

                readingButton?.focus();

            }

        }
    );


    // ======================================
    // CONNECT EXISTING PAGE ROUTER
    // ======================================

    const previousShowPage = showPage;

    showPage = function (pageName) {

        const target = document.getElementById(
            `${pageName}-page`
        );

        if (!target) return;

        if (
            pageName !== "learn" &&
            state.readingMode
        ) {

            setReadingMode(false);

        }

        // Preserve all existing dashboard,
        // progress and settings routing.

        previousShowPage(pageName);

        state.currentPage = pageName;

        updateNavigation();

        enhanceTables();

        updateBackTop();

        if (drawer.open) {

            closeDrawer();

        }

    };


    // ======================================
    // PUBLIC MOBILE API
    // ======================================

    window.EduBotMobile = Object.freeze({

        openMenu: openDrawer,

        closeMenu: closeDrawer,

        isMobile: () => mobileQuery.matches,

        getCurrentPage: () => state.currentPage,

        setReadingMode,

        isReadingMode: () => state.readingMode,

        refresh: function () {

            updateResponsiveState();

            enhanceTables();

        }

    });


    // ======================================
    // INITIALIZATION
    // ======================================

    const activePage = main.querySelector(
        ".page:not([hidden])"
    );

    if (activePage?.id) {

        state.currentPage = activePage.id.replace(
            /-page$/,
            ""
        );

    }

    document.body.classList.add(
        "edubot-mobile-ready"
    );

    updateResponsiveState();

    updateNavigation();

    enhanceTables();

    updateBackTop();

    console.log(
        "EduBot Advanced Mobile UX initialized."
    );

})();
