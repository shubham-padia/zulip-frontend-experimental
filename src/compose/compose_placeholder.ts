// The message field's placeholders, the same as the Zulip web app's.

import {$t, intl} from "../i18n.ts";
import {isolated_name} from "../layout/page_direction.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";
import {topic_to_send} from "./compose_validate.ts";

export function compose_placeholder(
    recipient: ComposeRecipient,
    options: {
        channel: ChannelInfo | undefined;
        // Empty in a channel whose messages have no topic.
        topic: string;
        topic_focused: boolean;
    },
    state: AppState,
): string {
    if (recipient.kind === "dm") {
        if (recipient.user_ids.length === 0) {
            return $t({defaultMessage: "Compose your message here"});
        }
        if (is_conversation_with_self(recipient.user_ids, state)) {
            return $t({defaultMessage: "Write yourself a note"});
        }
        const names = intl.formatList(
            get_recipient_names(recipient.user_ids, state, {show_muted_names: true}),
        );
        const [user_id] = recipient.user_ids;
        const status =
            recipient.user_ids.length === 1 && user_id !== undefined
                ? state.user_status_texts[user_id]
                : undefined;
        return status === undefined || status === ""
            ? $t(
                  {defaultMessage: "Message {recipient_names}"},
                  {recipient_names: isolated_name(names)},
              )
            : $t(
                  {defaultMessage: "Message {recipient_name} ({recipient_status})"},
                  {recipient_name: isolated_name(names), recipient_status: isolated_name(status)},
              );
    }
    const channel_name = options.channel?.name;
    if (channel_name === undefined) {
        return $t({defaultMessage: "Compose your message here"});
    }
    let topic_name = topic_to_send(options.topic);
    if (topic_name === "") {
        // While the user may be about to type a topic, too.
        if (!can_use_empty_topic(state, options.channel) || options.topic_focused) {
            return $t(
                {defaultMessage: "Message #{channel_name}"},
                {channel_name: isolated_name(channel_name)},
            );
        }
        topic_name = get_final_topic_display_name("", state.realm);
    }
    return $t(
        {defaultMessage: "Message #{channel_name} > {topic_name}"},
        {channel_name: isolated_name(channel_name), topic_name: isolated_name(topic_name)},
    );
}
