// Remembers where the user was reading as the page reloads itself, as
// the web app's reload.ts keeps message_view_pointer, for the next
// page in this tab.

import * as z from "zod/mini";

import {parse_json} from "../util.ts";

const STORAGE_KEY = "zulip_new_frontend.reading_place";

const reading_place_schema = z.object({hash: z.string(), message_id: z.number()});

export type ReadingPlace = z.infer<typeof reading_place_schema>;

export function save_reading_place(place: ReadingPlace): void {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(place));
    } catch {
        // When storage is blocked, the view opens where it would for
        // any page load.
    }
}

// The message the user was reading in the view with this hash, once.
export function take_reading_place(hash: string): number | undefined {
    try {
        const stored = sessionStorage.getItem(STORAGE_KEY);
        sessionStorage.removeItem(STORAGE_KEY);
        const place = reading_place_schema.safeParse(parse_json(stored ?? ""));
        return place.success && place.data.hash === hash ? place.data.message_id : undefined;
    } catch {
        return undefined;
    }
}
