// The "Overview" tab of a channel, at the web app's URL for its
// "Personal" tab: the user's own settings for the channel, who is in
// it, and who may do what there.

import "./channel_overview.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {
    ChevronRightIcon,
    EyeIcon,
    GearIcon,
    MessageSquareIcon,
    SquarePlusIcon,
    UserPlusIcon,
} from "../icons.tsx";
import {CreationDetails} from "../settings/controls/creation_details.tsx";
import {SettingsBanner, SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_channel} from "../state/channel_info.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";

import {ChannelForYou} from "./channel_for_you.tsx";
import {ChannelPeople} from "./channel_people.tsx";
import type {PermissionSummary} from "./channel_permission_summary.ts";
import {channel_permission_summary} from "./channel_permission_summary.ts";
import {can_toggle_subscription, has_metadata_access} from "./channel_permissions.ts";
import type {ChannelSettingsTab} from "./channels_route.ts";
import {channels_settings_edit_url} from "./channels_route.ts";

const permission_icons = {
    read: EyeIcon,
    subscribe: UserPlusIcon,
    post: MessageSquareIcon,
    start_topics: SquarePlusIcon,
    manage: GearIcon,
} as const satisfies Record<PermissionSummary["key"], unknown>;

// Why the user has no settings of their own for the channel.
function NoSettingsNotice(props: {channel: ChannelInfo}): JSX.Element {
    const {state} = use_app();
    return (
        <Show
            when={!props.channel.is_archived}
            fallback={
                <SettingsBanner variant="neutral">
                    {$t({defaultMessage: "This channel has been archived."})}
                </SettingsBanner>
            }
        >
            <SettingsBanner variant="info">
                <strong class="channel-overview-notice-title">
                    {$t({defaultMessage: "You are not subscribed"})}
                </strong>
                {can_toggle_subscription(state, props.channel)
                    ? $t({
                          defaultMessage:
                              "Subscribe to see this channel in your sidebar and to choose its notifications.",
                      })
                    : $t({
                          defaultMessage:
                              "You do not have permission to subscribe to this channel.",
                      })}
            </SettingsBanner>
        </Show>
    );
}

export function ChannelOverviewTab(props: {
    channel: ChannelInfo | Channel;
    on_open_tab: (tab: ChannelSettingsTab) => void;
}): JSX.Element {
    const {state} = use_app();
    const own_channel = (): Channel | undefined =>
        is_subscribed_channel(props.channel) && !props.channel.is_archived
            ? props.channel
            : undefined;
    const permissions = createMemo(() => channel_permission_summary(state, props.channel));
    const permissions_url = (): string => channels_settings_edit_url(props.channel, "permissions");
    const open_permissions = (): void => {
        props.on_open_tab("permissions");
    };
    return (
        <div class="channel-overview">
            <Show when={own_channel()} fallback={<NoSettingsNotice channel={props.channel} />}>
                {(channel) => <ChannelForYou channel={channel()} />}
            </Show>
            <Show when={has_metadata_access(state, props.channel)}>
                <ChannelPeople
                    channel={props.channel}
                    in_one_row={own_channel() === undefined}
                    list_url={channels_settings_edit_url(props.channel, "subscribers")}
                    on_open={() => {
                        props.on_open_tab("subscribers");
                    }}
                />
            </Show>
            <SettingsSubsection
                class="channel-overview-permissions"
                title={$t({defaultMessage: "Who can do what"})}
            >
                <dl class="channel-overview-permission-list">
                    <For each={permissions()}>
                        {(permission) => {
                            const Icon = permission_icons[permission.key];
                            return (
                                <div class="channel-overview-permission">
                                    <Icon class="channel-overview-permission-icon" />
                                    <dt>{permission.label}</dt>
                                    <dd dir="auto">{permission.holders}</dd>
                                </div>
                            );
                        }}
                    </For>
                </dl>
                <a
                    class="channel-overview-link"
                    href={permissions_url()}
                    onClick={open_permissions}
                >
                    <span>{$t({defaultMessage: "All permissions"})}</span>
                    <ChevronRightIcon class="channel-overview-link-icon" />
                </a>
            </SettingsSubsection>
            <p class="channel-settings-creation">
                <CreationDetails
                    creator_id={props.channel.creator_id}
                    date_created={props.channel.date_created}
                />{" "}
                {$t(
                    {defaultMessage: "Channel ID: {channel_id}."},
                    {channel_id: props.channel.stream_id},
                )}
            </p>
        </div>
    );
}
