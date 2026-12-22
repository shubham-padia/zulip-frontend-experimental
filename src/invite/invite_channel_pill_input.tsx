// The channels new users join, as pills, as zulip/zulip's web/src/
// invite_stream_picker_pill.ts and stream_pill.ts (Apache-2.0): it
// suggests the channels the user may subscribe others to, all of
// them while nothing is typed.

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import type {Pill} from "../pills/pill_input.tsx";
import {PillInput} from "../pills/pill_input.tsx";
import {items_from_text} from "../pills/pill_text.ts";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";
import {TypeaheadItem} from "../typeahead/typeahead_list.tsx";

import {invite_channel_suggestions} from "./invite_form.ts";

export function InviteChannelPillInput(props: {
    channel_ids: readonly number[];
    on_change: (channel_ids: number[]) => void;
    id?: string;
}): JSX.Element {
    const {state} = use_app();

    function channel(channel_id: number): ChannelInfo | undefined {
        return state.channels[channel_id] ?? state.unsubscribed_channels[channel_id];
    }

    function color(channel_id: number): string | undefined {
        return vivid_channel_color(state.channels[channel_id]?.color);
    }

    const pills = createMemo((): Pill[] =>
        props.channel_ids.flatMap((channel_id) => {
            const found = channel(channel_id);
            return found === undefined
                ? []
                : {
                      key: String(channel_id),
                      name: found.name,
                      class: "invite-channel-pill",
                      data: {"data-stream-id": String(channel_id)},
                      card: {kind: "channel_card", channel_id},
                      image: () => (
                          <span
                              class="invite-channel-pill-icon"
                              style={{"--invite-channel-color": color(channel_id)}}
                          >
                              <ChannelIcon channel={found} class="pill-icon" />
                          </span>
                      ),
                  };
        }),
    );

    return (
        <PillInput
            pills={pills()}
            on_remove={(index) => {
                const removed = pills()[index]?.key;
                props.on_change(props.channel_ids.filter((id) => String(id) !== removed));
            }}
            get_suggestions={(query) => invite_channel_suggestions(state, query, props.channel_ids)}
            create_pills_from_text={(text) => {
                const {items, rest} = items_from_text(text, (query) =>
                    invite_channel_suggestions(state, query, props.channel_ids).map((channel) => ({
                        type: "channel" as const,
                        channel,
                    })),
                );
                props.on_change([
                    ...props.channel_ids,
                    ...items.map((item) => item.channel.stream_id),
                ]);
                return rest;
            }}
            on_choose={(item) => {
                props.on_change([...props.channel_ids, item.stream_id]);
            }}
            render_suggestion={(item) => (
                <TypeaheadItem
                    image={
                        <span
                            class="typeahead-item-channel-icon"
                            style={{"--typeahead-icon-color": color(item.stream_id)}}
                        >
                            <ChannelIcon channel={item} class="typeahead-item-icon" />
                        </span>
                    }
                    primary={item.name}
                    secondary_html={item.rendered_description}
                />
            )}
            suggestions_label={$t({defaultMessage: "Channels"})}
            placeholder={$t({defaultMessage: "Add channels"})}
            label={$t({defaultMessage: "Channels they should join"})}
            id={props.id}
            // Above, as the web app's pill typeaheads open, so that the
            // dialog's scrolling fields do not cut the list off.
            placement="above"
        />
    );
}
