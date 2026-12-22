// How a typeahead shows a channel, as Zulip's
// typeahead_helper.render_stream.

import type {JSX} from "@solidjs/web";

import {vivid_channel_color} from "../channel_color.ts";
import {ChannelIcon} from "../icons.tsx";
import {is_subscribed_channel} from "../state/initial_state.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";

import {TypeaheadItem} from "./typeahead_list.tsx";

export function ChannelTypeaheadItem(props: {
    channel: ChannelInfo | Channel;
    // Among topics, its name is enough.
    hide_description?: boolean;
}): JSX.Element {
    return (
        <TypeaheadItem
            image={
                <span
                    class="typeahead-item-channel-icon"
                    style={{
                        "--typeahead-icon-color": vivid_channel_color(
                            is_subscribed_channel(props.channel) ? props.channel.color : undefined,
                        ),
                    }}
                >
                    <ChannelIcon channel={props.channel} class="typeahead-item-icon" />
                </span>
            }
            primary={props.channel.name}
            secondary_html={
                props.hide_description === true ? undefined : props.channel.rendered_description
            }
        />
    );
}
