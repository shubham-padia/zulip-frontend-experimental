// Files under /user_uploads/: originals, such as
// "/user_uploads/2/4e/m2A3MSq/zulip.txt", and thumbnails, such as
// "/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp".
// zproject/urls.py serves both with override_api_url_scheme, so they
// accept the session cookie, like the endpoints under /json/.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {ApiError, api_request, parse_api_response, track_session} from "./client.ts";

export async function get_upload(
    account: Account,
    path: string,
    signal?: AbortSignal,
): Promise<Blob> {
    const on_error = track_session(account);
    const response = await fetch(path, {signal: signal ?? null});
    if (!response.ok) {
        const error = new ApiError({
            msg: response.statusText,
            code: "BAD_RESPONSE",
            http_status: response.status,
        });
        on_error(error);
        throw error;
    }
    return response.blob();
}

// Whether the thumbnail of an uploaded image, such as
// "2/4e/m2A3MSq/photo.png", is ready. New in feature level 479.
export async function get_thumbnail_status(
    account: Account,
    path_id: string,
    signal?: AbortSignal,
): Promise<boolean> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/thumbnail/status/${path_id}`,
        schema: z.object({has_thumbnail: z.boolean()}),
        ...(signal !== undefined && {signal}),
    });
    return response.has_thumbnail;
}

const upload_response_schema = z.object({
    // From feature levels 272 and 285, below the client's minimum.
    url: z.string(),
    filename: z.string(),
});
export type UploadResult = z.infer<typeof upload_response_schema>;

// Uploads a file with POST /user_uploads. It uses XMLHttpRequest,
// which unlike fetch reports the progress of the upload, as a
// fraction from 0 to 1.
export async function upload_file(options: {
    account: Account;
    file: File;
    on_progress?: (fraction: number) => void;
    signal?: AbortSignal;
}): Promise<UploadResult> {
    const {promise, resolve, reject} = Promise.withResolvers<UploadResult>();
    const request = new XMLHttpRequest();
    request.open("POST", "/json/user_uploads");
    request.setRequestHeader("X-CSRFToken", options.account.csrf_token);
    const on_error = track_session(options.account);
    request.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable && event.total > 0) {
            options.on_progress?.(event.loaded / event.total);
        }
    });
    request.addEventListener("load", () => {
        let data: unknown;
        try {
            data = JSON.parse(request.responseText);
        } catch {
            data = undefined;
        }
        try {
            resolve(parse_api_response(request, data, upload_response_schema));
        } catch (error) {
            if (error instanceof ApiError) {
                on_error(error);
            }
            reject(error);
        }
    });
    request.addEventListener("error", () => {
        reject(new TypeError("Network error"));
    });
    const abort_error = (): DOMException =>
        new DOMException("The upload was canceled.", "AbortError");
    request.addEventListener("abort", () => {
        reject(abort_error());
    });
    if (options.signal?.aborted === true) {
        reject(abort_error());
    } else {
        options.signal?.addEventListener(
            "abort",
            () => {
                request.abort();
            },
            {once: true},
        );
        const form = new FormData();
        form.append("file", options.file, options.file.name);
        request.send(form);
    }
    return promise;
}
