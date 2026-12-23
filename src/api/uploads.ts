// Files under /user_uploads/: originals, such as
// "/user_uploads/2/4e/m2A3MSq/zulip.txt", and thumbnails, such as
// "/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp".
// zproject/urls.py serves both with override_api_url_scheme, so they
// accept the session cookie, like the endpoints under /json/.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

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
