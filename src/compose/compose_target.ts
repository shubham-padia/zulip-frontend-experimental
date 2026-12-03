// Going to the conversation the compose box sends to, as zulip/zulip's
// message_view.to_compose_target and its Ctrl+. keyboard shortcut
// (Apache-2.0).

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";
import {compose_controller} from "./compose_state.ts";
import {
    can_use_empty_topic,
    is_empty_topic_only_channel,
    topic_to_send,
} from "./compose_validate.ts";

// The narrow of the conversation the box sends to. A channel without
// a topic goes to the channel, unless the empty topic is a topic
// there. A direct message without recipients, or to someone unknown,
// goes to all direct messages. Undefined before the user picks a
// channel.
export function compose_target_narrow(
    recipient: ComposeRecipient,
    state: Pick<AppState, "channels" | "users" | "realm" | "current_user_id">,
): Narrow | undefined {
    if (recipient.kind === "channel") {
        if (recipient.channel_id === undefined) {
            return undefined;
        }
        const channel = state.channels[recipient.channel_id];
        const topic = is_empty_topic_only_channel(channel, state.realm)
            ? ""
            : topic_to_send(recipient.topic);
        if (topic !== "" || can_use_empty_topic(channel, state.realm)) {
            return {kind: "topic", channel_id: recipient.channel_id, topic};
        }
        return {kind: "channel", channel_id: recipient.channel_id};
    }
    if (
        recipient.user_ids.length === 0 ||
        recipient.user_ids.some((user_id) => state.users[user_id] === undefined)
    ) {
        return {kind: "filter", terms: [{operator: "is", operand: "dm", negated: false}]};
    }
    const others = recipient.user_ids.filter((user_id) => user_id !== state.current_user_id);
    return {
        kind: "dm",
        user_ids: others.length > 0 ? others.toSorted((a, b) => a - b) : [state.current_user_id],
    };
}

// Ctrl+. (Cmd+. on a Mac) goes to the conversation of the open box,
// even while typing, and leaves the box open with the message
// focused.
export function use_compose_target_hotkey(options: {
    state: AppState;
    narrow: () => Narrow | undefined;
    focus_message: () => void;
}): void {
    const compose = compose_controller(options.state);
    use_hotkeys({
        keys: ["Ctrl+.", "Cmd+."],
        priority: hotkey_priority.compose,
        while_typing: true,
        run() {
            if (!compose.is_open()) {
                return false;
            }
            const target = compose_target_narrow(compose.snapshot().recipient, options.state);
            if (target === undefined) {
                return true;
            }
            const current = options.narrow();
            if (current !== undefined && narrow_key(current) === narrow_key(target)) {
                options.focus_message();
                return true;
            }
            compose.keep_open_on_next_narrow();
            window.location.hash = narrow_to_hash(target, make_narrow_url_context(options.state));
            return true;
        },
    });
}
