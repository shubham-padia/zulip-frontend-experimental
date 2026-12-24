// The server keeps a browser signed in for two weeks after the last
// load of its own home page, and asks people there to accept new terms
// of service. This client's page takes the place of that one, so the
// client visits it now and then, and keeps what the page tells about
// the server.

import * as z from "zod/mini";

import type {PageParams} from "../api/server_page.ts";
import {fetch_server_page, page_params_schema} from "../api/server_page.ts";
import {load_saved, save} from "../storage/local_storage.ts";

const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

const saved_visit_schema = z.object({
    visited_at: z.number(),
    page_params: page_params_schema,
});

function storage_key(user_id: number): string {
    return `zulip_new_frontend.server_page.${user_id}`;
}

// What the server's page said on the last visit, if there was one.
export function load_page_params(user_id: number): PageParams | undefined {
    return load_saved(storage_key(user_id), saved_visit_schema)?.page_params;
}

// Keeps the user signed in, unless that was done in the last day. The
// page may tell something new once an administrator changed the
// server's settings and restarted it, so it does not wait for a day
// then.
// Opens the terms of service if they have yet to accept them, and
// returns whether it did.
export async function renew_session(options: {
    user_id: number;
    // In seconds since the epoch.
    server_generation: number;
    signal: AbortSignal;
    open_page: (path: string) => void;
    on_page_params: (page_params: PageParams) => void;
}): Promise<boolean> {
    const key = storage_key(options.user_id);
    const last_visit = load_saved(key, saved_visit_schema);
    const visited_at = last_visit?.visited_at ?? 0;
    const elapsed_ms = Date.now() - visited_at;
    const restarted_since = options.server_generation * 1000 > visited_at;
    // Negative if the clock was wrong at the time.
    if (
        last_visit !== undefined &&
        elapsed_ms >= 0 &&
        elapsed_ms < RENEW_AFTER_MS &&
        !restarted_since
    ) {
        // Another tab may have made it since this one loaded.
        options.on_page_params(last_visit.page_params);
        return false;
    }
    const page = await fetch_server_page(options.signal);
    if (page === undefined) {
        return false;
    }
    if (page.asks_for_terms) {
        options.open_page("/accounts/accept_terms/");
        return true;
    }
    save(key, {visited_at: Date.now(), page_params: page.page_params});
    options.on_page_params(page.page_params);
    return false;
}
