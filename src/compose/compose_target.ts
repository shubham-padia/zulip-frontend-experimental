// Going to the conversation the compose box sends to, as zulip/zulip's
// message_view.to_compose_target and its Ctrl+. keyboard shortcut
// (Apache-2.0).

import type {Accessor} from "solid-js";
import {createMemo} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {is_conversation_view} from "../message_feed/read_policy.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {is_valid_user_id} from "../people.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {TopicsPolicyState} from "../state/topics_policy.ts";
import {can_use_empty_topic, is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {AppState} from "../state/types.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";
import {compose_controller} from "./compose_state.ts";
import {topic_to_send} from "./compose_validate.ts";

// The narrow of the conversation the box sends to. A channel without
// a topic goes to the channel, unless the empty topic is a topic
// there. A direct message without recipients, or to someone unknown,
// goes to all direct messages. Undefined before the user picks a
// channel.
export function compose_target_narrow(
    recipient: ComposeRecipient,
    state: TopicsPolicyState & Pick<AppState, "channels" | "unsubscribed_channels">,
): Narrow | undefined {
    if (recipient.kind === "channel") {
        if (recipient.channel_id === undefined) {
            return undefined;
        }
        const channel = get_channel_info(state, recipient.channel_id);
        const topic = is_empty_topic_only_channel(channel, state.realm)
            ? ""
            : topic_to_send(recipient.topic);
        if (topic !== "" || can_use_empty_topic(state, channel)) {
            return {kind: "topic", channel_id: recipient.channel_id, topic};
        }
        return {kind: "channel", channel_id: recipient.channel_id};
    }
    if (
        recipient.user_ids.length === 0 ||
        recipient.user_ids.some((user_id) => !is_valid_user_id(user_id, state))
    ) {
        return {kind: "filter", terms: [{operator: "is", operand: "dm", negated: false}]};
    }
    const others = recipient.user_ids.filter((user_id) => user_id !== state.current_user_id);
    return {
        kind: "dm",
        user_ids: others.length > 0 ? others.toSorted((a, b) => a - b) : [state.current_user_id],
    };
}

export type ComposeTarget = {
    // Whether the box sends to a conversation that the app does not
    // show, as update_narrow_to_recipient_visibility. Reactive.
    is_elsewhere: Accessor<boolean>;
    // Whether the box sends to the very conversation that the app
    // shows. Reactive.
    is_here: Accessor<boolean>;
    // Goes to the conversation of the open box, and leaves the box
    // open with the message focused.
    go: () => void;
};

// Going to the conversation of the open box, also with Ctrl+. (Cmd+.
// on a Mac), even while typing.
export function use_compose_target(options: {
    state: AppState;
    narrow: () => Narrow | undefined;
    focus_message: () => void;
}): ComposeTarget {
    const {state} = options;
    const compose = compose_controller(state);

    function is_shown(target: Narrow): boolean {
        const current = options.narrow();
        return current !== undefined && narrow_key(current) === narrow_key(target);
    }

    function go(): void {
        const target = compose_target_narrow(compose.snapshot().recipient, state);
        if (target === undefined) {
            return;
        }
        if (is_shown(target)) {
            options.focus_message();
            return;
        }
        compose.keep_open_on_next_narrow();
        window.location.hash = narrow_to_hash(target, make_narrow_url_context(state));
    }

    use_hotkeys({
        keys: ["Ctrl+.", "Cmd+."],
        priority: hotkey_priority.compose,
        while_typing: true,
        run() {
            if (!compose.is_open()) {
                return false;
            }
            go();
            return true;
        },
    });

    const conversation = createMemo(() => {
        const {open, recipient} = compose.snapshot();
        const target = open ? compose_target_narrow(recipient, state) : undefined;
        return target !== undefined && is_conversation_view(target) ? target : undefined;
    });
    const conversation_is_shown = createMemo(() => {
        const target = conversation();
        return target === undefined ? undefined : is_shown(target);
    });

    return {
        is_elsewhere: () => conversation_is_shown() === false,
        is_here: () => conversation_is_shown() === true,
        go,
    };
}
