// Signing in and out with the server's session cookie, through the
// same endpoints as the web app's own pages (zerver/views/auth.py in
// zulip/zulip). They answer with HTML pages and redirects rather
// than JSON.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {ApiError, api_request} from "./client.ts";

// The browser reports a redirect it was asked not to follow this way,
// without saying where it leads.
export function is_redirect(response: Response): boolean {
    return response.type === "opaqueredirect";
}

export function failed_response(response: Response): ApiError {
    return new ApiError({
        msg: response.statusText,
        code: "BAD_RESPONSE",
        http_status: response.status,
    });
}

// Parsing this way neither runs scripts nor loads images.
export async function read_page(response: Response): Promise<Document> {
    return new DOMParser().parseFromString(await response.text(), "text/html");
}

// The token that requests of this page need. Its cookie is hidden
// from scripts, so the web app too reads it from a page that the
// server rendered. The password reset page is a small one, and is the
// same for signed-in and signed-out users.
export async function fetch_csrf_token(): Promise<string> {
    const response = await fetch("/accounts/password/reset/", {cache: "no-store"});
    if (!response.ok) {
        throw failed_response(response);
    }
    const page = await read_page(response);
    const input = page.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]');
    if (input === null || input.value === "") {
        throw failed_response(response);
    }
    return input.value;
}

// Posts a form of the server's own pages. Its answer to a form it
// accepts is a redirect, which is not followed: it leads to a whole
// page that this client does not use.
export async function post_form(path: string, fields: Record<string, string>): Promise<Response> {
    const response = await fetch(path, {
        method: "POST",
        body: new URLSearchParams(fields),
        redirect: "manual",
    });
    if (response.status >= 500) {
        throw failed_response(response);
    }
    return response;
}

// The id of the user this browser is signed in as, if any.
export async function fetch_signed_in_user_id(account: Account): Promise<number | undefined> {
    try {
        const {user_id} = await api_request({
            // A copy, as finding the session gone is an answer here.
            account: {...account},
            method: "GET",
            path: "/users/me",
            schema: z.object({user_id: z.number()}),
        });
        return user_id;
    } catch (error) {
        if (error instanceof ApiError && error.http_status === 401) {
            return undefined;
        }
        throw error;
    }
}

// Ends the server's session. Rejects if the user may still be signed
// in.
export async function log_out(): Promise<void> {
    // A new token, since the page's own is out of date if that is why
    // it could not load.
    const csrf_token = await fetch_csrf_token();
    const fields = {csrfmiddlewaretoken: csrf_token};
    await post_form("/accounts/logout/", fields);
    if ((await fetch_signed_in_user_id({csrf_token})) === undefined) {
        return;
    }
    // With SAML single logout, the session ends only once the browser
    // itself has been to the identity provider.
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/accounts/logout/";
    for (const [name, value] of Object.entries(fields)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        form.append(input);
    }
    document.body.append(form);
    form.submit();
    // The browser is leaving the page.
    await new Promise<never>(() => undefined);
}

export type SessionChannel = {
    // Tells the other tabs that this one signed in or out.
    announce: () => void;
    close: () => void;
};

export const SESSION_CHANNEL_NAME = "zulip_new_frontend.session";

// Connects the client's tabs, so that they do not go on showing
// another user's messages. on_change is called when another tab signs
// in or out, not when this one does.
export function open_session_channel(on_change: () => void): SessionChannel {
    const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
    channel.addEventListener("message", on_change);
    return {
        announce() {
            channel.postMessage("changed");
        },
        close() {
            channel.close();
        },
    };
}
