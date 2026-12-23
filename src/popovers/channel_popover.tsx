// The menu of a channel in the left sidebar, Inbox or the navbar, as zulip/zulip's
// left_sidebar_stream_actions_popover.hbs and color_picker_popover.hbs
// (Apache-2.0), with the items this client supports, in the Frosted
// look.

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo, createSignal} from "solid-js";

import {organization_would_lose_access} from "../channels/channel_permissions.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";

import {ChannelColorChoices} from "./channel_color_choices.tsx";
import {ChannelInfoHeader} from "./channel_info_header.tsx";
import {ChannelMenuItems} from "./channel_menu_items.tsx";
import type {ChannelPopoverContext} from "./channel_popover_data.ts";
import {channel_popover_data} from "./channel_popover_data.ts";
import type {PopoverFrame} from "./popover.tsx";
import {Popover, PopoverMenuSeparator, focus_first_item} from "./popover.tsx";
import "./channel_popover.css";
import {PopoverConfirm} from "./popover_confirm.tsx";
import {ShownChannel} from "./shown_channel.tsx";

type ChannelPopoverView = "menu" | "color" | "confirm_unsubscribe";

export function ChannelPopover(
    props: PopoverFrame & {
        channel_id: number;
        context?: ChannelPopoverContext | undefined;
    },
): JSX.Element {
    const {state, actions} = use_app();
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

    // A new view focuses its first item, as the menu did.
    function show_view(next: ChannelPopoverView): void {
        set_view(next);
        focus_first_item(() => popover_root?.closest<HTMLElement>(".popover-menu"));
    }

    function unsubscribe(): void {
        void report_failure(state, actions.unsubscribe_from_channel(props.channel_id));
    }

    return (
        <ShownChannel channel={channel()}>
            {(shown_channel) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={shown_channel().name}
                    role={view() === "confirm_unsubscribe" ? "dialog" : "menu"}
                    class="channel-popover"
                    on_close={props.on_close}
                >
                    <ChannelInfoHeader
                        ref={(element) => {
                            popover_root = element;
                        }}
                        channel={shown_channel()}
                        show_subscriber_count={from_navbar()}
                    />
                    <PopoverMenuSeparator />
                    <Switch>
                        <Match when={view() === "menu"}>
                            <ChannelMenuItems
                                channel={shown_channel()}
                                subscription={subscription()}
                                from_navbar={from_navbar()}
                                data={data()}
                                on_change_color={() => {
                                    show_view("color");
                                }}
                                on_unsubscribe={() => {
                                    // As in Zulip, leaving a private channel asks
                                    // first, since rejoining may not be possible.
                                    if (shown_channel().invite_only) {
                                        show_view("confirm_unsubscribe");
                                    } else {
                                        unsubscribe();
                                    }
                                }}
                            />
                        </Match>
                        <Match when={view() === "color"}>
                            <ChannelColorChoices
                                channel_id={props.channel_id}
                                color={subscription()?.color}
                            />
                        </Match>
                        <Match when={view() === "confirm_unsubscribe"}>
                            <PopoverConfirm
                                question={$t(
                                    {
                                        defaultMessage:
                                            "Unsubscribe from #{channel_name}? Once you leave this channel, you will not be able to rejoin.",
                                    },
                                    {channel_name: shown_channel().name},
                                )}
                                detail={
                                    organization_would_lose_access(state, shown_channel())
                                        ? $t({
                                              defaultMessage:
                                                  "Your organization will lose access to content in this channel, and nobody will be able to subscribe to it in the future.",
                                          })
                                        : undefined
                                }
                                confirm_label={$t({defaultMessage: "Unsubscribe"})}
                                danger
                                on_cancel={() => {
                                    show_view("menu");
                                }}
                                on_confirm={unsubscribe}
                            />
                        </Match>
                    </Switch>
                </Popover>
            )}
        </ShownChannel>
    );
}
