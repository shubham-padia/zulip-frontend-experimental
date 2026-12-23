// The conversation that the closed compose box replies to in Inbox
// and Recent conversations: the one of the row the focus is on, or
// was on last, as the web app's inbox_ui.update_closed_compose_text,
// recent_view_ui's row focus and compose_reply.respond_to_message.
// Focusing a view's search or filters, or leaving the view, clears
// it, as set_standard_text_for_reply_button.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import type {AppState} from "../state/types.ts";

import {columns_of, focus_row, navigable_rows} from "./grid_navigation.ts";

// A conversation, or a channel for a channel's header row.
export type ReplyTarget = Extract<Narrow, {kind: "channel" | "topic" | "dm"}>;

export type ViewReplyTarget = {
    target: Accessor<ReplyTarget | undefined>;
    // The same, at once, for logic that reads its own writes.
    current: () => ReplyTarget | undefined;
    // The focused row's last message, for Shift+R and @, as the web
    // app's get_focused_row_message: a Recent conversations row's,
    // and an Inbox direct message row's latest unread message. An
    // Inbox topic row has none, as in the web app.
    message_id: () => number | undefined;
    set: (target: ReplyTarget | undefined, message_id?: number) => void;
    // Inbox and Recent conversations take it when they mount, for r
    // to reply in them, and give it up, clearing it, when they go.
    // A view that goes after the next one mounted leaves the next
    // one's alone.
    take: () => symbol;
    give_up: (owner: symbol) => void;
    is_taken: () => boolean;
};

const targets_by_state = new WeakMap<AppState, ViewReplyTarget>();

export function view_reply_target(state: AppState): ViewReplyTarget {
    let reply_target = targets_by_state.get(state);
    if (reply_target === undefined) {
        let current: ReplyTarget | undefined;
        let current_message_id: number | undefined;
        let current_owner: symbol | undefined;
        const [target, set_signal] = createSignal<ReplyTarget | undefined>(undefined);
        function set(value: ReplyTarget | undefined, message_id?: number): void {
            current = value;
            current_message_id = value === undefined ? undefined : message_id;
            set_signal(value);
        }
        reply_target = {
            target,
            current: () => current,
            message_id: () => current_message_id,
            set,
            take() {
                const owner = Symbol("view");
                current_owner = owner;
                return owner;
            },
            give_up(owner) {
                if (current_owner === owner) {
                    current_owner = undefined;
                    set(undefined);
                }
            },
            is_taken: () => current_owner !== undefined,
        };
        targets_by_state.set(state, reply_target);
    }
    return reply_target;
}

// The target of a view's row, from its data attributes: a topic's
// data-channel-id and data-topic, a direct message conversation's
// data-user-ids, or a channel header's data-reply-channel-id.
export function row_reply_target(row: HTMLElement): ReplyTarget | undefined {
    const channel_id = row.dataset["channelId"];
    const topic = row.dataset["topic"];
    const user_ids = row.dataset["userIds"];
    const reply_channel_id = row.dataset["replyChannelId"];
    if (channel_id !== undefined && topic !== undefined) {
        return {kind: "topic", channel_id: Number(channel_id), topic};
    }
    if (user_ids !== undefined && user_ids !== "") {
        return {kind: "dm", user_ids: user_ids.split(",").map(Number)};
    }
    if (reply_channel_id !== undefined) {
        return {kind: "channel", channel_id: Number(reply_channel_id)};
    }
    return undefined;
}

// A row's last message, from its data-last-message-id.
export function row_message_id(row: HTMLElement): number | undefined {
    const message_id = row.dataset["lastMessageId"];
    return message_id === undefined ? undefined : Number(message_id);
}

function set_from_row(state: AppState, row: HTMLElement | undefined): void {
    view_reply_target(state).set(
        row === undefined ? undefined : row_reply_target(row),
        row === undefined ? undefined : row_message_id(row),
    );
}

// Keeps the reply target on a view's rows: a focused row sets it,
// and anything else in the view, such as the search box, clears it.
// When the row goes, as when its topic is read, the focus moves to
// the row that took its place, or the one above at the end, as the
// web app's inbox_ui and recent_view_ui revive their focus. With the
// focus elsewhere, as in the compose box, only the target moves.
// When only what was focused in the row goes, as its unread count, the
// focus moves to the row's conversation.
// Returns a function that stops it.
function track_reply_target(state: AppState, view: HTMLElement): () => void {
    let last_row: HTMLElement | undefined;
    let last_element: HTMLElement | undefined;
    let last_index = 0;
    let last_column = 0;

    function on_focusin(event: FocusEvent): void {
        const element = event.target;
        const row =
            element instanceof HTMLElement
                ? (element.closest<HTMLElement>("[data-nav-row]") ?? undefined)
                : undefined;
        last_row = row;
        last_element = element instanceof HTMLElement ? element : undefined;
        if (row !== undefined && element instanceof HTMLElement) {
            last_index = navigable_rows(view).indexOf(row);
            last_column = Math.max(0, columns_of(row).indexOf(element));
        }
        set_from_row(state, row);
    }

    // The browser gives the focus to the page when its element goes.
    function had_focus(): boolean {
        return document.activeElement === null || document.activeElement === document.body;
    }

    const observer = new MutationObserver(() => {
        if (last_row === undefined) {
            return;
        }
        if (last_row.isConnected) {
            // Rows above it may have been drawn, or gone.
            last_index = navigable_rows(view).indexOf(last_row);
            if (last_element?.isConnected === false && had_focus()) {
                focus_row(last_row);
            }
            return;
        }
        const rows = navigable_rows(view);
        const next = rows[Math.min(last_index, rows.length - 1)];
        if (next !== undefined && had_focus()) {
            focus_row(next, {column: last_column});
            return;
        }
        last_row = next;
        set_from_row(state, next);
    });

    view.addEventListener("focusin", on_focusin);
    observer.observe(view, {childList: true, subtree: true});
    return () => {
        view.removeEventListener("focusin", on_focusin);
        observer.disconnect();
    };
}

// Makes a view the one that r replies in, while it is mounted.
export function use_view_reply_target(state: AppState, view: () => HTMLElement | undefined): void {
    onSettled(() => {
        const reply_target = view_reply_target(state);
        const owner = reply_target.take();
        const container = view();
        const stop_tracking =
            container === undefined ? undefined : track_reply_target(state, container);
        return () => {
            stop_tracking?.();
            reply_target.give_up(owner);
        };
    });
}
