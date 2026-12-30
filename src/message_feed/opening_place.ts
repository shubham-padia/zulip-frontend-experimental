// Where the next feed of a narrow opens, when that is not simply at
// its first unread message: at the message that was selected before,
// at the same height on the screen, as the then_select_id and
// then_select_offset of zulip/zulip's web/src/message_view.ts and its
// narrow_history.ts (Apache-2.0).

import {onCleanup} from "solid-js";
import * as z from "zod/mini";

import {scaled_px, user_font_size_px} from "../layout/information_density.ts";
import {has_two_line_headers} from "../layout/media_query.ts";
import {is_conversation_view} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {update_history_entry} from "../routing/history_entry.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppActions, AppState} from "../state/types.ts";

import {first_unread_message_id} from "./first_unread.ts";
import {not_marking_reason} from "./read_policy.ts";

export type MessagePlace = {
    message_id: number;
    // The top of the message's row, in px below the top of the feed;
    // undefined to center the message.
    offset?: number | undefined;
};

const entry_schema = z.object({
    zulip_message_place: z.object({
        narrow_key: z.string(),
        message_id: z.int(),
        offset: z.optional(z.number()),
    }),
});

// The min-height of .recipient-header, which sticks to the feed's top.
// The feed of one conversation has none.
export function recipient_header_height_px(
    state: Pick<AppState, "settings_data">,
    narrow: Narrow,
): number {
    if (is_conversation_view(narrow)) {
        return 0;
    }
    return (has_two_line_headers() ? 54 : 44) * scaled_px(user_font_size_px(state.settings_data));
}

// As much of a message shows above the compose box when it keeps its
// place, as in Zulip.
const MIN_SHOWN_PX = 10;

const SAVE_INTERVAL_MS = 500;
// Safari allows 100 replaceState calls in 30 seconds, some of which
// are left to the rest of the app.
const SAVE_LIMIT = 80;
const SAVE_LIMIT_PERIOD_MS = 30_000;
let recent_save_times: number[] = [];

let pending_place: {key: string; place: MessagePlace} | undefined;

// The next feed opens at the place, if it is of this narrow.
export function open_next_feed_at(narrow: Narrow, place: MessagePlace): void {
    pending_place = {key: narrow_key(narrow), place};
}

// The place in the browser's current history entry, which a feed left
// there before the user went to another view or reloaded the page.
function history_entry_place(narrow: Narrow): MessagePlace | undefined {
    const parsed = entry_schema.safeParse(window.history.state);
    if (!parsed.success) {
        return undefined;
    }
    const {narrow_key: key, ...place} = parsed.data.zulip_message_place;
    return key === narrow_key(narrow) ? place : undefined;
}

function save_history_entry_place(narrow: Narrow, place: MessagePlace): void {
    const now = performance.now();
    recent_save_times = recent_save_times.filter((time) => now - time < SAVE_LIMIT_PERIOD_MS);
    if (recent_save_times.length >= SAVE_LIMIT) {
        return;
    }
    recent_save_times.push(now);
    update_history_entry({
        zulip_message_place: {narrow_key: narrow_key(narrow), ...place},
    });
}

// The message that keeps a topic's link working changes while its view
// is open.
function link_without_with(hash: string): string {
    return hash.replace(/\/with\/\d+$/u, "");
}

// A message that is not sent yet has another id after a reload, so the
// one above it keeps the place.
export function id_that_keeps_place(
    message_ids: readonly number[],
    selected_id: number,
): number | undefined {
    return message_ids.findLast((id) => id <= selected_id && Number.isSafeInteger(id));
}

const combined_feed_places = new WeakMap<AppState, MessagePlace>();

// Keeps the place of the feed on screen as it changes, for going back
// to its view, as Zulip's save_narrow_state. Must be called in a
// reactive owner, which stops it when disposed.
export function create_place_keeper(options: {
    state: AppState;
    narrow: Narrow;
    // Undefined while the feed has not settled.
    current_place: () => MessagePlace | undefined;
}): {place_changed: () => void} {
    const opened_link = link_without_with(window.location.hash);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let changed = false;

    function save(): void {
        const place = options.current_place();
        if (place === undefined) {
            return;
        }
        if (options.narrow.kind === "combined_feed") {
            combined_feed_places.set(options.state, place);
        }
        // An overlay over the feed has its own history entry.
        if (link_without_with(window.location.hash) === opened_link) {
            save_history_entry_place(options.narrow, place);
        }
    }

    function place_changed(): void {
        if (timer !== undefined) {
            changed = true;
            return;
        }
        save();
        timer = setTimeout(() => {
            timer = undefined;
            if (changed) {
                changed = false;
                place_changed();
            }
        }, SAVE_INTERVAL_MS);
    }

    // A key, a click or a reload can leave the view while a change
    // waits for the timer, or for the scroll event that tells of it.
    function save_waiting_change(): void {
        if (timer !== undefined) {
            changed = false;
            save();
        }
    }
    const leaving_events = ["keydown", "click", "beforeunload"] as const;
    for (const type of leaving_events) {
        window.addEventListener(type, save_waiting_change, {capture: true});
    }
    onCleanup(() => {
        for (const type of leaving_events) {
            window.removeEventListener(type, save_waiting_change, {capture: true});
        }
        clearTimeout(timer);
    });
    return {place_changed};
}

// As Zulip's should_preserve_current_rendered_state, the combined feed
// stays where the user left it when it is the home view, unless its
// first unread message is older than what it loaded.
function combined_feed_place(state: AppState): MessagePlace | undefined {
    if (state.user_settings.web_home_view !== "all_messages") {
        return undefined;
    }
    const narrow: Narrow = {kind: "combined_feed"};
    const first_unread = first_unread_message_id(state, narrow);
    const first_loaded = state.narrows[narrow_key(narrow)]?.message_ids[0];
    return first_unread !== undefined && (first_loaded === undefined || first_unread < first_loaded)
        ? undefined
        : combined_feed_places.get(state);
}

// The place a new feed of the narrow opens at, or undefined to open
// where a narrow usually does. As in Zulip's maybe_add_local_messages,
// an earlier unread message goes first, except in a combined feed that
// was left.
export function take_opening_place(
    state: AppState,
    narrow: Narrow,
    linked_message_id: number | undefined,
): MessagePlace | undefined {
    const pending = pending_place;
    pending_place = undefined;
    const place = pending?.key === narrow_key(narrow) ? pending.place : history_entry_place(narrow);
    if (narrow.kind === "combined_feed") {
        const kept = combined_feed_place(state);
        if (kept !== undefined) {
            return place ?? kept;
        }
    }
    if (place === undefined) {
        return undefined;
    }
    const first_unread =
        linked_message_id === undefined ? first_unread_message_id(state, narrow) : undefined;
    return first_unread !== undefined && first_unread < place.message_id
        ? {message_id: first_unread}
        : place;
}

// How far below the top of the feed on screen the message's row is.
export function message_offset(message_id: number): number | undefined {
    const row = document.querySelector(
        `.message-feed-list [data-message-id="${CSS.escape(String(message_id))}"]`,
    );
    const feed = row?.closest(".message-feed-list");
    return row === null || feed === null || feed === undefined
        ? undefined
        : row.getBoundingClientRect().top - feed.getBoundingClientRect().top;
}

async function mark_as_read(
    message_id: number,
    actions: Pick<AppActions, "mark_as_read">,
): Promise<void> {
    try {
        await actions.mark_as_read([message_id]);
    } catch {
        // The message is unread again, and seeing it reads it.
    }
}

// Opens the narrow at a message of the feed on screen, which stays at
// the same height, or moves below the recipient header where that
// would hide it, as Zulip's message_view.show. The message counts as
// read there, as in Zulip's narrow_by_topic.
export function open_next_feed_at_shown_message(
    {state, actions}: {state: AppState; actions: Pick<AppActions, "mark_as_read">},
    narrow: Narrow,
    message_id: number,
): void {
    const offset = message_offset(message_id);
    const header_height = recipient_header_height_px(state, narrow);
    const feed_height = document.querySelector(".message-feed-list")?.clientHeight ?? 0;
    const stays =
        offset !== undefined && offset >= header_height && offset + MIN_SHOWN_PX <= feed_height;
    open_next_feed_at(narrow, {
        message_id,
        offset: offset === undefined || stays ? offset : header_height,
    });
    const is_reading =
        not_marking_reason({
            narrow,
            at_message: false,
            policy: state.user_settings.web_mark_read_on_scroll_policy,
            reading_prevented: false,
        }) === undefined;
    if (is_reading && state.unread_message_ids[message_id] === true) {
        void mark_as_read(message_id, actions);
    }
}
