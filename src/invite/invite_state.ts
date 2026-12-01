// Whether the invite dialog is open. The gear menu, the user list's
// "Invite more users" link and the #invite URL open it, as the web
// app's .invite-user-link and hashchange.ts do.

import {createSignal} from "solid-js";

export const invite_hash = "#invite";

const [is_open, set_open] = createSignal(false);

export {is_open as is_invite_dialog_open};

export function open_invite_dialog(): void {
    set_open(true);
}

export function close_invite_dialog(): void {
    set_open(false);
}
