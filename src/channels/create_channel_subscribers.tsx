// The second step of creating a channel, choosing its subscribers,
// as zulip/zulip's stream_create_subscribers.ts (Apache-2.0): the
// creator to start with, an input of users and groups to add, and
// the list of who will be subscribed.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createUniqueId, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {SettingsGroupPillInput} from "../settings/controls/settings_group_pill_input.tsx";
import {subscriber_suggestions, user_ids_of_pills} from "../settings/group_pills.ts";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {strcmp} from "../typeahead/typeahead.ts";

// The email the user may see: the real one where the organization
// shows it.
function visible_email(user: User): string {
    return user.delivery_email ?? user.email;
}

export function CreateChannelSubscribers(props: {
    subscriber_ids: readonly number[];
    on_change: (subscriber_ids: number[]) => void;
}): JSX.Element {
    const {state} = use_app();
    const input_id = createUniqueId();
    let root: HTMLDivElement | undefined;
    onSettled(() => {
        root?.querySelector<HTMLInputElement>(`#${CSS.escape(input_id)}`)?.focus();
    });
    const chosen = createMemo((): ReadonlySet<number> => new Set(props.subscriber_ids));
    // The current user first, then by name, as the web app sorts.
    const rows = createMemo((): User[] =>
        props.subscriber_ids
            .flatMap((user_id) => {
                const user = state.users[user_id];
                return user === undefined ? [] : [user];
            })
            .toSorted((a, b) => {
                if (a.user_id === state.current_user_id || b.user_id === state.current_user_id) {
                    return a.user_id === state.current_user_id ? -1 : 1;
                }
                return strcmp(a.full_name, b.full_name);
            }),
    );

    // As in the web app, a pill adds its users to the list at once,
    // so the input holds only what is being typed.
    return (
        <div
            ref={(element) => {
                root = element;
            }}
            class="create-channel-subscribers"
        >
            <div class="create-channel-field">
                <label class="create-channel-label" for={input_id}>
                    {$t({defaultMessage: "Choose subscribers"})}
                </label>
                <SettingsGroupPillInput
                    id={input_id}
                    label={$t({defaultMessage: "Add subscribers"})}
                    placeholder={$t({defaultMessage: "Add subscribers"})}
                    pills={[]}
                    suggest={(query) =>
                        subscriber_suggestions(query, state, {
                            pills: [],
                            subscriber_ids: chosen(),
                        })
                    }
                    on_change={(pills) => {
                        const added = user_ids_of_pills(pills, state).filter(
                            (user_id) => !chosen().has(user_id),
                        );
                        props.on_change([...props.subscriber_ids, ...added]);
                    }}
                />
                <p class="create-channel-hint">
                    {$t({
                        defaultMessage:
                            "Enter a user role or user group to add multiple users at once.",
                    })}
                </p>
            </div>
            <Show
                when={rows().length > 0}
                fallback={
                    <p class="create-channel-hint">
                        {$t({defaultMessage: "This channel will have no subscribers."})}
                    </p>
                }
            >
                <ul
                    class="create-channel-subscriber-list"
                    aria-label={$t({defaultMessage: "Subscribers"})}
                >
                    <For each={rows()}>
                        {(user) => (
                            <li class="create-channel-subscriber">
                                <img
                                    class="create-channel-subscriber-avatar"
                                    src={user_avatar_url(user)}
                                    alt=""
                                />
                                <span class="create-channel-subscriber-name">
                                    {user.full_name}
                                    <Show when={user.user_id === state.current_user_id}>
                                        {" "}
                                        <span class="create-channel-subscriber-muted">
                                            {$t({defaultMessage: "(you)"})}
                                        </span>
                                    </Show>
                                </span>
                                <span class="create-channel-subscriber-email create-channel-subscriber-muted">
                                    {visible_email(user)}
                                </span>
                                <button
                                    type="button"
                                    class="create-channel-subscriber-remove"
                                    aria-label={$t(
                                        {defaultMessage: "Remove {name}"},
                                        {name: user.full_name},
                                    )}
                                    data-tooltip={$t({defaultMessage: "Remove"})}
                                    onClick={() => {
                                        props.on_change(
                                            props.subscriber_ids.filter(
                                                (user_id) => user_id !== user.user_id,
                                            ),
                                        );
                                    }}
                                >
                                    <CloseIcon class="create-channel-subscriber-remove-icon" />
                                </button>
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
        </div>
    );
}
