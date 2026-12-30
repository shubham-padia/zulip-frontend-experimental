// "Reset your password" is a page of its own in Zulip, so the browser's
// Back returns from it to the login page. Here it has a history entry of
// its own, at the same address, which says where to go after logging in.

import * as z from "zod/mini";

const entry_schema = z.object({zulip_password_reset: z.literal(true)});

export function is_password_reset_entry(): boolean {
    return entry_schema.safeParse(window.history.state).success;
}

export function add_password_reset_entry(): void {
    window.history.pushState({zulip_password_reset: true}, "");
}
