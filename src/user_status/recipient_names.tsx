// The names of the people in a direct message conversation, each
// with a label if they are a guest or a bot, and their status emoji, as zulip/zulip's
// users_with_status_icons.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {PersonLabel} from "../controls/person_label.tsx";
import {intl} from "../i18n.ts";
import {is_user_muted} from "../muted_users.ts";
import {get_recipients} from "../people.ts";
import {use_app} from "../state/app_context.ts";

import {UserStatusEmoji} from "./user_status_emoji.tsx";

export function RecipientNames(props: {user_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    // The names, and what the language writes between them.
    const parts = createMemo(() => {
        const recipients = get_recipients(props.user_ids, state).map(({user_id, name}) => {
            const user = is_user_muted(state, user_id) ? undefined : state.users[user_id];
            // A guest has a label instead of "(guest)".
            return {user_id, name: user?.full_name ?? name, user};
        });
        let index = 0;
        return intl.formatListToParts(recipients.map(({name}) => name)).map((part) => {
            if (part.type !== "element") {
                return {text: part.value, recipient: undefined};
            }
            const recipient = recipients[index];
            index += 1;
            return {text: part.value, recipient};
        });
    });
    return (
        <For each={parts()}>
            {(part) => (
                <Show when={part.recipient} fallback={part.text}>
                    {(recipient) => (
                        <>
                            <span
                                class={{
                                    "deactivated-person-name":
                                        recipient().user?.is_active === false,
                                }}
                            >
                                {part.text}
                            </span>
                            <Show when={recipient().user}>
                                {(user) => <PersonLabel person={user()} />}
                            </Show>
                            <UserStatusEmoji
                                user_id={recipient().user_id}
                                class="user-status-emoji-spaced"
                            />
                        </>
                    )}
                </Show>
            )}
        </For>
    );
}
