// Links to a conversation or a message keep working after it was moved
// or renamed, as in zulip/zulip's web/src/message_view.ts and
// filter.ts (Apache-2.0): a link's "with" and "near" name a message,
// and the view goes to where that message is now.

import {createEffect, onCleanup, untrack} from "solid-js";

import type {MessageLocation} from "../api/messages.ts";
import {
    type Narrow,
    type NarrowLocation,
    narrow_near_hash,
    narrow_permalink_hash,
    narrow_to_hash,
} from "../narrow_url.ts";
import {find_channel, newest_known_message_id} from "../state/channel_info.ts";
import {type MessagesMoved, on_messages_moved} from "../state/message_moves.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppActions, AppState, Message} from "../state/types.ts";
import {lower_same} from "../util.ts";

import {current_route} from "./narrow_route.ts";
import type {NarrowRoute} from "./narrow_route.ts";

// The conversation of a message, as the current user's view of it.
function conversation_of(
    location:
        {type: "stream"; stream_id: number; topic: string} | {type: "private"; user_ids: number[]},
    current_user_id: number,
): Narrow {
    if (location.type === "stream") {
        return {kind: "topic", channel_id: location.stream_id, topic: location.topic};
    }
    const others = location.user_ids.filter((user_id) => user_id !== current_user_id);
    return {kind: "dm", user_ids: others.length > 0 ? others : [current_user_id]};
}

function loaded_message_conversation(message: Message, current_user_id: number): Narrow {
    return conversation_of(
        message.type === "stream" ? message : {type: "private", user_ids: message.recipient_ids},
        current_user_id,
    );
}

function is_newest_known_of_topic(narrow: Narrow, message_id: number, state: AppState): boolean {
    return (
        narrow.kind === "topic" &&
        newest_known_message_id(state, narrow.channel_id, narrow.topic) === message_id
    );
}

// The message whose current place decides where a link goes, unless it
// is known to be where the link says.
function message_to_look_up(
    {narrow, anchor_message_id, with_message_id}: NarrowLocation,
    state: AppState,
): number | undefined {
    const message_id = with_message_id ?? (narrow.kind === "topic" ? anchor_message_id : undefined);
    if (message_id === undefined || is_newest_known_of_topic(narrow, message_id, state)) {
        return undefined;
    }
    const message = state.messages[message_id];
    return message !== undefined &&
        narrow_key(loaded_message_conversation(message, state.current_user_id)) ===
            narrow_key(narrow)
        ? undefined
        : message_id;
}

// The hash of the place that the message of a link is in now, or
// undefined to stay in the view of the link.
export function moved_link_hash(
    link: NarrowLocation,
    location: MessageLocation,
    state: AppState,
): string | undefined {
    const {narrow, anchor_message_id, with_message_id} = link;
    const target = conversation_of(location, state.current_user_id);
    if (narrow_key(target) === narrow_key(narrow)) {
        return undefined;
    }
    const context = make_narrow_url_context(state);
    if (with_message_id !== undefined) {
        return narrow_permalink_hash(target, with_message_id, context);
    }
    if (anchor_message_id === undefined || narrow.kind !== "topic" || location.type !== "stream") {
        return undefined;
    }
    // Somebody may also have typed a message and a topic that never
    // belonged together. Where nobody may see the history of messages,
    // there is no telling.
    const was_there =
        find_channel(state, narrow.channel_id) === undefined ||
        state.realm.realm_message_edit_history_visibility_policy === "none" ||
        location.past_places.some(
            (place) =>
                place.stream_id === narrow.channel_id && lower_same(place.topic, narrow.topic),
        );
    return was_there ? narrow_near_hash(target, anchor_message_id, context) : undefined;
}

// After a move that leaves the view where it is, the message that its
// link names may be gone from it, and the link would lead away.
function link_after_move(
    link: NarrowLocation,
    move: MessagesMoved,
    state: AppState,
): string | undefined {
    const {narrow, with_message_id} = link;
    if (with_message_id === undefined || !move.message_ids.includes(with_message_id)) {
        return undefined;
    }
    const context = make_narrow_url_context(state);
    const staying_id = state.narrows[narrow_key(narrow)]?.message_ids.findLast(
        (message_id) => !move.message_ids.includes(message_id),
    );
    return staying_id === undefined
        ? narrow_to_hash(narrow, context)
        : narrow_permalink_hash(narrow, staying_id, context);
}

// The view stays the same, and so does what its history entry holds.
function replace_link(hash: string): void {
    window.history.replaceState(window.history.state, "", hash);
}

// Must be called in a reactive owner, which stops it when disposed.
export function follow_moved_links(options: {
    route: () => NarrowRoute;
    state: AppState;
    actions: Pick<AppActions, "get_message_location">;
}): void {
    const {route, state, actions} = options;
    createEffect(route, (link) => {
        const message_id =
            link.kind === "narrow" ? untrack(() => message_to_look_up(link, state)) : undefined;
        if (link.kind !== "narrow" || message_id === undefined) {
            return undefined;
        }
        let left = false;
        async function redirect(link: NarrowLocation, message_id: number): Promise<void> {
            let location: MessageLocation;
            try {
                location = await actions.get_message_location(message_id);
            } catch {
                // The message is gone or hidden from the user, so the
                // view stays as the link has it, as in the web app.
                return;
            }
            const hash = left ? undefined : untrack(() => moved_link_hash(link, location, state));
            if (hash !== undefined) {
                window.location.replace(hash);
            }
        }
        void redirect(link, message_id);
        return () => {
            left = true;
        };
    });

    onCleanup(
        on_messages_moved((move) => {
            const link = current_route(state);
            const hash = link.kind === "narrow" ? link_after_move(link, move, state) : undefined;
            if (hash !== undefined) {
                replace_link(hash);
            }
        }),
    );

    // As the web app's update_topic_hash_to_contain_with_term, a topic
    // that the user sends a message to gets a link that lasts.
    createEffect(
        () => {
            const current = route();
            if (current.kind !== "narrow" || current.narrow.kind !== "topic") {
                return undefined;
            }
            const key = narrow_key(current.narrow);
            const loaded = state.narrows[key];
            const message_id = loaded?.message_ids.at(-1);
            return {
                key,
                narrow: current.narrow,
                is_up_to_date: loaded?.found_newest === true,
                message_id,
                is_own:
                    message_id !== undefined &&
                    state.messages[message_id]?.sender_id === state.current_user_id,
            };
        },
        (newest, previous) => {
            if (
                newest?.message_id !== undefined &&
                newest.is_own &&
                // A message still being sent has a fraction for its id.
                Number.isSafeInteger(newest.message_id) &&
                previous?.key === newest.key &&
                previous.is_up_to_date &&
                previous.message_id !== newest.message_id
            ) {
                const {narrow, message_id} = newest;
                replace_link(
                    untrack(() =>
                        narrow_permalink_hash(narrow, message_id, make_narrow_url_context(state)),
                    ),
                );
            }
        },
    );
}
