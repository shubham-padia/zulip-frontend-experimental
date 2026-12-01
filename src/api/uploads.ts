// Files under /user_uploads/: originals, such as
// "/user_uploads/2/4e/m2A3MSq/zulip.txt", and thumbnails, such as
// "/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp".
// zproject/urls.py serves both with override_api_url_scheme, so they
// accept the API key's Basic auth, like the endpoints under /api/v1/.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {ApiError, authorization_header, parse_api_response} from "./client.ts";

export async function get_upload(
    account: Account,
    path: string,
    signal?: AbortSignal,
): Promise<Blob> {
    const response = await fetch(path, {
        headers: {Authorization: authorization_header(account)},
        signal: signal ?? null,
    });
    if (!response.ok) {
        throw new ApiError({
            msg: response.statusText,
            code: "BAD_RESPONSE",
            http_status: response.status,
        });
    }
    return response.blob();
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
    request.open("POST", "/api/v1/user_uploads");
    request.setRequestHeader("Authorization", authorization_header(options.account));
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
