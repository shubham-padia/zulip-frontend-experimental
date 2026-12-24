// How a typeahead shows a channel, as Zulip's
// typeahead_helper.render_stream.

import type {JSX} from "@solidjs/web";

import {vivid_channel_color} from "../channel_color.ts";
import {ChannelIcon} from "../icons.tsx";
import {is_subscribed_channel} from "../state/channel_info.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";

import {MatchedText} from "./matched_text.tsx";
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
                        "--color-channel": vivid_channel_color(
                            is_subscribed_channel(props.channel) ? props.channel.color : undefined,
                        ),
                    }}
                >
                    <ChannelIcon channel={props.channel} class="channel-sign" />
                </span>
            }
            primary={<MatchedText text={props.channel.name} />}
            secondary_html={
                props.hide_description === true ? undefined : props.channel.rendered_description
            }
        />
    );
}
