
/* =========================================
   ANANEL WORKSPACE
   GitHub Authentication
========================================= */

import { CONFIG } from "./config.js";

const STORAGE_KEY = "ananel.workspace.github.v1";

let activeConnection = null;

/* =========================================
   VALIDATION
========================================= */

function normalizeConnection(data = {}) {

    const connection = {
        owner: String(data.owner || CONFIG.github.owner).trim(),
        repository: String(data.repository || CONFIG.github.repository).trim(),
        branch: String(data.branch || CONFIG.github.branch).trim(),
        token: String(data.token || "").trim()
    };

    if (!/^[a-zA-Z0-9-]+$/.test(connection.owner)) {
        throw new Error("Некорректное имя владельца репозитория.");
    }

    if (!/^[a-zA-Z0-9_.-]+$/.test(connection.repository)) {
        throw new Error("Некорректное имя репозитория.");
    }

    if (!connection.branch) {
        throw new Error("Укажите ветку репозитория.");
    }

    if (!connection.token) {
        throw new Error("Введите токен доступа.");
    }

    return connection;
}

/* =========================================
   STORAGE
========================================= */

function readStorage(storage) {

    try {

        const raw = storage.getItem(STORAGE_KEY);

        if (!raw) return null;

        return normalizeConnection(JSON.parse(raw));

    } catch {

        return null;

    }

}

function restoreConnection() {

    return readStorage(sessionStorage)
        || readStorage(localStorage)
        || null;

}

activeConnection = restoreConnection();

/* =========================================
   CONNECTION TEST
========================================= */

export async function testConnection(data) {

    const connection = normalizeConnection(data);

    const { owner, repository, branch, token } = connection;

    const baseUrl =
        `${CONFIG.github.apiUrl}/repos/` +
        `${encodeURIComponent(owner)}/` +
        `${encodeURIComponent(repository)}`;

    const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
    };

    const response = await fetch(baseUrl, {
        headers,
        cache: "no-store"
    });

    if (response.status === 401) {
        throw new Error("Токен недействителен или срок его действия истёк.");
    }

    if (response.status === 403) {
        throw new Error("GitHub ограничил доступ. Проверьте разрешения токена.");
    }

    if (response.status === 404) {
        throw new Error("Репозиторий не найден или недоступен.");
    }

    if (!response.ok) {
        throw new Error(`Ошибка GitHub: ${response.status}`);
    }

    const repositoryData = await response.json();

    const branchResponse = await fetch(
        `${baseUrl}/branches/${encodeURIComponent(branch)}`,
        {
            headers,
            cache: "no-store"
        }
    );

    if (!branchResponse.ok) {
        throw new Error(
            `Не удалось проверить ветку "${branch}": ${branchResponse.status}`
        );
    }

    return {
        success: true,
        owner,
        repository,
        branch,
        fullName: repositoryData.full_name,
        private: repositoryData.private,
        defaultBranch: repositoryData.default_branch
    };

}

/* =========================================
   CONNECT
========================================= */

export async function connectGitHub(
    data,
    remember = CONFIG.security.rememberTokenByDefault
) {

    const connection = normalizeConnection(data);

    const result = await testConnection(connection);

    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);

    activeConnection = connection;

    const storage = remember
        ? localStorage
        : sessionStorage;

    let persisted = true;

    try {

        storage.setItem(
            STORAGE_KEY,
            JSON.stringify(connection)
        );

    } catch {

        persisted = false;

    }

    return {
        ...result,
        remembered: remember && persisted,
        persisted
    };

}

/* =========================================
   DISCONNECT
========================================= */

export function disconnectGitHub() {

    activeConnection = null;

    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);

}

/* =========================================
   CONNECTION ACCESS
========================================= */

export function getConnection() {

    if (!activeConnection) return null;

    return { ...activeConnection };

}

export function isConnected() {

    return Boolean(activeConnection?.token);

}

export function requireConnection() {

    const connection = getConnection();

    if (!connection) {
        throw new Error(
            "GitHub не подключён. Откройте настройки Workspace."
        );
    }

    return connection;

}

/* =========================================
   PUBLIC STATUS
========================================= */

export function getConnectionStatus() {

    const connection = getConnection();

    if (!connection) {

        return {
            connected: false,
            owner: CONFIG.github.owner,
            repository: CONFIG.github.repository,
            branch: CONFIG.github.branch,
            remembered: false
        };

    }

    return {
        connected: true,
        owner: connection.owner,
        repository: connection.repository,
        branch: connection.branch,
        remembered: Boolean(readStorage(localStorage))
    };

}

/* =========================================
   API HEADERS
========================================= */

export function getAuthHeaders() {

    const connection = requireConnection();

    return {
        Authorization: `Bearer ${connection.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
    };

}

/* =========================================
   STORAGE SYNCHRONIZATION
========================================= */

window.addEventListener("storage", event => {

    if (event.key === STORAGE_KEY || event.key === null) {

        activeConnection = restoreConnection();

    }

});
