// What the UI asks the data layer to do. Requests follow the web
// app's message_fetch.ts, echo.ts, message_flags.ts and
// reactions.ts (Apache-2.0).

import {flush, untrack} from "solid-js";

import {
    create_channel,
    delete_topic,
    get_channel_subscribers,
    subscribe_to_channel,
    unsubscribe_from_channel,
    update_subscription_property,
} from "../api/channels.ts";
import type {Account} from "../api/client.ts";
import {ApiError} from "../api/client.ts";
import {create_invite_link, send_invites} from "../api/invites.ts";
import type {DetachedUpload, GetMessagesResponse} from "../api/messages.ts";
import {
    add_read_flag,
    delete_message,
    get_channel_topics,
    get_message_history,
    get_message_location,
    get_messages,
    get_messages_matching_narrow,
    get_messages_summary,
    get_raw_message_content,
    get_raw_message_contents,
    get_read_receipts,
    render_message,
    send_message,
    send_submessage,
    update_message,
    update_message_flags,
    update_message_flags_for_narrow,
    update_reaction,
} from "../api/messages.ts";
import * as navigation_views_api from "../api/navigation_views.ts";
import {mark_onboarding_step_as_read} from "../api/onboarding_steps.ts";
import {create_reminder, delete_reminder} from "../api/reminders.ts";
import {upload_file} from "../api/resumable_upload.ts";
import * as saved_snippets_api from "../api/saved_snippets.ts";
import type {ScheduledMessageFields} from "../api/scheduled_messages.ts";
import {create_scheduled_message, delete_scheduled_message} from "../api/scheduled_messages.ts";
import type {ServerEvent} from "../api/server_events.ts";
import {update_settings} from "../api/settings.ts";
import {set_message_edit_typing_status, set_typing_status} from "../api/typing.ts";
import {get_thumbnail_status, get_upload} from "../api/uploads.ts";
import {
    create_user_group,
    deactivate_user_group,
    update_user_group,
    update_user_group_membership,
} from "../api/user_groups.ts";
import {update_user_topic} from "../api/user_topics.ts";
import {update_muted_user, update_status} from "../api/users.ts";
import {get_loaded_server_emoji_data} from "../emoji/use_emoji_data.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t, intl} from "../i18n.ts";
import {get_topic_links} from "../markdown/linkifiers.ts";
import {plain_text_local_echo, render_local_echo} from "../markdown/local_echo.ts";
import {narrow_place} from "../narrow_place.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {toggled_resolved_name} from "../resolved_topic.ts";
import {save_spectator_setting} from "../storage/spectator_settings_storage.ts";
import {sha256_hash} from "../util.ts";

import {get_channel_info} from "./channel_info.ts";
import {set_channel_subscribers} from "./channel_subscribers.ts";
import {loaded_date_anchor_message_id, narrow_anchor_date} from "./date_anchor.ts";
import type {DeleteEcho} from "./delete_echo.ts";
import {echo_delete} from "./delete_echo.ts";
import {dm_conversation_user_ids, note_dm_conversation} from "./dm_conversations.ts";
import {apply_events} from "./events.ts";
import {is_subscribed_channel, user_list_style_codes, web_home_view_code} from "./initial_state.ts";
import {add_local_echo, remove_local_echo} from "./local_echoes.ts";
import {catch_up, move_places} from "./message_changes.ts";
import type {TopicPlace} from "./message_moves.ts";
import {notify_messages_moved} from "./message_moves.ts";
import {can_rename_topics_of_any_age} from "./message_permissions.ts";
import {
    add_to_narrows,
    convert_fetched_message,
    echo_edit,
    end_pending_edit,
    forget_search_matches,
    in_loaded_range,
    insert_sorted,
    narrows_missing_messages,
    refresh_narrows,
    remove_from_narrows,
    set_channel_topics,
} from "./messages.ts";
import {echo_move, whole_topic_move} from "./move_echo.ts";
import {
    message_matches_narrow,
    narrow_from_key,
    narrow_terms,
    place_matches_narrow,
} from "./narrow_filter.ts";
import {narrow_key} from "./narrow_key.ts";
import {create_people_actions} from "./people_actions.ts";
import {send_reaction_request} from "./reaction_request.ts";
import {is_transient_error, retry_in_background, wait_to_retry} from "./retry.ts";
import {apply_spectator_setting} from "./spectator_settings.ts";
import type {
    AppActions,
    AppState,
    MarkAllAsReadScope,
    Message,
    MessageRecipient,
    NarrowMessages,
    Reaction,
    SentMessage,
    UserSettings,
} from "./types.ts";
import type {UnreadEntry} from "./unread.ts";
import {
    add_unread,
    counts_as_unread_mention,
    mention_kinds_of_message,
    remove_unread,
    set_unread_channel,
    set_unread_mention,
    unread_entry,
    unread_place,
    unread_place_of,
} from "./unread.ts";
import {
    channel_default_view_code,
    stream_unreads_count_display_policy_code,
} from "./user_settings.ts";
import {
    convert_visibility_policy,
    get_visibility_policy,
    visibility_policy_number,
} from "./user_topics.ts";

// Messages per GET /messages request, as in the web app's
// message_fetch.ts.
const fetch_batch_size = 100;
// Fetching a long view again asks for no more than this many messages
// on each side of the one being read.
const max_refresh_count = 1000;

// The size of the web app's first batch of message history, which
// message_fetch.ts loads at start-up.
const preload_batch_size = 1000;

// How long the preload waits for the first narrow, for views that
// fetch none.
const first_narrow_wait_ms = 3000;

// How often to repeat a request to delete a topic that timed out
// before it was done, as the web app's message_delete.delete_topic.
const delete_topic_max_attempts = 10;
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
// Messages that Recent conversations fetches in its first request, and
// in each one after it, as the web app's recent_view_ui.ts and
// message_fetch.ts.
const recent_view_initial_batch_size = 1000;
const recent_view_more_batch_size = 2000;
// As in the web app, the first history is of the last 180 days, but at
// least 9,000 messages and at most 25,000.
const recent_view_min_initial_history_size = 9000;
const recent_view_max_initial_history_size = 25_000;
const recent_view_initial_history_seconds = 180 * 24 * 60 * 60;
// What each "Load more" fetches at least.
const recent_view_load_more_size = 25_000;
// As the web app's catch_up_backfill_delay, not to reach rate limits.
const recent_view_batch_delay_ms = 150;

// A response, with the events that came while it was on its way.
type FetchedMessages = GetMessagesResponse & {events: readonly ServerEvent[]};

// As the web app's wait for the event of a sent message.
const SENT_EVENT_TIMEOUT_MS = 5000;

export type ActionContext = {
    account: Account;
    // The store, for reading.
    state: AppState;
    // Applies a change to the store.
    update: (change: (draft: AppState) => void) => void;
    // Aborts every request when the session stops.
    signal: AbortSignal;
    // The current event queue, for local echo.
    queue_id: () => string;
    // Asks for events on a new connection.
    restart_events: () => void;
    // The highest message id the server reported at register.
    max_message_id: () => number;
    on_log_out: () => void;
    on_log_in: () => void;
};

export type DataActions = AppActions & {
    // Fetches the narrow on screen again, around the message being
    // read, after carry_over kept it.
    refresh_shown_narrow: (reading_id: number | undefined) => Promise<void>;
    // Events have come, and the state is about to show them.
    note_events: (events: readonly ServerEvent[]) => void;
    // As the web app's has_newer_read_flag_change: the events without
    // what the user has changed again since, which the server has yet
    // to be told.
    without_outdated_read_flags: (events: ServerEvent[]) => ServerEvent[];
    // The event of a message sent from here has come, with the
    // local id that the message was sent with.
    note_delivered: (local_id: number, message_id: number) => void;
    // Puts into a new state, which is about to replace the current
    // one, what the server does not have yet: messages being sent or
    // whose send failed, and messages read here. The narrow on screen
    // stays too, until refresh_shown_narrow.
    carry_over: (new_state: AppState) => void;
    // Fetches again the newest messages of a loaded narrow that may
    // miss some, keeping what it shows until the response arrives.
    refresh_narrow: (key: string) => Promise<void>;
    // Fetches the newest messages the user received, of any narrow,
    // so that new narrows can show them at once.
    preload_messages: () => Promise<void>;
    // Settles once the first narrow's fetch has settled, or after a
    // few seconds if no narrow is fetched.
    wait_for_first_narrow: () => Promise<void>;
};

function scheduled_message_to(to: MessageRecipient): ScheduledMessageFields["to"] {
    return to.kind === "channel"
        ? {type: "stream", stream_id: to.channel_id, topic: to.topic}
        : {type: "private", user_ids: to.user_ids};
}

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

function same_reaction(a: Omit<Reaction, "user_id">, b: Omit<Reaction, "user_id">): boolean {
    return a.reaction_type === b.reaction_type && a.emoji_code === b.emoji_code;
}

export function create_actions(context: ActionContext): DataActions {
    const {account, state, update, signal} = context;
    // The requests in flight for channels' topic lists.
    const topic_requests = new Map<number, Promise<void>>();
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
    async function mark_messages_as_unread(message_ids: number[]): Promise<void> {
        const skipped_channel_ids = new Set<number>();
        const marked: {id: number; entry: UnreadEntry}[] = [];
        for (const id of message_ids) {
            const message = state.messages[id];
            if (message === undefined) {
                continue;
            }
            if (message.type === "stream" && state.channels[message.stream_id] === undefined) {
                skipped_channel_ids.add(message.stream_id);
                continue;
            }
            const place = unread_place_of(message, state.current_user_id);
            const kinds = mention_kinds_of_message(message);
            const is_mentioned = counts_as_unread_mention(state, place, kinds);
            marked.push({id, entry: {place, is_mentioned}});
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
                        await wait_to_retry(error, failures, signal, read_flag_changes);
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

    const pending_reactions = new Set<string>();
    // Messages being sent, or whose send failed, by local id.
    const pending_sends = new Map<
        number,
        {
            transmit: () => Promise<SentMessage>;
            make_echo: (id: number, is_local_echo: boolean) => Message;
            in_flight: boolean;
            // The message's id, once its event has come.
            delivered_id: number | undefined;
            on_delivered_late: (() => void) | undefined;
            on_sent: ((sent: SentMessage) => void) | undefined;
        }
    >();
    // Object URLs of uploaded files, by path, kept for the session.
    const upload_urls = new Map<string, Promise<string>>();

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
                if (error instanceof ApiError && is_transient_error(error)) {
                    const is_rate_limit = error.http_status === 429;
                    if (is_rate_limit || failures < max_read_flag_retries) {
                        await wait_to_retry(error, failures, signal);
                        if (!is_rate_limit) {
                            failures += 1;
                        }
                        if (!signal.aborted) {
                            continue;
                        }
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

    // Shows a change before the server confirms it, and undoes it if
    // the request fails.
    async function with_echo(
        change: (draft: AppState) => void,
        undo: (draft: AppState) => void,
        request: () => Promise<void>,
    ): Promise<void> {
        update(change);
        try {
            await request();
        } catch (error) {
            if (!signal.aborted) {
                update(undo);
            }
            throw error;
        }
    }

    // As with_echo, for a change that events describe. What the
    // change leaves for the server to tell, such as the messages of a
    // topic no longer muted, is fetched once the server has it too.
    async function echo_events(
        events: ServerEvent[],
        undo_events: ServerEvent[],
        request: () => Promise<void>,
    ): Promise<void> {
        const stale_narrow_keys = new Set<string>();
        const apply =
            (changes: ServerEvent[]) =>
            (draft: AppState): void => {
                for (const key of apply_events(draft, changes).stale_narrow_keys) {
                    stale_narrow_keys.add(key);
                }
            };
        try {
            await with_echo(apply(events), apply(undo_events), request);
        } finally {
            for (const key of stale_narrow_keys) {
                void refresh_narrow_in_background(key);
            }
        }
    }

    // Shows a move of a whole topic before the server's events
    // confirm it, with the views that follow it, and undoes it if the
    // request fails.
    async function echo_topic_move(
        from: TopicPlace,
        to: TopicPlace,
        request: () => Promise<void>,
        on_echo?: () => void,
    ): Promise<void> {
        const move = whole_topic_move(state, from, to);
        if (move === undefined) {
            await request();
            return;
        }
        let undo_move: ((draft: AppState) => void) | undefined;
        // Views that follow the messages read where they were.
        notify_messages_moved([move]);
        await with_echo(
            (draft) => {
                undo_move = echo_move(draft, move);
                on_echo?.();
            },
            (draft) => {
                notify_messages_moved([{...move, from: to, to: from}]);
                undo_move?.(draft);
            },
            request,
        );
    }

    async function echo_message_flag(
        message_ids: number[],
        op: "add" | "remove",
        flag: "starred" | "collapsed" | "hide_link_previews",
    ): Promise<void> {
        const event_for = (event_op: "add" | "remove"): ServerEvent => ({
            id: -1,
            type: "update_message_flags",
            op: event_op,
            flag,
            messages: message_ids,
            all: false,
        });
        await echo_events([event_for(op)], [event_for(op === "add" ? "remove" : "add")], async () =>
            update_message_flags({account, message_ids, op, flag, signal}),
        );
    }

    // The requests for channels' subscribers under way, by channel
    // id, for whoever asks meanwhile to wait for too.
    const subscriber_loads = new Map<number, Promise<void>>();

    async function fetch_channel_subscribers(channel_id: number): Promise<void> {
        update((draft) => {
            draft.channel_subscribers[channel_id] = {status: "loading", subscribed: {}};
        });
        try {
            const user_ids = await get_channel_subscribers(account, channel_id, signal);
            update((draft) => {
                // Gone if a new register replaced the state.
                const subscribers = draft.channel_subscribers[channel_id];
                if (subscribers !== undefined) {
                    set_channel_subscribers(subscribers, user_ids);
                }
            });
        } catch (error) {
            update((draft) => {
                const subscribers = draft.channel_subscribers[channel_id];
                if (subscribers !== undefined) {
                    subscribers.status = "failed";
                }
            });
            throw error;
        }
    }

    async function load_channel_subscribers(channel_id: number): Promise<void> {
        // Callers start this from an effect; the check is not a
        // dependency of theirs.
        const existing = untrack(() => state.channel_subscribers[channel_id]);
        if (existing?.status === "loaded") {
            return;
        }
        // None is of use if a new register replaced the state.
        const loading = existing === undefined ? undefined : subscriber_loads.get(channel_id);
        const load = loading ?? fetch_channel_subscribers(channel_id);
        subscriber_loads.set(channel_id, load);
        try {
            await load;
        } finally {
            if (subscriber_loads.get(channel_id) === load) {
                subscriber_loads.delete(channel_id);
            }
        }
    }

    // The channels whose subscribers are asked for again until they
    // load.
    const subscriber_retries = new Set<number>();

    // As the web app's peer_data.ts, which goes on asking for a
    // channel's subscribers. What shows them tells meanwhile that
    // they failed to load.
    async function retry_channel_subscribers(
        first_error: unknown,
        channel_id: number,
    ): Promise<void> {
        if (subscriber_retries.has(channel_id)) {
            return;
        }
        subscriber_retries.add(channel_id);
        await retry_in_background({
            first_error,
            async request() {
                await load_channel_subscribers(channel_id);
            },
            is_wanted: () => state.channel_subscribers[channel_id]?.status === "failed",
            signal,
        });
        subscriber_retries.delete(channel_id);
    }

    // Settles once the settings changed so far are saved or refused.
    let settings_requests: Promise<unknown> = Promise.resolve();

    // Changes settings of the user. The server takes some as codes.
    // The changes show at once, so the user can change a setting again
    // before it is saved. The requests go out one after another, as the
    // server would otherwise keep whichever it handles last.
    async function echo_settings(
        settings: Partial<UserSettings>,
        params: Parameters<typeof update_settings>[1],
    ): Promise<void> {
        const previous = Object.fromEntries(
            Object.entries(state.user_settings).filter(([name]) => Object.hasOwn(settings, name)),
        );
        await with_echo(
            (draft) => {
                Object.assign(draft.user_settings, settings);
            },
            (draft) => {
                Object.assign(
                    draft.user_settings,
                    // Not what the user has changed again since.
                    Object.fromEntries(
                        Object.entries(previous).filter(
                            ([name]) =>
                                Reflect.get(draft.user_settings, name) ===
                                Reflect.get(settings, name),
                        ),
                    ),
                );
            },
            async () => {
                const request = (async () => {
                    await Promise.allSettled([settings_requests]);
                    signal.throwIfAborted();
                    await update_settings(account, params, signal);
                })();
                settings_requests = request;
                await request;
            },
        );
    }

    async function refresh_narrow_in_background(key: string): Promise<void> {
        try {
            await refresh_narrow(key);
        } catch {
            // The narrow keeps what it has.
        }
    }

    const object_urls: string[] = [];
    signal.addEventListener(
        "abort",
        () => {
            for (const url of object_urls) {
                URL.revokeObjectURL(url);
            }
        },
        {once: true},
    );

    async function fetch_upload_url(path: string): Promise<string> {
        const blob = await get_upload(account, path, signal);
        // A request does not always notice an abort that comes as
        // it finishes.
        signal.throwIfAborted();
        const url = URL.createObjectURL(blob);
        object_urls.push(url);
        return url;
    }

    async function newest_message_id(narrow: Narrow): Promise<number | undefined> {
        const response = await get_messages({
            account,
            narrow: narrow_terms(narrow, state.current_user_id),
            anchor: "newest",
            num_before: 1,
            num_after: 0,
            include_anchor: true,
            signal,
        });
        return response.messages[0]?.id;
    }

    async function find_dm_conversation(key: string): Promise<void> {
        const user_ids = dm_conversation_user_ids(key, state.current_user_id);
        const message_id = await newest_message_id({kind: "dm", user_ids});
        if (message_id !== undefined) {
            update((draft) => {
                note_dm_conversation(draft, user_ids, message_id);
            });
        }
    }

    async function refresh_topics(channel_id: number): Promise<void> {
        const request = (async () => {
            const topics = await get_channel_topics(account, channel_id, signal);
            update((draft) => {
                set_channel_topics(draft, channel_id, topics);
                draft.fetched_topics[channel_id] = true;
            });
        })();
        topic_requests.set(channel_id, request);
        try {
            await request;
        } finally {
            if (topic_requests.get(channel_id) === request) {
                topic_requests.delete(channel_id);
            }
        }
    }

    // The channels whose topics are asked for again until they load.
    const topic_retries = new Set<number>();

    async function refresh_topics_in_background(channel_id: number): Promise<void> {
        try {
            await refresh_topics(channel_id);
        } catch (error) {
            if (topic_retries.has(channel_id)) {
                return;
            }
            topic_retries.add(channel_id);
            await retry_in_background({
                first_error: error,
                async request() {
                    await fetch_channel_topics(channel_id);
                },
                is_wanted: () => state.fetched_topics[channel_id] === undefined,
                signal,
            });
            topic_retries.delete(channel_id);
        }
    }

    function load_channel_topics(channel_id: number): void {
        if (state.fetched_topics[channel_id] === undefined && !topic_requests.has(channel_id)) {
            void refresh_topics_in_background(channel_id);
        }
    }

    async function fetch_channel_topics(channel_id: number): Promise<void> {
        if (state.fetched_topics[channel_id] === undefined) {
            await (topic_requests.get(channel_id) ?? refresh_topics(channel_id));
        }
    }

    function load_topics_once(narrow: Narrow): void {
        const {channel_id} = narrow_place(narrow);
        if (channel_id !== undefined) {
            // The narrow does not wait for its sidebar topics.
            load_channel_topics(channel_id);
        }
    }

    // The events that have come since each fetch in flight started.
    const events_during_fetches = new Set<ServerEvent[]>();

    // Fetches messages for the store, with the events that came
    // meanwhile: the server may have answered before those changes,
    // and they found no message to change.
    async function fetch_messages(
        options: Omit<Parameters<typeof get_messages>[0], "account" | "signal">,
    ): Promise<FetchedMessages> {
        const events: ServerEvent[] = [];
        events_during_fetches.add(events);
        try {
            return {...(await get_messages({account, ...options, signal})), events};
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

    function store_messages(draft: AppState, response: FetchedMessages): number[] {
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

    // Stores messages fetched for a narrow. The events that came
    // meanwhile may have moved some of them out of it, or others,
    // which the client never fetched, into it.
    function store_fetched(
        key: string,
        response: FetchedMessages,
        store: (draft: AppState) => void,
    ): void {
        const edits = response.events.filter((event) => event.type === "update_message");
        const changed_ids: number[] = [];
        for (const event of response.events) {
            switch (event.type) {
                case "reaction":
                    changed_ids.push(event.message_id);
                    break;
                case "update_message":
                    changed_ids.push(event.message_id, ...event.message_ids);
                    break;
                case "update_message_flags":
                    changed_ids.push(...event.messages);
            }
        }
        let misses_messages = false;
        update((draft) => {
            store(draft);
            if (changed_ids.length > 0) {
                refresh_narrows(draft, changed_ids);
            }
            misses_messages = edits.some((event) => {
                const place = move_places(event)?.to;
                return (
                    place !== undefined &&
                    narrows_missing_messages(
                        draft,
                        {type: "stream", ...place},
                        event.message_ids,
                    ).includes(key)
                );
            });
        });
        if (misses_messages) {
            void refresh_narrow_in_background(key);
        }
    }

    // Keeps the server's search highlights of fetched messages.
    function store_search_matches(
        narrow_messages: NarrowMessages,
        response: GetMessagesResponse,
    ): void {
        for (const fetched of response.messages) {
            if (fetched.match_content !== undefined && fetched.match_subject !== undefined) {
                (narrow_messages.search_matches ??= {})[fetched.id] = {
                    match_content: fetched.match_content,
                    match_subject: fetched.match_subject,
                };
            }
        }
    }

    function loading_narrow(): NarrowMessages {
        return {
            message_ids: [],
            found_oldest: false,
            found_newest: false,
            loading: true,
            failed: false,
        };
    }

    // The messages of a narrow that its newest ones, just fetched, lack.
    function messages_after_response(
        draft: AppState,
        narrow: Narrow,
        response: FetchedMessages,
        newest: number,
    ): number[] {
        // Messages that arrived by event while the request was in
        // flight are newer than the response, as are failed sends. A
        // message being sent may already be in the response.
        const in_response = (echo: Message): boolean =>
            response.messages.some(
                (message) => message.sender_id === draft.current_user_id && message.id > echo.id,
            );
        return !response.found_newest
            ? []
            : Object.keys(draft.messages)
                  .map(Number)
                  // Thousands of messages may be loaded, so only those
                  // that may be newer, or are being sent, are read.
                  .filter((id) => id > newest || !Number.isSafeInteger(id))
                  .map((id) => draft.messages[id]!)
                  .filter(
                      (message) =>
                          (message.is_local_echo && message.failed_request !== true
                              ? !in_response(message)
                              : message.id > newest) &&
                          message_matches_narrow(message, narrow, draft),
                  )
                  .map((message) => message.id);
    }

    // Replaces a narrow's ids with the newest ones, of a response.
    function store_newest(draft: AppState, narrow: Narrow, response: FetchedMessages): void {
        const ids = store_messages(draft, response);
        const arrived = messages_after_response(draft, narrow, response, ids.at(-1) ?? 0);
        const narrow_messages = (draft.narrows[narrow_key(narrow)] ??= loading_narrow());
        // Mutate in place, so readers of unchanged ids do not run
        // again.
        narrow_messages.message_ids.splice(
            0,
            narrow_messages.message_ids.length,
            ...[...ids, ...arrived].toSorted((a, b) => a - b),
        );
        narrow_messages.found_oldest = response.found_oldest;
        narrow_messages.history_limited = response.history_limited === true;
        narrow_messages.found_newest = response.found_newest;
        narrow_messages.loading = false;
        narrow_messages.failed = false;
        store_search_matches(narrow_messages, response);
    }

    // Settles once a narrow's first fetch has settled.
    const first_narrow_fetch = Promise.withResolvers<undefined>();

    async function get_newest(narrow: Narrow): Promise<FetchedMessages> {
        try {
            return await fetch_messages({
                narrow: narrow_terms(narrow, state.current_user_id),
                anchor: "newest",
                num_before: fetch_batch_size,
                num_after: 0,
            });
        } finally {
            first_narrow_fetch.resolve(undefined);
        }
    }

    // As the web app, a narrow the server refuses, such as of a user or
    // channel that does not exist, or that this user cannot see, is an
    // empty one, whose view says so.
    function show_invalid_narrow(narrow: Narrow, error: unknown): boolean {
        if (!(error instanceof ApiError) || error.http_status !== 400) {
            return false;
        }
        update((draft) => {
            draft.narrows[narrow_key(narrow)] = {
                ...loading_narrow(),
                found_oldest: true,
                found_newest: true,
                loading: false,
            };
        });
        return true;
    }

    // On failure, the narrow records it, so that every feed of the
    // narrow shows it, not only the one whose call rejects.
    async function fetch_newest(narrow: Narrow): Promise<void> {
        try {
            const response = await get_newest(narrow);
            store_fetched(narrow_key(narrow), response, (draft) => {
                store_newest(draft, narrow, response);
            });
        } catch (error) {
            if (show_invalid_narrow(narrow, error)) {
                return;
            }
            update((draft) => {
                const narrow_messages = draft.narrows[narrow_key(narrow)];
                if (narrow_messages !== undefined) {
                    // Held messages shown while loading may miss
                    // some, so the narrow shows the failure instead.
                    narrow_messages.message_ids.length = 0;
                    narrow_messages.found_newest = false;
                    narrow_messages.loading = false;
                    narrow_messages.failed = true;
                }
            });
            throw error;
        }
    }

    async function refresh_narrow(key: string): Promise<void> {
        const narrow = narrow_from_key(key, state.current_user_id);
        if (narrow === undefined || state.narrows[key] === undefined) {
            return;
        }
        // A narrow opened at an older message, such as by a link,
        // fetches the messages it shows again, not the newest ones.
        const current = state.narrows[key];
        const oldest = current.message_ids[0];
        const keep_place = !current.found_newest && oldest !== undefined;
        const found_oldest = current.found_oldest;
        // On failure, the narrow keeps what it has.
        const response = keep_place
            ? await fetch_messages({
                  narrow: narrow_terms(narrow, state.current_user_id),
                  anchor: oldest,
                  include_anchor: true,
                  num_before: 0,
                  num_after: Math.max(current.message_ids.length, fetch_batch_size),
              })
            : await get_newest(narrow);
        store_fetched(key, response, (draft) => {
            const narrow_messages = draft.narrows[key];
            if (narrow_messages !== undefined) {
                store_newest(draft, narrow, response);
                if (keep_place) {
                    narrow_messages.found_oldest = found_oldest;
                }
            }
        });
    }

    // The newest held messages of a narrow, which it shows while its
    // fetch is in flight, as the web app's maybe_add_local_messages.
    // The store holds every message of the narrow from held_from_id
    // on, unless the narrow's channel is one the user does not
    // receive messages of.
    function held_message_ids(draft: AppState, narrow: Narrow): number[] {
        const from_id = draft.held_from_id;
        const {channel_id} = narrow_place(narrow);
        if (
            from_id === null ||
            (channel_id !== undefined && draft.channels[channel_id] === undefined)
        ) {
            return [];
        }
        return Object.values(draft.messages)
            .filter(
                (message) =>
                    message.id >= from_id &&
                    (!message.is_local_echo || message.failed_request === true) &&
                    message_matches_narrow(message, narrow, draft),
            )
            .map((message) => message.id)
            .toSorted((a, b) => a - b)
            .slice(-fetch_batch_size);
    }

    async function check_narrow_matches(
        key: string,
        message_ids: number[],
    ): Promise<ReadonlySet<number> | undefined> {
        const narrow = narrow_from_key(key, state.current_user_id);
        if (narrow === undefined || state.narrows[key] === undefined) {
            return undefined;
        }
        const matches = await get_messages_matching_narrow({
            account,
            message_ids,
            narrow: narrow_terms(narrow, state.current_user_id),
            signal,
        });
        update((draft) => {
            const narrow_messages = draft.narrows[key];
            if (narrow_messages === undefined) {
                return;
            }
            const leaving = new Set<number>();
            for (const id of message_ids) {
                const match = matches.get(id);
                if (match === undefined) {
                    leaving.add(id);
                } else if (
                    draft.messages[id] !== undefined &&
                    in_loaded_range(narrow_messages, id)
                ) {
                    insert_sorted(narrow_messages.message_ids, id);
                    if (
                        narrow.kind === "filter" &&
                        narrow.terms.some((term) => term.operator === "search")
                    ) {
                        (narrow_messages.search_matches ??= {})[id] = match;
                    }
                }
            }
            const ids = narrow_messages.message_ids;
            for (let index = ids.length - 1; index >= 0; index -= 1) {
                if (leaving.has(ids[index]!)) {
                    ids.splice(index, 1);
                }
            }
            forget_search_matches(narrow_messages, leaving);
        });
        return new Set(matches.keys());
    }

    // The messages around a message, as the web app opens a link to
    // a message, or around a narrow's day.
    async function fetch_around(narrow: Narrow, anchor: number | Date): Promise<void> {
        try {
            const response = await fetch_messages({
                narrow: narrow_terms(narrow, state.current_user_id),
                ...(typeof anchor === "number"
                    ? {anchor}
                    : {anchor: "date", anchor_date: anchor.toISOString()}),
                include_anchor: true,
                num_before: fetch_batch_size / 2,
                num_after: fetch_batch_size / 2,
            });
            store_fetched(narrow_key(narrow), response, (draft) => {
                store_newest(draft, narrow, response);
            });
        } catch (error) {
            if (show_invalid_narrow(narrow, error)) {
                return;
            }
            update((draft) => {
                const narrow_messages = draft.narrows[narrow_key(narrow)];
                if (narrow_messages !== undefined) {
                    narrow_messages.loading = false;
                    narrow_messages.failed = true;
                }
            });
            throw error;
        } finally {
            first_narrow_fetch.resolve(undefined);
        }
    }

    // Loads in flight, by narrow and anchor. The app starts to load
    // the first narrow before it draws the feed, which then waits for
    // that load rather than start another.
    const narrow_loads = new Set<string>();
    // The narrow loaded last, which is the one on screen, if any is,
    // and the number of loads until then.
    let shown:
        | {key: string; narrow: Narrow; anchor_message_id: number | undefined; count: number}
        | undefined;
    // Loaded messages that may have changed since, as their events
    // were lost.
    const stale_message_ids = new Set<number>();

    async function load_narrow(narrow: Narrow, anchor_message_id?: number): Promise<void> {
        const load_key = `${narrow_key(narrow)} ${anchor_message_id ?? ""}`;
        if (narrow_loads.has(load_key)) {
            return;
        }
        const this_load = (shown?.count ?? 0) + 1;
        shown = {key: narrow_key(narrow), narrow, anchor_message_id, count: this_load};
        narrow_loads.add(load_key);
        try {
            await start_narrow_load(narrow, anchor_message_id);
        } catch (error) {
            void retry_narrow_load(
                error,
                narrow,
                anchor_message_id,
                () => this_load === shown?.count,
            );
            throw error;
        } finally {
            narrow_loads.delete(load_key);
        }
    }

    // As the web app's message_fetch.ts, a view that could not load
    // tries again by itself. It shows that it failed meanwhile, with
    // a button to try again now.
    async function retry_narrow_load(
        first_error: unknown,
        narrow: Narrow,
        anchor_message_id: number | undefined,
        is_wanted: () => boolean,
    ): Promise<void> {
        await retry_in_background({
            first_error,
            async request() {
                await start_narrow_load(narrow, anchor_message_id);
            },
            is_wanted: () => is_wanted() && state.narrows[narrow_key(narrow)]?.failed === true,
            signal,
        });
    }

    async function start_narrow_load(narrow: Narrow, anchor_message_id?: number): Promise<void> {
        const key = narrow_key(narrow);
        load_topics_once(narrow);
        const current = state.narrows[key];
        const anchor = anchor_message_id ?? narrow_anchor_date(narrow, state);
        if (anchor !== undefined) {
            // A loaded narrow that has the message, or the place it
            // would be, already shows it.
            if (
                current !== undefined &&
                !current.failed &&
                !current.loading &&
                (typeof anchor === "number"
                    ? current.message_ids.includes(anchor) || in_loaded_range(current, anchor)
                    : loaded_date_anchor_message_id(narrow, anchor, state) !== undefined)
            ) {
                return;
            }
            update((draft) => {
                const narrow_messages = (draft.narrows[key] ??= loading_narrow());
                narrow_messages.message_ids.length = 0;
                narrow_messages.found_oldest = false;
                narrow_messages.found_newest = false;
                narrow_messages.loading = true;
                narrow_messages.failed = false;
            });
            await fetch_around(narrow, anchor);
            return;
        }
        if (current !== undefined && !current.failed) {
            return;
        }
        update((draft) => {
            const narrow_messages = (draft.narrows[key] ??= loading_narrow());
            narrow_messages.loading = true;
            narrow_messages.failed = false;
            const held_ids = held_message_ids(draft, narrow);
            if (held_ids.length > 0) {
                // Events keep the held messages current, so new ones
                // are added after them until the fetch arrives.
                narrow_messages.message_ids.splice(
                    0,
                    narrow_messages.message_ids.length,
                    ...held_ids,
                );
                narrow_messages.found_newest = true;
            }
        });
        await fetch_newest(narrow);
    }

    // Counts preloads, so that a preload replaced by another, after a
    // new register, leaves the state alone.
    let preload_count = 0;

    async function preload_messages(): Promise<void> {
        preload_count += 1;
        const this_preload = preload_count;
        const response = await fetch_messages({
            narrow: [],
            anchor: "newest",
            num_before: preload_batch_size,
            num_after: 0,
        });
        if (this_preload !== preload_count) {
            return;
        }
        update((draft) => {
            const ids = store_messages(draft, response);
            draft.held_from_id = response.found_oldest ? 0 : (ids[0] ?? 0);
        });
    }

    // Marks every loaded message as out of date, for a state that
    // replaces the current one, and keeps the narrow on screen with
    // its messages, so that the user can go on reading while
    // refresh_shown_narrow fetches it again.
    function keep_shown_narrow(new_state: AppState): void {
        stale_message_ids.clear();
        missed_changes_ids.clear();
        topic_requests.clear();
        const key = shown?.key;
        const loaded = key === undefined ? undefined : state.narrows[key];
        if (key === undefined || loaded === undefined) {
            return;
        }
        new_state.narrows[key] = {...loaded, message_ids: [...loaded.message_ids]};
        for (const id of loaded.message_ids) {
            const message = state.messages[id];
            if (message !== undefined) {
                new_state.messages[id] = message;
                if (!message.is_local_echo) {
                    stale_message_ids.add(id);
                }
            }
        }
    }

    // How many messages to fetch on one side of the message being
    // read: as many as were loaded there, within limits.
    function refresh_count(loaded_count: number): number {
        return Math.min(Math.max(loaded_count, fetch_batch_size / 2), max_refresh_count);
    }

    async function refresh_shown_narrow(reading_id: number | undefined): Promise<void> {
        if (shown === undefined) {
            return;
        }
        const {key, narrow, anchor_message_id} = shown;
        load_topics_once(narrow);
        const loaded = state.narrows[key];
        const anchor = reading_id ?? loaded?.message_ids.at(-1);
        if (loaded === undefined) {
            return;
        }
        if (loaded.loading || loaded.failed || anchor === undefined) {
            update((draft) => {
                Reflect.deleteProperty(draft.narrows, key);
            });
            // A load from before may miss messages.
            narrow_loads.clear();
            await load_narrow(narrow, anchor_message_id);
            return;
        }
        const newest_before = loaded.message_ids.at(-1);
        for (let failures = 0; ; failures += 1) {
            const ids = state.narrows[key]?.message_ids ?? [];
            const before = ids.filter((id) => id < anchor).length;
            try {
                const response = await fetch_messages({
                    narrow: narrow_terms(narrow, state.current_user_id),
                    anchor,
                    include_anchor: true,
                    num_before: refresh_count(before),
                    num_after: refresh_count(ids.length - before),
                });
                store_fetched(key, response, (draft) => {
                    store_newest(draft, narrow, response);
                    const narrow_messages = draft.narrows[key]!;
                    if (narrow_messages.message_ids.at(-1) !== newest_before) {
                        narrow_messages.caught_up_from_id = newest_before;
                    }
                    forget_stale_messages(draft);
                });
                return;
            } catch (error) {
                if (!is_transient_error(error)) {
                    update((draft) => {
                        const narrow_messages = draft.narrows[key];
                        if (narrow_messages !== undefined) {
                            narrow_messages.message_ids.length = 0;
                            narrow_messages.found_newest = false;
                            narrow_messages.failed = true;
                        }
                        forget_stale_messages(draft);
                    });
                    throw error;
                }
                await wait_to_retry(error, failures, signal);
                if (signal.aborted) {
                    return;
                }
                if (key !== shown.key) {
                    // The user left the view, which is fetched again
                    // when they come back.
                    update((draft) => {
                        Reflect.deleteProperty(draft.narrows, key);
                        forget_stale_messages(draft);
                    });
                    return;
                }
            }
        }
    }

    // Messages that were not fetched again may have been deleted.
    function forget_stale_messages(draft: AppState): void {
        for (const id of stale_message_ids) {
            Reflect.deleteProperty(draft.messages, id);
        }
        remove_from_narrows(draft, stale_message_ids);
        stale_message_ids.clear();
    }

    async function load_older(narrow: Narrow): Promise<void> {
        const key = narrow_key(narrow);
        const current = state.narrows[key];
        const oldest = current?.message_ids[0];
        if (
            current === undefined ||
            current.loading ||
            current.found_oldest ||
            oldest === undefined
        ) {
            return;
        }
        update((draft) => {
            draft.narrows[key]!.loading = true;
        });
        try {
            const response = await fetch_messages({
                narrow: narrow_terms(narrow, state.current_user_id),
                anchor: oldest,
                num_before: fetch_batch_size,
                num_after: 0,
            });
            store_fetched(key, response, (draft) => {
                const ids = store_messages(draft, response);
                const narrow_messages = draft.narrows[key];
                if (narrow_messages === undefined) {
                    return;
                }
                for (const id of ids) {
                    insert_sorted(narrow_messages.message_ids, id);
                }
                store_search_matches(narrow_messages, response);
                narrow_messages.found_oldest = response.found_oldest;
                narrow_messages.history_limited = response.history_limited === true;
                narrow_messages.loading = false;
            });
        } catch (error) {
            update((draft) => {
                const narrow_messages = draft.narrows[key];
                if (narrow_messages !== undefined) {
                    narrow_messages.loading = false;
                }
            });
            throw error;
        }
    }

    async function load_newer(narrow: Narrow): Promise<void> {
        const key = narrow_key(narrow);
        const current = state.narrows[key];
        const newest = current?.message_ids.at(-1);
        if (
            current === undefined ||
            current.loading ||
            current.found_newest ||
            newest === undefined
        ) {
            return;
        }
        update((draft) => {
            draft.narrows[key]!.loading = true;
        });
        try {
            const response = await fetch_messages({
                narrow: narrow_terms(narrow, state.current_user_id),
                anchor: newest,
                num_before: 0,
                num_after: fetch_batch_size,
            });
            store_fetched(key, response, (draft) => {
                const ids = store_messages(draft, response);
                const narrow_messages = draft.narrows[key];
                if (narrow_messages === undefined) {
                    return;
                }
                const arrived = messages_after_response(
                    draft,
                    narrow,
                    response,
                    ids.at(-1) ?? newest,
                );
                for (const id of [...ids, ...arrived]) {
                    insert_sorted(narrow_messages.message_ids, id);
                }
                store_search_matches(narrow_messages, response);
                narrow_messages.found_newest = response.found_newest;
                narrow_messages.loading = false;
            });
        } catch (error) {
            update((draft) => {
                const narrow_messages = draft.narrows[key];
                if (narrow_messages !== undefined) {
                    narrow_messages.loading = false;
                }
            });
            throw error;
        }
    }

    // Replaces a narrow's messages with its oldest or newest ones, as
    // the web app's fast_track_current_msg_list_to_anchor. On failure,
    // the narrow keeps what it has.
    async function load_narrow_edge(narrow: Narrow, edge: "oldest" | "newest"): Promise<void> {
        const key = narrow_key(narrow);
        const current = state.narrows[key];
        if (
            current === undefined ||
            current.loading ||
            (edge === "oldest" ? current.found_oldest : current.found_newest)
        ) {
            return;
        }
        update((draft) => {
            draft.narrows[key]!.loading = true;
        });
        try {
            const response =
                edge === "newest"
                    ? await get_newest(narrow)
                    : await fetch_messages({
                          narrow: narrow_terms(narrow, state.current_user_id),
                          anchor: 0,
                          num_before: 0,
                          num_after: fetch_batch_size,
                      });
            store_fetched(key, response, (draft) => {
                if (draft.narrows[key] !== undefined) {
                    store_newest(draft, narrow, response);
                }
            });
        } catch (error) {
            update((draft) => {
                const narrow_messages = draft.narrows[key];
                if (narrow_messages !== undefined) {
                    narrow_messages.loading = false;
                }
            });
            throw error;
        }
    }

    // Fetches Recent conversations' history over all conversations, older
    // than what was fetched before, in batches that show as they arrive,
    // until there is enough, by the number of messages and the oldest
    // one. The messages go to the store only, as no feed shows this
    // narrow.
    async function fetch_recent_view_history(
        is_enough: (num_fetched: number, oldest: Pick<Message, "id" | "timestamp">) => boolean,
    ): Promise<void> {
        update((draft) => {
            draft.recent_view_history.status = "loading";
        });
        let oldest_message_id = untrack(() => state.recent_view_history.oldest_message_id);
        let num_fetched = 0;
        try {
            for (;;) {
                if (num_fetched > 0) {
                    await new Promise((resolve) => {
                        setTimeout(resolve, recent_view_batch_delay_ms);
                    });
                }
                const response = await fetch_messages({
                    narrow: [],
                    anchor: oldest_message_id ?? "newest",
                    num_before:
                        oldest_message_id === undefined
                            ? recent_view_initial_batch_size
                            : recent_view_more_batch_size,
                    num_after: 0,
                });
                num_fetched += response.messages.length;
                const oldest = Math.min(
                    response.messages[0]?.id ?? Infinity,
                    oldest_message_id ?? Infinity,
                );
                oldest_message_id = Number.isFinite(oldest) ? oldest : undefined;
                update((draft) => {
                    store_messages(draft, response);
                    if (Number.isFinite(oldest)) {
                        draft.recent_view_history.oldest_message_id = oldest;
                    }
                    draft.recent_view_history.found_oldest = response.found_oldest;
                });
                const oldest_message = response.messages[0];
                if (
                    response.found_oldest ||
                    oldest_message === undefined ||
                    is_enough(num_fetched, oldest_message)
                ) {
                    break;
                }
            }
            update((draft) => {
                draft.recent_view_history.status = "loaded";
            });
        } catch (error) {
            update((draft) => {
                draft.recent_view_history.status = "failed";
            });
            throw error;
        }
    }

    // Sends a local echo's message. As Zulip's echo.ts, a failed send
    // leaves the echo in place, marked failed, to resend or dismiss.
    // As the web app's transmit.send_message: when the server has a
    // sent message but its event does not come, the connection for
    // events has probably died unnoticed.
    const awaiting_events = new Set<number>();
    function expect_event(local_id: number): void {
        awaiting_events.add(local_id);
        setTimeout(() => {
            if (awaiting_events.delete(local_id) && !signal.aborted) {
                context.restart_events();
            }
        }, SENT_EVENT_TIMEOUT_MS);
    }

    async function transmit(local_id: number): Promise<void> {
        const pending = pending_sends.get(local_id);
        if (pending === undefined) {
            return;
        }
        let sent: SentMessage;
        pending.in_flight = true;
        try {
            sent = await pending.transmit();
        } catch (error) {
            if (pending.delivered_id === undefined) {
                update((draft) => {
                    const failed = draft.messages[local_id];
                    if (failed?.is_local_echo === true) {
                        failed.failed_request = true;
                        // A narrow fetched meanwhile leaves out an
                        // echo that the server may have had.
                        add_to_narrows(draft, failed);
                    }
                });
                throw error;
            }
            // Only the server's answer was lost.
            sent = {
                message_id: pending.delivered_id,
                automatic_new_visibility_policy: undefined,
            };
        } finally {
            pending.in_flight = false;
        }

        // Unless the message event came first, show the echo under
        // its server id until the event brings the rendered message.
        update((draft) => {
            const local_echo = draft.messages[local_id];
            if (local_echo?.is_local_echo !== true) {
                return;
            }
            remove_local_echo(draft, local_id);
            if (draft.messages[sent.message_id] === undefined) {
                const confirmed = pending.make_echo(sent.message_id, false);
                draft.messages[sent.message_id] = confirmed;
                add_to_narrows(draft, confirmed);
            }
        });
        if (pending.delivered_id === undefined) {
            expect_event(local_id);
        }
        // on_sent looks the message up, and a store shows what was
        // written to it only once flushed.
        flush();
        pending.on_sent?.(sent);
    }

    // As the web app's echo.reify_message_id: the event of a sent
    // message shows that the server has it, even where the request
    // failed because its answer was lost.
    function note_delivered(local_id: number, message_id: number): void {
        awaiting_events.delete(local_id);
        const pending = pending_sends.get(local_id);
        if (pending === undefined) {
            return;
        }
        pending.delivered_id = message_id;
        if (!pending.in_flight) {
            pending_sends.delete(local_id);
            pending.on_delivered_late?.();
        }
    }

    // A local id just above every known message id, as in the web
    // app's local_message.ts.
    function next_local_id(): number {
        const known_ids = Object.keys(state.messages).map(Number);
        const latest = Math.max(context.max_message_id(), ...known_ids);
        return Number.parseFloat((latest + 0.01).toFixed(3));
    }

    const actions: DataActions = {
        ...create_people_actions(context),
        load_narrow,
        load_older,
        async load_recent_view_history() {
            // Untracked: the view asks for this from an effect that
            // follows only the status it needs.
            const {status, oldest_message_id} = untrack(() => ({...state.recent_view_history}));
            if (status === "loading" || oldest_message_id !== undefined || status === "loaded") {
                return;
            }
            // As in the web app, a visitor who is not logged in gets only
            // the first messages.
            const is_spectator = untrack(() => state.is_spectator);
            const history_start = Date.now() / 1000 - recent_view_initial_history_seconds;
            await fetch_recent_view_history(
                (num_fetched, oldest) =>
                    is_spectator ||
                    num_fetched >= recent_view_max_initial_history_size ||
                    (num_fetched >= recent_view_min_initial_history_size &&
                        oldest.timestamp < history_start),
            );
        },
        async load_more_recent_view_history() {
            const {status, found_oldest} = state.recent_view_history;
            if (status === "loading" || found_oldest) {
                return;
            }
            // As in the web app, it also goes on until the oldest unread
            // message.
            const oldest_unread_id = Math.min(...Object.keys(state.unread_message_ids).map(Number));
            await fetch_recent_view_history(
                (num_fetched, oldest) =>
                    num_fetched >= recent_view_load_more_size && oldest.id <= oldest_unread_id,
            );
        },
        load_newer,
        load_narrow_edge,
        async find_message_id(narrow, place) {
            const response = await get_messages({
                account,
                narrow: narrow_terms(narrow, state.current_user_id),
                anchor: place.anchor,
                anchor_date: place.anchor === "date" ? place.date : undefined,
                include_anchor: true,
                num_before: 0,
                // The server takes "oldest" as message id 0, which is
                // no message, so the oldest is the one after it.
                num_after: 1,
                signal,
            });
            return response.messages[0]?.id;
        },
        async load_narrow_updates(narrow) {
            await refresh_narrow(narrow_key(narrow));
        },
        find_dm_conversation,
        load_channel_topics,
        fetch_channel_topics,
        refresh_topics,
        refresh_shown_narrow,
        refresh_narrow,
        preload_messages,

        async wait_for_first_narrow() {
            await Promise.race([
                first_narrow_fetch.promise,
                new Promise((resolve) => {
                    setTimeout(resolve, first_narrow_wait_ms);
                }),
            ]);
        },
        check_narrow_matches,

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

        note_events(events) {
            note_new_subscriptions(events);
            for (const during_fetch of events_during_fetches) {
                during_fetch.push(...events);
            }
        },

        note_delivered,

        carry_over(new_state) {
            keep_shown_narrow(new_state);
            for (const message of Object.values(state.messages)) {
                if (message.is_local_echo) {
                    new_state.messages[message.id] = message;
                    new_state.local_echo_ids.push(message.id);
                }
            }
            for (const id of read_queue.keys()) {
                remove_unread(new_state, id);
            }
            for (const id of unread_queue) {
                const {place, is_mentioned} = unread_entry(state, id);
                add_unread(new_state, id, place);
                set_unread_mention(new_state, id, is_mentioned);
            }
        },

        async send_message(to, content, options) {
            const local_id = next_local_id();
            const sender = state.users[state.current_user_id];
            // As the web app, render the Markdown when the client can
            // match the server. Where only the server can, the web
            // app shows no echo, but this client keeps a failed send
            // in the feed to retry, so it shows the plain text.
            const local_echo =
                render_local_echo(
                    content,
                    state,
                    get_loaded_server_emoji_data(state.realm.server_emoji_data_url),
                ) ?? plain_text_local_echo(content);
            // A fresh message each call, so the store never shares one
            // object, or its reactions, between two ids.
            const make_echo = (id: number, is_local_echo: boolean): Message => {
                const base = {
                    id,
                    sender_id: state.current_user_id,
                    sender_full_name: sender?.full_name ?? "",
                    sender_email: sender?.email ?? "",
                    avatar_url: sender?.avatar_url ?? null,
                    timestamp: Math.floor(Date.now() / 1000),
                    ...local_echo,
                    reactions: [],
                    submessages: [],
                    is_read: true,
                    is_starred: false,
                    hide_link_previews: false,
                    // Our own message, which never notifies.
                    is_mentioned_directly: false,
                    has_alert_word: false,
                    is_collapsed: false,
                    is_local_echo,
                    last_edit_timestamp: undefined,
                    last_moved_timestamp: undefined,
                    is_historical:
                        to.kind === "channel" && state.channels[to.channel_id] === undefined,
                };
                return to.kind === "channel"
                    ? {
                          ...base,
                          type: "stream",
                          stream_id: to.channel_id,
                          topic: to.topic,
                          topic_links: get_topic_links(to.topic, state.realm_linkifiers),
                      }
                    : {
                          ...base,
                          type: "private",
                          recipient_ids: [
                              ...new Set([...to.user_ids, state.current_user_id]),
                          ].toSorted((a, b) => a - b),
                      };
            };
            const echo = make_echo(local_id, true);
            update((draft) => {
                add_local_echo(draft, echo);
            });
            pending_sends.set(local_id, {
                async transmit() {
                    const response = await send_message({
                        account,
                        to:
                            to.kind === "channel"
                                ? {type: "stream", stream_id: to.channel_id, topic: to.topic}
                                : {type: "private", user_ids: to.user_ids},
                        content,
                        echo: {queue_id: context.queue_id(), local_id: String(local_id)},
                        signal,
                    });
                    return {
                        message_id: response.id,
                        automatic_new_visibility_policy:
                            response.automatic_new_visibility_policy === undefined
                                ? undefined
                                : convert_visibility_policy(
                                      response.automatic_new_visibility_policy,
                                  ),
                    };
                },
                make_echo,
                in_flight: false,
                delivered_id: undefined,
                on_delivered_late: options?.on_delivered_late,
                on_sent: options?.on_sent,
            });
            await transmit(local_id);
            pending_sends.delete(local_id);
        },

        async schedule_message(to, content, scheduled_delivery_timestamp) {
            return create_scheduled_message(
                account,
                {to: scheduled_message_to(to), content, scheduled_delivery_timestamp},
                signal,
            );
        },

        async delete_scheduled_message(id) {
            await delete_scheduled_message(account, id, signal);
        },

        async create_reminder(message_id, scheduled_delivery_timestamp, note) {
            return create_reminder(
                account,
                {message_id, scheduled_delivery_timestamp, note},
                signal,
            );
        },

        async delete_reminder(id) {
            await delete_reminder(account, id, signal);
        },

        async resend_message(message_id) {
            const pending = pending_sends.get(message_id);
            // The store shows that a resend started only after a
            // flush, so a double click gets here twice.
            if (
                state.messages[message_id]?.failed_request !== true ||
                pending === undefined ||
                pending.in_flight
            ) {
                return;
            }
            update((draft) => {
                const failed = draft.messages[message_id];
                if (failed !== undefined) {
                    failed.failed_request = false;
                }
            });
            await transmit(message_id);
            pending_sends.delete(message_id);
            pending.on_delivered_late?.();
        },

        dismiss_failed_message(message_id) {
            if (state.messages[message_id]?.failed_request !== true) {
                return;
            }
            pending_sends.delete(message_id);
            update((draft) => {
                remove_local_echo(draft, message_id);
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
                            await wait_to_retry(error, failures, signal, read_flag_changes);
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

        async set_topic_visibility_policy(channel_id, topic, policy) {
            const event_for = (visibility_policy: number): ServerEvent => ({
                id: -1,
                type: "user_topic",
                stream_id: channel_id,
                topic_name: topic,
                last_updated: Math.floor(Date.now() / 1000),
                visibility_policy,
            });
            const visibility_policy = visibility_policy_number(policy);
            const previous = visibility_policy_number(
                get_visibility_policy(state, channel_id, topic),
            );
            await echo_events([event_for(visibility_policy)], [event_for(previous)], async () =>
                update_user_topic({
                    account,
                    stream_id: channel_id,
                    topic,
                    visibility_policy,
                    signal,
                }),
            );
        },

        async set_subscription_property(channel_id, change) {
            const event_for = (value: unknown): ServerEvent => ({
                id: -1,
                type: "subscription",
                op: "update",
                stream_id: channel_id,
                property: change.property,
                value,
            });
            const previous = state.channels[channel_id]?.[change.property];
            await echo_events([event_for(change.value)], [event_for(previous)], async () =>
                update_subscription_property(account, channel_id, change, signal),
            );
        },

        async set_user_muted(user_id, muted) {
            const apply =
                (is_muted: boolean) =>
                (draft: AppState): void => {
                    if (is_muted) {
                        draft.muted_user_ids[user_id] = true;
                    } else {
                        Reflect.deleteProperty(draft.muted_user_ids, user_id);
                    }
                };
            const was_muted = state.muted_user_ids[user_id] === true;
            await with_echo(apply(muted), apply(was_muted), async () =>
                update_muted_user(account, user_id, muted, signal),
            );
        },

        async create_saved_snippet(snippet) {
            await saved_snippets_api.create_saved_snippet(account, snippet, signal);
        },

        async edit_saved_snippet(saved_snippet_id, snippet) {
            await saved_snippets_api.edit_saved_snippet(account, saved_snippet_id, snippet, signal);
        },

        async delete_saved_snippet(saved_snippet_id) {
            await saved_snippets_api.delete_saved_snippet(account, saved_snippet_id, signal);
        },

        // A built-in view without a configuration is pinned, so
        // pinning one removes its configuration, and unpinning one
        // adds it.
        async set_navigation_view_pinned(fragment, is_pinned) {
            const view = state.navigation_views[fragment];
            if (view === undefined) {
                await navigation_views_api.add_navigation_view(
                    account,
                    {fragment, is_pinned},
                    signal,
                );
            } else if (is_pinned && (view.name ?? undefined) === undefined) {
                await navigation_views_api.remove_navigation_view(account, fragment, signal);
            } else {
                await navigation_views_api.update_navigation_view(
                    account,
                    fragment,
                    {is_pinned},
                    signal,
                );
            }
        },

        async load_channel_subscribers(channel_id) {
            try {
                await load_channel_subscribers(channel_id);
            } catch (error) {
                void retry_channel_subscribers(error, channel_id);
                throw error;
            }
        },

        // As the web app's stream_settings_components.ts, by the
        // channel's name, which the API takes.
        async subscribe_to_channel(channel_id) {
            const channel =
                state.unsubscribed_channels[channel_id] ?? state.archived_channels[channel_id];
            if (channel !== undefined && !is_subscribed_channel(channel)) {
                await subscribe_to_channel(account, channel.name, signal);
            }
        },

        async subscribe_users_to_channel(channel_id, user_ids) {
            const channel = get_channel_info(state, channel_id);
            if (channel !== undefined) {
                await subscribe_to_channel(account, channel.name, signal, user_ids);
            }
        },

        async unsubscribe_from_channel(channel_id) {
            const channel = state.channels[channel_id] ?? state.archived_channels[channel_id];
            if (channel !== undefined && is_subscribed_channel(channel)) {
                await unsubscribe_from_channel(account, channel.name, signal);
            }
        },

        async create_channel(channel) {
            await create_channel(account, channel, signal);
        },

        async create_user_group(group) {
            await create_user_group(account, group, signal);
        },

        async update_user_group(group_id, change) {
            await update_user_group(account, group_id, change, signal);
        },

        async update_user_group_membership(group_id, kind, change) {
            await update_user_group_membership(account, group_id, kind, change, signal);
        },

        async deactivate_user_group(group_id) {
            await deactivate_user_group(account, group_id, signal);
        },

        async send_invites(invitation) {
            await send_invites(account, invitation, signal);
        },

        async create_invite_link(invitation) {
            return await create_invite_link(account, invitation, signal);
        },

        async toggle_reaction(message_id, reaction) {
            const message = state.messages[message_id];
            const request_id = [message_id, reaction.reaction_type, reaction.emoji_code].join(",");
            if (
                message === undefined ||
                message.is_local_echo ||
                pending_reactions.has(request_id)
            ) {
                return;
            }
            const user_id = state.current_user_id;
            const has_reacted = message.reactions.some(
                (existing) => existing.user_id === user_id && same_reaction(existing, reaction),
            );
            const op = has_reacted ? "remove" : "add";
            const apply = (event_op: "add" | "remove"): void => {
                update((draft) => {
                    apply_events(draft, [
                        {id: -1, type: "reaction", op: event_op, message_id, user_id, ...reaction},
                    ]);
                });
            };
            pending_reactions.add(request_id);
            apply(op);
            try {
                await send_reaction_request(async () => {
                    await update_reaction({account, op, message_id, ...reaction, signal});
                }, signal);
            } catch (error) {
                // The server already had what the user wanted, or
                // the client stopped, which leaves nothing to undo.
                const already_done =
                    signal.aborted ||
                    (error instanceof ApiError &&
                        ["REACTION_ALREADY_EXISTS", "REACTION_DOES_NOT_EXIST"].includes(
                            error.code,
                        ));
                if (!already_done) {
                    apply(op === "add" ? "remove" : "add");
                    throw error;
                }
            } finally {
                pending_reactions.delete(request_id);
            }
        },

        // As Zulip's starred_messages_ui, the star changes before the
        // server's event confirms it. A failed request puts it back.
        async toggle_starred(message_id) {
            const message = state.messages[message_id];
            if (message === undefined || message.is_local_echo) {
                return;
            }
            const starring = echo_message_flag(
                [message_id],
                message.is_starred ? "remove" : "add",
                "starred",
            );
            // As the web app, starring a message is reading it, so
            // that every starred message is read.
            void actions.mark_as_read([message_id]);
            await starring;
        },

        // As the web app's toggle_hide_link_previews, the previews
        // change before the server's event confirms it. A failed
        // request puts them back.
        async toggle_hide_link_previews(message_id) {
            const message = state.messages[message_id];
            if (message === undefined || message.is_local_echo) {
                return;
            }
            await echo_message_flag(
                [message_id],
                message.hide_link_previews ? "remove" : "add",
                "hide_link_previews",
            );
        },

        // As Zulip's condense.collapse and uncollapse, the message
        // changes before the server's event confirms it. A failed
        // request puts it back.
        async set_collapsed(message_id, collapsed) {
            const message = state.messages[message_id];
            if (
                message === undefined ||
                message.is_local_echo ||
                message.is_collapsed === collapsed
            ) {
                return;
            }
            await echo_message_flag([message_id], collapsed ? "add" : "remove", "collapsed");
        },

        async get_raw_content(message_id) {
            return get_raw_message_content(account, message_id, signal);
        },

        async get_message_location(message_id) {
            return get_message_location(account, message_id, signal);
        },

        async get_raw_contents(message_ids) {
            // The endpoint for one message also sends those from before
            // the user joined its channel.
            const [first_id, ...others] = message_ids;
            if (first_id !== undefined && others.length === 0) {
                return new Map([
                    [first_id, await get_raw_message_content(account, first_id, signal)],
                ]);
            }
            const channel_ids = new Set(
                message_ids.map((message_id) => {
                    const message = state.messages[message_id];
                    return message?.type === "stream" ? message.stream_id : undefined;
                }),
            );
            const [channel_id] = channel_ids;
            return get_raw_message_contents({
                account,
                message_ids,
                narrow:
                    channel_ids.size === 1 && channel_id !== undefined
                        ? [{operator: "channel", operand: channel_id}]
                        : [],
                signal,
            });
        },

        async get_read_receipts(message_id) {
            return get_read_receipts(account, message_id, signal);
        },

        async edit_message(message_id, content, options) {
            // As the web app's save_message_row_edit, show the edit
            // at once where the client renders it as the server would.
            const echo = render_local_echo(
                content,
                state,
                get_loaded_server_emoji_data(state.realm.server_emoji_data_url),
            );
            if (echo !== undefined) {
                update((draft) => {
                    echo_edit(draft, message_id, echo);
                });
                options?.on_echo?.();
            }
            let detached_uploads: DetachedUpload[];
            try {
                const prev_content = options?.prev_content;
                detached_uploads = await update_message({
                    account,
                    message_id,
                    content,
                    prev_content_sha256:
                        prev_content === undefined ? undefined : await sha256_hash(prev_content),
                    signal,
                });
            } catch (error) {
                update((draft) => {
                    end_pending_edit(draft, message_id, {restore: true});
                });
                throw error;
            }
            update((draft) => {
                end_pending_edit(draft, message_id, {restore: false});
            });
            return detached_uploads;
        },

        async move_messages(message_id, move, options = {}) {
            const message = state.messages[message_id];
            const moves_channel =
                move.stream_id !== undefined &&
                message?.type === "stream" &&
                move.stream_id !== message.stream_id;
            const request = async (): Promise<void> => {
                await update_message({
                    account,
                    message_id,
                    topic: move.topic,
                    // The server takes a channel only when it changes.
                    stream_id: moves_channel ? move.stream_id : undefined,
                    propagate_mode: move.propagate_mode,
                    send_notification_to_old_thread: move.send_notification_to_old_thread,
                    send_notification_to_new_thread: move.send_notification_to_new_thread,
                    signal,
                });
            };
            // Where the messages may be too old to move, the server
            // may offer to move only some.
            if (
                options.on_echo !== undefined &&
                message?.type === "stream" &&
                !moves_channel &&
                move.propagate_mode === "change_all" &&
                can_rename_topics_of_any_age(state)
            ) {
                const {stream_id, topic} = message;
                await echo_topic_move(
                    {stream_id, topic},
                    {stream_id, topic: move.topic},
                    request,
                    options.on_echo,
                );
                return;
            }
            await request();
        },

        async get_message_history(message_id) {
            return get_message_history({
                account,
                message_id,
                allow_empty_topic_name: state.realm.zulip_feature_level >= 334,
                signal,
            });
        },

        async delete_message(message_id) {
            let echo: DeleteEcho | undefined;
            await with_echo(
                (draft) => {
                    echo = echo_delete(draft, message_id);
                },
                (draft) => {
                    echo?.undo(draft);
                },
                async () => delete_message(account, message_id, signal),
            );
            if (echo?.emptied_dm_conversation !== undefined) {
                try {
                    await find_dm_conversation(echo.emptied_dm_conversation);
                } catch {
                    // The message is deleted, which is what counts.
                }
            }
        },

        async get_topic_message_id(channel_id, topic) {
            return newest_message_id({kind: "topic", channel_id, topic});
        },

        async get_topic_placement(channel_id, topic, message_id) {
            const response = await get_messages({
                account,
                narrow: narrow_terms({kind: "topic", channel_id, topic}, state.current_user_id),
                anchor: message_id,
                num_before: 1,
                num_after: 1,
                signal,
            });
            return {
                is_oldest: response.messages.every((message) => message.id >= message_id),
                is_newest: response.messages.every((message) => message.id <= message_id),
            };
        },

        async fetch_channel_topic_names(channel_id) {
            const topics = await get_channel_topics(account, channel_id, signal);
            return topics.map((topic) => topic.name);
        },

        // As the web app's post_onboarding_step_as_read. If this
        // fails, the notice shows again after a reload.
        async mark_one_time_notice_as_read(name, reminder_delay_seconds) {
            update((draft) => {
                Reflect.deleteProperty(draft.one_time_notices, name);
            });
            await mark_onboarding_step_as_read({
                account,
                onboarding_step: name,
                reminder_delay_seconds,
                signal,
            });
        },

        // As the web app's message_edit.toggle_resolve_topic: the
        // notice goes to the topic under its new name only.
        async toggle_topic_resolved(message_id, topic) {
            const new_topic = toggled_resolved_name(topic);
            const request = async (): Promise<void> => {
                await update_message({
                    account,
                    message_id,
                    topic: new_topic,
                    propagate_mode: "change_all",
                    send_notification_to_old_thread: false,
                    send_notification_to_new_thread: true,
                    signal,
                });
            };
            const message = state.messages[message_id];
            if (message?.type !== "stream") {
                await request();
                return;
            }
            const {stream_id} = message;
            await echo_topic_move({stream_id, topic}, {stream_id, topic: new_topic}, request);
        },

        async delete_topic(channel_id, topic) {
            for (let attempt = 1; ; attempt += 1) {
                const response = await delete_topic(account, channel_id, topic, signal);
                if (response.complete || attempt >= delete_topic_max_attempts) {
                    return;
                }
            }
        },

        // As the web app's message_flags.unstar_all_messages_in_topic,
        // which leaves any starred messages past the newest 1000 for
        // another try rather than add an endpoint for this.
        async unstar_all_messages_in_topic(channel_id, topic) {
            const response = await get_messages({
                account,
                narrow: [
                    ...narrow_terms({kind: "topic", channel_id, topic}, state.current_user_id),
                    {operator: "is", operand: "starred"},
                ],
                anchor: "newest",
                num_before: 1000,
                num_after: 0,
                signal,
            });
            const message_ids = response.messages.map((message) => message.id);
            if (message_ids.length === 0) {
                return;
            }
            await update_message_flags({
                account,
                message_ids,
                op: "remove",
                flag: "starred",
                signal,
            });
        },

        // As Zulip's do_mark_unread_by_narrow: the server marks the
        // narrow's messages from the anchor on, in batches, and its
        // update_message_flags events show them as unread. Where the
        // client has all of them and they are few, or while offline,
        // it marks those it has itself, at once.
        async mark_as_unread_from(narrow, message_id) {
            const loaded = state.narrows[narrow_key(narrow)];
            const loaded_ids = (loaded?.message_ids ?? []).filter(
                (id) =>
                    id >= message_id &&
                    state.unread_message_ids[id] === undefined &&
                    state.messages[id]?.is_local_echo === false,
            );
            if (
                !navigator.onLine ||
                (loaded?.found_newest === true && loaded_ids.length < max_unread_by_ids)
            ) {
                await mark_messages_as_unread(loaded_ids);
                return;
            }
            await update_read_flag_for_narrow(
                narrow_terms(narrow, state.current_user_id),
                "remove",
                {from_id: message_id},
            );
        },

        async render_message(content, {channel_id, populate_url_embed_data = false} = {}) {
            const language =
                channel_id === undefined
                    ? undefined
                    : get_channel_info(state, channel_id)?.default_code_block_language;
            return render_message(
                account,
                content,
                {
                    ...(populate_url_embed_data &&
                        state.realm.zulip_feature_level >= 513 && {populate_url_embed_data}),
                    // The server falls back to the organization's
                    // default.
                    ...(language !== undefined &&
                        language !== "" && {default_code_block_language: language}),
                },
                signal,
            );
        },

        async upload_file(file, options) {
            // Either signal stops the upload.
            const upload_signal =
                options.signal === undefined ? signal : AbortSignal.any([signal, options.signal]);
            return upload_file({
                account,
                file,
                signal: upload_signal,
                ...(options.on_progress !== undefined && {on_progress: options.on_progress}),
            });
        },

        set_typing_status(to, op) {
            void (async () => {
                try {
                    await set_typing_status(account, to, op, signal);
                } catch {
                    // As in Zulip, a lost notification is not worth
                    // an error.
                }
            })();
        },

        set_message_edit_typing_status(message_id, op) {
            void (async () => {
                try {
                    await set_message_edit_typing_status(
                        account,
                        {message_id, op, feature_level: state.realm.zulip_feature_level},
                        signal,
                    );
                } catch {
                    // As above.
                }
            })();
        },

        // As Zulip's compose_send_menu_popover, the setting changes
        // before the server's user_settings event confirms it. A
        // failed request puts it back.
        async set_enter_sends(enter_sends) {
            await echo_settings({enter_sends}, {enter_sends});
        },

        // As Zulip's personal menu turns invisible mode on and off.
        // Like enter_sends, the setting changes at once.
        async set_presence_enabled(presence_enabled) {
            await echo_settings({presence_enabled}, {presence_enabled});
        },

        // As Zulip's buddy list menu. Like enter_sends, the setting
        // changes at once.
        async set_user_list_style(user_list_style) {
            await echo_settings(
                {user_list_style},
                {
                    user_list_style: user_list_style_codes[user_list_style],
                },
            );
        },

        // As the web app's left sidebar menus. Like enter_sends, the
        // settings change at once.
        async update_view_settings(settings) {
            const {
                web_home_view,
                web_stream_unreads_count_display_policy,
                web_channel_default_view,
                ...others
            } = settings;
            await echo_settings(settings, {
                ...others,
                ...(web_stream_unreads_count_display_policy !== undefined && {
                    web_stream_unreads_count_display_policy:
                        stream_unreads_count_display_policy_code(
                            web_stream_unreads_count_display_policy,
                        ),
                }),
                ...(web_channel_default_view !== undefined && {
                    web_channel_default_view: channel_default_view_code(web_channel_default_view),
                }),
                ...(web_home_view !== undefined && {
                    web_home_view: web_home_view_code(
                        web_home_view,
                        state.realm.zulip_feature_level,
                    ),
                }),
            });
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

        // As the web app's message_flags.unstar_all_messages, but at
        // once, as toggle_starred.
        async unstar_all_messages() {
            const message_ids = Object.keys(state.starred_message_ids).map(Number);
            if (message_ids.length > 0) {
                await echo_message_flag(message_ids, "remove", "starred");
            }
        },

        async update_user_status(status) {
            await update_status(account, status, signal);
        },

        async send_submessage(message_id, content) {
            await send_submessage({account, message_id, content, signal});
        },

        async get_topic_summary(channel_id, topic) {
            const terms = narrow_terms({kind: "topic", channel_id, topic}, state.current_user_id);
            return get_messages_summary(account, terms, signal);
        },

        async has_thumbnail(path_id) {
            return get_thumbnail_status(account, path_id, signal);
        },

        async get_upload_url(path) {
            const upload_path = `/user_uploads/${path.replace(/^\/?(user_uploads\/)?/, "")}`;
            let url = upload_urls.get(upload_path);
            if (url === undefined) {
                url = fetch_upload_url(upload_path);
                upload_urls.set(upload_path, url);
            }
            try {
                return await url;
            } catch (error) {
                // The next call tries again.
                if (upload_urls.get(upload_path) === url) {
                    upload_urls.delete(upload_path);
                }
                throw error;
            }
        },

        log_out() {
            context.on_log_out();
        },
        set_spectator_setting(name, value) {
            save_spectator_setting(name, value);
            update((draft) => {
                apply_spectator_setting(draft, name, value);
            });
        },
        log_in() {
            context.on_log_in();
        },
    };
    return actions;
}
