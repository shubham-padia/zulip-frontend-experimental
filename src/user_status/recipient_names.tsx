// The names of the people in a direct message conversation, each
// with their status emoji, as zulip/zulip's
// users_with_status_icons.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {intl} from "../i18n.ts";
import {get_recipients} from "../people.ts";
import {use_app} from "../state/app_context.ts";

import {UserStatusEmoji} from "./user_status_emoji.tsx";

export function RecipientNames(props: {user_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    // The names, and what the language writes between them.
    const parts = createMemo(() => {
        const recipients = get_recipients(props.user_ids, state);
        let index = 0;
        return intl.formatListToParts(recipients.map(({name}) => name)).map((part) => {
            if (part.type !== "element") {
                return {text: part.value, user_id: undefined};
            }
            const user_id = recipients[index]?.user_id;
            index += 1;
            return {text: part.value, user_id};
        });
    });
    return (
        <For each={parts()}>
            {(part) => (
                <>
                    {part.text}
                    <Show when={part.user_id}>
                        {(user_id) => (
                            <UserStatusEmoji user_id={user_id()} class="user-status-emoji-spaced" />
                        )}
                    </Show>
                </>
            )}
        </For>
    );
}
