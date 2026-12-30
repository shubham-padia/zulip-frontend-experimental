// How a channel's messages are organized and how long they are kept,
// among its permissions.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import {channel_topics_policy_schema} from "../api/register.ts";
import {$t} from "../i18n.ts";
import type {PendingChanges} from "../settings/pending_changes.tsx";
import {SettingsBanner, SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, ChannelInfo, ChannelTopicsPolicy} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {get_final_topic_display_name} from "../topics.ts";

import {
    can_change_permissions_requiring_metadata_access,
    can_set_realm_limited_setting,
} from "./channel_permissions.ts";
import {MessageRetentionField, TopicsPolicyField} from "./channel_setting_fields.tsx";
import type {RetentionChoice} from "./channel_settings_data.ts";
import {
    can_set_message_retention,
    channel_topics_policy_feature_level,
    retention_choice,
    retention_choice_schema,
    retention_request_value,
} from "./channel_settings_data.ts";

export function shown_topics_policy(
    channel: ChannelInfo,
    pending: PendingChanges,
): ChannelTopicsPolicy {
    return pending.value(
        "topics_policy",
        () => channel.topics_policy,
        channel_topics_policy_schema,
    );
}

function shown_retention(
    channel: ChannelInfo,
    pending: PendingChanges,
): {choice: RetentionChoice; custom_days: string} {
    return {
        choice: pending.value(
            "retention_choice",
            () => retention_choice(channel.message_retention_days),
            retention_choice_schema,
        ),
        custom_days: pending.value("retention_days", () => saved_custom_days(channel), z.string()),
    };
}

function saved_custom_days(channel: ChannelInfo): string {
    const days = channel.message_retention_days;
    return days !== null && days > 0 ? String(days) : "";
}

// The server refuses the policy while the channel has other topics, so
// say so before saving, as the web app.
export function has_topics_against_policy(
    state: Pick<AppState, "topics">,
    channel: ChannelInfo,
    pending: PendingChanges,
): boolean {
    return (
        shown_topics_policy(channel, pending) === "empty_topic_only" &&
        channel.topics_policy !== "empty_topic_only" &&
        (state.topics[channel.stream_id] ?? []).some(({topic}) => topic !== "")
    );
}

// What saving sends for the settings here.
export function other_permission_params(
    changes: Record<string, unknown>,
    channel: ChannelInfo,
    pending: PendingChanges,
): Record<string, unknown> {
    const params: Record<string, unknown> = {};
    if (Object.hasOwn(changes, "topics_policy")) {
        params["topics_policy"] = shown_topics_policy(channel, pending);
    }
    if (Object.hasOwn(changes, "retention_choice") || Object.hasOwn(changes, "retention_days")) {
        const {choice, custom_days} = shown_retention(channel, pending);
        const value = retention_request_value(choice, custom_days);
        if (value === undefined) {
            throw new Error("Invalid retention period");
        }
        params["message_retention_days"] = value;
    }
    return params;
}

export function ChannelOtherPermissions(props: {
    channel: ChannelInfo;
    pending: PendingChanges;
}): JSX.Element {
    const {state, actions} = use_app();
    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const empty_topic_name = (): string => get_final_topic_display_name("", state.realm);
    const has_other_topics = (): boolean =>
        has_topics_against_policy(state, props.channel, props.pending);
    const retention = (): ReturnType<typeof shown_retention> =>
        shown_retention(props.channel, props.pending);

    return (
        <SettingsSubsection title={$t({defaultMessage: "Topics and message retention"})}>
            <Show when={state.realm.zulip_feature_level >= channel_topics_policy_feature_level}>
                <TopicsPolicyField
                    id="id_topics_policy"
                    value={shown_topics_policy(props.channel, props.pending)}
                    disabled={
                        !may_edit() ||
                        !can_set_realm_limited_setting(
                            state,
                            props.channel,
                            "realm_can_set_topics_policy_group",
                        )
                    }
                    on_change={(value) => {
                        props.pending.set("topics_policy", value, props.channel.topics_policy);
                        if (value === "empty_topic_only") {
                            actions.load_channel_topics(props.channel.stream_id);
                        }
                    }}
                />
                <Show when={has_other_topics()}>
                    <SettingsBanner variant="danger">
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "To enable this configuration, all messages in this channel must be in the <i>{empty_topic_name}</i> topic. Consider <z-link-rename>renaming</z-link-rename> other topics to <i>{empty_topic_name}</i>.",
                            },
                            {
                                empty_topic_name: empty_topic_name(),
                                i: (chunks) => <i>{chunks}</i>,
                                "z-link-rename": (chunks) => (
                                    <a
                                        href={`${state.realm.realm_url}/help/rename-a-topic`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {chunks}
                                    </a>
                                ),
                            },
                        )}
                    </SettingsBanner>
                </Show>
            </Show>
            <MessageRetentionField
                id="id_message_retention_days"
                choice={retention().choice}
                custom_days={retention().custom_days}
                disabled={!may_edit() || !can_set_message_retention(state)}
                on_choice_change={(choice) => {
                    props.pending.set(
                        "retention_choice",
                        choice,
                        retention_choice(props.channel.message_retention_days),
                    );
                }}
                on_custom_days_change={(days) => {
                    props.pending.set("retention_days", days, saved_custom_days(props.channel));
                }}
            />
        </SettingsSubsection>
    );
}
