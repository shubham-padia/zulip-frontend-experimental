// Uploads a file to /api/v1/tus, which speaks the tus protocol
// (https://tus.io/protocols/resumable-upload), as zulip/zulip's
// web/src/upload.ts (Apache-2.0) does with Uppy. Unlike POST
// /user_uploads, which servers limit to 25 MB, it takes files up to
// the organization's limit, and goes on where it stopped after the
// connection was lost.

import * as z from "zod/mini";

import {is_transient_error, wait_to_retry} from "../state/retry.ts";

import type {Account} from "./client.ts";
import {ApiError, track_session} from "./client.ts";

const TUS_ENDPOINT = "/api/v1/tus/";
// As many as Uppy's default retryDelays, since the last progress.
const MAX_RETRIES = 4;

const upload_response_schema = z.object({
    url: z.string(),
    filename: z.string(),
});
export type UploadResult = z.infer<typeof upload_response_schema>;

// The body with which the server rejects an upload, such as one over
// the storage quota.
const rejection_schema = z.object({message: z.string()});

type TusResponse = {
    status: number;
    text: string;
    header: (name: string) => string | null;
};

function parse_json(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

function abort_error(): DOMException {
    return new DOMException("The upload was canceled.", "AbortError");
}

// It uses XMLHttpRequest, which unlike fetch reports the progress of
// what it sends, in bytes.
async function tus_request(options: {
    method: "POST" | "HEAD" | "PATCH";
    url: string;
    headers: Record<string, string>;
    body?: Blob;
    on_progress?: (bytes: number) => void;
    signal: AbortSignal;
}): Promise<TusResponse> {
    const {signal} = options;
    if (signal.aborted) {
        throw abort_error();
    }
    const {promise, resolve, reject} = Promise.withResolvers<TusResponse>();
    const request = new XMLHttpRequest();
    request.open(options.method, options.url);
    request.setRequestHeader("Tus-Resumable", "1.0.0");
    for (const [name, value] of Object.entries(options.headers)) {
        request.setRequestHeader(name, value);
    }
    request.upload.addEventListener("progress", (event) => {
        options.on_progress?.(event.loaded);
    });
    request.addEventListener("load", () => {
        if (request.status >= 200 && request.status < 300) {
            resolve({
                status: request.status,
                text: request.responseText,
                header: (name) => request.getResponseHeader(name),
            });
            return;
        }
        const rejection = rejection_schema.safeParse(parse_json(request.responseText));
        reject(
            new ApiError({
                msg: rejection.success ? rejection.data.message : request.statusText,
                code: rejection.success ? "BAD_REQUEST" : "BAD_RESPONSE",
                http_status: request.status,
            }),
        );
    });
    request.addEventListener("error", () => {
        reject(new TypeError("Network error"));
    });
    request.addEventListener("abort", () => {
        reject(abort_error());
    });
    const abort = (): void => {
        request.abort();
    };
    signal.addEventListener("abort", abort, {once: true});
    request.send(options.body ?? null);
    try {
        return await promise;
    } finally {
        signal.removeEventListener("abort", abort);
    }
}

function encode_metadata(metadata: Record<string, string>): string {
    return Object.entries(metadata)
        .map(([key, value]) => {
            const bytes = new TextEncoder().encode(value);
            const binary = Array.from(bytes, (byte) => String.fromCodePoint(byte)).join("");
            return `${key} ${btoa(binary)}`;
        })
        .join(",");
}

// A conflict or lock is one with an earlier request of this upload,
// which the server has not yet seen end.
function is_worth_retrying(error: unknown): boolean {
    return (
        is_transient_error(error) ||
        (error instanceof ApiError && [409, 423].includes(error.http_status))
    );
}

// on_progress gets the part that is uploaded, from 0 to 1.
export async function upload_file(options: {
    account: Account;
    file: File;
    on_progress?: (fraction: number) => void;
    signal?: AbortSignal;
}): Promise<UploadResult> {
    const {file, signal = new AbortController().signal} = options;
    const on_error = track_session(options.account);
    // Where the server keeps the upload, once it knows of it.
    let upload_url: string | undefined;
    let uploaded_before = 0;
    let failures = 0;

    async function create(): Promise<string> {
        const response = await tus_request({
            method: "POST",
            url: TUS_ENDPOINT,
            headers: {
                "Upload-Length": String(file.size),
                "Upload-Metadata": encode_metadata({filename: file.name, filetype: file.type}),
            },
            signal,
        });
        const location = response.header("Location");
        if (location === null) {
            throw new ApiError({
                msg: "",
                code: "BAD_RESPONSE",
                http_status: response.status,
            });
        }
        // Only the path, as a server behind a proxy may name itself.
        upload_url = new URL(location, window.location.href).pathname;
        return response.text;
    }

    async function uploaded_bytes(url: string): Promise<number> {
        const response = await tus_request({method: "HEAD", url, headers: {}, signal});
        return Number(response.header("Upload-Offset"));
    }

    // Sends what the server does not have yet. Its answer to the last
    // byte is the file's new address.
    async function send(): Promise<string> {
        let offset = 0;
        if (upload_url === undefined) {
            const text = await create();
            if (file.size === 0) {
                return text;
            }
        } else {
            offset = await uploaded_bytes(upload_url);
            if (offset > uploaded_before) {
                uploaded_before = offset;
                failures = 0;
            }
        }
        const response = await tus_request({
            method: "PATCH",
            url: upload_url!,
            headers: {
                "Upload-Offset": String(offset),
                "Content-Type": "application/offset+octet-stream",
            },
            body: file.slice(offset),
            on_progress(bytes) {
                options.on_progress?.(Math.min(1, (offset + bytes) / file.size));
            },
            signal,
        });
        return response.text;
    }

    // Lets the server delete what it has of the file.
    function discard(): void {
        if (upload_url === undefined) {
            return;
        }
        void (async () => {
            try {
                await fetch(upload_url, {
                    method: "DELETE",
                    headers: {"Tus-Resumable": "1.0.0"},
                });
            } catch {
                // The server deletes unfinished uploads in time.
            }
        })();
    }

    for (;;) {
        try {
            const result = upload_response_schema.safeParse(parse_json(await send()));
            if (result.success) {
                return result.data;
            }
            throw new ApiError({msg: "", code: "BAD_RESPONSE", http_status: 200});
        } catch (error) {
            if (signal.aborted) {
                discard();
                throw abort_error();
            }
            // The server no longer has the upload, or has all of it but
            // its answer was lost: only a new upload has an answer.
            const is_gone =
                upload_url !== undefined &&
                error instanceof ApiError &&
                [200, 404, 410].includes(error.http_status);
            if (is_gone) {
                upload_url = undefined;
                uploaded_before = 0;
            } else if (!is_worth_retrying(error)) {
                if (error instanceof ApiError) {
                    on_error(error);
                }
                throw error;
            }
            // While offline, it waits for as long as that takes.
            if (navigator.onLine) {
                failures += 1;
                if (failures > MAX_RETRIES) {
                    throw error;
                }
            }
            await wait_to_retry(error, failures, signal);
        }
    }
}
