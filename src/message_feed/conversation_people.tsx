// The people in a conversation's title: how many write in a topic, with
// the pictures of the last few, and who a direct message is with.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, untrack} from "solid-js";

import {ConversationPictures} from "../conversation_pictures.tsx";
import {$t, intl} from "../i18n.ts";
import {use_open_user_list} from "../layout/user_list_context.ts";
import type {Narrow} from "../narrow_url.ts";
import {is_listable} from "../right_sidebar/buddy_data.ts";
import {participants_text} from "../right_sidebar/buddy_list_texts.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState, User} from "../state/types.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {array_compare} from "../util.ts";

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
            {(user) => <UserPicture class="conversation-people-picture" user_id={user.user_id} />}
        </For>
    );
}

export function ConversationPeople(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const open_user_list = use_open_user_list();
    const sender_ids = createMemo(() => recent_sender_ids(state, props.narrow), {
        equals: array_compare,
    });
    const senders = createMemo((): User[] =>
        // The participants that the user list shows.
        sender_ids()
            .map((user_id) => state.users[user_id])
            .filter((user) => is_listable(state, user)),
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

// The current user may be among the participants, or not.
export function ConversationPicture(props: {user_ids: readonly number[]}): JSX.Element {
    return <ConversationPictures user_ids={props.user_ids} class="conversation-title-picture" />;
}
