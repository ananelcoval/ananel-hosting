
/* =========================================
   ANANEL WORKSPACE
   Global Configuration
========================================= */

export const CONFIG = {

    workspace: {
        name: "Ananel Coval",
        version: "2.0.0",
        environment: "hogwarts"
    },

    /* GITHUB */

    github: {
        owner: "ananelcoval",
        repository: "ananel-hosting",
        branch: "main",
        apiUrl: "https://api.github.com"
    },

    /* PATHS */

    paths: {
        data: "data",
        shared: "data/shared",
        test: "data/_test"
    },

    /* STORES */

    stores: {

        sole: {
            id: "sole",
            name: "SÓLE",
            color: "#5b1f1d",
            orderPrefix: "S",
            dataPath: "data/sole",
            assetsPath: "sole",
            enabled: true
        },

        extra: {
            id: "extra",
            name: "EXTRA",
            color: "#634c58",
            orderPrefix: "E",
            dataPath: "data/extra",
            assetsPath: "extra",
            enabled: true
        }

    },

    /* WORKSPACE DESIGN */

    theme: {
        primary: "#005500",
        accent: "#D4007E",
        background: "#f7f5f6",
        surface: "#ffffff",
        text: "#171717",
        muted: "#999999",
        border: "#dedade",
        font: "Montserrat"
    },

    /* SECURITY */

    security: {
        rememberTokenByDefault: false,
        requireConfirmationForDelete: true
    }

};
