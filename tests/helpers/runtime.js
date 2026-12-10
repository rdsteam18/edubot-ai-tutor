import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

export const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

function makeElement(tagName = "div", id = "") {
    const children = [];
    const attrs = new Map();
    const classSet = new Set();
    const listeners = new Map();
    let hidden = false;
    let disabled = false;
    let text = "";

    const el = {
        tagName: String(tagName).toUpperCase(),
        id,
        dataset: {},
        style: {},
        children,
        classList: {
            add: (...names) => names.forEach(n => classSet.add(n)),
            remove: (...names) => names.forEach(n => classSet.delete(n)),
            toggle: (n, force) => {
                if (force === undefined) {
                    if (classSet.has(n)) classSet.delete(n);
                    else classSet.add(n);
                } else if (force) classSet.add(n);
                else classSet.delete(n);
            },
            contains: n => classSet.has(n)
        },
        set className(v) {
            classSet.clear();
            String(v || "").split(/\s+/).filter(Boolean).forEach(n => classSet.add(n));
        },
        get className() {
            return [...classSet].join(" ");
        },
        set hidden(v) { hidden = Boolean(v); },
        get hidden() { return hidden; },
        set disabled(v) { disabled = Boolean(v); },
        get disabled() { return disabled; },
        set innerHTML(_) {},
        get innerHTML() { return ""; },
        set textContent(v) { text = String(v ?? ""); },
        get textContent() { return text; },
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: k => attrs.get(k) ?? null,
        removeAttribute: k => attrs.delete(k),
        hasAttribute: k => attrs.has(k),
        appendChild: child => {
            if (child && !children.includes(child)) children.push(child);
            return child;
        },
        prepend: child => {
            if (child && !children.includes(child)) children.unshift(child);
        },
        after: () => {},
        before: () => {},
        remove: () => {},
        addEventListener: (type, fn) => {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        removeEventListener: () => {},
        dispatchEvent: ev => {
            (listeners.get(ev?.type) || []).forEach(fn => fn(ev));
            return true;
        },
        click: () => {
            (listeners.get("click") || []).forEach(fn => fn({ target: el, preventDefault: () => {} }));
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        closest: () => null,
        focus: () => {},
        showModal: () => {},
        close: () => {}
    };
    return el;
}

export function createMemoryStorage() {
    const map = new Map();
    return {
        getItem: k => (map.has(String(k)) ? map.get(String(k)) : null),
        setItem: (k, v) => map.set(String(k), String(v)),
        removeItem: k => map.delete(String(k)),
        clear: () => map.clear()
    };
}

export function createMemoryDB(context) {
    const stores = new Map([
        ["profiles", new Map()],
        ["preferences", new Map()],
        ["progress", new Map()],
        ["quizHistory", new Map()],
        ["quizSessions", new Map()],
        ["documents", new Map()],
        ["annotations", new Map()],
        ["notes", new Map()],
        ["bookmarks", new Map()],
        ["flashcards", new Map()],
        ["tasks", new Map()],
        ["studySessions", new Map()],
        ["achievements", new Map()],
        ["xpHistory", new Map()],
        ["competitions", new Map()],
        ["competitionResults", new Map()],
        ["certificates", new Map()],
        ["metadata", new Map()]
    ]);

    const keyField = store => {
        if (store === "metadata") return "key";
        if (store === "preferences") return "profileId";
        return "id";
    };

    const cloneRecord = rec => {
        if (rec === undefined || rec === null) return rec ?? null;
        if (typeof rec !== "object") return rec;
        const copy = Array.isArray(rec) ? [] : {};
        for (const [k, v] of Object.entries(rec)) {
            if (typeof Blob !== "undefined" && v instanceof Blob) {
                copy[k] = v;
            } else if (v && typeof v === "object") {
                copy[k] = cloneRecord(v);
            } else {
                copy[k] = v;
            }
        }
        return copy;
    };

    const makeStoreWrapper = name => {
        const map = stores.get(name);
        const kf = keyField(name);
        const reqWrap = val => {
            const req = { result: cloneRecord(val), onsuccess: null, onerror: null };
            queueMicrotask(() => req.onsuccess && req.onsuccess({ target: req }));
            return req;
        };
        return {
            get: key => reqWrap(map.get(key) || undefined),
            getAll: () => reqWrap([...map.values()]),
            put: rec => {
                map.set(rec[kf], cloneRecord(rec));
                return reqWrap(rec[kf]);
            },
            add: rec => {
                if (map.has(rec[kf])) throw new Error(`Duplicate key in ${name}: ${rec[kf]}`);
                map.set(rec[kf], cloneRecord(rec));
                return reqWrap(rec[kf]);
            },
            delete: key => {
                map.delete(key);
                return reqWrap(undefined);
            },
            index: idxName => ({
                get: val => reqWrap([...map.values()].find(r => {
                    if (!r) return false;
                    if (idxName === "profileEvent" && Array.isArray(val)) {
                        return r.profileId === val[0] && r.eventId === val[1];
                    }
                    return r[idxName] === val;
                })),
                getAll: val => reqWrap([...map.values()].filter(r => r && r[idxName] === val)),
                getAllKeys: val => reqWrap([...map.values()].filter(r => r && r[idxName] === val).map(r => r[kf]))
            })
        };
    };

    let counter = 0;
    return {
        _stores: stores,
        initialize: async () => true,
        createId: (prefix = "rec") => `${prefix}_${Date.now()}_${++counter}`,
        get: async (store, key) => cloneRecord(stores.get(store)?.get(key) || null),
        getAll: async store => [...(stores.get(store)?.values() || [])].map(cloneRecord),
        getProfileRecords: async (store, profileId) =>
            [...(stores.get(store)?.values() || [])]
                .filter(r => r && r.profileId === profileId)
                .map(cloneRecord),
        put: async (store, rec) => {
            const kf = keyField(store);
            stores.get(store).set(rec[kf], cloneRecord(rec));
            return cloneRecord(rec);
        },
        add: async (store, rec) => {
            const kf = keyField(store);
            const map = stores.get(store);
            if (map.has(rec[kf])) throw new Error(`Duplicate key in ${store}: ${rec[kf]}`);
            map.set(rec[kf], cloneRecord(rec));
            return cloneRecord(rec);
        },
        update: async (store, key, patch) => {
            const map = stores.get(store);
            const existing = map.get(key);
            if (!existing) return null;
            const updated = { ...existing, ...cloneRecord(patch), updatedAt: new Date().toISOString() };
            map.set(key, updated);
            return cloneRecord(updated);
        },
        remove: async (store, key) => {
            stores.get(store)?.delete(key);
            return true;
        },
        transaction: async (storeNames, _mode, work) => {
            const snapshot = new Map();
            storeNames.forEach(s => snapshot.set(s, new Map([...stores.get(s).entries()].map(([k, v]) => [k, cloneRecord(v)]))));
            const wrappers = {};
            storeNames.forEach(s => { wrappers[s] = makeStoreWrapper(s); });
            let out;
            let aborted = false;
            const tx = {
                abort: () => {
                    aborted = true;
                    snapshot.forEach((m, s) => stores.set(s, m));
                }
            };
            await new Promise((resolve, reject) => {
                try {
                    work(wrappers, val => { out = val; }, tx);
                    setTimeout(() => (aborted ? reject(new Error("Transaction aborted")) : resolve()), 5);
                } catch (err) {
                    tx.abort();
                    reject(err);
                }
            });
            return out;
        }
    };
}

/**
 * Create a clean Node VM harness capable of executing EduBot's actual production scripts.
 */
export function loadEduBotRuntime(files = []) {
    const byId = new Map();
    const docListeners = new Map();

    const makeManagedEl = (tag, id) => {
        const el = makeElement(tag, id);
        if (id) byId.set(id, el);
        return el;
    };

    const appMain = makeManagedEl("main", "app-main");
    appMain.className = "app-main";

    // Pre-register expected core/feature element IDs used at script load time
    const preIds = [
        "subject-grid", "topics-list", "topic-description", "subject-count", "topic-count",
        "back-home", "lesson-content", "quiz-content", "progress-content",
        "home-page", "learn-page", "quiz-page", "progress-page",
        "answer-review-list", "retry-quiz", "review-lesson-result", "quiz-home",
        "planner-page", "focus-page", "my-notes-page", "certificates-page",
        "pdf-studio-page", "photo-solver-page", "quiz-arena-page", "leaderboard-page",
        "achievements-page", "tutor-page", "library-page", "flashcards-page",
        "app-toast"
    ];
    preIds.forEach(id => makeManagedEl("div", id));

    const localStorage = createMemoryStorage();

    const context = {
        console: { log: () => {}, warn: () => {}, error: () => {} },
        Math, Date, JSON, Set, Map, Array, Object, String, Number, Boolean, RegExp, Error, TypeError, Promise,
        URL: globalThis.URL,
        Blob: globalThis.Blob,
        File: globalThis.File,
        TextEncoder: globalThis.TextEncoder,
        TextDecoder: globalThis.TextDecoder,
        btoa: globalThis.btoa,
        atob: globalThis.atob,
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
        setInterval: () => 0,
        clearInterval: () => {},
        queueMicrotask: globalThis.queueMicrotask,
        localStorage,
        navigator: { platform: "Win32", language: "en-IN", storage: {} },
        CustomEvent: class CustomEvent {
            constructor(type, init = {}) {
                this.type = type;
                this.detail = init.detail;
            }
        },
        document: {
            documentElement: makeElement("html"),
            body: makeElement("body"),
            hidden: false,
            getElementById: id => byId.get(id) || null,
            createElement: tag => makeElement(tag),
            querySelector: sel => {
                if (sel === ".app-main") return appMain;
                if (sel?.startsWith("#")) return byId.get(sel.slice(1)) || null;
                return null;
            },
            querySelectorAll: () => [],
            addEventListener: (type, fn) => {
                if (!docListeners.has(type)) docListeners.set(type, []);
                docListeners.get(type).push(fn);
            },
            dispatchEvent: ev => {
                (docListeners.get(ev?.type) || []).forEach(fn => fn(ev));
                return true;
            }
        }
    };

    context.window = context;
    context.self = context;
    context.globalThis = context;
    context.window.scrollTo = () => {};
    context.window.addEventListener = () => {};
    context.window.confirm = () => true;
    context.window.matchMedia = () => ({ matches: false, addEventListener: () => {} });
    context.EduBotDB = createMemoryDB(context);
    context.showPage = () => {};
    context.openTopic = () => {};
    context.startQuiz = () => {};
    context.completeLesson = () => {};
    context.finishQuiz = () => {};
    context.saveProgress = () => {};
    context.renderTopics = () => {};
    context.renderLesson = () => {};
    context.renderQuiz = () => {};

    vm.createContext(context);

    for (const rel of files) {
        const full = path.join(ROOT_DIR, rel);
        const code = fs.readFileSync(full, "utf8");
        vm.runInContext(code, context, { filename: rel });
    }

    return context;
}
