// The fields a channel's settings and the form for a new channel
// share, from zulip/zulip's
// web/templates/stream_settings/channel_permissions.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {channel_topics_policy_schema} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {
    SettingsField,
    SettingsFieldError,
    SettingsSelect,
    SettingsTextInput,
} from "../settings/settings_controls.tsx";
import {UpgradeBanner} from "../settings/upgrade_banner.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelTopicsPolicy} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import type {RetentionChoice} from "./channel_settings_data.ts";
import {
    realm_message_retention_days,
    retention_choice_schema,
    retention_request_value,
} from "./channel_settings_data.ts";

export function AdministratorsTip(): JSX.Element {
    return (
        <p class="channel-settings-hint">
            {$t({
                defaultMessage:
                    "Organization administrators can administer certain aspects of all channels.",
            })}
        </p>
    );
}

// The label of can_subscribe_group, as
// stream_can_subscribe_group_label.hbs.
export function CanSubscribeLabel(props: {is_private: boolean}): JSX.Element {
    return (
        <>
            {$t({defaultMessage: "Who can subscribe to this channel"})}
            <Show when={!props.is_private}>
                {" "}
                <span class="settings-label-note">
                    (
                    {$t({
                        defaultMessage:
                            "everyone except guests can subscribe to any public channel",
                    })}
                    )
                </span>
            </Show>
        </>
    );
}

// The server refuses a protected history together with a limit on who
// may start topics, whose names would tell of topics that subscribers
// cannot see. So each of the two is disabled while the other is set,
// for these reasons.
export function history_needs_topics_reason(): string {
    return $t({
        defaultMessage:
            "This setting can be changed only in channels where everyone including guests can start new topics.",
    });
}

export function topics_need_history_reason(): string {
    return $t({
        defaultMessage:
            "This setting can be changed only in channels where subscribers can view messages sent before they joined.",
    });
}

// Whether messages may go to the channel's topic without a name.
export function TopicsPolicyField(props: {
    id: string;
    value: ChannelTopicsPolicy;
    disabled: boolean;
    on_change: (value: ChannelTopicsPolicy) => void;
}): JSX.Element {
    const {state} = use_app();
    const empty_topic_name = (): string => get_final_topic_display_name("", state.realm);
    const options = createMemo(() => {
        const allow = $t(
            {defaultMessage: "Allow “{empty_topic_name}”"},
            {empty_topic_name: empty_topic_name()},
        );
        const disable = $t(
            {defaultMessage: "No “{empty_topic_name}” topic"},
            {empty_topic_name: empty_topic_name()},
        );
        return [
            {
                value: "inherit",
                label: $t(
                    {defaultMessage: "Organization default ({org_level_topics_policy})"},
                    {
                        org_level_topics_policy:
                            state.realm.realm_topics_policy === "allow_empty_topic"
                                ? allow
                                : disable,
                    },
                ),
            },
            {value: "allow_empty_topic", label: allow},
            {value: "disable_empty_topic", label: disable},
            ...(state.realm.zulip_feature_level >= 404
                ? [
                      {
                          value: "empty_topic_only",
                          label: $t(
                              {defaultMessage: "Only “{empty_topic_name}” topic allowed"},
                              {empty_topic_name: empty_topic_name()},
                          ),
                      },
                  ]
                : []),
        ];
    });
    return (
        <SettingsField
            label={$t(
                {defaultMessage: "Allow posting to the “{empty_topic_name}” topic?"},
                {empty_topic_name: empty_topic_name()},
            )}
            for_id={props.id}
        >
            <SettingsSelect
                id={props.id}
                value={props.value}
                options={options()}
                disabled={props.disabled}
                on_change={(value) => {
                    props.on_change(channel_topics_policy_schema.parse(value));
                }}
            />
        </SettingsField>
    );
}

export function retention_days_error(): string {
    return $t({defaultMessage: "Enter a whole number of days above 0."});
}

export function MessageRetentionField(props: {
    id: string;
    choice: RetentionChoice;
    custom_days: string;
    disabled: boolean;
    on_choice_change: (choice: RetentionChoice) => void;
    on_custom_days_change: (days: string) => void;
}): JSX.Element {
    const {state} = use_app();
    const custom_id = (): string => `${props.id}_custom`;
    const realm_retention_text = (): string => {
        const days = realm_message_retention_days(state);
        return days === -1
            ? $t({defaultMessage: "(forever)"})
            : $t(
                  {defaultMessage: "({message_retention_days} days)"},
                  {message_retention_days: days},
              );
    };
    const is_invalid = (): boolean =>
        props.custom_days !== "" &&
        retention_request_value(props.choice, props.custom_days) === undefined;
    return (
        <>
            <SettingsField
                label={$t({defaultMessage: "Message retention period"})}
                for_id={props.id}
                help_url="/help/message-retention-policy"
            >
                <UpgradeBanner />
                <SettingsSelect
                    id={props.id}
                    value={props.choice}
                    options={[
                        {
                            value: "realm_default",
                            label: $t(
                                {
                                    defaultMessage:
                                        "Organization default {org_level_message_retention_setting}",
                                },
                                {org_level_message_retention_setting: realm_retention_text()},
                            ),
                        },
                        {value: "unlimited", label: $t({defaultMessage: "Retain forever"})},
                        {value: "custom_period", label: $t({defaultMessage: "Custom"})},
                    ]}
                    disabled={props.disabled}
                    on_change={(value) => {
                        props.on_choice_change(retention_choice_schema.parse(value));
                    }}
                />
            </SettingsField>
            <Show when={props.choice === "custom_period"}>
                <SettingsField
                    label={$t({defaultMessage: "Retention period (days)"})}
                    for_id={custom_id()}
                >
                    <SettingsTextInput
                        id={custom_id()}
                        value={props.custom_days}
                        disabled={props.disabled}
                        on_input={props.on_custom_days_change}
                    />
                    <Show when={is_invalid()}>
                        <SettingsFieldError>{retention_days_error()}</SettingsFieldError>
                    </Show>
                </SettingsField>
            </Show>
        </>
    );
}
