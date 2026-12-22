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
// which is already in the user's language, or else the fallback.
// Over HTTP/2 a response has no status text, so an error page that
// is not JSON gives an ApiError with an empty message.
export function error_text(
    error: unknown,
    fallback = $t({defaultMessage: "Could not reach the Zulip server."}),
): string {
    if (error instanceof UserError) {
        return error.message;
    }
    return error instanceof ApiError && error.message !== "" ? error.message : fallback;
}
