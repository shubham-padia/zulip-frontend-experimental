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
import {channel_topics_policy_schema, group_setting_value_schema} from "../api/register.ts";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";
import {GroupSettingPicker} from "../settings/controls/group_setting_picker.tsx";
import type {PickerTexts} from "../settings/controls/picker_texts.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {normalize_group_setting_value} from "../settings/realm_settings_data.ts";
import type {PendingChanges} from "../settings/settings_controls.tsx";
import {
    SaveDiscardButtons,
    SettingsBanner,
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    create_pending_changes,
} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_channel} from "../state/initial_state.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {ChannelInfo, ChannelTopicsPolicy, GroupSettingValue} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";

import {ChannelAdminOnlyTip} from "./channel_admin_only_tip.tsx";
import type {ChannelPrivacy} from "./channel_permissions.ts";
import {
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
    can_set_realm_limited_setting,
} from "./channel_permissions.ts";
import {
    AdministratorsTip,
    CanSubscribeLabel,
    MessageRetentionField,
    TopicsPolicyField,
    history_needs_topics_reason,
    topics_need_history_reason,
} from "./channel_setting_fields.tsx";
import type {ChannelGroupSettingName, RetentionChoice} from "./channel_settings_data.ts";
import {
    can_set_message_retention,
    channel_create_topic_feature_level,
    channel_permission_config,
    channel_privacy,
    channel_privacy_options,
    channel_topics_policy_feature_level,
    everyone_can_create_topics,
    is_default_channel,
    privacy_request_data,
    retention_choice,
    retention_choice_schema,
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
    on_text_change: (has_text: boolean) => void;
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
                on_text_change={props.on_text_change}
            />
        </div>
    );
}

export function ChannelPermissionsTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions, account} = use_app();
    const subscription = create_pending_changes("subscription");
    const messaging = create_pending_changes("messaging");
    const moderation = create_pending_changes("moderation");
    const administrative = create_pending_changes("administrative");
    const subscription_texts = create_picker_texts();
    const messaging_texts = create_picker_texts();
    const moderation_texts = create_picker_texts();
    const administrative_texts = create_picker_texts();

    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const may_edit_content = (): boolean =>
        can_change_permissions_requiring_content_access(state, props.channel);
    const feature_level = (): number => state.realm.zulip_feature_level;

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
    // As the web app, this follows both the saved value and an unsaved
    // one, since each section saves on its own.
    const history_needs_topics_permission = (): boolean =>
        is_private() &&
        feature_level() >= channel_create_topic_feature_level &&
        !(
            everyone_can_create_topics(state, props.channel.can_create_topic_group) &&
            everyone_can_create_topics(
                state,
                messaging.value(
                    "can_create_topic_group",
                    () => props.channel.can_create_topic_group,
                    group_setting_value_schema,
                ),
            )
        );
    const is_history_protected = (): boolean =>
        !props.channel.history_public_to_subscribers || !history();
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
        messaging.value(
            "topics_policy",
            () => props.channel.topics_policy,
            channel_topics_policy_schema,
        );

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
        texts: PickerTexts,
        name: ChannelGroupSettingName,
        label: string,
        options: {disabled?: () => boolean; help_url?: string} = {},
    ): JSX.Element => (
        <GroupSettingField
            channel={props.channel}
            pending={pending}
            on_text_change={texts.on_text_change(name)}
            name={name}
            label={label}
            text_label={label}
            {...(options.help_url !== undefined && {help_url: options.help_url})}
            disabled={!may_edit() || options.disabled?.() === true}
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
                        save_disabled={subscription_texts.any()}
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
                            ? history_needs_topics_reason()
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
                    on_text_change={subscription_texts.on_text_change("can_subscribe_group")}
                    name="can_subscribe_group"
                    text_label={$t({defaultMessage: "Who can subscribe to this channel"})}
                    label={<CanSubscribeLabel is_private={is_private()} />}
                    disabled={!may_edit_content()}
                />
                {group_field(
                    subscription,
                    subscription_texts,
                    "can_add_subscribers_group",
                    $t({defaultMessage: "Who can subscribe anyone to this channel"}),
                    {disabled: () => !may_edit_content()},
                )}
                {group_field(
                    subscription,
                    subscription_texts,
                    "can_remove_subscribers_group",
                    $t({defaultMessage: "Who can unsubscribe anyone from this channel"}),
                )}
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Messaging permissions"})}
                status={
                    <SaveDiscardButtons
                        pending={messaging}
                        save_disabled={has_other_topics() || messaging_texts.any()}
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
                    messaging_texts,
                    "can_send_message_group",
                    $t({defaultMessage: "Who can post to this channel"}),
                    {help_url: "/help/channel-posting-policy"},
                )}
                <Show when={feature_level() >= channel_create_topic_feature_level}>
                    <GroupSettingField
                        channel={props.channel}
                        pending={messaging}
                        on_text_change={messaging_texts.on_text_change("can_create_topic_group")}
                        name="can_create_topic_group"
                        label={$t({defaultMessage: "Who can start new topics"})}
                        text_label={$t({defaultMessage: "Who can start new topics"})}
                        help_url="/help/configure-who-can-start-new-topics"
                        disabled={!may_edit() || is_history_protected()}
                        disabled_reason={
                            is_history_protected() ? topics_need_history_reason() : undefined
                        }
                    />
                </Show>
                <Show when={feature_level() >= channel_topics_policy_feature_level}>
                    <TopicsPolicyField
                        id="id_topics_policy"
                        value={topics_policy()}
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
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Moderation permissions"})}
                status={
                    <SaveDiscardButtons
                        pending={moderation}
                        save_disabled={moderation_texts.any()}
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
                    moderation_texts,
                    "can_move_messages_within_channel_group",
                    $t({defaultMessage: "Who can move messages inside this channel"}),
                )}
                {group_field(
                    moderation,
                    moderation_texts,
                    "can_move_messages_out_of_channel_group",
                    $t({defaultMessage: "Who can move messages out of this channel"}),
                )}
                <Show when={feature_level() >= 402}>
                    {group_field(
                        moderation,
                        moderation_texts,
                        "can_resolve_topics_group",
                        $t({defaultMessage: "Who can resolve topics in this channel"}),
                    )}
                </Show>
                {group_field(
                    moderation,
                    moderation_texts,
                    "can_delete_any_message_group",
                    $t({defaultMessage: "Who can delete any message in this channel"}),
                    {disabled: () => !may_set_delete_policy()},
                )}
                {group_field(
                    moderation,
                    moderation_texts,
                    "can_delete_own_message_group",
                    $t({defaultMessage: "Who can delete their own messages in this channel"}),
                    {disabled: () => !may_set_delete_policy()},
                )}
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Administrative permissions"})}
                status={
                    <SaveDiscardButtons
                        pending={administrative}
                        save_disabled={administrative_texts.any()}
                        on_save={save_administrative}
                    />
                }
            >
                <AdministratorsTip />
                {group_field(
                    administrative,
                    administrative_texts,
                    "can_administer_channel_group",
                    $t({defaultMessage: "Who can administer this channel"}),
                    {help_url: "/help/configure-who-can-administer-a-channel"},
                )}
                <MessageRetentionField
                    id="id_message_retention_days"
                    choice={retention()}
                    custom_days={custom_days()}
                    disabled={!may_edit() || !can_set_message_retention(state)}
                    on_choice_change={(choice) => {
                        administrative.set("retention_choice", choice, server_retention());
                    }}
                    on_custom_days_change={(days) => {
                        administrative.set("retention_days", days, server_custom_days());
                    }}
                />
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
