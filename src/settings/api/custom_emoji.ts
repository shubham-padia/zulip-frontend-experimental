// Requests of the custom emoji settings. See
// https://zulip.com/api/upload-custom-emoji and
// https://zulip.com/api/deactivate-custom-emoji.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";

// The image types the web app's upload widget accepts.
export const custom_emoji_image_types = [
    "image/avif",
    "image/gif",
    "image/heic",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
];

// The web app's limit for emoji images, in MiB.
export const max_custom_emoji_file_size_mib = 5;

// Emoji names are stored with underscores for spaces.
export function custom_emoji_display_name(name: string): string {
    return name.replaceAll("_", " ");
}

export async function upload_custom_emoji(
    account: Account,
    name: string,
    file: File,
): Promise<void> {
    const body = new FormData();
    body.append("file-0", file);
    await api_request({
        account,
        method: "POST",
        path: `/realm/emoji/${encodeURIComponent(name)}`,
        form_data: body,
        schema: z.object({}),
    });
}

export async function deactivate_custom_emoji(account: Account, name: string): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/realm/emoji/${encodeURIComponent(name)}`,
        schema: z.object({}),
    });
}
