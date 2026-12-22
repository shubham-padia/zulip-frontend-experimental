// A user's email address in a table, or "(hidden)" when the current
// user may not see it, as zulip/zulip's stream_member_list_entry.hbs
// (Apache-2.0).

import "./user_email.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../../i18n.ts";

export function UserEmail(props: {delivery_email: string | null | undefined}): JSX.Element {
    return (
        <Show
            when={props.delivery_email}
            fallback={<span class="user-email-hidden">{$t({defaultMessage: "(hidden)"})}</span>}
        >
            {(email) => <>{email()}</>}
        </Show>
    );
}
