// A channel in the list of the Channels overlay.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, onSettled} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t, intl} from "../i18n.ts";
import {CheckIcon, UsersIcon} from "../icons.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {can_toggle_subscription} from "./channel_permissions.ts";
import {remember_channel_settings_tab, remembered_tab} from "./channel_settings_pane.tsx";
import {ChannelTile} from "./channel_tile.tsx";
import {TrafficIcon} from "./channels_overlay_icons.tsx";
import {channel_settings_hash} from "./channels_route.ts";

// As the web app's row: the estimated messages per week, or "New"
// for a channel too recent for an estimate.
function WeeklyTraffic(props: {traffic: number | null}): JSX.Element {
    return (
        <Show
            when={props.traffic !== null}
            fallback={
                <span
                    class="channels-overlay-row-count"
                    data-tooltip={$t({defaultMessage: "Channel created recently"})}
                >
                    {$t({defaultMessage: "New"})}
                </span>
            }
        >
            <span
                class="channels-overlay-row-count"
                data-tooltip={$t({defaultMessage: "Estimated messages per week"})}
            >
                <TrafficIcon class="channels-overlay-count-icon" />
                <span aria-hidden="true">{intl.formatNumber(props.traffic ?? 0)}</span>
                <span class="visually-hidden">
                    {$t(
                        {
                            defaultMessage:
                                "{count, plural, one {# message per week} other {# messages per week}}",
                        },
                        {count: props.traffic ?? 0},
                    )}
                </span>
            </span>
        </Show>
    );
}

export function ChannelRow(props: {
    channel: ChannelInfo;
    // Its place in the list, not all of which is drawn.
    position: number;
    list_size: number;
    is_subscribed: boolean;
    is_pending: boolean;
    is_highlighted: boolean;
    on_toggle: () => void;
}): JSX.Element {
    const {state} = use_app();
    const can_toggle = (): boolean => can_toggle_subscription(state, props.channel);
    const subscriber_count = (): number => props.channel.subscriber_count ?? 0;
    let link: HTMLAnchorElement | undefined;
    // A link to the channel's settings shows its row.
    onSettled(() => {
        if (props.is_highlighted) {
            link?.focus();
        }
    });
    // Rows chosen with Up and Down stay in view.
    createEffect(
        () => props.is_highlighted,
        (is_highlighted) => {
            if (is_highlighted) {
                link?.scrollIntoView?.({block: "nearest"});
            }
        },
    );
    // As the web app, a row opens the channel's settings, at the tab
    // the user last chose.
    const url = (): string => channel_settings_hash(props.channel, remembered_tab());
    return (
        <li
            class={["channels-overlay-row", {"is-highlighted": props.is_highlighted}]}
            data-stream-id={props.channel.stream_id}
            aria-posinset={props.position}
            aria-setsize={props.list_size}
        >
            <a
                ref={(element) => {
                    link = element;
                }}
                class="channels-overlay-row-link"
                href={url()}
                aria-current={props.is_highlighted ? "true" : undefined}
            >
                <ChannelTile channel={props.channel} />
                <span class="channels-overlay-row-text">
                    <span dir="auto" class="channels-overlay-row-name">
                        {props.channel.name}
                    </span>
                    <Show when={props.channel.rendered_description !== ""}>
                        <RenderedText
                            class="channels-overlay-row-description"
                            html={props.channel.rendered_description}
                        />
                    </Show>
                </span>
                <span class="channels-overlay-row-stats">
                    <Show when={props.channel.subscriber_count !== undefined}>
                        <span
                            class="channels-overlay-row-count"
                            data-tooltip={$t({defaultMessage: "Subscriber count"})}
                            // As the web app, the count opens the
                            // subscribers rather than the last tab.
                            onClick={(event) => {
                                event.preventDefault();
                                remember_channel_settings_tab("subscribers");
                                window.location.hash = channel_settings_hash(
                                    props.channel,
                                    "subscribers",
                                );
                            }}
                        >
                            <UsersIcon class="channels-overlay-count-icon" />
                            <span aria-hidden="true">{intl.formatNumber(subscriber_count())}</span>
                            <span class="visually-hidden">
                                {$t(
                                    {
                                        defaultMessage:
                                            "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
                                    },
                                    {count: subscriber_count()},
                                )}
                            </span>
                        </span>
                    </Show>
                    <WeeklyTraffic traffic={props.channel.stream_weekly_traffic} />
                </span>
            </a>
            <Button
                variant={props.is_subscribed ? "quiet" : "tinted"}
                size="small"
                class="channels-overlay-subscribe"
                aria-label={
                    props.is_subscribed
                        ? $t({defaultMessage: "Unsubscribe"})
                        : $t({defaultMessage: "Subscribe"})
                }
                disabled={props.is_pending || !can_toggle()}
                aria-busy={props.is_pending ? "true" : undefined}
                data-tooltip={
                    can_toggle()
                        ? undefined
                        : $t({
                              defaultMessage:
                                  "You do not have permission to subscribe to this channel.",
                          })
                }
                onClick={() => {
                    props.on_toggle();
                }}
            >
                <Show when={props.is_subscribed} fallback={$t({defaultMessage: "Subscribe"})}>
                    <CheckIcon class="channels-overlay-subscribe-check" />
                    <span class="channels-overlay-subscribe-label">
                        {$t({defaultMessage: "Unsubscribe"})}
                    </span>
                </Show>
            </Button>
        </li>
    );
}
