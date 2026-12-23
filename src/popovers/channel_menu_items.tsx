// The items of a channel's menu, as Zulip's
// left_sidebar_stream_actions_popover.hbs.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {channel_url_by_user_setting} from "../channels/channel_url.ts";
import {copy_conversation_link} from "../copy_conversation_link.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {
    AllMessagesIcon,
    BellOffIcon,
    BellRingIcon,
    BulletedListIcon,
    DismissIcon,
    GearIcon,
    LinkIcon,
    MarkAsReadIcon,
    MarkAsUnreadIcon,
    PaletteIcon,
    PinIcon,
    UnpinIcon,
} from "../icons.tsx";
import {channel_topic_list_hash, narrow_link, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";

import type {ChannelPopoverData} from "./channel_popover_data.ts";
import {channel_popover_settings_url} from "./channel_popover_data.ts";
import {PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";

export function ChannelMenuItems(props: {
    channel: ChannelInfo;
    // What the user has set for the channel, if they are subscribed.
    subscription: Channel | undefined;
    from_navbar: boolean;
    data: ChannelPopoverData | undefined;
    on_change_color: () => void;
    on_unsubscribe: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    return (
        <>
            <Show when={!state.is_spectator && !props.from_navbar}>
                <Show
                    when={props.data?.has_unread_messages}
                    fallback={
                        <PopoverMenuItem
                            icon={<MarkAsUnreadIcon class="popover-menu-item-icon" />}
                            label={$t({
                                defaultMessage: "Mark all messages as unread",
                            })}
                            on_click={() => {
                                void report_failure(
                                    state,
                                    actions.mark_narrow_as_unread({
                                        kind: "channel",
                                        channel_id: props.channel.stream_id,
                                    }),
                                );
                            }}
                        />
                    }
                >
                    <PopoverMenuItem
                        icon={<MarkAsReadIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Mark all messages as read"})}
                        on_click={() => {
                            void report_failure(
                                state,
                                actions.mark_narrow_as_read({
                                    kind: "channel",
                                    channel_id: props.channel.stream_id,
                                }),
                            );
                        }}
                    />
                </Show>
            </Show>
            <Show when={props.data?.show_go_to_channel_feed}>
                <PopoverMenuItem
                    icon={<AllMessagesIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Go to channel feed"})}
                    href={narrow_to_hash(
                        {kind: "channel", channel_id: props.channel.stream_id},
                        url_context,
                    )}
                />
            </Show>
            <Show when={props.data?.show_go_to_list_of_topics}>
                <PopoverMenuItem
                    icon={<BulletedListIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Go to list of topics"})}
                    hotkey="Y"
                    href={channel_topic_list_hash(props.channel.stream_id, url_context)}
                />
            </Show>
            <PopoverMenuItem
                icon={<LinkIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Copy link to channel"})}
                on_click={() => {
                    void copy_conversation_link(
                        state,
                        narrow_link(
                            state.realm.realm_url,
                            channel_url_by_user_setting(state, props.channel.stream_id),
                        ),
                        {channel_id: props.channel.stream_id},
                    );
                }}
            />
            <Show when={!state.is_spectator}>
                <PopoverMenuSeparator />
                <PopoverMenuItem
                    icon={<GearIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Channel settings"})}
                    href={channel_popover_settings_url(state, props.channel)}
                />
                <Show when={props.subscription}>
                    {(subscribed_channel) => (
                        <>
                            <Show when={!props.from_navbar}>
                                <PopoverMenuItem
                                    icon={
                                        subscribed_channel().pin_to_top ? (
                                            <UnpinIcon class="popover-menu-item-icon" />
                                        ) : (
                                            <PinIcon class="popover-menu-item-icon" />
                                        )
                                    }
                                    label={
                                        subscribed_channel().pin_to_top
                                            ? $t({
                                                  defaultMessage: "Unpin channel from top",
                                              })
                                            : $t({
                                                  defaultMessage: "Pin channel to top",
                                              })
                                    }
                                    on_click={() => {
                                        void report_failure(
                                            state,
                                            actions.set_subscription_property(
                                                props.channel.stream_id,
                                                {
                                                    property: "pin_to_top",
                                                    value: !subscribed_channel().pin_to_top,
                                                },
                                            ),
                                        );
                                    }}
                                />
                            </Show>
                            <PopoverMenuItem
                                icon={
                                    subscribed_channel().is_muted ? (
                                        <BellRingIcon class="popover-menu-item-icon" />
                                    ) : (
                                        <BellOffIcon class="popover-menu-item-icon" />
                                    )
                                }
                                label={
                                    subscribed_channel().is_muted
                                        ? $t({defaultMessage: "Unmute channel"})
                                        : $t({defaultMessage: "Mute channel"})
                                }
                                on_click={() => {
                                    void report_failure(
                                        state,
                                        actions.set_subscription_property(props.channel.stream_id, {
                                            property: "is_muted",
                                            value: !subscribed_channel().is_muted,
                                        }),
                                    );
                                }}
                            />
                            <PopoverMenuItem
                                icon={<DismissIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Unsubscribe"})}
                                keep_open={props.channel.invite_only}
                                on_click={props.on_unsubscribe}
                            />
                            <PopoverMenuSeparator />
                            <PopoverMenuItem
                                icon={<PaletteIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Change color"})}
                                keep_open
                                on_click={props.on_change_color}
                            />
                        </>
                    )}
                </Show>
            </Show>
        </>
    );
}
