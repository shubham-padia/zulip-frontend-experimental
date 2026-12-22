// The banners about who a message notifies or shows a private channel
// to, as zulip/zulip's compose_validate.ts (Apache-2.0) adds them
// above the compose box and above a message's edit form.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {Button} from "../controls/button.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import type {WildcardBanner} from "./compose_validate.ts";
import type {ComposeWarning} from "./compose_warnings.ts";

export type MentionWarning = Extract<
    ComposeWarning,
    {kind: "recipient_not_subscribed" | "group_not_subscribed" | "private_channel_link"}
>;

export function is_mention_warning(warning: ComposeWarning): warning is MentionWarning {
    return (
        warning.kind === "recipient_not_subscribed" ||
        warning.kind === "group_not_subscribed" ||
        warning.kind === "private_channel_link"
    );
}

export function banner_highlight(chunks: JSX.Element[]): JSX.Element {
    return <strong class="compose-banner-highlight">{chunks}</strong>;
}

export function wildcard_text(
    banner: WildcardBanner,
    channel_name: (channel_id: number) => string,
): JSX.Element {
    if (banner.kind === "wildcard_not_allowed") {
        return $t_jsx(
            {
                defaultMessage:
                    "You do not have permission to use <b>@{wildcard}</b> mentions in this channel.",
            },
            {wildcard: banner.wildcard, b: banner_highlight},
        );
    }
    return $t_jsx(
        {
            defaultMessage:
                "Are you sure you want to send @-mention notifications to the <b>{subscriber_count}</b> users subscribed to #{channel_name}? If not, please edit your message to remove the <b>@{wildcard}</b> mention.",
        },
        {
            subscriber_count: banner.subscriber_count,
            channel_name: channel_name(banner.channel_id),
            wildcard: banner.wildcard,
            b: banner_highlight,
        },
    );
}

export function mention_warning_text(
    state: AppState,
    warning: MentionWarning,
    channel_name: (channel_id: number) => string,
): JSX.Element {
    switch (warning.kind) {
        case "recipient_not_subscribed": {
            const name = state.users[warning.user_id]?.full_name ?? "";
            const is_guest =
                state.realm.realm_enable_guest_user_indicator &&
                state.users[warning.user_id]?.is_guest === true;
            const guest = (chunks: JSX.Element[]): JSX.Element => <i>{chunks}</i>;
            if (warning.can_subscribe_others) {
                return is_guest
                    ? $t_jsx(
                          {
                              defaultMessage:
                                  "<b>{name}</b> <i>(guest)</i> is not subscribed to this channel. They will not be notified unless you subscribe them.",
                          },
                          {name, b: banner_highlight, i: guest},
                      )
                    : $t_jsx(
                          {
                              defaultMessage:
                                  "<b>{name}</b> is not subscribed to this channel. They will not be notified unless you subscribe them.",
                          },
                          {name, b: banner_highlight},
                      );
            }
            return is_guest
                ? $t_jsx(
                      {
                          defaultMessage:
                              "<b>{name}</b> <i>(guest)</i> is not subscribed to this channel. They will not be notified if you mention them.",
                      },
                      {name, b: banner_highlight, i: guest},
                  )
                : $t_jsx(
                      {
                          defaultMessage:
                              "<b>{name}</b> is not subscribed to this channel. They will not be notified if you mention them.",
                      },
                      {name, b: banner_highlight},
                  );
        }
        case "group_not_subscribed":
            return $t_jsx(
                {
                    defaultMessage:
                        "None of the members of <b>{group_name}</b> are subscribed to this channel.",
                },
                {
                    group_name: get_display_group_name(
                        state.user_groups[warning.group_id]?.name ?? "",
                    ),
                    b: banner_highlight,
                },
            );
        // "private_channel_link"
        default:
            return $t_jsx(
                {
                    defaultMessage:
                        "Warning: Not all subscribers of <b>#{audience_channel_name}</b> can view <b>#{channel_name}</b>, a private channel.",
                },
                {
                    audience_channel_name: channel_name(warning.channel_id),
                    channel_name: channel_name(warning.linked_channel_id),
                    b: banner_highlight,
                },
            );
    }
}

// Only shows where the user may subscribe others to the channel.
export function SubscribeThemButton(props: {
    warning: Extract<MentionWarning, {kind: "recipient_not_subscribed"}>;
}): JSX.Element {
    const {state, actions} = use_app();
    return (
        <Show when={props.warning.can_subscribe_others}>
            <Button
                variant="secondary"
                size="small"
                onClick={() => {
                    void report_failure(
                        state,
                        actions.subscribe_users_to_channel(props.warning.channel_id, [
                            props.warning.user_id,
                        ]),
                    );
                }}
            >
                {$t({defaultMessage: "Subscribe them"})}
            </Button>
        </Show>
    );
}
