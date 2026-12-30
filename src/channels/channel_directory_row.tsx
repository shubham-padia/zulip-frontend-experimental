// A channel among those to browse.

import type {JSX} from "@solidjs/web";
import {Show, omit} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {ChannelIcon, CheckIcon} from "../icons.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import {subscription_color} from "../state/channel_info.ts";

import type {ChannelRowProps} from "./channel_list_rows.tsx";
import {ChannelListItem} from "./channel_list_rows.tsx";
import {can_toggle_subscription} from "./channel_permissions.ts";
import {remember_channel_settings_tab, remembered_tab} from "./channel_settings_pane.tsx";
import {channels_settings_edit_url} from "./channels_route.ts";
import {subscriber_count_text} from "./subscriber_count.ts";

// As the web app, "New" for a channel too recent for an estimate.
function weekly_traffic_text(traffic: number | null): string {
    return traffic === null
        ? $t({defaultMessage: "New"})
        : $t(
              {
                  defaultMessage:
                      "{count, plural, one {# message per week} other {# messages per week}}",
              },
              {count: traffic},
          );
}

export function ChannelDirectoryRow(
    props: ChannelRowProps & {
        // Whether to say which channels the user is subscribed to.
        names_subscribed: boolean;
        is_subscribed: boolean;
        is_pending: boolean;
        on_toggle: () => void;
    },
): JSX.Element {
    const {state} = use_app();
    // A finger has no hover to show that a text is a button, so there
    // each has an outline, as in the list of groups.
    const on_touch_screen = is_touch_screen();
    const can_toggle = (): boolean => can_toggle_subscription(state, props.channel);
    return (
        <ChannelListItem
            {...omit(props, "names_subscribed", "is_subscribed", "is_pending", "on_toggle")}
            class="channel-directory-row"
        >
            {/* As the web app, a row opens the channel at the tab the
                user last chose. */}
            <a
                class="channel-directory-link"
                href={channels_settings_edit_url(props.channel, remembered_tab())}
            >
                <span
                    class="channel-directory-icon"
                    style={{
                        "--color-channel": vivid_channel_color(
                            subscription_color(state, props.channel.stream_id),
                        ),
                    }}
                >
                    <ChannelIcon class="channel-sign" channel={props.channel} />
                </span>
                <span dir="auto" class="channel-directory-name">
                    {props.channel.name}
                </span>
                <Show when={props.channel.rendered_description !== ""}>
                    <RenderedText
                        class="channel-directory-description"
                        html={props.channel.rendered_description}
                    />
                </Show>
                <span class="channel-directory-facts">
                    <Show when={props.names_subscribed && props.is_subscribed}>
                        <span class="channel-directory-subscribed">
                            <CheckIcon class="channel-directory-check" />
                            {$t({defaultMessage: "Subscribed"})}
                        </span>
                    </Show>
                    <Show when={props.channel.subscriber_count !== undefined}>
                        {/* As the web app, the count opens the
                            subscribers rather than the last tab. */}
                        <span
                            class="channel-directory-subscribers"
                            onClick={(event) => {
                                event.preventDefault();
                                remember_channel_settings_tab("subscribers");
                                window.location.hash = channels_settings_edit_url(
                                    props.channel,
                                    "subscribers",
                                );
                            }}
                        >
                            {subscriber_count_text(props.channel.subscriber_count ?? 0)}
                        </span>
                    </Show>
                    <span
                        data-tooltip={
                            props.channel.stream_weekly_traffic === null
                                ? $t({defaultMessage: "Channel created recently"})
                                : $t({defaultMessage: "Estimated messages per week"})
                        }
                    >
                        {weekly_traffic_text(props.channel.stream_weekly_traffic)}
                    </span>
                </span>
            </a>
            <Button
                variant={props.is_subscribed && !on_touch_screen ? "quiet" : "secondary"}
                size={on_touch_screen ? "small" : "normal"}
                class={[
                    "channel-directory-subscribe",
                    {"channel-directory-unsubscribe": props.is_subscribed},
                ]}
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
                {props.is_subscribed
                    ? $t({defaultMessage: "Unsubscribe"})
                    : $t({defaultMessage: "Subscribe"})}
            </Button>
        </ChannelListItem>
    );
}
