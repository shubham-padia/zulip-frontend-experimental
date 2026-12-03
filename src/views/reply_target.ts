// The conversation that the closed compose box replies to in Inbox
// and Recent conversations: the one of the row the focus is on, or
// was on last, as the web app's inbox_ui.update_closed_compose_text,
// recent_view_ui's row focus and compose_reply.respond_to_message.
// Focusing a view's search or filters, or leaving the view, clears
// it, as set_standard_text_for_reply_button.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import type {AppState} from "../state/types.ts";

// A conversation, or a channel for a channel's header row.
export type ReplyTarget = Extract<Narrow, {kind: "channel" | "topic" | "dm"}>;

export type ViewReplyTarget = {
    target: Accessor<ReplyTarget | undefined>;
    // The same, at once, for logic that reads its own writes.
    current: () => ReplyTarget | undefined;
    set: (target: ReplyTarget | undefined) => void;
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
        let current_owner: symbol | undefined;
        const [target, set_signal] = createSignal<ReplyTarget | undefined>(undefined);
        function set(value: ReplyTarget | undefined): void {
            current = value;
            set_signal(value);
        }
        reply_target = {
            target,
            current: () => current,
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

// A view's focusin handler: a row sets the target, and anything else
// in the view, such as the search box, clears it.
export function update_reply_target_on_focus(state: AppState, event: FocusEvent): void {
    const element = event.target;
    const row =
        element instanceof HTMLElement ? element.closest<HTMLElement>("[data-nav-row]") : null;
    view_reply_target(state).set(row === null ? undefined : row_reply_target(row));
}
