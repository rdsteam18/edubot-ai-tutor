// ==========================================
// EDUBOT 2.0 - DATABASE SCHEMA
// ==========================================

(function () {

    "use strict";

    const stores = {

        profiles: {
            keyPath: "id",
            indexes: [
                { name: "name", keyPath: "name" },
                { name: "createdAt", keyPath: "createdAt" }
            ]
        },

        preferences: {
            keyPath: "profileId",
            indexes: []
        },

        progress: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "topicId", keyPath: "topicId" },
                {
                    name: "profileTopic",
                    keyPath: ["profileId", "topicId"],
                    unique: true
                }
            ]
        },

        quizHistory: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "topicId", keyPath: "topicId" },
                { name: "date", keyPath: "date" },
                {
                    name: "profileTopic",
                    keyPath: ["profileId", "topicId"]
                }
            ]
        },

        quizSessions: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                {
                    name: "profileTopic",
                    keyPath: ["profileId", "topicId"],
                    unique: true
                }
            ]
        },

        documents: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "type", keyPath: "type" },
                { name: "createdAt", keyPath: "createdAt" }
            ]
        },

        annotations: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "documentId", keyPath: "documentId" }
            ]
        },

        notes: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "topicId", keyPath: "topicId" },
                { name: "updatedAt", keyPath: "updatedAt" }
            ]
        },

        bookmarks: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "targetId", keyPath: "targetId" }
            ]
        },

        flashcards: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "deckId", keyPath: "deckId" },
                { name: "nextReview", keyPath: "nextReview" }
            ]
        },

        tasks: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "dueDate", keyPath: "dueDate" },
                { name: "status", keyPath: "status" }
            ]
        },

        studySessions: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "date", keyPath: "date" }
            ]
        },

        achievements: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                {
                    name: "profileAchievement",
                    keyPath: ["profileId", "achievementId"],
                    unique: true
                }
            ]
        },

        xpHistory: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                { name: "date", keyPath: "date" },
                {
                    name: "profileEvent",
                    keyPath: ["profileId", "eventId"],
                    unique: true
                }
            ]
        },

        competitions: {
            keyPath: "id",
            indexes: [
                { name: "type", keyPath: "type" },
                { name: "startDate", keyPath: "startDate" }
            ]
        },

        competitionResults: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                {
                    name: "competitionId",
                    keyPath: "competitionId"
                },
                { name: "score", keyPath: "score" }
            ]
        },

        certificates: {
            keyPath: "id",
            indexes: [
                { name: "profileId", keyPath: "profileId" },
                {
                    name: "certificateNumber",
                    keyPath: "certificateNumber",
                    unique: true
                }
            ]
        },

        metadata: {
            keyPath: "key",
            indexes: []
        }

    };

    function deepFreeze(object) {

        Object.values(object).forEach(value => {

            if (
                value &&
                typeof value === "object" &&
                !Object.isFrozen(value)
            ) {
                deepFreeze(value);
            }

        });

        return Object.freeze(object);

    }

    window.EduBotDBSchema = deepFreeze({

        name: "EduBotDB",

        version: 1,

        stores

    });

    console.log(
        "EduBot Database Schema loaded.",
        Object.keys(stores).length + " object stores."
    );

})();
