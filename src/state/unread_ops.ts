// Marks messages as read and unread, as the web app's unread_ops.ts and
// message_flags.ts (Apache-2.0).

import {ApiError} from "../api/client.ts";
import {
    add_read_flag,
    update_message_flags,
    update_message_flags_for_narrow,
} from "../api/messages.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t, intl} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";

import type {ActionContext, DataActions} from "./action_types.ts";
import {get_channel_info} from "./channel_info.ts";
import {refresh_narrows} from "./messages.ts";
import {narrow_terms, place_matches_narrow} from "./narrow_filter.ts";
import {narrow_key} from "./narrow_key.ts";
import {is_rate_limit, is_transient_error, wait_to_retry} from "./retry.ts";
import type {AppActions, AppState, MarkAllAsReadScope, Message} from "./types.ts";
import type {UnreadEntry} from "./unread.ts";
import {
    add_unread,
    counts_as_unread_mention,
    mention_kinds_of_message,
    remove_unread,
    set_unread_mention,
    unread_entry,
    unread_place,
    unread_place_of,
} from "./unread.ts";

// The most message ids per POST /messages/flags request, as in the
// web app's message_flags.ts.
const read_batch_size = 1000;
// As in the web app's mark_as_unread_from_here, as many messages or
// more are marked as unread by their narrow rather than their ids.
const max_unread_by_ids = 200;
// Messages per POST /messages/flags/narrow request, as in the web
// app's unread_ops.ts.
const narrow_read_batch_size = 1000;
// As Zulip's MAX_UPDATE_READ_FLAGS_RETRIES.
const max_read_flag_retries = 5;

// The unread messages of each scope of "Mark messages as read", as
// the web app's unread_ops.ts.
const mark_all_as_read_terms: Record<MarkAllAsReadScope, NarrowCanonicalTerm[]> = {
    muted_topics: [
        {operator: "is", operand: "unread", negated: false},
        {operator: "is", operand: "muted", negated: false},
    ],
    topics_not_followed: [
        {operator: "is", operand: "unread", negated: false},
        {operator: "is", operand: "followed", negated: true},
        {operator: "is", operand: "dm", negated: true},
    ],
    all_messages: [{operator: "is", operand: "unread", negated: false}],
};

export type UnreadOps = Pick<
    AppActions,
    | "mark_as_read"
    | "mark_narrow_as_read"
    | "mark_narrow_as_unread"
    | "mark_all_as_read"
    | "mark_as_unread_from"
> &
    Pick<DataActions, "without_outdated_read_flags"> & {
        // Puts what the user has read, or marked as unread, and the server
        // does not know of yet into a state that is about to replace the
        // current one.
        keep_unsent_changes: (new_state: AppState) => void;
    };

export function create_unread_ops(context: ActionContext): UnreadOps {
    const {account, state, update, signal} = context;

    // Messages marked as read here but not yet on the server, with
    // their place and whether they mention the user, to restore them
    // as unread if the request fails.
    const read_queue = new Map<number, UnreadEntry>();
    let read_sending: Promise<void> | undefined;
    // Messages the user marked as unread, until the server has them
    // as unread.
    const unread_queue = new Set<number>();
    let unread_sending: Promise<void> | undefined;
    // Tells a request for earlier changes, which waits to be sent
    // again, that the user made another one.
    const read_flag_changes = new EventTarget();
    function restore_unread(messages: {id: number; entry: UnreadEntry}[]): void {
        update((draft) => {
            for (const {id, entry} of messages) {
                add_unread(draft, id, entry.place);
                set_unread_mention(draft, id, entry.is_mentioned);
            }
            refresh_narrows(
                draft,
                messages.map(({id}) => id),
            );
        });
    }

    // As the web app's do_mark_unread_by_ids: shows the messages as
    // unread at once, then tells the server. A failed request makes
    // them read again, except after losing the connection, which it
    // waits out.
    async function mark_messages_as_unread(messages: Message[]): Promise<void> {
        const skipped_channel_ids = new Set<number>();
        const marked: {id: number; entry: UnreadEntry}[] = [];
        for (const message of messages) {
            if (message.type === "stream" && state.channels[message.stream_id] === undefined) {
                skipped_channel_ids.add(message.stream_id);
                continue;
            }
            const place = unread_place_of(message, state.current_user_id);
            const kinds = mention_kinds_of_message(message);
            const is_mentioned = counts_as_unread_mention(state, place, kinds);
            marked.push({id: message.id, entry: {place, is_mentioned}});
        }
        show_skipped_channels(skipped_channel_ids);
        if (marked.length === 0) {
            return;
        }
        for (const {id} of marked) {
            read_queue.delete(id);
            unread_queue.add(id);
        }
        restore_unread(marked);
        read_flag_changes.dispatchEvent(new Event("change"));
        unread_sending ??= (async () => {
            try {
                // The server applies changes in the order they come,
                // so earlier ones go first.
                await Promise.allSettled([read_sending]);
                let failures = 0;
                while (unread_queue.size > 0) {
                    const batch = unread_queue.keys().take(read_batch_size).toArray();
                    try {
                        await update_message_flags({
                            account,
                            message_ids: batch,
                            op: "remove",
                            flag: "read",
                            signal,
                        });
                    } catch (error) {
                        if (!is_transient_error(error)) {
                            throw error;
                        }
                        await wait_to_retry(error, failures, signal, {
                            user_changes: read_flag_changes,
                        });
                        failures += 1;
                        continue;
                    }
                    failures = 0;
                    for (const id of batch) {
                        unread_queue.delete(id);
                    }
                }
            } catch (error) {
                const failed = [...unread_queue];
                unread_queue.clear();
                update((draft) => {
                    for (const id of failed) {
                        remove_unread(draft, id);
                    }
                    refresh_narrows(draft, failed);
                });
                throw error;
            } finally {
                unread_sending = undefined;
            }
        })();
        await unread_sending;
    }

    // As the web app's update_read_flags_for_narrow_banner: how far
    // marking messages read or unread is, or that it is done.
    function show_read_flag_progress(op: "add" | "remove", count: number, done: boolean): void {
        let text;
        if (done) {
            text =
                op === "add"
                    ? $t(
                          {
                              defaultMessage:
                                  "Done! {N, plural, one {# message} other {# messages}} marked as read.",
                          },
                          {N: count},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Done! {N, plural, one {# message} other {# messages}} marked as unread.",
                          },
                          {N: count},
                      );
        } else {
            text =
                op === "add"
                    ? $t(
                          {
                              defaultMessage:
                                  "Working… {N, plural, one {# message} other {# messages}} marked as read so far.",
                          },
                          {N: count},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Working… {N, plural, one {# message} other {# messages}} marked as unread so far.",
                          },
                          {N: count},
                      );
        }
        hotkey_feedback(state).show({text, in_progress: !done});
    }

    // As the web app's unread_ops.bulk_update_read_flags_for_narrow:
    // in batches from the oldest message, or from a given one on,
    // which the server's update_message_flags events then show.
    async function update_read_flag_for_narrow(
        terms: ReturnType<typeof narrow_terms>,
        op: "add" | "remove",
        options: {from_id?: number; on_batch?: (last_processed_id: number) => void} = {},
    ): Promise<void> {
        let anchor: "oldest" | number = options.from_id ?? "oldest";
        let include_anchor = options.from_id !== undefined;
        const skipped_channel_ids = new Set<number>();
        let updated_count = 0;
        // One batch is done at once, so only more show progress.
        let shows_progress = false;
        // As the web app, a rate limit or a server's failure does not
        // end the action, unless the server keeps failing.
        let failures = 0;
        for (;;) {
            let response;
            try {
                response = await update_message_flags_for_narrow({
                    account,
                    narrow: terms,
                    anchor,
                    include_anchor,
                    num_after: include_anchor ? narrow_read_batch_size - 1 : narrow_read_batch_size,
                    op,
                    flag: "read",
                    signal,
                });
            } catch (error) {
                if (
                    error instanceof ApiError &&
                    is_transient_error(error) &&
                    (is_rate_limit(error) || failures < max_read_flag_retries)
                ) {
                    await wait_to_retry(error, failures, signal);
                    if (!is_rate_limit(error)) {
                        failures += 1;
                    }
                    if (!signal.aborted) {
                        continue;
                    }
                }
                if (shows_progress) {
                    hotkey_feedback(state).hide();
                }
                throw error;
            }
            failures = 0;
            updated_count += response.updated_count;
            const ignored_channel_ids = response.ignored_because_not_subscribed_channels ?? [];
            for (const channel_id of ignored_channel_ids) {
                skipped_channel_ids.add(channel_id);
            }
            if (response.found_newest || response.last_processed_id === null) {
                if (shows_progress) {
                    show_read_flag_progress(op, updated_count, true);
                }
                show_skipped_channels(skipped_channel_ids);
                return;
            }
            shows_progress = true;
            show_read_flag_progress(op, updated_count, false);
            anchor = response.last_processed_id;
            include_anchor = false;
            options.on_batch?.(anchor);
        }
    }

    // Marks the unread messages of a narrow the client can apply as
    // read, at once and on the server, which may know of more. A
    // failed request makes those it did not reach unread again.
    async function read_narrow_at_once(
        narrow: Narrow,
        terms: ReturnType<typeof narrow_terms>,
    ): Promise<void> {
        const marked = Object.keys(state.unread_message_ids)
            .map(Number)
            .filter((id) => {
                const place = unread_place(state, id);
                return place !== undefined && place_matches_narrow(place, narrow, state);
            })
            .map((id) => ({id, entry: unread_entry(state, id)}));
        update((draft) => {
            for (const {id} of marked) {
                remove_unread(draft, id);
            }
            refresh_narrows(
                draft,
                marked.map(({id}) => id),
            );
        });
        let last_read_id = 0;
        try {
            await update_read_flag_for_narrow(terms, "add", {
                on_batch(id) {
                    last_read_id = id;
                },
            });
        } catch (error) {
            if (!signal.aborted) {
                restore_unread(marked.filter(({id}) => id > last_read_id));
            }
            throw error;
        }
    }

    // As the web app's unread_ops.handle_skipped_unsubscribed_streams:
    // the server keeps the messages of channels the user is not
    // subscribed to read.
    function show_skipped_channels(channel_ids: ReadonlySet<number>): void {
        if (channel_ids.size === 0) {
            return;
        }
        const names: string[] = [];
        for (const channel_id of channel_ids) {
            const channel = get_channel_info(state, channel_id);
            if (channel !== undefined) {
                names.push(`#${channel.name}`);
            }
        }
        hotkey_feedback(state).show({
            title: $t({defaultMessage: "Skipped unsubscribed channels"}),
            text: $t(
                {
                    defaultMessage:
                        "Messages in unsubscribed channels (<z-streams></z-streams>) were not marked as unread.",
                },
                {"z-streams": () => intl.formatList(names)},
            ),
        });
    }

    return {
        keep_unsent_changes(new_state) {
            for (const id of read_queue.keys()) {
                remove_unread(new_state, id);
            }
            for (const id of unread_queue) {
                const {place, is_mentioned} = unread_entry(state, id);
                add_unread(new_state, id, place);
                set_unread_mention(new_state, id, is_mentioned);
            }
        },

        without_outdated_read_flags(events) {
            if (read_queue.size === 0 && unread_queue.size === 0) {
                return events;
            }
            return events.map((event) => {
                if (event.type !== "update_message_flags" || event.flag !== "read") {
                    return event;
                }
                const newer_changes = event.op === "add" ? unread_queue : read_queue;
                return {
                    ...event,
                    messages: event.messages.filter((id) => !newer_changes.has(id)),
                };
            });
        },

        async mark_as_read(message_ids) {
            const new_ids = [
                ...new Set(
                    message_ids.filter(
                        (id) =>
                            Number.isSafeInteger(id) &&
                            state.unread_message_ids[id] !== undefined &&
                            !read_queue.has(id),
                    ),
                ),
            ];
            if (new_ids.length > 0) {
                for (const id of new_ids) {
                    read_queue.set(id, unread_entry(state, id));
                    unread_queue.delete(id);
                }
                update((draft) => {
                    for (const id of new_ids) {
                        remove_unread(draft, id);
                    }
                });
                read_flag_changes.dispatchEvent(new Event("change"));
            }
            if (read_queue.size === 0) {
                return;
            }
            read_sending ??= (async () => {
                try {
                    // Let calls made in the same task join this batch,
                    // and changes made before it reach the server first.
                    await Promise.allSettled([unread_sending]);
                    let failures = 0;
                    while (read_queue.size > 0) {
                        const batch = read_queue.keys().take(read_batch_size).toArray();
                        try {
                            await add_read_flag(account, batch, signal);
                        } catch (error) {
                            if (!is_transient_error(error)) {
                                throw error;
                            }
                            // As the web app's message_flags.ts, keep
                            // what the user already sees as read.
                            await wait_to_retry(error, failures, signal, {
                                user_changes: read_flag_changes,
                            });
                            failures += 1;
                            continue;
                        }
                        failures = 0;
                        for (const id of batch) {
                            read_queue.delete(id);
                        }
                    }
                } catch (error) {
                    // Show as unread what the server still has as
                    // unread. A later call marks them again.
                    const failed = [...read_queue].map(([id, entry]) => ({id, entry}));
                    read_queue.clear();
                    restore_unread(failed);
                    throw error;
                } finally {
                    read_sending = undefined;
                }
            })();
            await read_sending;
        },

        // The is:unread term lets the server use its index of unread
        // messages.
        async mark_narrow_as_read(narrow) {
            await read_narrow_at_once(narrow, [
                {operator: "is", operand: "unread"},
                ...narrow_terms(narrow, state.current_user_id),
            ]);
        },

        async mark_narrow_as_unread(narrow) {
            await update_read_flag_for_narrow(
                narrow_terms(narrow, state.current_user_id),
                "remove",
            );
        },

        // As Zulip's do_mark_unread_by_narrow: the server marks the
        // narrow's messages from the anchor on, in batches, and its
        // update_message_flags events show them as unread. Where the
        // client has all of them and they are few, or while offline,
        // it marks those it has itself, at once.
        async mark_as_unread_from(narrow, message_id) {
            const loaded = state.narrows[narrow_key(narrow)];
            const messages = (loaded?.message_ids ?? [])
                .map((id) => state.messages[id])
                .filter((message) => message !== undefined)
                .filter(
                    (message) =>
                        message.id >= message_id &&
                        state.unread_message_ids[message.id] === undefined &&
                        !message.is_local_echo,
                );
            if (
                !navigator.onLine ||
                (loaded?.found_newest === true && messages.length < max_unread_by_ids)
            ) {
                await mark_messages_as_unread(messages);
                return;
            }
            await update_read_flag_for_narrow(
                narrow_terms(narrow, state.current_user_id),
                "remove",
                {from_id: message_id},
            );
        },

        async mark_all_as_read(scope) {
            const narrow: Narrow = {kind: "filter", terms: mark_all_as_read_terms[scope]};
            await read_narrow_at_once(narrow, narrow_terms(narrow, state.current_user_id));
            if (scope === "all_messages") {
                // Including those too old for the client to know of.
                update((draft) => {
                    draft.old_unreads_missing = false;
                });
            }
        },
    };
}
