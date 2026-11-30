// Files under /user_uploads/: originals, such as
// "/user_uploads/2/4e/m2A3MSq/zulip.txt", and thumbnails, such as
// "/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp".
// zproject/urls.py serves both with override_api_url_scheme, so they
// accept the API key's Basic auth, like the endpoints under /api/v1/.

import type {Account} from "./client.ts";
import {ApiError, authorization_header} from "./client.ts";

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
