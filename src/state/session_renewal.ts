// The server keeps a browser signed in for two weeks after the last
// load of its own home page, and asks people there to accept new terms
// of service. This client's page takes the place of that one, so the
// client visits it now and then. A server that serves this client has
// it at another address; see docs/production.md.

import * as z from "zod/mini";

import {read_page} from "../api/browser_session.ts";
import {load_saved, save} from "../storage/local_storage.ts";

// As the web app's own reloads, asks for the page without the
// organization's data, which would be slow to collect.
const HOME_PAGE_URL = "/zulip-web-app?state_data=deferred";

const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

function storage_key(user_id: number): string {
    return `zulip_new_frontend.session_renewed_at.${user_id}`;
}

// Keeps the user signed in, unless that was done in the last day.
// Opens the terms of service if they have yet to accept them.
export async function renew_session(options: {
    user_id: number;
    signal: AbortSignal;
    open_page: (path: string) => void;
}): Promise<void> {
    const key = storage_key(options.user_id);
    const elapsed_ms = Date.now() - (load_saved(key, z.number()) ?? 0);
    // Negative if the clock was wrong at the time.
    if (elapsed_ms >= 0 && elapsed_ms < RENEW_AFTER_MS) {
        return;
    }
    const response = await fetch(HOME_PAGE_URL, {cache: "no-store", signal: options.signal});
    // A redirect leads to the server's login page.
    if (!response.ok || response.redirected) {
        return;
    }
    const page = await read_page(response);
    if (page.querySelector('form[action="/accounts/accept_terms/"]') !== null) {
        options.open_page("/accounts/accept_terms/");
        return;
    }
    save(key, Date.now());
}
