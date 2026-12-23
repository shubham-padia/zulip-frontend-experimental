// The conversations that the user opened beside the list of the Inbox.
// They stay in the list once they are read, so that nothing moves under
// the pointer, until the user leaves the Inbox.

import type {Accessor} from "solid-js";
import {createEffect, createSignal, onCleanup} from "solid-js";

import {on_messages_moved} from "../state/message_moves.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState} from "../state/types.ts";
import {topic_key} from "../topics.ts";

// Where the conversation is, and the newest message it had while it was
// unread, by which it keeps its place in the list.
export type OpenedConversation = {latest_message_id: number} & (
    {channel_id: number; topic: string} | {user_ids: number[]}
);

// By the key of the conversation's row.
export type OpenedConversations = ReadonlyMap<string, OpenedConversation>;

// Must be called in a reactive owner, which stops it when disposed.
export function create_opened_conversations(state: Pick<AppState, "narrows">): {
    opened: Accessor<OpenedConversations>;
    // Follows the row of the open conversation while it is unread.
    follow_open_row: (row: Accessor<({key: string} & OpenedConversation) | undefined>) => void;
} {
    const [opened, set_opened] = createSignal<OpenedConversations>(new Map());
    onCleanup(
        on_messages_moved(({message_ids, from, to}) => {
            const from_key = topic_key(from.stream_id, from.topic);
            const messages =
                state.narrows[
                    narrow_key({kind: "topic", channel_id: from.stream_id, topic: from.topic})
                ]?.message_ids ?? [];
            const some_stay = messages.some((message_id) => !message_ids.includes(message_id));
            set_opened((conversations) => {
                const next = new Map<string, OpenedConversation>();
                for (const [key, conversation] of conversations) {
                    const latest_moves = message_ids.includes(conversation.latest_message_id);
                    if (!latest_moves || (key === from_key && some_stay)) {
                        next.set(key, conversation);
                    }
                    if (latest_moves) {
                        next.set(topic_key(to.stream_id, to.topic), {
                            channel_id: to.stream_id,
                            topic: to.topic,
                            latest_message_id: conversation.latest_message_id,
                        });
                    }
                }
                return next;
            });
        }),
    );
    return {
        opened,
        follow_open_row(row) {
            createEffect(row, (current) => {
                if (current !== undefined) {
                    const {key, ...conversation} = current;
                    set_opened((conversations) => new Map([...conversations, [key, conversation]]));
                }
            });
        },
    };
}
