// The buttons that start a new topic in a channel from the left
// sidebar, as the web app's stream_sidebar_row.hbs,
// topic_list_new_topic.hbs and stream_list.ts.

import "../controls/icon_button.css";
import "../popovers/sidebar_row_button.css";
import "./new_topic_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {
    can_create_new_topics_in_channel,
    is_empty_topic_only_channel,
} from "../state/topics_policy.ts";
import type {Channel} from "../state/types.ts";

import {start_message, use_close_sidebar} from "./start_message.ts";

type NewTopicButtonProps = {
    channel: Channel;
    narrow: Narrow | undefined;
    // The channel's feed, where the message is composed from views
    // that have no compose box, such as the inbox.
    channel_hash: string;
};

function use_start_topic(props: NewTopicButtonProps): (topic: string) => void {
    const {state} = use_app();
    const close_sidebar = use_close_sidebar();
    return (topic) => {
        close_sidebar();
        start_message(
            state,
            {
                message_type: "channel",
                trigger: "new_topic_button",
                channel_id: props.channel.stream_id,
                topic,
                keep_composebox_empty: true,
            },
            {narrow: props.narrow, fallback_hash: props.channel_hash},
        );
    };
}

// At the end of the channel's row, while the row is hovered or has
// focus.
export function NewTopicButton(props: NewTopicButtonProps): JSX.Element {
    const {state} = use_app();
    const start_topic = use_start_topic(props);
    // As in the web app, a channel where the user cannot start a
    // topic offers a new message instead.
    const label = (): string =>
        is_empty_topic_only_channel(props.channel, state.realm) ||
        !can_create_new_topics_in_channel(state, props.channel)
            ? $t({defaultMessage: "New message"})
            : $t({defaultMessage: "Start a new topic"});
    return (
        <button
            type="button"
            class="icon-button icon-button-small sidebar-row-button channel-new-topic-button"
            aria-label={label()}
            data-tooltip={label()}
            onClick={() => {
                start_topic("");
            }}
        >
            <PlusIcon class="icon-button-icon" />
        </button>
    );
}

// The last row of the list of all the channel's topics. The topic
// starts with what the user looked for in the list.
export function NewTopicRow(props: NewTopicButtonProps & {search_text: string}): JSX.Element {
    const {state} = use_app();
    const start_topic = use_start_topic(props);
    return (
        <button
            type="button"
            class="left-sidebar-row topic-row left-sidebar-more-row left-sidebar-new-topic-row"
            onClick={() => {
                const topic = [...props.search_text.trim()]
                    .slice(0, state.realm.max_topic_length)
                    .join("");
                start_topic(topic);
            }}
        >
            <PlusIcon class="left-sidebar-new-topic-icon" />
            <span class="row-name">{$t({defaultMessage: "New topic"})}</span>
        </button>
    );
}
