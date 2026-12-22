// The menu of a channel in the left sidebar, Inbox or the navbar, as zulip/zulip's
// left_sidebar_stream_actions_popover.hbs and color_picker_popover.hbs
// (Apache-2.0), with the items this client supports, in the Frosted
// look.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {organization_would_lose_access} from "../channels/channel_permissions.ts";
import {$t} from "../i18n.ts";
import {
    AllMessagesIcon,
    BulletedListIcon,
    ChannelIcon,
    DismissIcon,
    GearIcon,
    LinkIcon,
    MarkAsReadIcon,
    MarkAsUnreadIcon,
    MuteIcon,
    PaletteIcon,
    PinIcon,
    UnmuteIcon,
    UnpinIcon,
} from "../icons.tsx";
import {channel_topic_list_hash, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";

import type {ChannelPopoverContext} from "./channel_popover_data.ts";
import {channel_popover_data, channel_settings_hash} from "./channel_popover_data.ts";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import "./channel_popover.css";
import type {PopoverPlacement} from "./popover_position.ts";

// Zulip's channel color palette, from stream_color.ts, by rows.
export const channel_color_palette = [
    ["#a47462", "#c2726a", "#e4523d", "#e7664d", "#ee7e4a", "#f4ae55"],
    ["#76ce90", "#53a063", "#94c849", "#bfd56f", "#fae589", "#f5ce6e"],
    ["#a6dcbf", "#addfe5", "#a6c7e5", "#4f8de4", "#95a5fd", "#b0a5fd"],
    ["#c2c2c2", "#c8bebf", "#c6a8ad", "#e79ab5", "#bd86e5", "#9987e1"],
];

type ChannelPopoverView = "menu" | "color" | "confirm_unsubscribe";

// A link to a narrow on the organization's server, for sharing.
export function narrow_link(realm_url: string, hash: string): string {
    return `${realm_url.replace(/\/$/, "")}/${hash}`;
}

// Runs an action whose result arrives as a server event; a failure
// leaves the state as the server has it.
export async function ignore_failure(action: Promise<void>): Promise<void> {
    try {
        await action;
    } catch {
        // The popover is closed, and the state shows the server's.
    }
}

// How many subscribers the channel has, as Zulip's
// stream_info_header.hbs tells in the navbar's menu.
function SubscriberCount(props: {count: number | undefined}): JSX.Element {
    return (
        <Show when={props.count !== undefined}>
            <p class="channel-popover-subscriber-count">
                {$t(
                    {
                        defaultMessage:
                            "{subscribers_count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
                    },
                    {subscribers_count: props.count},
                )}
            </p>
        </Show>
    );
}

export function ChannelPopover(props: {
    channel_id: number;
    context?: ChannelPopoverContext | undefined;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const [view, set_view] = createSignal<ChannelPopoverView>("menu");
    const from_navbar = (): boolean => props.context === "navbar";
    // What the user has set for the channel, if they are subscribed.
    const subscription = createMemo(() => state.channels[props.channel_id]);
    // The navbar also names channels that the user is not subscribed to.
    const channel = createMemo(() =>
        from_navbar() ? find_channel(state, props.channel_id) : subscription(),
    );
    const data = createMemo(() => {
        const shown_channel = channel();
        return shown_channel === undefined
            ? undefined
            : channel_popover_data(state, shown_channel, props.context);
    });
    let popover_root: HTMLElement | undefined;
    let custom_color_input: HTMLInputElement | undefined;

    // A new view focuses its first item, as the menu did.
    function show_view(next: ChannelPopoverView): void {
        set_view(next);
        queueMicrotask(() => {
            popover_root
                ?.closest(".popover-menu")
                ?.querySelector<HTMLElement>(".popover-menu-item")
                ?.focus();
        });
    }

    function set_color(color: string): void {
        void ignore_failure(
            actions.set_subscription_property(props.channel_id, {property: "color", value: color}),
        );
    }

    function unsubscribe(): void {
        void ignore_failure(actions.unsubscribe_from_channel(props.channel_id));
    }

    return (
        <Show when={channel()}>
            {(shown_channel) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={shown_channel().name}
                    role="menu"
                    class="channel-popover"
                    on_close={props.on_close}
                >
                    <div
                        ref={(element) => {
                            popover_root = element;
                        }}
                        class="popover-menu-header channel-popover-header"
                        style={{
                            "--color-popover-channel": vivid_channel_color(
                                subscription_color(state, props.channel_id),
                            ),
                        }}
                    >
                        <ChannelIcon class="channel-popover-icon" channel={shown_channel()} />
                        <span dir="auto" class="channel-popover-name">
                            {shown_channel().name}
                        </span>
                    </div>
                    <Show when={from_navbar() && !state.is_spectator}>
                        <SubscriberCount count={shown_channel().subscriber_count} />
                    </Show>
                    <PopoverMenuSeparator />
                    <Switch>
                        <Match when={view() === "menu"}>
                            <Show when={!state.is_spectator && !from_navbar()}>
                                <Show
                                    when={data()?.has_unread_messages}
                                    fallback={
                                        <PopoverMenuItem
                                            icon={
                                                <MarkAsUnreadIcon class="popover-menu-item-icon" />
                                            }
                                            label={$t({
                                                defaultMessage: "Mark all messages as unread",
                                            })}
                                            on_click={() => {
                                                void ignore_failure(
                                                    actions.mark_narrow_as_unread({
                                                        kind: "channel",
                                                        channel_id: props.channel_id,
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
                                            void ignore_failure(
                                                actions.mark_narrow_as_read({
                                                    kind: "channel",
                                                    channel_id: props.channel_id,
                                                }),
                                            );
                                        }}
                                    />
                                </Show>
                            </Show>
                            <Show when={data()?.show_go_to_channel_feed}>
                                <PopoverMenuItem
                                    icon={<AllMessagesIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Go to channel feed"})}
                                    href={narrow_to_hash(
                                        {kind: "channel", channel_id: props.channel_id},
                                        url_context,
                                    )}
                                />
                            </Show>
                            <Show when={data()?.show_go_to_list_of_topics}>
                                <PopoverMenuItem
                                    icon={<BulletedListIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Go to list of topics"})}
                                    href={channel_topic_list_hash(props.channel_id, url_context)}
                                />
                            </Show>
                            <PopoverMenuItem
                                icon={<LinkIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Copy link to channel"})}
                                on_click={() => {
                                    void navigator.clipboard.writeText(
                                        narrow_link(
                                            state.realm.realm_url,
                                            narrow_to_hash(
                                                {kind: "channel", channel_id: props.channel_id},
                                                url_context,
                                            ),
                                        ),
                                    );
                                }}
                            />
                            <Show when={!state.is_spectator}>
                                <PopoverMenuSeparator />
                                <PopoverMenuItem
                                    icon={<GearIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Channel settings"})}
                                    href={channel_settings_hash(state, shown_channel())}
                                />
                                <Show when={subscription()}>
                                    {(subscribed_channel) => (
                                        <>
                                            <Show when={!from_navbar()}>
                                                {" "}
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
                                                                  defaultMessage:
                                                                      "Unpin channel from top",
                                                              })
                                                            : $t({
                                                                  defaultMessage:
                                                                      "Pin channel to top",
                                                              })
                                                    }
                                                    on_click={() => {
                                                        void ignore_failure(
                                                            actions.set_subscription_property(
                                                                props.channel_id,
                                                                {
                                                                    property: "pin_to_top",
                                                                    value: !subscribed_channel()
                                                                        .pin_to_top,
                                                                },
                                                            ),
                                                        );
                                                    }}
                                                />
                                            </Show>
                                            <PopoverMenuItem
                                                icon={
                                                    subscribed_channel().is_muted ? (
                                                        <UnmuteIcon class="popover-menu-item-icon" />
                                                    ) : (
                                                        <MuteIcon class="popover-menu-item-icon" />
                                                    )
                                                }
                                                label={
                                                    subscribed_channel().is_muted
                                                        ? $t({defaultMessage: "Unmute channel"})
                                                        : $t({defaultMessage: "Mute channel"})
                                                }
                                                on_click={() => {
                                                    void ignore_failure(
                                                        actions.set_subscription_property(
                                                            props.channel_id,
                                                            {
                                                                property: "is_muted",
                                                                value: !subscribed_channel()
                                                                    .is_muted,
                                                            },
                                                        ),
                                                    );
                                                }}
                                            />
                                            {/* As in Zulip, leaving a private channel asks
                                first, since rejoining may not be possible. */}
                                            <PopoverMenuItem
                                                icon={
                                                    <DismissIcon class="popover-menu-item-icon" />
                                                }
                                                label={$t({defaultMessage: "Unsubscribe"})}
                                                keep_open={shown_channel().invite_only}
                                                on_click={() => {
                                                    if (shown_channel().invite_only) {
                                                        show_view("confirm_unsubscribe");
                                                    } else {
                                                        unsubscribe();
                                                    }
                                                }}
                                            />
                                            <PopoverMenuSeparator />
                                            <PopoverMenuItem
                                                icon={
                                                    <PaletteIcon class="popover-menu-item-icon" />
                                                }
                                                label={$t({defaultMessage: "Change color"})}
                                                keep_open
                                                on_click={() => {
                                                    show_view("color");
                                                }}
                                            />
                                        </>
                                    )}
                                </Show>
                            </Show>
                        </Match>
                        <Match when={view() === "color"}>
                            <div
                                class="channel-color-swatches"
                                role="group"
                                aria-label={$t({defaultMessage: "Channel color"})}
                            >
                                <For each={channel_color_palette.flat()}>
                                    {(color) => (
                                        <button
                                            type="button"
                                            class="popover-menu-item channel-color-swatch"
                                            role="menuitemradio"
                                            aria-checked={
                                                subscription()?.color.toLowerCase() === color
                                                    ? "true"
                                                    : "false"
                                            }
                                            aria-label={color}
                                            data-tooltip={color}
                                            style={{"--color-swatch": color}}
                                            onClick={() => {
                                                set_color(color);
                                            }}
                                        />
                                    )}
                                </For>
                            </div>
                            <PopoverMenuSeparator />
                            <div class="channel-custom-color">
                                <PopoverMenuItem
                                    icon={<PaletteIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Custom color"})}
                                    keep_open
                                    on_click={() => {
                                        custom_color_input?.click();
                                    }}
                                />
                                <input
                                    ref={(element) => {
                                        custom_color_input = element;
                                    }}
                                    type="color"
                                    class="channel-custom-color-input"
                                    tabindex={-1}
                                    aria-label={$t({defaultMessage: "Custom color"})}
                                    value={subscription()?.color ?? ""}
                                    onChange={(event) => {
                                        set_color(event.currentTarget.value);
                                    }}
                                />
                            </div>
                        </Match>
                        <Match when={view() === "confirm_unsubscribe"}>
                            <div
                                class="popover-menu-confirm"
                                role="group"
                                aria-label={$t({defaultMessage: "Confirm unsubscribe"})}
                            >
                                <p class="popover-menu-confirm-question">
                                    {$t(
                                        {
                                            defaultMessage:
                                                "Unsubscribe from #{channel_name}? Once you leave this channel, you might not be able to rejoin.",
                                        },
                                        {channel_name: shown_channel().name},
                                    )}
                                </p>
                                <Show when={organization_would_lose_access(state, shown_channel())}>
                                    <p class="popover-menu-confirm-detail">
                                        {$t({
                                            defaultMessage:
                                                "Your organization will lose access to content in this channel, and nobody will be able to subscribe to it in the future.",
                                        })}
                                    </p>
                                </Show>
                                <div class="popover-menu-confirm-buttons">
                                    <button
                                        type="button"
                                        class="popover-menu-item popover-menu-confirm-button"
                                        role="menuitem"
                                        data-keep-open=""
                                        onClick={() => {
                                            show_view("menu");
                                        }}
                                    >
                                        {$t({defaultMessage: "Cancel"})}
                                    </button>
                                    <button
                                        type="button"
                                        class="popover-menu-item popover-menu-confirm-button popover-menu-confirm-button-danger"
                                        role="menuitem"
                                        onClick={unsubscribe}
                                    >
                                        {$t({defaultMessage: "Unsubscribe"})}
                                    </button>
                                </div>
                            </div>
                        </Match>
                    </Switch>
                </Popover>
            )}
        </Show>
    );
}
