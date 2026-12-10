// ==========================================
// EDUBOT 2.0 - INDEXEDDB STORAGE ENGINE
// ==========================================

(function () {

    "use strict";

    if (window.EduBotDB) return;

    const schema = window.EduBotDBSchema;

    if (!schema) {
        throw new Error("Database schema is missing.");
    }

    let database = null;
    let openingPromise = null;

    // ======================================
    // ERROR REPORTING
    // ======================================

    function reportError(error, operation) {

        window.EduBotErrors?.record(
            "Database Error",
            error?.message || String(error),
            { operation }
        );

        console.error(
            "EduBot Database:",
            operation,
            error
        );

    }

    // ======================================
    // UNIQUE ID GENERATOR
    // ======================================

    function createId(prefix = "edu") {

        if (typeof crypto?.randomUUID === "function") {

            return `${prefix}_${crypto.randomUUID()}`;

        }

        if (typeof crypto?.getRandomValues === "function") {

            const bytes = new Uint8Array(16);

            crypto.getRandomValues(bytes);

            const random = Array.from(bytes)
                .map(value =>
                    value.toString(16).padStart(2, "0")
                )
                .join("");

            return `${prefix}_${random}`;

        }

        return `${prefix}_${Date.now()}_${
            Math.random().toString(36).slice(2)
        }`;

    }

    // ======================================
    // DATABASE INITIALIZATION
    // ======================================

    function open() {

        if (database) {
            return Promise.resolve(database);
        }

        if (openingPromise) {
            return openingPromise;
        }

        openingPromise = new Promise(
            (resolve, reject) => {

                if (!window.indexedDB) {

                    reject(
                        new Error(
                            "IndexedDB is not supported."
                        )
                    );

                    return;

                }

                let abandoned = false;

                const request = indexedDB.open(
                    schema.name,
                    schema.version
                );

                // CREATE OR UPGRADE DATABASE

                request.onupgradeneeded = event => {

                    if (abandoned) {

                        request.transaction.abort();

                        return;

                    }

                    const db = event.target.result;

                    const transaction =
                        event.target.transaction;

                    Object.entries(schema.stores)
                        .forEach(([name, definition]) => {

                            let store;

                            if (
                                !db.objectStoreNames.contains(name)
                            ) {

                                store = db.createObjectStore(
                                    name,
                                    {
                                        keyPath: definition.keyPath
                                    }
                                );

                            } else {

                                store = transaction.objectStore(
                                    name
                                );

                            }

                            definition.indexes.forEach(index => {

                                if (
                                    !store.indexNames.contains(
                                        index.name
                                    )
                                ) {

                                    store.createIndex(
                                        index.name,
                                        index.keyPath,
                                        {
                                            unique:
                                                Boolean(index.unique)
                                        }
                                    );

                                }

                            });

                        });

                    console.log(
                        "EduBot database upgraded.",
                        event.oldVersion,
                        "→",
                        event.newVersion
                    );

                };

                // DATABASE READY

                request.onsuccess = () => {

                    if (abandoned) {

                        request.result.close();

                        return;

                    }

                    const db = request.result;

                    database = db;

                    db.onversionchange = () => {

                        db.close();

                        if (database === db) {
                            database = null;
                        }

                        window.EduBotLayout?.showToast(
                            "Database updated. Please refresh EduBot."
                        );

                    };

                    db.onclose = () => {

                        if (database === db) {
                            database = null;
                        }

                    };

                    document.dispatchEvent(
                        new CustomEvent("edubot:dbready", {
                            detail: {
                                name: db.name,
                                version: db.version
                            }
                        })
                    );

                    resolve(db);

                };

                request.onerror = () => {

                    reject(
                        request.error ||
                        new Error("Database opening failed.")
                    );

                };

                request.onblocked = () => {

                    abandoned = true;

                    const error = new Error(
                        "Database connection blocked. " +
                        "Close other EduBot tabs and reload."
                    );

                    console.error(error.message);

                    window.EduBotLayout?.showToast(
                        error.message
                    );

                    reject(error);

                };

            }
        ).finally(() => {

            openingPromise = null;

        });

        return openingPromise;

    }

    // ======================================
    // STORE VALIDATION
    // ======================================

    function validateStore(storeName) {

        if (
            !Object.prototype.hasOwnProperty.call(
                schema.stores,
                storeName
            )
        ) {

            throw new Error(
                `Unknown object store: ${storeName}`
            );

        }

    }

    function validateRecord(storeName, record) {

        validateStore(storeName);

        if (
            !record ||
            typeof record !== "object" ||
            Array.isArray(record)
        ) {

            throw new TypeError(
                "Database record must be an object."
            );

        }

        const keyPath =
            schema.stores[storeName].keyPath;

        const key = record[keyPath];

        if (
            typeof key !== "string" ||
            !key.trim()
        ) {

            throw new Error(
                `Missing or invalid primary key: ${keyPath}`
            );

        }

    }

    // ======================================
    // TRANSACTION ENGINE
    // ======================================

    async function transaction(
        storeNames,
        mode,
        operation
    ) {

        const names = Array.isArray(storeNames)
            ? storeNames
            : [storeNames];

        names.forEach(validateStore);

        if (
            mode !== "readonly" &&
            mode !== "readwrite"
        ) {
            throw new Error("Invalid transaction mode.");
        }

        const db = await open();

        return new Promise((resolve, reject) => {

            let tx;
            let output;
            let operationError;

            try {

                tx = db.transaction(names, mode);

            } catch (error) {

                reject(error);

                return;

            }

            tx.oncomplete = () => {
                resolve(output);
            };

            tx.onabort = () => {

                reject(
                    operationError ||
                    tx.error ||
                    new Error("Transaction aborted.")
                );

            };

            tx.onerror = () => {

                // Failed requests normally abort
                // the transaction automatically.

            };

            const stores = Object.create(null);

            names.forEach(name => {

                stores[name] = tx.objectStore(name);

            });

            const setResult = value => {

                output = value;

            };

            try {

                const returned = operation(
                    stores,
                    setResult,
                    tx
                );

                if (
                    returned &&
                    typeof returned.then === "function"
                ) {

                    throw new Error(
                        "Transaction callback must be synchronous."
                    );

                }

            } catch (error) {

                operationError = error;

                try {
                    tx.abort();
                } catch (_) {
                    reject(error);
                }

            }

        });

    }

    // ======================================
    // SINGLE REQUEST HELPER
    // ======================================

    function execute(
        storeName,
        mode,
        requestFactory
    ) {

        return transaction(
            storeName,
            mode,
            (stores, setResult) => {

                const request = requestFactory(
                    stores[storeName]
                );

                request.onsuccess = () => {

                    setResult(request.result);

                };

            }
        );

    }

    // ======================================
    // CREATE RECORD
    // ======================================

    async function add(storeName, record) {

        validateRecord(storeName, record);

        return execute(
            storeName,
            "readwrite",
            store => store.add(record)
        );

    }

    // ======================================
    // INSERT OR REPLACE RECORD
    // ======================================

    async function put(storeName, record) {

        validateRecord(storeName, record);

        return execute(
            storeName,
            "readwrite",
            store => store.put(record)
        );

    }

    // ======================================
    // READ RECORD
    // ======================================

    async function get(storeName, key) {

        return execute(
            storeName,
            "readonly",
            store => store.get(key)
        );

    }

    // ======================================
    // READ ALL RECORDS
    // ======================================

    async function getAll(storeName) {

        return execute(
            storeName,
            "readonly",
            store => store.getAll()
        );

    }

    // ======================================
    // DELETE RECORD
    // ======================================

    async function remove(storeName, key) {

        return execute(
            storeName,
            "readwrite",
            store => store.delete(key)
        );

    }

    // ======================================
    // COUNT RECORDS
    // ======================================

    async function count(storeName) {

        return execute(
            storeName,
            "readonly",
            store => store.count()
        );

    }

    // ======================================
    // INDEXED SEARCH
    // ======================================

    async function getByIndex(
        storeName,
        indexName,
        value
    ) {

        return execute(
            storeName,
            "readonly",
            store => store.index(indexName).get(value)
        );

    }

    async function getAllByIndex(
        storeName,
        indexName,
        value
    ) {

        return execute(
            storeName,
            "readonly",
            store => store.index(indexName).getAll(value)
        );

    }

    // ======================================
    // PROFILE RECORDS
    // ======================================

    async function getProfileRecords(
        storeName,
        profileId
    ) {

        if (
            typeof profileId !== "string" ||
            !profileId.trim()
        ) {

            throw new Error("Valid profile ID required.");

        }

        return getAllByIndex(
            storeName,
            "profileId",
            profileId
        );

    }

    // ======================================
    // PARTIAL RECORD UPDATE
    // ======================================

    async function update(
        storeName,
        key,
        changes
    ) {

        validateStore(storeName);

        if (
            !changes ||
            typeof changes !== "object" ||
            Array.isArray(changes)
        ) {

            throw new TypeError(
                "Update changes must be an object."
            );

        }

        const keyPath =
            schema.stores[storeName].keyPath;

        return transaction(
            storeName,
            "readwrite",
            (stores, setResult, tx) => {

                const store = stores[storeName];

                const request = store.get(key);

                request.onsuccess = () => {

                    const existing = request.result;

                    if (!existing) {

                        setResult(null);

                        return;

                    }

                    try {

                        const updated = {

                            ...existing,

                            ...changes,

                            [keyPath]: existing[keyPath],

                            updatedAt: new Date().toISOString()

                        };

                        // Prevent accidental ownership changes.

                        if (
                            Object.prototype.hasOwnProperty.call(
                                existing,
                                "profileId"
                            )
                        ) {

                            updated.profileId =
                                existing.profileId;

                        }

                        const write = store.put(updated);

                        write.onsuccess = () => {

                            setResult(updated);

                        };

                    } catch (error) {

                        reportError(error, "update");

                        tx.abort();

                    }

                };

            }
        );

    }

    // ======================================
    // BULK INSERT OR REPLACE
    // ======================================

    async function bulkPut(storeName, records) {

        if (!Array.isArray(records)) {

            throw new TypeError(
                "Records must be an array."
            );

        }

        records.forEach(record => {

            validateRecord(storeName, record);

        });

        return transaction(
            storeName,
            "readwrite",
            (stores, setResult) => {

                const store = stores[storeName];

                records.forEach(record => {

                    store.put(record);

                });

                setResult(records.length);

            }
        );

    }

    // ======================================
    // STORAGE ESTIMATION
    // ======================================

    async function getStorageEstimate() {

        try {

            if (!navigator.storage?.estimate) {

                return {
                    supported: false
                };

            }

            const estimate =
                await navigator.storage.estimate();

            const usage = estimate.usage ?? null;
            const quota = estimate.quota ?? null;

            return {

                supported: true,

                usage,

                quota,

                available:
                    usage !== null && quota !== null
                        ? Math.max(0, quota - usage)
                        : null,

                percentage:
                    quota > 0 && usage !== null
                        ? usage / quota * 100
                        : null

            };

        } catch (error) {

            return {

                supported: false,

                error: error.message

            };

        }

    }

    // ======================================
    // PERSISTENT STORAGE REQUEST
    // ======================================

    async function requestPersistence() {

        if (!navigator.storage?.persist) {

            return {
                supported: false,
                granted: false
            };

        }

        try {

            const granted =
                await navigator.storage.persist();

            return {
                supported: true,
                granted
            };

        } catch (error) {

            return {
                supported: true,
                granted: false,
                error: error.message
            };

        }

    }

    // ======================================
    // DATABASE STATISTICS
    // ======================================

    async function getStats() {

        const db = await open();

        const names = Array.from(
            db.objectStoreNames
        );

        const entries = await Promise.all(

            names.map(async name => ({

                name,

                records: await count(name)

            }))

        );

        return {

            name: db.name,

            version: db.version,

            storeCount: names.length,

            totalRecords: entries.reduce(
                (sum, item) => sum + item.records,
                0
            ),

            stores: entries,

            storage: await getStorageEstimate()

        };

    }

    // ======================================
    // CLOSE DATABASE
    // ======================================

    function close() {

        if (database) {

            database.close();

            database = null;

        }

    }

    // ======================================
    // PUBLIC DATABASE API
    // ======================================

    window.EduBotDB = Object.freeze({

        open,
        close,

        createId,

        add,
        put,
        get,
        getAll,
        update,
        remove,
        count,

        getByIndex,
        getAllByIndex,
        getProfileRecords,

        bulkPut,
        transaction,

        getStats,
        getStorageEstimate,
        requestPersistence,

        isReady: () => Boolean(database),

        getSchema: () => schema

    });

    // ======================================
    // AUTOMATIC INITIALIZATION
    // ======================================

    open()

        .then(async db => {

            console.log(
                "EduBot IndexedDB initialized.",
                db.name,
                "Version:",
                db.version
            );

        })

        .catch(error => {

            reportError(error, "initialize");

            window.EduBotLayout?.showToast(
                "Offline database unavailable. " +
                "Existing learning features remain accessible."
            );

        });

})();
