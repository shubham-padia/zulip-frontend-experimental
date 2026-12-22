import {$t} from "../i18n.ts";

import {ApiError} from "./client.ts";

// A problem the app found itself, such as a missing field, with the
// text to show. An empty text shows nothing.
export class UserError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "UserError";
    }
}

// What to tell the user when a request fails: the server's message,
// which is already in the user's language, or else the fallback. As
// the web app's channel.xhr_error_message, a message counts only if
// the server refused the request. When the server itself fails, or
// answers with a page that is not JSON, its text is a technical one,
// such as "Internal Server Error".
export function error_text(error: unknown, fallback?: string): string {
    if (error instanceof UserError) {
        return error.message;
    }
    if (!(error instanceof ApiError)) {
        return fallback ?? $t({defaultMessage: "Could not reach the Zulip server."});
    }
    return error.http_status < 500 && error.code !== "BAD_RESPONSE" && error.message !== ""
        ? error.message
        : (fallback ?? $t({defaultMessage: "An unknown error occurred."}));
}
