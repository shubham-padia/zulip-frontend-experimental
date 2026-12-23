// Which messages fade while the user composes: those outside the
// conversation the message goes to, so that no one answers in the
// wrong place. As zulip/zulip's web/src/compose_fade.ts and
// compose_fade_helper.ts (Apache-2.0).

import type {Accessor} from "solid-js";
import {createMemo} from "solid-js";

import {sorted_other_user_ids} from "../people.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {TopicsPolicyState} from "../state/topics_policy.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import type {AppState, Message} from "../state/types.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";
import {same_recipient, same_recipient_exactly} from "./compose_recipient.ts";
import type {ComposeSnapshot} from "./compose_state.ts";
import {compose_controller} from "./compose_state.ts";
import {topic_to_send} from "./compose_validate.ts";

type FadeState = TopicsPolicyState &
    Pick<AppState, "channels" | "unsubscribed_channels" | "messages">;

// The conversation whose messages stay as they are while the others
// fade, or undefined while nothing fades, as want_normal_display:
// while the box is closed, or the user has yet to say where the
// message goes.
export function unfaded_recipient(
    compose: ComposeSnapshot,
    topic_focused: boolean,
    state: FadeState,
): ComposeRecipient | undefined {
    if (!compose.open) {
        return undefined;
    }
    const {recipient} = compose;
    if (recipient.kind === "dm") {
        return recipient.user_ids.length === 0
            ? undefined
            : {
                  kind: "dm",
                  user_ids: sorted_other_user_ids(recipient.user_ids, state.current_user_id),
              };
    }
    const {channel_id} = recipient;
    if (channel_id === undefined) {
        return undefined;
    }
    const channel = get_channel_info(state, channel_id);
    if (channel === undefined) {
        return undefined;
    }
    const topic = topic_to_send(recipient.topic);
    // An empty topic is a topic only where the channel allows it, and
    // once the user is done with the topic field.
    if (topic === "" && (topic_focused || !can_use_empty_topic(state, channel))) {
        return undefined;
    }
    return {kind: "channel", channel_id, topic};
}

// The conversation of a message, as the compose box addresses it.
export function message_recipient(message: Message, current_user_id: number): ComposeRecipient {
    return message.type === "private"
        ? {kind: "dm", user_ids: sorted_other_user_ids(message.recipient_ids, current_user_id)}
        : {kind: "channel", channel_id: message.stream_id, topic: message.topic};
}

export type ComposeFade = {
    // Whether the message of this id fades. Reactive.
    is_faded: (message_id: number) => boolean;
};

export function create_compose_fade(state: AppState): ComposeFade {
    const compose = compose_controller(state);
    // Typing changes the box at each key, but not where its message
    // goes.
    const unfaded: Accessor<ComposeRecipient | undefined> = createMemo(
        () => unfaded_recipient(compose.snapshot(), compose.topic_focused(), state),
        {
            equals: (a, b) =>
                a === b || (a !== undefined && b !== undefined && same_recipient_exactly(a, b)),
        },
    );
    return {
        is_faded(message_id) {
            const recipient = unfaded();
            if (recipient === undefined) {
                return false;
            }
            const message = state.messages[message_id];
            return (
                message !== undefined &&
                !same_recipient(recipient, message_recipient(message, state.current_user_id))
            );
        },
    };
}
