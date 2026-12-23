// A channel's card, as zulip/zulip's stream_card_popover.ts and
// stream_card_popover.hbs (Apache-2.0): what the channel is about,
// how many subscribers it has, and a link to its settings. It opens
// from the channel's name in a pill or a list.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {GearIcon} from "../icons.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";

import {ChannelInfoHeader} from "./channel_info_header.tsx";
import {channel_popover_settings_url} from "./channel_popover_data.ts";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import {ShownChannel} from "./shown_channel.tsx";

export function ChannelCard(props: {
    channel_id: number;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.channel_id));
    return (
        <ShownChannel channel={channel()}>
            {(shown_channel) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={shown_channel().name}
                    role="dialog"
                    class="channel-popover"
                    on_close={props.on_close}
                >
                    <ChannelInfoHeader channel={shown_channel()} show_subscriber_count={true}>
                        <Show
                            when={shown_channel().rendered_description !== ""}
                            fallback={
                                <p class="channel-popover-description channel-popover-no-description">
                                    {$t({defaultMessage: "No description."})}
                                </p>
                            }
                        >
                            <RenderedText
                                class="channel-popover-description"
                                html={shown_channel().rendered_description}
                            />
                        </Show>
                    </ChannelInfoHeader>
                    <Show when={!state.is_spectator}>
                        <PopoverMenuSeparator />
                        <PopoverMenuItem
                            icon={<GearIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "Channel settings"})}
                            href={channel_popover_settings_url(state, shown_channel())}
                        />
                    </Show>
                </Popover>
            )}
        </ShownChannel>
    );
}
