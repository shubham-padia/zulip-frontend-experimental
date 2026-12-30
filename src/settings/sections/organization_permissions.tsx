// Organization settings / Organization permissions, as zulip/zulip's
// organization_permissions_admin.hbs and settings_org.ts
// (Apache-2.0): who may join, invite, create channels and groups,
// send direct messages, and edit, move and delete messages, and how
// calls are made. Owners may change everything; administrators all
// but joining the organization and who may manage groups and billing;
// others see the settings read-only.

import "./organization_settings.css";
import "../../controls/text_link.css";
import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {get_group_permission_setting_config} from "../../state/group_permission_settings.ts";
import {is_setting_group_empty} from "../../state/user_groups.ts";
import {create_picker_texts} from "../controls/picker_texts.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import {realm_group_setting_labels as labels} from "../realm_group_setting_labels.ts";
import {
    PLAN_TYPE_PLUS,
    PLAN_TYPE_SELF_HOSTED,
    realm_plan_type,
    user_has_billing_access,
} from "../realm_plan.ts";
import {system_group_options} from "../realm_settings_data.ts";
import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings_controls.tsx";
import {UpgradeBanner} from "../upgrade_banner.tsx";

import {CallSettings} from "./call_settings.tsx";
import {JoinSettings} from "./join_settings.tsx";
import {MessageDeletion, MessageEditing, MovingMessages} from "./message_permissions.tsx";
import {PermissionField, create_group_fields} from "./permission_fields.tsx";
import {
    AdminOnlyBanner,
    GroupSettingField,
    Italicized,
    RealmSubsection,
    create_realm_field,
    italic_tag,
    request_from_changes,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

export function OrganizationPermissions(): JSX.Element {
    return (
        <div class="realm-settings-section">
            <AdminOnlyBanner />
            <JoinSettings />
            <ChannelPermissions />
            <GroupPermissions />
            <DirectMessagePermissions />
            <MessageEditing />
            <MovingMessages />
            <MessageDeletion />
            <UserIdentity />
            <GuestSettings />
            <CallSettings />
            <OtherPermissions />
        </div>
    );
}

function ChannelPermissions(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("channel_permissions");
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_create_public_channel_group",
        "can_create_private_channel_group",
        "can_add_subscribers_group",
        "can_mention_many_users_group",
        "can_set_topics_policy_group",
    ]);
    const spectator_access = create_realm_field(
        pending,
        "enable_spectator_access",
        z.boolean(),
        false,
    );
    const web_public_group = create_realm_field(
        pending,
        "can_create_web_public_channel_group",
        z.number(),
        0,
    );
    const web_public_streams_enabled = use_realm_setting(
        "server_web_public_streams_enabled",
        z.boolean(),
        false,
    );
    const plan_is_not_limited = use_realm_setting("zulip_plan_is_not_limited", z.boolean(), true);
    const waiting_period = use_realm_setting("realm_waiting_period_threshold", z.number(), 0);
    const web_public_config = createMemo(() =>
        get_group_permission_setting_config("can_create_web_public_channel_group", "realm", state),
    );
    const topics_policy_label = (): string =>
        $t(
            {
                defaultMessage:
                    "Who can configure the per-channel <i>general chat</i> topic configuration <i>(also requires being a channel administrator)</i>",
            },
            {i: italic_tag},
        );

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Channel permissions"})}
            help_url={help_url("channel-permissions")}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() =>
                request_from_changes(pending, {
                    ...groups.converters,
                    can_create_web_public_channel_group: () => ({
                        can_create_web_public_channel_group: {
                            new: web_public_group.value(),
                            old: web_public_group.server(),
                        },
                    }),
                })
            }
        >
            <PermissionField
                name="can_create_public_channel_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <UpgradeBanner />
            <SettingsCheckbox
                label={$t({
                    defaultMessage:
                        "Allow creating web-public channels (visible to anyone on the Internet)",
                })}
                help_url={help_url("public-access-option")}
                checked={spectator_access.value()}
                disabled={!can_edit() || !web_public_streams_enabled() || !plan_is_not_limited()}
                on_change={spectator_access.set}
            />
            <Show
                when={
                    web_public_streams_enabled() &&
                    plan_is_not_limited() &&
                    spectator_access.value() &&
                    web_public_config()
                }
            >
                {(config) => (
                    <SettingsField
                        label={labels.can_create_web_public_channel_group()}
                        for_id="id_realm_can_create_web_public_channel_group"
                    >
                        <SettingsSelect
                            id="id_realm_can_create_web_public_channel_group"
                            value={String(web_public_group.value())}
                            options={system_group_options(state, config(), waiting_period())}
                            disabled={!can_edit()}
                            on_change={(value) => {
                                web_public_group.set(Number.parseInt(value, 10));
                            }}
                        />
                    </SettingsField>
                )}
            </Show>
            <PermissionField
                name="can_create_private_channel_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="can_add_subscribers_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="can_mention_many_users_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
                help_url={help_url("restrict-wildcard-mentions")}
            />
            <GroupSettingField
                name="can_set_topics_policy_group"
                label={<Italicized text={topics_policy_label()} />}
                label_text={topics_policy_label().replaceAll("\0", "")}
                field={groups.field("can_set_topics_policy_group")}
                can_edit={can_edit()}
                help_url={help_url("require-topics")}
                on_text_change={texts.on_text_change("can_set_topics_policy_group")}
            />
        </RealmSubsection>
    );
}

function GroupPermissions(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("group_permissions");
    const texts = create_picker_texts();
    const groups = create_group_fields(pending, ["can_manage_all_groups", "can_create_groups"]);
    const plan_is_not_limited = use_realm_setting("zulip_plan_is_not_limited", z.boolean(), true);
    // Both are owner-only settings.
    const can_edit = (): boolean => permissions.is_owner();
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Group permissions"})}
            help_url={help_url("manage-user-groups")}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() => request_from_changes(pending, groups.converters)}
        >
            <PermissionField
                name="can_manage_all_groups"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <UpgradeBanner />
            <PermissionField
                name="can_create_groups"
                groups={groups}
                texts={texts}
                can_edit={can_edit() && plan_is_not_limited()}
            />
        </RealmSubsection>
    );
}

function DirectMessagePermissions(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("direct_message_permissions");
    const texts = create_picker_texts();
    const groups = create_group_fields(pending, [
        "direct_message_permission_group",
        "direct_message_initiator_group",
    ]);
    const can_edit = (): boolean => permissions.is_admin();
    // No one may start a conversation no one may authorize.
    const initiator_disabled = (): boolean =>
        is_setting_group_empty(groups.field("direct_message_permission_group").value(), state);
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Direct message permissions"})}
            help_url={help_url("restrict-direct-messages")}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() => request_from_changes(pending, groups.converters)}
        >
            <PermissionField
                name="direct_message_permission_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="direct_message_initiator_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit() && !initiator_disabled()}
            />
        </RealmSubsection>
    );
}

function UserIdentity(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("user_identity");
    const can_edit = (): boolean => permissions.is_admin();
    const unique_names = create_realm_field(pending, "require_unique_names", z.boolean(), false);
    const name_changes = create_realm_field(pending, "name_changes_disabled", z.boolean(), false);
    const email_changes = create_realm_field(pending, "email_changes_disabled", z.boolean(), false);
    const avatar_changes = create_realm_field(
        pending,
        "avatar_changes_disabled",
        z.boolean(),
        false,
    );
    // The server's own settings can turn these off for everyone.
    const server_name_changes_disabled = use_realm_setting(
        "server_name_changes_disabled",
        z.boolean(),
        false,
    );
    const server_avatar_changes_disabled = use_realm_setting(
        "server_avatar_changes_disabled",
        z.boolean(),
        false,
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "User identity"})}
            help_url={help_url("restrict-name-and-email-changes")}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <SettingsCheckbox
                label={$t({defaultMessage: "Require unique names"})}
                checked={unique_names.value()}
                disabled={!can_edit()}
                on_change={unique_names.set}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Prevent users from changing their name"})}
                checked={name_changes.value() || server_name_changes_disabled()}
                disabled={!can_edit() || server_name_changes_disabled()}
                on_change={name_changes.set}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Prevent users from changing their email address"})}
                checked={email_changes.value()}
                disabled={!can_edit()}
                on_change={email_changes.set}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Prevent users from changing their avatar"})}
                checked={avatar_changes.value() || server_avatar_changes_disabled()}
                disabled={!can_edit() || server_avatar_changes_disabled()}
                on_change={avatar_changes.set}
            />
        </RealmSubsection>
    );
}

function GuestSettings(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("guests");
    const can_edit = (): boolean => permissions.is_admin();
    const guest_indicator = create_realm_field(
        pending,
        "enable_guest_user_indicator",
        z.boolean(),
        true,
    );
    const guest_dm_warning = create_realm_field(
        pending,
        "enable_guest_user_dm_warning",
        z.boolean(),
        true,
    );
    const access_group = create_realm_field(pending, "can_access_all_users_group", z.number(), 0);
    const waiting_period = use_realm_setting("realm_waiting_period_threshold", z.number(), 0);
    const plan_allows_access_setting = (): boolean => {
        const plan_type = realm_plan_type(state.settings_data);
        return plan_type === PLAN_TYPE_PLUS || plan_type === PLAN_TYPE_SELF_HOSTED;
    };
    const plan_note = (): string | undefined => {
        if (!permissions.is_admin() || plan_allows_access_setting()) {
            return undefined;
        }
        return user_has_billing_access(state)
            ? $t({
                  defaultMessage:
                      "This feature is available on Zulip Cloud Plus. Upgrade to access.",
              })
            : $t({defaultMessage: "This feature is available on Zulip Cloud Plus."});
    };
    const access_config = createMemo(() =>
        get_group_permission_setting_config("can_access_all_users_group", "realm", state),
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Guests"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() =>
                request_from_changes(pending, {
                    can_access_all_users_group: () => ({
                        can_access_all_users_group: {
                            new: access_group.value(),
                            old: access_group.server(),
                        },
                    }),
                })
            }
        >
            <SettingsCheckbox
                label={$t({defaultMessage: "Display “(guest)” after names of guest users"})}
                checked={guest_indicator.value()}
                disabled={!can_edit()}
                on_change={guest_indicator.set}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Warn when composing a DM to a guest"})}
                checked={guest_dm_warning.value()}
                disabled={!can_edit()}
                on_change={guest_dm_warning.set}
            />
            <Show when={access_config()}>
                {(config) => (
                    <SettingsField
                        label={labels.can_access_all_users_group()}
                        for_id="id_realm_can_access_all_users_group"
                        help_url={help_url(
                            "guest-users#configure-whether-guests-can-see-all-other-users",
                        )}
                    >
                        <div data-tooltip={plan_note()}>
                            <SettingsSelect
                                id="id_realm_can_access_all_users_group"
                                value={String(access_group.value())}
                                options={system_group_options(state, config(), waiting_period())}
                                disabled={!can_edit() || !plan_allows_access_setting()}
                                on_change={(value) => {
                                    access_group.set(Number.parseInt(value, 10));
                                }}
                            />
                        </div>
                    </SettingsField>
                )}
            </Show>
        </RealmSubsection>
    );
}

function OtherPermissions(): JSX.Element {
    const permissions = use_realm_permissions();
    const pending = create_pending_changes("other_permissions");
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_summarize_topics_group",
        "can_create_write_only_bots_group",
        "can_create_bots_group",
        "can_add_custom_emoji_group",
    ]);
    const can_summarize = use_realm_setting("server_can_summarize_topics", z.boolean(), false);
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Other permissions"})}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() => request_from_changes(pending, groups.converters)}
        >
            <Show when={can_summarize()}>
                <PermissionField
                    name="can_summarize_topics_group"
                    groups={groups}
                    texts={texts}
                    can_edit={can_edit()}
                />
            </Show>
            <PermissionField
                name="can_create_write_only_bots_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="can_create_bots_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="can_add_custom_emoji_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
        </RealmSubsection>
    );
}
