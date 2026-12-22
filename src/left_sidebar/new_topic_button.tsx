// The button that starts a new topic in a channel, at the end of
// the channel's row in the left sidebar while the row is hovered or
// has focus, as the web app's stream_sidebar_row.hbs and
// stream_list.ts.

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
import type {Channel} from "../state/types.ts";

export function NewTopicButton(props: {
    channel: Channel;
    narrow: Narrow | undefined;
    // The channel's feed, where the message is composed from views
    // that have no compose box, such as the inbox.
    channel_hash: string;
}): JSX.Element {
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
            class="channel-new-topic-button"
            aria-label={label()}
            data-tooltip={label()}
            onClick={() => {
                if (props.narrow === undefined) {
                    window.location.hash = props.channel_hash;
                }
                compose_controller(state).request_when_shown({
                    kind: "start",
                    options: {
                        message_type: "channel",
                        trigger: "new_topic_button",
                        channel_id: props.channel.stream_id,
                        topic: "",
                        keep_composebox_empty: true,
                    },
                });
            }}
        >
            <PlusIcon class="channel-new-topic-icon" />
        </button>
    );
}
