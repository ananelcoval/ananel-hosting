
/* =========================================
   ANANEL WORKSPACE
   GitHub API
========================================= */

import { CONFIG } from "./config.js";

import {
    requireConnection,
    getAuthHeaders
} from "./github-auth.js";

/* =========================================
   ERROR HANDLING
========================================= */

export class GitHubError extends Error {

    constructor(message, status = 0, details = null) {

        super(message);

        this.name = "GitHubError";
        this.status = status;
        this.details = details;

    }

}

/* =========================================
   PATH VALIDATION
========================================= */

function normalizePath(path) {

    const value = String(path || "")
        .trim()
        .replace(/^\/+|\/+$/g, "");

    const parts = value.split("/");

    if (
        !value ||
        parts.some(part =>
            !part ||
            part === "." ||
            part === ".."
        ) ||
        value.includes("\\")
    ) {
        throw new Error("Некорректный путь к файлу.");
    }

    return value;

}

function encodePath(path) {

    return normalizePath(path)
        .split("/")
        .map(encodeURIComponent)
        .join("/");

}

/* =========================================
   WRITE PROTECTION
========================================= */

function validateWritePath(path) {

    const normalized = normalizePath(path);

    const allowedRoots = [
        CONFIG.paths.data,
        ...Object.values(CONFIG.stores)
            .map(store => store.assetsPath)
    ];

    const allowed = allowedRoots.some(root =>
        normalized.startsWith(`${root}/`)
    );

    if (!allowed) {
        throw new Error(
            "Запись в эту часть репозитория запрещена."
        );
    }

    const blockedExtensions =
        /\.(html?|js|mjs|cjs|css|svg|sh|py|yml|yaml|exe)$/i;

    if (blockedExtensions.test(normalized)) {
        throw new Error(
            "Изменение программных файлов через Workspace запрещено."
        );
    }

    return normalized;

}

/* =========================================
   BASE64
========================================= */

function bytesToBase64(bytes) {

    let binary = "";

    const chunkSize = 8192;

    for (
        let i = 0;
        i < bytes.length;
        i += chunkSize
    ) {

        binary += String.fromCharCode(
            ...bytes.subarray(i, i + chunkSize)
        );

    }

    return btoa(binary);

}

function base64ToBytes(base64) {

    const binary = atob(
        base64.replace(/\s/g, "")
    );

    return Uint8Array.from(
        binary,
        char => char.charCodeAt(0)
    );

}

function encodeText(text) {

    return bytesToBase64(
        new TextEncoder().encode(text)
    );

}

function decodeText(base64) {

    return new TextDecoder().decode(
        base64ToBytes(base64)
    );

}

/* =========================================
   API REQUEST
========================================= */

async function request(endpoint, options = {}) {

    const connection = requireConnection();

    const baseUrl =
        `${CONFIG.github.apiUrl}/repos/` +
        `${encodeURIComponent(connection.owner)}/` +
        `${encodeURIComponent(connection.repository)}`;

    const headers = {
        ...getAuthHeaders()
    };

    if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
    }

    let response;

    try {

        response = await fetch(
            `${baseUrl}${endpoint}`,
            {
                method: options.method || "GET",
                headers,
                cache: "no-store",
                body: options.body !== undefined
                    ? JSON.stringify(options.body)
                    : undefined
            }
        );

    } catch {

        throw new GitHubError(
            "Не удалось связаться с GitHub. Проверьте интернет."
        );

    }

    const raw = await response.text();

    let data = null;

    if (raw) {

        try {
            data = JSON.parse(raw);
        } catch {
            data = raw;
        }

    }

    if (!response.ok) {

        let message;

        switch (response.status) {

            case 401:
                message =
                    "Токен недействителен или просрочен.";
                break;

            case 403:
                message =
                    "Недостаточно прав или достигнут лимит GitHub API.";
                break;

            case 404:
                message =
                    "Файл не найден или недоступен.";
                break;

            case 409:
                message =
                    "Конфликт версий. Обновите данные перед сохранением.";
                break;

            case 422:
                message =
                    "GitHub отклонил операцию. Проверьте данные и версию файла.";
                break;

            case 429:
                message =
                    "Слишком много запросов. Повторите позже.";
                break;

            default:
                message =
                    `Ошибка GitHub: ${response.status}`;

        }

        throw new GitHubError(
            message,
            response.status,
            data
        );

    }

    return data;

}

/* =========================================
   CONTENT ENDPOINT
========================================= */

function contentEndpoint(path, withBranch = true) {

    const { branch } = requireConnection();

    const endpoint =
        `/contents/${encodePath(path)}`;

    return withBranch
        ? `${endpoint}?ref=${encodeURIComponent(branch)}`
        : endpoint;

}

/* =========================================
   READ FILE METADATA
========================================= */

export async function getFile(path) {

    const data = await request(
        contentEndpoint(path)
    );

    if (
        Array.isArray(data) ||
        data.type !== "file"
    ) {
        throw new Error(
            "Указанный путь не является обычным файлом."
        );
    }

    return data;

}

export async function fileExists(path) {

    try {

        await getFile(path);

        return true;

    } catch (error) {

        if (error.status === 404) {
            return false;
        }

        throw error;

    }

}

/* =========================================
   READ TEXT
========================================= */

export async function readText(path) {

    const file = await getFile(path);

    if (
        file.encoding !== "base64" ||
        typeof file.content !== "string"
    ) {
        throw new Error(
            "Файл слишком большой или имеет неподдерживаемую кодировку."
        );
    }

    return {
        path: file.path,
        sha: file.sha,
        size: file.size,
        text: decodeText(file.content)
    };

}

/* =========================================
   READ JSON
========================================= */

export async function readJSON(path) {

    const file = await readText(path);

    let data;

    try {

        data = JSON.parse(file.text);

    } catch {

        throw new Error(
            `Некорректный JSON: ${path}`
        );

    }

    return {
        path: file.path,
        sha: file.sha,
        size: file.size,
        data
    };

}

/* =========================================
   LIST DIRECTORY
========================================= */

export async function listDirectory(path = "") {

    const { branch } = requireConnection();

    const endpoint = path
        ? `/contents/${encodePath(path)}`
        : "/contents";

    const data = await request(
        `${endpoint}?ref=${encodeURIComponent(branch)}`
    );

    if (!Array.isArray(data)) {
        throw new Error(
            "Указанный путь не является папкой."
        );
    }

    return data.map(item => ({

        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        sha: item.sha,
        downloadUrl: item.download_url

    }));

}

/* =========================================
   WRITE FILE
========================================= */

async function writeFile(
    path,
    content,
    {
        sha = null,
        message = null
    } = {}
) {

    const safePath = validateWritePath(path);

    const { branch } = requireConnection();

    const body = {

        message: message || `Workspace: save ${safePath}`,
        content,
        branch

    };

    if (sha) {
        body.sha = sha;
    }

    const result = await request(
        contentEndpoint(safePath, false),
        {
            method: "PUT",
            body
        }
    );

    return {

        success: true,
        path: safePath,
        sha: result.content?.sha,
        commitSha: result.commit?.sha,
        downloadUrl: result.content?.download_url

    };

}

/* =========================================
   SAVE TEXT
========================================= */

export async function saveText(
    path,
    text,
    options = {}
) {

    if (typeof text !== "string") {
        throw new Error(
            "Содержимое файла должно быть строкой."
        );
    }

    return writeFile(
        path,
        encodeText(text),
        options
    );

}

/* =========================================
   SAVE JSON
========================================= */

export async function saveJSON(
    path,
    data,
    options = {}
) {

    if (!path.toLowerCase().endsWith(".json")) {
        throw new Error(
            "JSON-файл должен иметь расширение .json."
        );
    }

    const text = JSON.stringify(data, null, 4);

    if (typeof text !== "string") {
        throw new Error(
            "Не удалось преобразовать данные в JSON."
        );
    }

    return saveText(
        path,
        text + "\n",
        options
    );

}

/* =========================================
   UPLOAD IMAGE
========================================= */

export async function uploadImage(
    path,
    file,
    options = {}
) {

    if (!(file instanceof Blob)) {
        throw new Error(
            "Выберите изображение для загрузки."
        );
    }

    const allowedTypes = [
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "image/avif"
    ];

    if (!allowedTypes.includes(file.type)) {
        throw new Error(
            "Неподдерживаемый формат изображения."
        );
    }

    const extensions = {
        "image/png": /\.png$/i,
        "image/jpeg": /\.jpe?g$/i,
        "image/webp": /\.webp$/i,
        "image/gif": /\.gif$/i,
        "image/avif": /\.avif$/i
    };

    if (!extensions[file.type].test(path)) {
        throw new Error(
            "Расширение файла не соответствует формату изображения."
        );
    }

    const maxSize = 10 * 1024 * 1024;

    if (file.size > maxSize) {
        throw new Error(
            "Изображение превышает лимит 10 МБ."
        );
    }

    const bytes = new Uint8Array(
        await file.arrayBuffer()
    );

    return writeFile(
        path,
        bytesToBase64(bytes),
        {
            ...options,
            message: options.message ||
                `Workspace: upload ${path}`
        }
    );

}

/* =========================================
   DELETE FILE
========================================= */

export async function deleteFile(
    path,
    {
        sha,
        confirmed = false,
        message = null
    } = {}
) {

    const safePath = validateWritePath(path);

    if (
        CONFIG.security.requireConfirmationForDelete &&
        !confirmed
    ) {
        throw new Error(
            "Удаление требует подтверждения."
        );
    }

    if (!sha) {
        throw new Error(
            "Для удаления необходима текущая версия файла."
        );
    }

    const { branch } = requireConnection();

    const result = await request(
        contentEndpoint(safePath, false),
        {
            method: "DELETE",
            body: {

                message: message ||
                    `Workspace: delete ${safePath}`,

                sha,
                branch

            }
        }
    );

    return {

        success: true,
        path: safePath,
        commitSha: result.commit?.sha

    };

}

/* =========================================
   PUBLIC IMAGE URL
========================================= */

export function getRawUrl(path, ref = null) {

    const connection = requireConnection();

    const reference = ref || connection.branch;

    return (
        "https://raw.githubusercontent.com/" +
        `${encodeURIComponent(connection.owner)}/` +
        `${encodeURIComponent(connection.repository)}/` +
        `${encodeURIComponent(reference)}/` +
        encodePath(path)
    );

}
