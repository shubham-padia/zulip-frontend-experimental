// The addresses of pictures that turned out to be generated, so that a
// later visit shows initials at once, without loading each picture to
// look at it again. That takes a second in the Inbox on a slow phone.

import * as z from "zod/mini";

import {load_saved, save} from "./local_storage.ts";

export const GENERATED_PICTURES_KEY = "zulip_new_frontend.generated_pictures";

// Someone may add a picture whose address stays the same, such as
// /avatar/{user_id}, so the pictures are looked at again after a week.
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_KEPT = 1000;

const saved_schema = z.object({since: z.number(), urls: z.array(z.string())});

function load(): z.infer<typeof saved_schema> {
    const saved = load_saved(GENERATED_PICTURES_KEY, saved_schema);
    return saved !== undefined && Date.now() - saved.since < KEPT_MS
        ? saved
        : {since: Date.now(), urls: []};
}

export function load_generated_pictures(): string[] {
    return load().urls;
}

export function add_generated_pictures(new_urls: readonly string[]): void {
    const {since, urls} = load();
    save(GENERATED_PICTURES_KEY, {
        since,
        urls: [...new Set([...urls, ...new_urls])].slice(-MAX_KEPT),
    });
}
