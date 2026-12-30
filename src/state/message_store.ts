// Fetches messages, and puts them into the state, where the changes
// that came meanwhile are not lost.

import type {GetMessagesResponse} from "../api/messages.ts";
import {get_messages, get_messages_by_id} from "../api/messages.ts";
import type {ServerEvent} from "../api/server_events.ts";

import type {ActionContext, DataActions} from "./action_types.ts";
import {catch_up} from "./message_changes.ts";
import {convert_fetched_message, refresh_narrows, remove_from_narrows} from "./messages.ts";
import type {AppState, Message} from "./types.ts";
import {
    add_unread,
    counts_as_unread_mention,
    mention_kinds_of_message,
    set_unread_channel,
    set_unread_mention,
    unread_place_of,
} from "./unread.ts";

// A response, with the events that came while it was on its way.
type WithEvents<Response> = Response & {events: readonly ServerEvent[]};
export type FetchedMessages = WithEvents<GetMessagesResponse>;
type StorableMessages = Pick<FetchedMessages, "messages" | "events">;

export type MessageStore = Pick<DataActions, "note_events"> & {
    // Fetches messages for the store.
    fetch_messages: (
        options: Omit<Parameters<typeof get_messages>[0], "account" | "signal">,
    ) => Promise<FetchedMessages>;
    // As fetch_messages, those with these ids.
    fetch_messages_by_id: (message_ids: readonly number[]) => Promise<StorableMessages>;
    // Stores fetched messages, and gives their ids.
    store_messages: (draft: AppState, response: StorableMessages) => number[];
    // Another state is about to replace the one that the messages were
    // stored in.
    start_over: () => void;
    // The message may have changed since it was stored.
    mark_stale: (message_id: number) => void;
    // Drops the stale messages that were not fetched again, which may
    // have been deleted.
    forget_stale_messages: (draft: AppState) => void;
};

export function create_message_store(context: ActionContext): MessageStore {
    const {account, state, signal} = context;

    // The events that have come since each fetch in flight started.
    const events_during_fetches = new Set<ServerEvent[]>();

    // Fetches messages for the store, with the events that came
    // meanwhile: the server may have answered before those changes,
    // and they found no message to change.
    async function with_events<Response extends object>(
        fetch: () => Promise<Response>,
    ): Promise<WithEvents<Response>> {
        const events: ServerEvent[] = [];
        events_during_fetches.add(events);
        try {
            return {...(await fetch()), events};
        } finally {
            events_during_fetches.delete(events);
        }
    }

    // The server sends no edits and moves of messages in a channel
    // while the user isn't subscribed to it. These were loaded then,
    // in a channel the user has subscribed to since.
    const missed_changes_ids = new Set<number>();

    function note_new_subscriptions(events: readonly ServerEvent[]): void {
        const channel_ids = new Set(
            events
                .filter((event) => event.type === "subscription")
                .filter((event) => event.op === "add")
                .flatMap((event) => event.subscriptions)
                .map(({stream_id}) => stream_id)
                .filter((stream_id) => state.channels[stream_id] === undefined),
        );
        if (channel_ids.size === 0) {
            return;
        }
        for (const message of Object.values(state.messages)) {
            if (message.type === "stream" && channel_ids.has(message.stream_id)) {
                missed_changes_ids.add(message.id);
            }
        }
    }

    function may_have_missed_changes(draft: AppState, message: Message): boolean {
        return (
            // Spectators get no events at all.
            draft.is_spectator ||
            missed_changes_ids.has(message.id) ||
            (message.type === "stream" && draft.channels[message.stream_id] === undefined)
        );
    }

    function store_messages(draft: AppState, response: StorableMessages): number[] {
        const ids: number[] = [];
        const caught_up_ids: number[] = [];
        for (const fetched of response.messages) {
            const stored = draft.messages[fetched.id];
            const is_stale = stored !== undefined && stale_message_ids.delete(fetched.id);
            const missed_changes = stored !== undefined && may_have_missed_changes(draft, stored);
            // A stored message is already kept current by events.
            if (stored !== undefined && !is_stale && !missed_changes) {
                ids.push(fetched.id);
                continue;
            }
            const message = convert_fetched_message(fetched);
            if (!catch_up(message, response.events)) {
                continue;
            }
            if (stored !== undefined && missed_changes && !is_stale) {
                missed_changes_ids.delete(fetched.id);
                caught_up_ids.push(fetched.id);
                // The user's own flags do come with events, and may
                // have changed here first.
                const {is_read, is_starred, is_collapsed, hide_link_previews} = stored;
                Object.assign(stored, message, {
                    is_read,
                    is_starred,
                    is_collapsed,
                    hide_link_previews,
                });
                if (
                    message.type === "stream" &&
                    draft.unread_channel_messages[message.id] !== undefined
                ) {
                    set_unread_channel(draft, message.id, message);
                }
            } else if (stored !== undefined) {
                // Assign the leaves, so that readers of unchanged ones
                // do not run again.
                Object.assign(stored, message);
            } else {
                draft.messages[fetched.id] = message;
                // As the web app's unread.process_loaded_messages:
                // register's unread data has a limit, and misses
                // older unread messages.
                if (!message.is_read && draft.unread_message_ids[message.id] === undefined) {
                    const place = unread_place_of(message, draft.current_user_id);
                    add_unread(draft, message.id, place);
                    set_unread_mention(
                        draft,
                        message.id,
                        counts_as_unread_mention(draft, place, mention_kinds_of_message(message)),
                    );
                }
            }
            ids.push(fetched.id);
        }
        if (caught_up_ids.length > 0) {
            refresh_narrows(draft, caught_up_ids);
        }
        return ids;
    }
    // Loaded messages that may have changed since, as their events
    // were lost.
    const stale_message_ids = new Set<number>();

    // Messages that were not fetched again may have been deleted.
    function forget_stale_messages(draft: AppState): void {
        for (const id of stale_message_ids) {
            Reflect.deleteProperty(draft.messages, id);
        }
        remove_from_narrows(draft, stale_message_ids);
        stale_message_ids.clear();
    }

    return {
        fetch_messages: async ({anchor, ...options}) =>
            with_events(async () =>
                get_messages({
                    account,
                    ...options,
                    // The id of a message that is not sent is a fraction,
                    // which the server refuses.
                    anchor: typeof anchor === "number" ? Math.floor(anchor) : anchor,
                    signal,
                }),
            ),
        fetch_messages_by_id: async (message_ids) =>
            with_events(async () => get_messages_by_id({account, message_ids, signal})),
        store_messages,
        start_over() {
            stale_message_ids.clear();
            missed_changes_ids.clear();
        },
        mark_stale(message_id) {
            stale_message_ids.add(message_id);
        },
        forget_stale_messages,

        note_events(events) {
            note_new_subscriptions(events);
            for (const during_fetch of events_during_fetches) {
                during_fetch.push(...events);
            }
        },
    };
}
