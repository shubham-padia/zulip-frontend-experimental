// The "Permissions" tab of a channel's settings, as zulip/zulip's
// web/templates/stream_settings/channel_permissions.hbs with
// stream_edit.ts and stream_ui_updates.ts (Apache-2.0): who may
// access, post to, moderate and administer the channel. Each
// subsection saves its changes together, with one PATCH
// /streams/{id}.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import {group_setting_value_schema} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {GroupSettingPicker} from "../settings/controls/group_setting_picker.tsx";
import {rich_t} from "../settings/controls/rich_message.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {normalize_group_setting_value} from "../settings/realm_settings_data.ts";
import type {PendingChanges} from "../settings/settings_controls.tsx";
import {
    HelpLink,
    SaveDiscardButtons,
    SettingsBanner,
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
    create_pending_changes,
} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_channel} from "../state/initial_state.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {ChannelInfo, ChannelTopicsPolicy, GroupSettingValue} from "../state/types.ts";

import {ChannelAdminOnlyTip} from "./channel_admin_only_tip.tsx";
import type {ChannelPrivacy} from "./channel_permissions.ts";
import {
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
    can_set_realm_limited_setting,
} from "./channel_permissions.ts";
import type {ChannelGroupSettingName, RetentionChoice} from "./channel_settings_data.ts";
import {
    can_set_message_retention,
    channel_permission_config,
    channel_privacy,
    channel_privacy_options,
    is_default_channel,
    privacy_request_data,
    realm_message_retention_days,
    retention_choice,
    retention_request_value,
} from "./channel_settings_data.ts";

const group_setting_names: readonly ChannelGroupSettingName[] = [
    "can_subscribe_group",
    "can_add_subscribers_group",
    "can_remove_subscribers_group",
    "can_send_message_group",
    "can_create_topic_group",
    "can_move_messages_within_channel_group",
    "can_move_messages_out_of_channel_group",
    "can_resolve_topics_group",
    "can_delete_any_message_group",
    "can_delete_own_message_group",
    "can_administer_channel_group",
];

const privacy_schema = z.enum(["public", "private", "web_public"]);
const topics_policy_schema = z.enum([
    "inherit",
    "allow_empty_topic",
    "disable_empty_topic",
    "empty_topic_only",
]);
const retention_choice_schema = z.enum(["realm_default", "unlimited", "custom_period"]);

// The PATCH parameters of the group settings among a subsection's
// changes, each as {new, old}.
function group_setting_params(
    changes: Record<string, unknown>,
    channel: ChannelInfo,
): Record<string, {new: GroupSettingValue; old: GroupSettingValue}> {
    const params: Record<string, {new: GroupSettingValue; old: GroupSettingValue}> = {};
    for (const name of group_setting_names) {
        const parsed = group_setting_value_schema.safeParse(changes[name]);
        if (parsed.success) {
            params[name] = {new: parsed.data, old: channel[name]};
        }
    }
    return params;
}

function GroupSettingField(props: {
    channel: ChannelInfo;
    pending: PendingChanges;
    name: ChannelGroupSettingName;
    label: JSX.Element;
    // For screen readers, when the label is more than text.
    text_label: string;
    help_url?: string;
    disabled: boolean;
    // Why the setting is disabled, as its tooltip.
    disabled_reason?: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    // In the form the picker gives, so that a value compares equal to
    // the server's whenever it shows the same pills.
    const server_value = (): GroupSettingValue =>
        normalize_group_setting_value(props.channel[props.name], state);
    const value = (): GroupSettingValue =>
        props.pending.value(props.name, server_value, group_setting_value_schema);
    const id = (): string => `id_${props.name}`;
    return (
        <div
            class="settings-field channel-settings-group-field"
            data-tooltip={props.disabled ? props.disabled_reason : undefined}
        >
            <div class="settings-field-label-row">
                <label class="settings-field-label" for={id()}>
                    {props.label}
                </label>
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
            </div>
            <GroupSettingPicker
                id={id()}
                label={props.text_label}
                value={value()}
                config={channel_permission_config(state, props.name)}
                waiting_period_threshold={
                    read_setting(
                        state.settings_data,
                        "realm_waiting_period_threshold",
                        z.number(),
                    ) ?? 0
                }
                disabled={props.disabled}
                placeholder={
                    props.disabled
                        ? $t({defaultMessage: "Nobody"})
                        : $t({defaultMessage: "Add roles, groups or users"})
                }
                on_change={(next) => {
                    props.pending.set(props.name, next, server_value());
                }}
            />
        </div>
    );
}

export function ChannelPermissionsTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions, account} = use_app();
    const subscription = create_pending_changes();
    const messaging = create_pending_changes();
    const moderation = create_pending_changes();
    const administrative = create_pending_changes();

    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const may_edit_content = (): boolean =>
        can_change_permissions_requiring_content_access(state, props.channel);
    const feature_level = (): number => state.realm.zulip_feature_level;

    const everyone_group_id = createMemo(
        () =>
            Object.values(state.user_groups).find(
                (group) => group.is_system_group && group.name === "role:everyone",
            )?.id,
    );

    // Subscription management.
    const server_privacy = (): ChannelPrivacy => channel_privacy(props.channel);
    const privacy = (): ChannelPrivacy =>
        subscription.value("privacy", server_privacy, privacy_schema);
    const is_private = (): boolean => privacy() === "private";
    const history = (): boolean =>
        !is_private() ||
        subscription.value(
            "history_public_to_subscribers",
            () => props.channel.history_public_to_subscribers,
            z.boolean(),
        );
    // As the web app, private channels whose history is protected
    // need everyone to be able to start topics before it is shared.
    const history_needs_topics_permission = (): boolean =>
        is_private() &&
        feature_level() >= 441 &&
        props.channel.can_create_topic_group !== everyone_group_id();
    const history_disabled = (): boolean =>
        !may_edit_content() || !is_private() || history_needs_topics_permission();
    const server_default = (): boolean => is_default_channel(state, props.channel.stream_id);
    const is_default = (): boolean =>
        !is_private() && subscription.value("is_default_stream", server_default, z.boolean());
    const privacy_options = createMemo(() =>
        channel_privacy_options(state, props.channel).map((value) => ({
            value,
            label: privacy_label(value),
        })),
    );
    const losing_access = (): boolean =>
        !props.channel.invite_only && is_private() && !is_subscribed_channel(props.channel);

    // As stream_edit.ts, which asks before a private channel becomes
    // public or web-public.
    const opens_private_channel = (): boolean => props.channel.invite_only && !is_private();
    const [confirming_access, set_confirming_access] = createSignal<{
        save: () => Promise<void>;
    }>();

    async function subscribe(): Promise<void> {
        try {
            await actions.subscribe_to_channel(props.channel.stream_id);
        } catch {
            // The banner stays, and the user may try again.
        }
    }

    async function save_subscription(changes: Record<string, unknown>): Promise<void> {
        const params: Record<string, unknown> = group_setting_params(changes, props.channel);
        if (
            Object.hasOwn(changes, "privacy") ||
            Object.hasOwn(changes, "history_public_to_subscribers")
        ) {
            Object.assign(params, privacy_request_data(privacy(), history()));
        }
        if (Object.hasOwn(changes, "is_default_stream") || (is_private() && server_default())) {
            params["is_default_stream"] = is_default();
        }
        await update_channel(account, props.channel.stream_id, params);
    }

    // Messaging permissions.
    const empty_topic_name = (): string => state.realm.realm_empty_topic_display_name;
    const topics_policy = (): ChannelTopicsPolicy =>
        messaging.value("topics_policy", () => props.channel.topics_policy, topics_policy_schema);
    const topics_policy_options = createMemo(() => {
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
            ...(feature_level() >= 404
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

    // The server refuses the policy while the channel has other
    // topics, so say so before saving, as the web app.
    const has_other_topics = createMemo(
        () =>
            topics_policy() === "empty_topic_only" &&
            props.channel.topics_policy !== "empty_topic_only" &&
            (state.topics[props.channel.stream_id] ?? []).some(({topic}) => topic !== ""),
    );

    // Message retention.
    const server_retention = (): RetentionChoice =>
        retention_choice(props.channel.message_retention_days);
    const retention = (): RetentionChoice =>
        administrative.value("retention_choice", server_retention, retention_choice_schema);
    const server_custom_days = (): string =>
        props.channel.message_retention_days !== null && props.channel.message_retention_days > 0
            ? String(props.channel.message_retention_days)
            : "";
    const custom_days = (): string =>
        administrative.value("retention_days", server_custom_days, z.string());
    const retention_invalid = (): boolean =>
        retention() === "custom_period" &&
        retention_request_value(retention(), custom_days()) === undefined;
    const realm_retention_text = (): string => {
        const days = realm_message_retention_days(state);
        return days === -1
            ? $t({defaultMessage: "(forever)"})
            : $t(
                  {defaultMessage: "({message_retention_days} days)"},
                  {message_retention_days: days},
              );
    };

    async function save_administrative(changes: Record<string, unknown>): Promise<void> {
        const params: Record<string, unknown> = group_setting_params(changes, props.channel);
        if (
            Object.hasOwn(changes, "retention_choice") ||
            Object.hasOwn(changes, "retention_days")
        ) {
            const value = retention_request_value(retention(), custom_days());
            if (value === undefined) {
                throw new Error("Invalid retention period");
            }
            params["message_retention_days"] = value;
        }
        await update_channel(account, props.channel.stream_id, params);
    }

    const may_set_delete_policy = (): boolean =>
        can_set_realm_limited_setting(
            state,
            props.channel,
            "realm_can_set_delete_message_policy_group",
        );

    const group_field = (
        pending: PendingChanges,
        name: ChannelGroupSettingName,
        label: string,
        options: {disabled?: boolean; disabled_reason?: string; help_url?: string} = {},
    ): JSX.Element => (
        <GroupSettingField
            channel={props.channel}
            pending={pending}
            name={name}
            label={label}
            text_label={label}
            {...(options.help_url !== undefined && {help_url: options.help_url})}
            disabled={!may_edit() || options.disabled === true}
            disabled_reason={options.disabled_reason}
        />
    );

    return (
        <>
            <ChannelAdminOnlyTip channel={props.channel} />
            <Show when={confirming_access()}>
                {(confirming) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Confirm changing access permissions"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={confirming().save}
                        on_close={() => {
                            set_confirming_access(undefined);
                        }}
                    >
                        <p>
                            {$t({
                                defaultMessage:
                                    "This change will make this channel's entire message history accessible according to the new configuration.",
                            })}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
            <SettingsSubsection
                title={$t({defaultMessage: "Subscription management"})}
                status={
                    <SaveDiscardButtons
                        pending={subscription}
                        on_save={save_subscription}
                        confirm_save={
                            opens_private_channel()
                                ? (save) => {
                                      set_confirming_access({save});
                                  }
                                : undefined
                        }
                    />
                }
            >
                <Show when={losing_access()}>
                    <SettingsBanner variant="warning">
                        <p>
                            {$t({
                                defaultMessage:
                                    "You will lose access to content in this channel if you make it private. To keep access, subscribe or grant yourself permission to do so under Advanced configurations.",
                            })}
                        </p>
                        <SettingsButton
                            variant="quiet"
                            size="compact"
                            on_click={() => {
                                void subscribe();
                            }}
                        >
                            {$t({defaultMessage: "Subscribe"})}
                        </SettingsButton>
                    </SettingsBanner>
                </Show>
                <SettingsField
                    label={$t({defaultMessage: "Who can access this channel"})}
                    for_id="id_channel_privacy"
                    description={privacy_description(privacy())}
                    help_url="/help/channel-permissions"
                >
                    <SettingsSelect
                        id="id_channel_privacy"
                        value={privacy()}
                        options={privacy_options()}
                        disabled={!may_edit_content()}
                        on_change={(value) => {
                            subscription.set("privacy", value, server_privacy());
                        }}
                    />
                </SettingsField>
                <SettingsCheckbox
                    label={$t({
                        defaultMessage: "Subscribers can view messages sent before they joined",
                    })}
                    help_url="/help/channel-permissions#private-channels"
                    checked={history()}
                    disabled={history_disabled()}
                    disabled_reason={
                        history_needs_topics_permission()
                            ? $t({
                                  defaultMessage:
                                      "This setting can be changed only in channels where everyone including guests can start new topics.",
                              })
                            : undefined
                    }
                    on_change={(checked) => {
                        subscription.set(
                            "history_public_to_subscribers",
                            checked,
                            props.channel.history_public_to_subscribers,
                        );
                    }}
                />
                <SettingsCheckbox
                    label={$t({defaultMessage: "Default channel for new users"})}
                    help_url="/help/set-default-channels-for-new-users"
                    checked={is_default()}
                    disabled={!may_edit() || !is_organization_admin(state) || is_private()}
                    disabled_reason={
                        is_private()
                            ? $t({
                                  defaultMessage:
                                      "Private channels cannot be default channels for new users.",
                              })
                            : undefined
                    }
                    on_change={(checked) => {
                        subscription.set("is_default_stream", checked, server_default());
                    }}
                />
                <GroupSettingField
                    channel={props.channel}
                    pending={subscription}
                    name="can_subscribe_group"
                    text_label={$t({defaultMessage: "Who can subscribe to this channel"})}
                    label={
                        <>
                            {$t({defaultMessage: "Who can subscribe to this channel"})}
                            <Show when={!is_private()}>
                                {" "}
                                <i>
                                    (
                                    {$t({
                                        defaultMessage:
                                            "everyone except guests can subscribe to any public channel",
                                    })}
                                    )
                                </i>
                            </Show>
                        </>
                    }
                    disabled={!may_edit_content()}
                />
                {group_field(
                    subscription,
                    "can_add_subscribers_group",
                    $t({defaultMessage: "Who can subscribe anyone to this channel"}),
                    {disabled: !may_edit_content()},
                )}
                {group_field(
                    subscription,
                    "can_remove_subscribers_group",
                    $t({defaultMessage: "Who can unsubscribe anyone from this channel"}),
                )}
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Messaging permissions"})}
                status={
                    <SaveDiscardButtons
                        pending={messaging}
                        save_disabled={has_other_topics()}
                        on_save={async (changes) => {
                            const params: Record<string, unknown> = group_setting_params(
                                changes,
                                props.channel,
                            );
                            if (Object.hasOwn(changes, "topics_policy")) {
                                params["topics_policy"] = topics_policy();
                            }
                            await update_channel(account, props.channel.stream_id, params);
                        }}
                    />
                }
            >
                {group_field(
                    messaging,
                    "can_send_message_group",
                    $t({defaultMessage: "Who can post to this channel"}),
                    {help_url: "/help/channel-posting-policy"},
                )}
                <Show when={feature_level() >= 441}>
                    {group_field(
                        messaging,
                        "can_create_topic_group",
                        $t({defaultMessage: "Who can start new topics"}),
                        {
                            help_url: "/help/configure-who-can-start-new-topics",
                            disabled: !props.channel.history_public_to_subscribers,
                            ...(!props.channel.history_public_to_subscribers && {
                                disabled_reason: $t({
                                    defaultMessage:
                                        "This setting can be changed only in channels where subscribers can view messages sent before they joined.",
                                }),
                            }),
                        },
                    )}
                </Show>
                <Show when={feature_level() >= 392}>
                    <SettingsField
                        label={$t(
                            {defaultMessage: "Allow posting to the “{empty_topic_name}” topic?"},
                            {empty_topic_name: empty_topic_name()},
                        )}
                        for_id="id_topics_policy"
                    >
                        <SettingsSelect
                            id="id_topics_policy"
                            value={topics_policy()}
                            options={topics_policy_options()}
                            disabled={
                                !may_edit() ||
                                !can_set_realm_limited_setting(
                                    state,
                                    props.channel,
                                    "realm_can_set_topics_policy_group",
                                )
                            }
                            on_change={(value) => {
                                messaging.set("topics_policy", value, props.channel.topics_policy);
                                if (value === "empty_topic_only") {
                                    actions.load_channel_topics(props.channel.stream_id);
                                }
                            }}
                        />
                    </SettingsField>
                    <Show when={has_other_topics()}>
                        <SettingsBanner variant="danger">
                            {rich_t(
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
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Moderation permissions"})}
                status={
                    <SaveDiscardButtons
                        pending={moderation}
                        on_save={async (changes) =>
                            update_channel(
                                account,
                                props.channel.stream_id,
                                group_setting_params(changes, props.channel),
                            )
                        }
                    />
                }
            >
                {group_field(
                    moderation,
                    "can_move_messages_within_channel_group",
                    $t({defaultMessage: "Who can move messages inside this channel"}),
                )}
                {group_field(
                    moderation,
                    "can_move_messages_out_of_channel_group",
                    $t({defaultMessage: "Who can move messages out of this channel"}),
                )}
                <Show when={feature_level() >= 402}>
                    {group_field(
                        moderation,
                        "can_resolve_topics_group",
                        $t({defaultMessage: "Who can resolve topics in this channel"}),
                    )}
                </Show>
                {group_field(
                    moderation,
                    "can_delete_any_message_group",
                    $t({defaultMessage: "Who can delete any message in this channel"}),
                    {disabled: !may_set_delete_policy()},
                )}
                {group_field(
                    moderation,
                    "can_delete_own_message_group",
                    $t({defaultMessage: "Who can delete their own messages in this channel"}),
                    {disabled: !may_set_delete_policy()},
                )}
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Administrative permissions"})}
                status={
                    <SaveDiscardButtons pending={administrative} on_save={save_administrative} />
                }
            >
                <p class="channel-settings-hint">
                    {$t({
                        defaultMessage:
                            "Organization administrators can administer certain aspects of all channels.",
                    })}
                </p>
                {group_field(
                    administrative,
                    "can_administer_channel_group",
                    $t({defaultMessage: "Who can administer this channel"}),
                    {help_url: "/help/configure-who-can-administer-a-channel"},
                )}
                <SettingsField
                    label={$t({defaultMessage: "Message retention period"})}
                    for_id="id_message_retention_days"
                    help_url="/help/message-retention-policy"
                >
                    <SettingsSelect
                        id="id_message_retention_days"
                        value={retention()}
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
                        disabled={!may_edit() || !can_set_message_retention(state)}
                        on_change={(value) => {
                            administrative.set("retention_choice", value, server_retention());
                        }}
                    />
                </SettingsField>
                <Show when={retention() === "custom_period"}>
                    <SettingsField
                        label={$t({defaultMessage: "Retention period (days)"})}
                        for_id="id_message_retention_custom_days"
                    >
                        <SettingsTextInput
                            id="id_message_retention_custom_days"
                            value={custom_days()}
                            disabled={!may_edit() || !can_set_message_retention(state)}
                            on_input={(value) => {
                                administrative.set("retention_days", value, server_custom_days());
                            }}
                        />
                        <Show when={retention_invalid() && custom_days() !== ""}>
                            <p class="channel-settings-field-error">
                                {$t({defaultMessage: "Enter a whole number of days above 0."})}
                            </p>
                        </Show>
                    </SettingsField>
                </Show>
            </SettingsSubsection>
        </>
    );
}

function privacy_label(privacy: ChannelPrivacy): string {
    switch (privacy) {
        case "web_public":
            return $t({defaultMessage: "Web-public"});
        case "public":
            return $t({defaultMessage: "Public"});
    }
    return $t({defaultMessage: "Private"});
}

function privacy_description(privacy: ChannelPrivacy): string {
    switch (privacy) {
        case "web_public":
            return $t({defaultMessage: "Anyone on the internet can view"});
        case "public":
            return $t({defaultMessage: "Everyone except guests can view and join"});
    }
    return $t({defaultMessage: "Requires permission to view and join"});
}
