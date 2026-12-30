// Loads the messages of narrows, as the web app's message_fetch.ts
// (Apache-2.0).

import {untrack} from "solid-js";

import {ApiError} from "../api/client.ts";
import type {GetMessagesResponse} from "../api/messages.ts";
import {get_messages, get_messages_matching_narrow} from "../api/messages.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {user_ids_string_to_ids_array} from "../people.ts";
import {sorted_ids} from "../util.ts";

import type {ActionContext, DataActions} from "./action_types.ts";
import {loaded_date_anchor_message_id, narrow_anchor_date} from "./date_anchor.ts";
import {note_dm_conversation} from "./dm_conversations.ts";
import {move_places} from "./message_changes.ts";
import type {FetchedMessages, MessageStore} from "./message_store.ts";
import {
    forget_search_matches,
    in_loaded_range,
    insert_sorted,
    narrows_missing_messages,
    refresh_narrows,
} from "./messages.ts";
import {message_matches_narrow, narrow_from_key, narrow_terms} from "./narrow_filter.ts";
import {narrow_key} from "./narrow_key.ts";
import {is_transient_error, retry_in_background, wait_to_retry} from "./retry.ts";
import type {TopicFetch} from "./topic_fetch.ts";
import type {AppActions, AppState, Message, NarrowMessages} from "./types.ts";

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

export type MessageFetch = Pick<
    AppActions,
    | "load_narrow"
    | "load_older"
    | "load_newer"
    | "load_narrow_edge"
    | "find_message_id"
    | "load_messages"
    | "load_narrow_updates"
    | "find_dm_conversation"
    | "check_narrow_matches"
    | "get_topic_message_id"
    | "get_topic_placement"
> &
    Pick<
        DataActions,
        "refresh_shown_narrow" | "refresh_narrow" | "preload_messages" | "wait_for_first_narrow"
    > & {
        // As refresh_narrow. A failure leaves the narrow as it is.
        refresh_narrow_in_background: (key: string) => Promise<void>;
        // Keeps the narrow on screen in a state that is about to replace
        // the current one.
        keep_shown_narrow: (new_state: AppState) => void;
    };

export function create_message_fetch(
    context: ActionContext,
    topics: TopicFetch,
    message_store: MessageStore,
): MessageFetch {
    const {account, state, update, signal} = context;
    const {fetch_messages, fetch_messages_by_id, store_messages, forget_stale_messages} =
        message_store;

    async function refresh_narrow_in_background(key: string): Promise<void> {
        try {
            await refresh_narrow(key);
        } catch {
            // The narrow keeps what it has.
        }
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
        const user_ids = user_ids_string_to_ids_array(key);
        const message_id = await newest_message_id({kind: "dm", user_ids});
        if (message_id !== undefined) {
            update((draft) => {
                note_dm_conversation(draft, user_ids, message_id);
            });
        }
    }

    function load_topics_once(narrow: Narrow): void {
        const {channel_id} = narrow_place(narrow);
        if (channel_id !== undefined) {
            // The narrow does not wait for its sidebar topics.
            topics.load_channel_topics(channel_id);
        }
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

    // Messages that failed to send stay where they are, also among newer
    // messages that came since.
    function add_failed_messages(
        draft: AppState,
        narrow: Narrow,
        narrow_messages: NarrowMessages,
    ): void {
        for (const id of draft.local_echo_ids) {
            const message = draft.messages[id];
            if (
                message?.failed_request === true &&
                !narrow_messages.message_ids.includes(id) &&
                in_loaded_range(narrow_messages, id) &&
                message_matches_narrow(message, narrow, draft)
            ) {
                insert_sorted(narrow_messages.message_ids, id);
            }
        }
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
            ...sorted_ids([...ids, ...arrived]),
        );
        narrow_messages.found_oldest = response.found_oldest;
        narrow_messages.history_limited = response.history_limited === true;
        narrow_messages.found_newest = response.found_newest;
        narrow_messages.loading = false;
        narrow_messages.failed = false;
        add_failed_messages(draft, narrow, narrow_messages);
        store_search_matches(narrow_messages, response);
    }

    // Settles once a narrow's first fetch has settled.
    const first_narrow_fetch = Promise.withResolvers<undefined>();

    async function get_newest(narrow: Narrow): Promise<FetchedMessages> {
        return fetch_messages({
            narrow: narrow_terms(narrow, state.current_user_id),
            anchor: "newest",
            num_before: fetch_batch_size,
            num_after: 0,
        });
    }

    async function get_around(narrow: Narrow, anchor: number | Date): Promise<FetchedMessages> {
        return fetch_messages({
            narrow: narrow_terms(narrow, state.current_user_id),
            ...(typeof anchor === "number"
                ? {anchor}
                : {anchor: "date", anchor_date: anchor.toISOString()}),
            include_anchor: true,
            num_before: fetch_batch_size / 2,
            num_after: fetch_batch_size / 2,
        });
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

    // The first messages of a narrow: the newest ones, or, as the web
    // app opens a link to a message, those around a message or around
    // the narrow's day. On failure, the narrow records it, so that
    // every feed of the narrow shows it, not only the one whose call
    // rejects.
    async function fetch_first_messages(narrow: Narrow, anchor?: number | Date): Promise<void> {
        try {
            const response = await (anchor === undefined
                ? get_newest(narrow)
                : get_around(narrow, anchor));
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
        } finally {
            first_narrow_fetch.resolve(undefined);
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
                    // Older ones may have come, such as by a move. They
                    // load as the user scrolls up.
                    narrow_messages.found_oldest = false;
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

    // Loads in flight, by narrow and anchor. The app starts to load
    // the first narrow before it draws the feed, which then waits for
    // that load rather than start another.
    const narrow_loads = new Set<string>();
    // The narrow loaded last, which is the one on screen, if any is,
    // and the number of loads until then.
    let shown:
        | {key: string; narrow: Narrow; anchor_message_id: number | undefined; count: number}
        | undefined;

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
        } else if (
            current !== undefined &&
            !current.failed &&
            // All of its loaded messages may be gone, such as by a move.
            (current.loading ||
                current.message_ids.length > 0 ||
                (current.found_oldest && current.found_newest))
        ) {
            return;
        }
        const held_ids = held_message_ids(state, narrow);
        // As the web app, a narrow opens at a held message at once. The
        // newest messages, fetched then, have it too.
        if (anchor !== undefined && (anchor instanceof Date || !held_ids.includes(anchor))) {
            update((draft) => {
                const narrow_messages = (draft.narrows[key] ??= loading_narrow());
                narrow_messages.message_ids.length = 0;
                narrow_messages.found_oldest = false;
                narrow_messages.found_newest = false;
                narrow_messages.loading = true;
                narrow_messages.failed = false;
            });
            await fetch_first_messages(narrow, anchor);
            return;
        }
        update((draft) => {
            const narrow_messages = (draft.narrows[key] ??= loading_narrow());
            narrow_messages.loading = true;
            narrow_messages.failed = false;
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
        await fetch_first_messages(narrow);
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
        message_store.start_over();
        topics.forget_requests();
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
                    message_store.mark_stale(id);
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
                        narrow_messages.caught_up_to_id = narrow_messages.message_ids.at(-1);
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

    // Fetches more of a loaded narrow. On failure, the narrow keeps
    // what it has.
    async function fetch_more(
        key: string,
        request: () => Promise<FetchedMessages>,
        store: (
            draft: AppState,
            narrow_messages: NarrowMessages,
            response: FetchedMessages,
        ) => void,
    ): Promise<void> {
        update((draft) => {
            draft.narrows[key]!.loading = true;
        });
        try {
            const response = await request();
            store_fetched(key, response, (draft) => {
                const narrow_messages = draft.narrows[key];
                if (narrow_messages !== undefined) {
                    store(draft, narrow_messages, response);
                }
            });
        } finally {
            update((draft) => {
                const narrow_messages = draft.narrows[key];
                if (narrow_messages !== undefined) {
                    narrow_messages.loading = false;
                }
            });
        }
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
        await fetch_more(
            key,
            async () =>
                fetch_messages({
                    narrow: narrow_terms(narrow, state.current_user_id),
                    anchor: oldest,
                    num_before: fetch_batch_size,
                    num_after: 0,
                }),
            (draft, narrow_messages, response) => {
                for (const id of store_messages(draft, response)) {
                    insert_sorted(narrow_messages.message_ids, id);
                }
                store_search_matches(narrow_messages, response);
                narrow_messages.found_oldest = response.found_oldest;
                narrow_messages.history_limited = response.history_limited === true;
                add_failed_messages(draft, narrow, narrow_messages);
            },
        );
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
        await fetch_more(
            key,
            async () =>
                fetch_messages({
                    narrow: narrow_terms(narrow, state.current_user_id),
                    anchor: newest,
                    num_before: 0,
                    num_after: fetch_batch_size,
                }),
            (draft, narrow_messages, response) => {
                const ids = store_messages(draft, response);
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
                add_failed_messages(draft, narrow, narrow_messages);
            },
        );
    }

    // Replaces a narrow's messages with its oldest or newest ones, as
    // the web app's fast_track_current_msg_list_to_anchor.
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
        await fetch_more(
            key,
            async () =>
                edge === "newest"
                    ? get_newest(narrow)
                    : fetch_messages({
                          narrow: narrow_terms(narrow, state.current_user_id),
                          anchor: 0,
                          num_before: 0,
                          num_after: fetch_batch_size,
                      }),
            (draft, _narrow_messages, response) => {
                store_newest(draft, narrow, response);
            },
        );
    }

    return {
        load_narrow,
        load_older,
        load_newer,
        load_narrow_edge,
        find_dm_conversation,
        check_narrow_matches,
        refresh_shown_narrow,
        refresh_narrow,
        refresh_narrow_in_background,
        preload_messages,
        keep_shown_narrow,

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

        async wait_for_first_narrow() {
            await Promise.race([
                first_narrow_fetch.promise,
                new Promise((resolve) => {
                    setTimeout(resolve, first_narrow_wait_ms);
                }),
            ]);
        },

        async get_topic_message_id(channel_id, topic) {
            return newest_message_id({kind: "topic", channel_id, topic});
        },

        async load_messages(message_ids) {
            const response = await fetch_messages_by_id(message_ids);
            update((draft) => {
                store_messages(draft, response);
            });
        },

        async get_topic_placement(channel_id, topic, message_id) {
            const response = await get_messages({
                account,
                narrow: narrow_terms(
                    {kind: "topic", channel_id, topic},
                    // A dialog asks as it opens, once.
                    untrack(() => state.current_user_id),
                ),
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
    };
}
