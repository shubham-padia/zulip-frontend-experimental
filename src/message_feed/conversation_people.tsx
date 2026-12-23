// The people in a conversation's title: how many write in a topic, with
// the pictures of the last few, and who a direct message is with.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, untrack} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {use_open_user_list} from "../layout/user_list_context.ts";
import type {Narrow} from "../narrow_url.ts";
import {participants_text} from "../right_sidebar/buddy_list_texts.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState, User} from "../state/types.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {same_ids} from "../util.ts";

import "./conversation_people.css";

const MAX_PICTURES = 4;

// The senders of the narrow's loaded messages, the last one first.
export function recent_sender_ids(
    state: Pick<AppState, "narrows" | "messages">,
    narrow: Narrow,
): number[] {
    const message_ids = state.narrows[narrow_key(narrow)]?.message_ids.toReversed() ?? [];
    // Untracked, as a message keeps its sender. Following thousands of
    // messages would make each new one slow.
    return untrack(() => {
        const sender_ids = new Set<number>();
        for (const message_id of message_ids) {
            const sender_id = state.messages[message_id]?.sender_id;
            if (sender_id !== undefined) {
                sender_ids.add(sender_id);
            }
        }
        return [...sender_ids];
    });
}

function SenderPictures(props: {senders: User[]}): JSX.Element {
    return (
        <For each={props.senders.slice(0, MAX_PICTURES)}>
            {(user) => (
                <img class="conversation-people-picture" src={user_avatar_url(user)} alt="" />
            )}
        </For>
    );
}

export function ConversationPeople(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const open_user_list = use_open_user_list();
    const sender_ids = createMemo(() => recent_sender_ids(state, props.narrow), {
        equals: same_ids,
    });
    const senders = createMemo((): User[] =>
        sender_ids().flatMap((user_id) => state.users[user_id] ?? []),
    );
    const names = (): string => intl.formatList(senders().map((user) => user.full_name));
    return (
        <Show when={senders().length > 0}>
            <span class="conversation-people-count">{participants_text(senders().length)}</span>
            <Show
                when={open_user_list()}
                fallback={
                    <span class="conversation-people-pictures" data-tooltip={names()}>
                        <SenderPictures senders={senders()} />
                    </span>
                }
            >
                {(open) => (
                    <button
                        type="button"
                        class="conversation-people-pictures"
                        aria-label={$t({defaultMessage: "Show user list"})}
                        data-tooltip={names()}
                        onClick={() => {
                            open()();
                        }}
                    >
                        <SenderPictures senders={senders()} />
                    </button>
                )}
            </Show>
        </Show>
    );
}

// The user_ids may include the current user, who shows only in the
// conversation with themselves.
export function ConversationPicture(props: {user_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    const users = createMemo(() => {
        const others = props.user_ids.filter((user_id) => user_id !== state.current_user_id);
        return (others.length > 0 ? others : [state.current_user_id])
            .slice(0, 2)
            .flatMap((user_id) => state.users[user_id] ?? []);
    });
    return (
        <span
            class={[
                "conversation-title-picture",
                {"conversation-title-picture-group": users().length > 1},
            ]}
        >
            <For each={users()}>
                {(user) => (
                    <img
                        class="conversation-title-picture-image"
                        src={user_avatar_url(user)}
                        alt=""
                    />
                )}
            </For>
        </span>
    );
}
