// Waits for the thumbnails of newly uploaded images in a message's
// preview, as zulip/zulip's compose_ui.poll_thumbnail_status
// (Apache-2.0). For messages, the server sends an event instead.

import {wait_to_retry} from "../state/retry.ts";

// As Zulip's MAX_THUMBNAIL_RETRIES.
const max_attempts = 5;

// The images of the message whose thumbnails the server is still
// making, such as "2/4e/m2A3MSq/photo.png".
export function loading_thumbnail_paths(html: string): string[] {
    const prefix = "/user_uploads/";
    const content = new DOMParser().parseFromString(html, "text/html");
    const paths = new Set<string>();
    for (const image of content.querySelectorAll(".image-loading-placeholder")) {
        const href = image.closest("a")?.getAttribute("href");
        if (href?.startsWith(prefix) === true) {
            paths.add(href.slice(prefix.length));
        }
    }
    return [...paths];
}

// Whether any of the thumbnails became ready before the attempts ran
// out.
export async function wait_for_thumbnail(
    paths: string[],
    has_thumbnail: (path_id: string) => Promise<boolean>,
    signal: AbortSignal,
): Promise<boolean> {
    async function is_ready(path_id: string): Promise<boolean> {
        try {
            return await has_thumbnail(path_id);
        } catch {
            return false;
        }
    }
    for (let attempt = 1; attempt <= max_attempts; attempt += 1) {
        const ready = await Promise.all(paths.map(async (path_id) => is_ready(path_id)));
        if (signal.aborted) {
            return false;
        }
        if (ready.includes(true)) {
            return true;
        }
        if (attempt < max_attempts) {
            await wait_to_retry(undefined, attempt, signal);
        }
        if (signal.aborted) {
            return false;
        }
    }
    return false;
}
