// The buttons that start a new topic in a channel from the left
// sidebar, as the web app's stream_sidebar_row.hbs,
// topic_list_new_topic.hbs and stream_list.ts.

import "../controls/icon_button.css";
import "../popovers/sidebar_row_button.css";
import "./new_topic_button.css";

import type {JSX} from "@solidjs/web";

import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {
    can_create_new_topics_in_channel,
    is_empty_topic_only_channel,
} from "../state/topics_policy.ts";
import type {AppState, Channel} from "../state/types.ts";

type NewTopicButtonProps = {
    channel: Channel;
    narrow: Narrow | undefined;
    // The channel's feed, where the message is composed from views
    // that have no compose box, such as the inbox.
    channel_hash: string;
};

function start_new_topic(state: AppState, props: NewTopicButtonProps, topic: string): void {
    if (props.narrow === undefined) {
        window.location.hash = props.channel_hash;
    }
    compose_controller(state).request_when_shown({
        kind: "start",
        options: {
            message_type: "channel",
            trigger: "new_topic_button",
            channel_id: props.channel.stream_id,
            topic,
            keep_composebox_empty: true,
        },
    });
}

// At the end of the channel's row, while the row is hovered or has
// focus.
export function NewTopicButton(props: NewTopicButtonProps): JSX.Element {
    const {state} = use_app();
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
                start_new_topic(state, props, "");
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
    return (
        <button
            type="button"
            class="left-sidebar-row topic-row left-sidebar-more-row left-sidebar-new-topic-row"
            onClick={() => {
                const topic = [...props.search_text.trim()]
                    .slice(0, state.realm.max_topic_length)
                    .join("");
                start_new_topic(state, props, topic);
            }}
        >
            <PlusIcon class="left-sidebar-new-topic-icon" />
            <span class="row-name">{$t({defaultMessage: "New topic"})}</span>
        </button>
    );
}
