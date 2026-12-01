// Organization settings / Organization permissions, as zulip/zulip's
// organization_permissions_admin.hbs and settings_org.ts
// (Apache-2.0): who may join, invite, create channels and groups,
// send direct messages, and edit, move and delete messages. Owners
// may change everything; administrators all but joining the
// organization and who may manage groups and billing; others see the
// settings read-only.

import "./organization_settings.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import type {Params} from "../../api/client.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import type {GroupSettingValue} from "../../state/types.ts";
import {is_setting_group_empty} from "../../state/user_groups.ts";
import type {OrgJoinRestriction, TimeLimitInput} from "../realm_settings_data.ts";
import {
    get_realm_permission_config,
    org_join_restriction,
    org_join_restriction_params,
    system_group_options,
    time_limit_input,
    time_limit_options,
    time_limit_param,
    time_limit_seconds,
    waiting_period_days,
    waiting_period_input,
    waiting_period_options,
} from "../realm_settings_data.ts";
import type {PendingChanges} from "../settings_controls.tsx";
import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings_controls.tsx";
import {read_setting, realm_domains_schema} from "../settings_data.ts";

import {RealmDomainsDialog} from "./realm_domains_dialog.tsx";
import type {RealmField} from "./realm_section_shared.tsx";
import {
    AdminOnlyBanner,
    GroupSettingField,
    Italicized,
    RealmSubsection,
    TimeLimitField,
    UpgradeBanner,
    create_group_field,
    create_input_field,
    create_picker_texts,
    create_realm_field,
    group_setting_param,
    italic_tag,
    new_pending_changes,
    request_from_changes,
    time_limit_input_schema,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

const labels = {
    can_invite_users_group: () =>
        $t({defaultMessage: "Who can send email invitations to new users"}),
    create_multiuse_invite_group: () =>
        $t({defaultMessage: "Who can create reusable invitation links"}),
    can_create_public_channel_group: () => $t({defaultMessage: "Who can create public channels"}),
    can_create_web_public_channel_group: () =>
        $t({defaultMessage: "Who can create web-public channels"}),
    can_create_private_channel_group: () => $t({defaultMessage: "Who can create private channels"}),
    can_add_subscribers_group: () => $t({defaultMessage: "Who can subscribe others to channels"}),
    can_mention_many_users_group: () =>
        $t({defaultMessage: "Who can notify a large number of users with a wildcard mention"}),
    can_manage_all_groups: () => $t({defaultMessage: "Who can administer all user groups"}),
    can_create_groups: () => $t({defaultMessage: "Who can create user groups"}),
    direct_message_permission_group: () =>
        $t({defaultMessage: "Who can authorize a direct message conversation"}),
    direct_message_initiator_group: () =>
        $t({defaultMessage: "Who can start a direct message conversation"}),
    can_move_messages_between_topics_group: () =>
        $t({defaultMessage: "Who can edit topics in any channel"}),
    can_move_messages_between_channels_group: () =>
        $t({defaultMessage: "Who can move messages out of any channel"}),
    can_resolve_topics_group: () => $t({defaultMessage: "Who can resolve topics"}),
    can_delete_any_message_group: () => $t({defaultMessage: "Who can delete any message"}),
    can_delete_own_message_group: () =>
        $t({defaultMessage: "Who can delete their own messages everywhere"}),
    can_set_delete_message_policy_group: () =>
        $t({defaultMessage: "Who can allow users to delete messages in channels they administer"}),
    can_access_all_users_group: () =>
        $t({defaultMessage: "Who can view all other users in the organization"}),
    can_summarize_topics_group: () => $t({defaultMessage: "Who can use AI summaries"}),
    can_create_write_only_bots_group: () =>
        $t({defaultMessage: "Who can create bots that send messages into Zulip"}),
    can_create_bots_group: () => $t({defaultMessage: "Who can create any bot"}),
    can_add_custom_emoji_group: () => $t({defaultMessage: "Who can add custom emoji"}),
};

// The group settings of a subsection, and the parameters that save
// their changes.
type GroupFields<N extends string> = {
    field: (name: N) => RealmField<GroupSettingValue>;
    converters: Record<string, () => Params>;
};

function create_group_fields<const N extends string>(
    pending: PendingChanges,
    names: readonly N[],
): GroupFields<N> {
    const fields = new Map<string, RealmField<GroupSettingValue>>();
    for (const name of names) {
        fields.set(name, create_group_field(pending, name));
    }
    return {
        field(name) {
            const field = fields.get(name);
            if (field === undefined) {
                throw new Error(`Unknown group setting: ${name}`);
            }
            return field;
        },
        converters: Object.fromEntries(
            [...fields].map(([name, field]) => [
                name,
                () => ({[name]: group_setting_param(field)}),
            ]),
        ),
    };
}

// A time limit in seconds, null for any time, as a select and its
// custom input in minutes.
function create_time_limit_field(
    pending: PendingChanges,
    name: string,
): {
    input: () => TimeLimitInput;
    set: (input: TimeLimitInput) => void;
    convert: () => Params;
    invalid: () => boolean;
} {
    const server = create_realm_field(pending, name, z.nullable(z.number()), null);
    const field = create_input_field(
        pending,
        name,
        server.server,
        time_limit_input,
        time_limit_input_schema,
    );
    return {
        input: field.input,
        set: field.set,
        invalid: () => time_limit_seconds(field.input()) === undefined,
        convert() {
            const seconds = time_limit_seconds(field.input());
            return seconds === undefined || seconds === server.server()
                ? {}
                : {[name]: time_limit_param(seconds)};
        },
    };
}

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
            <OtherPermissions />
        </div>
    );
}

function JoinSettings(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_owner();
    const invite_required = create_realm_field(pending, "invite_required", z.boolean(), false);
    const groups = create_group_fields(pending, [
        "can_invite_users_group",
        "create_multiuse_invite_group",
    ]);
    const emails_restricted = use_realm_setting(
        "realm_emails_restricted_to_domains",
        z.boolean(),
        false,
    );
    const disallow_disposable = use_realm_setting(
        "realm_disallow_disposable_email_addresses",
        z.boolean(),
        false,
    );
    const restriction_schema = z.enum([
        "no_restriction",
        "no_disposable_email",
        "only_selected_domain",
    ]);
    const server_restriction = (): OrgJoinRestriction =>
        org_join_restriction(emails_restricted(), disallow_disposable());
    const restriction = (): OrgJoinRestriction =>
        pending.value("org_join_restrictions", server_restriction(), restriction_schema);
    const waiting_period_server = use_realm_setting(
        "realm_waiting_period_threshold",
        z.number(),
        0,
    );
    const waiting_period = create_input_field(
        pending,
        "waiting_period_threshold",
        waiting_period_server,
        waiting_period_input,
        time_limit_input_schema,
    );
    const domains = (): {domain: string; allow_subdomains: boolean}[] =>
        read_setting(state.settings_data, "realm_domains", realm_domains_schema) ?? [];
    const domains_text = createMemo(() => {
        const names = domains().map((realm_domain) =>
            realm_domain.allow_subdomains ? `*.${realm_domain.domain}` : realm_domain.domain,
        );
        const list =
            names.length === 0
                ? $t({defaultMessage: "None"})
                : new Intl.ListFormat(undefined, {style: "long", type: "conjunction"}).format(
                      names,
                  );
        return $t({defaultMessage: "Allowed domains: {domains}"}, {domains: list});
    });
    // A demo organization's owner may have no email address yet, and
    // then cannot require invitations.
    const has_email = (): boolean =>
        read_setting(state.settings_data, "delivery_email", z.string()) !== "";
    const [domains_dialog_open, set_domains_dialog_open] = createSignal(false);

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Joining the organization"})}
            help_url={help_url("restrict-account-creation")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() => texts.any() || waiting_period_days(waiting_period.input()) === undefined}
            build_request={() =>
                request_from_changes(pending, {
                    ...groups.converters,
                    org_join_restrictions: () => org_join_restriction_params(restriction()),
                    waiting_period_threshold() {
                        const days = waiting_period_days(waiting_period.input());
                        return days === undefined || days === waiting_period_server()
                            ? {}
                            : {waiting_period_threshold: days};
                    },
                })
            }
        >
            <SettingsCheckbox
                label={$t({
                    defaultMessage: "Invitations are required for joining this organization",
                })}
                checked={invite_required.value()}
                disabled={!can_edit() || !has_email()}
                on_change={invite_required.set}
            />
            <GroupSettingField
                name="can_invite_users_group"
                label={labels.can_invite_users_group()}
                label_text={labels.can_invite_users_group()}
                field={groups.field("can_invite_users_group")}
                can_edit={can_edit()}
                on_text_change={texts.on_text_change("can_invite_users_group")}
            />
            <GroupSettingField
                name="create_multiuse_invite_group"
                label={labels.create_multiuse_invite_group()}
                label_text={labels.create_multiuse_invite_group()}
                field={groups.field("create_multiuse_invite_group")}
                can_edit={can_edit()}
                on_text_change={texts.on_text_change("create_multiuse_invite_group")}
            />
            <SettingsField
                label={$t({defaultMessage: "Restrict email domains of new users"})}
                for_id="id_realm_org_join_restrictions"
            >
                <SettingsSelect
                    id="id_realm_org_join_restrictions"
                    value={restriction()}
                    disabled={!can_edit()}
                    options={[
                        {value: "no_restriction", label: $t({defaultMessage: "No restrictions"})},
                        {
                            value: "no_disposable_email",
                            label: $t({defaultMessage: "Don’t allow disposable email addresses"}),
                        },
                        {
                            value: "only_selected_domain",
                            label: $t({defaultMessage: "Restrict to a list of domains"}),
                        },
                    ]}
                    on_change={(value) => {
                        const parsed = restriction_schema.safeParse(value);
                        if (!parsed.success) {
                            return;
                        }
                        pending.set("org_join_restrictions", parsed.data, server_restriction());
                        if (parsed.data === "only_selected_domain" && domains().length === 0) {
                            set_domains_dialog_open(true);
                        }
                    }}
                />
                <Show when={restriction() === "only_selected_domain"}>
                    <p class="realm-dependent-text">
                        {domains_text()}{" "}
                        <Show when={permissions.is_owner()}>
                            <button
                                type="button"
                                class="realm-link-button"
                                onClick={() => {
                                    set_domains_dialog_open(true);
                                }}
                            >
                                {$t({defaultMessage: "[Configure]"})}
                            </button>
                        </Show>
                    </p>
                </Show>
            </SettingsField>
            <TimeLimitField
                label={
                    <>
                        {$t({
                            defaultMessage:
                                "Waiting period before new members turn into full members",
                        })}
                    </>
                }
                help_url={help_url("restrict-permissions-of-new-members")}
                options={waiting_period_options()}
                input={waiting_period.input()}
                on_change={waiting_period.set}
                custom_choice="custom_period"
                custom_label={$t({defaultMessage: "Waiting period (days):"})}
                disabled={!can_edit()}
            />
            <Show when={domains_dialog_open()}>
                <RealmDomainsDialog
                    on_close={() => {
                        set_domains_dialog_open(false);
                    }}
                />
            </Show>
        </RealmSubsection>
    );
}

function ChannelPermissions(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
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
    const empty_topic_name = use_realm_setting(
        "realm_empty_topic_display_name",
        z.string(),
        "general chat",
    );
    const web_public_config = createMemo(() =>
        get_realm_permission_config(state.settings_data, "can_create_web_public_channel_group"),
    );
    const topics_policy_label = (): string =>
        $t(
            {
                defaultMessage:
                    "Who can configure the per-channel <i>{empty_topic_name}</i> topic configuration <i>(also requires being a channel administrator)</i>",
            },
            {empty_topic_name: empty_topic_name(), i: italic_tag},
        );

    const group_field = (
        name: Parameters<typeof groups.field>[0] & keyof typeof labels,
        url?: string,
    ): JSX.Element => (
        <GroupSettingField
            name={name}
            label={labels[name]()}
            label_text={labels[name]()}
            field={groups.field(name)}
            can_edit={can_edit()}
            {...(url !== undefined && {help_url: url})}
            on_text_change={texts.on_text_change(name)}
        />
    );

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Channel permissions"})}
            help_url={help_url("channel-permissions")}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() => request_from_changes(pending, groups.converters)}
        >
            {group_field("can_create_public_channel_group")}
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
            {group_field("can_create_private_channel_group")}
            {group_field("can_add_subscribers_group")}
            {group_field("can_mention_many_users_group", help_url("restrict-wildcard-mentions"))}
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
    const pending = new_pending_changes();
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
            <GroupSettingField
                name="can_manage_all_groups"
                label={labels.can_manage_all_groups()}
                label_text={labels.can_manage_all_groups()}
                field={groups.field("can_manage_all_groups")}
                can_edit={can_edit()}
                on_text_change={texts.on_text_change("can_manage_all_groups")}
            />
            <UpgradeBanner />
            <GroupSettingField
                name="can_create_groups"
                label={labels.can_create_groups()}
                label_text={labels.can_create_groups()}
                field={groups.field("can_create_groups")}
                can_edit={can_edit() && plan_is_not_limited()}
                on_text_change={texts.on_text_change("can_create_groups")}
            />
        </RealmSubsection>
    );
}

function DirectMessagePermissions(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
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
            <GroupSettingField
                name="direct_message_permission_group"
                label={labels.direct_message_permission_group()}
                label_text={labels.direct_message_permission_group()}
                field={groups.field("direct_message_permission_group")}
                can_edit={can_edit()}
                on_text_change={texts.on_text_change("direct_message_permission_group")}
            />
            <GroupSettingField
                name="direct_message_initiator_group"
                label={labels.direct_message_initiator_group()}
                label_text={labels.direct_message_initiator_group()}
                field={groups.field("direct_message_initiator_group")}
                can_edit={can_edit() && !initiator_disabled()}
                on_text_change={texts.on_text_change("direct_message_initiator_group")}
            />
        </RealmSubsection>
    );
}

// "(does not apply to moderators and administrators)", after a label.
function LabelNote(props: {label: string; note: string}): JSX.Element {
    return (
        <>
            {props.label} <i>({props.note})</i>
        </>
    );
}

function MessageEditing(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const can_edit = (): boolean => permissions.is_admin();
    const allow_editing = create_realm_field(pending, "allow_message_editing", z.boolean(), true);
    const history_policy = create_realm_field(
        pending,
        "message_edit_history_visibility_policy",
        z.string(),
        "all",
    );
    const edit_limit = create_time_limit_field(pending, "message_content_edit_limit_seconds");
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message editing"})}
            help_url={help_url("restrict-message-editing-and-deletion")}
            can_edit={can_edit()}
            pending={pending}
            invalid={edit_limit.invalid}
            build_request={() =>
                request_from_changes(pending, {
                    message_content_edit_limit_seconds: edit_limit.convert,
                })
            }
        >
            <SettingsCheckbox
                label={$t({defaultMessage: "Allow message editing"})}
                checked={allow_editing.value()}
                disabled={!can_edit()}
                on_change={allow_editing.set}
            />
            <SettingsField
                label={$t({defaultMessage: "Allow viewing the history of a message?"})}
                for_id="id_realm_message_edit_history_visibility_policy"
            >
                <SettingsSelect
                    id="id_realm_message_edit_history_visibility_policy"
                    value={history_policy.value()}
                    disabled={!can_edit()}
                    options={[
                        {value: "all", label: $t({defaultMessage: "Show edits and moves"})},
                        {value: "moves", label: $t({defaultMessage: "Move history only"})},
                        {value: "none", label: $t({defaultMessage: "Don't allow"})},
                    ]}
                    on_change={history_policy.set}
                />
            </SettingsField>
            <TimeLimitField
                label={<>{$t({defaultMessage: "Time limit for editing messages"})}</>}
                options={time_limit_options()}
                input={edit_limit.input()}
                on_change={edit_limit.set}
                custom_choice="custom_period"
                custom_label={$t({defaultMessage: "Time limit:"})}
                custom_unit={minutes_unit(edit_limit.input())}
                disabled={!can_edit() || !allow_editing.value()}
            />
        </RealmSubsection>
    );
}

function minutes_unit(input: TimeLimitInput): string {
    const count = Number.parseFloat(input.custom);
    return $t(
        {defaultMessage: "{count, plural, one {minute} other {minutes}}"},
        {count: Number.isNaN(count) ? 0 : count},
    );
}

function MovingMessages(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_move_messages_between_topics_group",
        "can_move_messages_between_channels_group",
        "can_resolve_topics_group",
    ]);
    const within_limit = create_time_limit_field(
        pending,
        "move_messages_within_stream_limit_seconds",
    );
    const between_limit = create_time_limit_field(
        pending,
        "move_messages_between_streams_limit_seconds",
    );
    const note = (): string =>
        $t({defaultMessage: "does not apply to moderators and administrators"});
    const group_field = (name: Parameters<typeof groups.field>[0]): JSX.Element => (
        <GroupSettingField
            name={name}
            label={labels[name]()}
            label_text={labels[name]()}
            field={groups.field(name)}
            can_edit={can_edit()}
            on_text_change={texts.on_text_change(name)}
        />
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Moving messages"})}
            help_url={help_url("restrict-moving-messages")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() => texts.any() || within_limit.invalid() || between_limit.invalid()}
            build_request={() =>
                request_from_changes(pending, {
                    ...groups.converters,
                    move_messages_within_stream_limit_seconds: within_limit.convert,
                    move_messages_between_streams_limit_seconds: between_limit.convert,
                })
            }
        >
            {group_field("can_move_messages_between_topics_group")}
            <TimeLimitField
                label={
                    <LabelNote
                        label={$t({defaultMessage: "Time limit for editing topics"})}
                        note={note()}
                    />
                }
                options={time_limit_options()}
                input={within_limit.input()}
                on_change={within_limit.set}
                custom_choice="custom_period"
                custom_label={$t({defaultMessage: "Time limit:"})}
                custom_unit={minutes_unit(within_limit.input())}
                disabled={!can_edit()}
            />
            {group_field("can_move_messages_between_channels_group")}
            <TimeLimitField
                label={
                    <LabelNote
                        label={$t({
                            defaultMessage: "Time limit for moving messages between channels",
                        })}
                        note={note()}
                    />
                }
                options={time_limit_options()}
                input={between_limit.input()}
                on_change={between_limit.set}
                custom_choice="custom_period"
                custom_label={$t({defaultMessage: "Time limit:"})}
                custom_unit={minutes_unit(between_limit.input())}
                disabled={!can_edit()}
            />
            {group_field("can_resolve_topics_group")}
        </RealmSubsection>
    );
}

function MessageDeletion(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_delete_any_message_group",
        "can_delete_own_message_group",
        "can_set_delete_message_policy_group",
    ]);
    const delete_limit = create_time_limit_field(pending, "message_content_delete_limit_seconds");
    const group_field = (name: Parameters<typeof groups.field>[0]): JSX.Element => (
        <GroupSettingField
            name={name}
            label={labels[name]()}
            label_text={labels[name]()}
            field={groups.field(name)}
            can_edit={can_edit()}
            on_text_change={texts.on_text_change(name)}
        />
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message deletion"})}
            help_url={help_url("delete-a-message")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() => texts.any() || delete_limit.invalid()}
            build_request={() =>
                request_from_changes(pending, {
                    ...groups.converters,
                    message_content_delete_limit_seconds: delete_limit.convert,
                })
            }
        >
            {group_field("can_delete_any_message_group")}
            {group_field("can_delete_own_message_group")}
            <TimeLimitField
                label={
                    <LabelNote
                        label={$t({defaultMessage: "Time limit for deleting messages"})}
                        note={$t({
                            defaultMessage: "does not apply to users who can delete any message",
                        })}
                    />
                }
                options={time_limit_options()}
                input={delete_limit.input()}
                on_change={delete_limit.set}
                custom_choice="custom_period"
                custom_label={$t({defaultMessage: "Time limit:"})}
                custom_unit={minutes_unit(delete_limit.input())}
                disabled={!can_edit()}
            />
            {group_field("can_set_delete_message_policy_group")}
        </RealmSubsection>
    );
}

function UserIdentity(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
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
    const pending = new_pending_changes();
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
    const access_config = createMemo(() =>
        get_realm_permission_config(state.settings_data, "can_access_all_users_group"),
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
                        <SettingsSelect
                            id="id_realm_can_access_all_users_group"
                            value={String(access_group.value())}
                            options={system_group_options(state, config(), waiting_period())}
                            disabled={!can_edit()}
                            on_change={(value) => {
                                access_group.set(Number.parseInt(value, 10));
                            }}
                        />
                    </SettingsField>
                )}
            </Show>
        </RealmSubsection>
    );
}

function OtherPermissions(): JSX.Element {
    const permissions = use_realm_permissions();
    const pending = new_pending_changes();
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_summarize_topics_group",
        "can_create_write_only_bots_group",
        "can_create_bots_group",
        "can_add_custom_emoji_group",
    ]);
    const can_summarize = use_realm_setting("server_can_summarize_topics", z.boolean(), false);
    const group_field = (name: Parameters<typeof groups.field>[0]): JSX.Element => (
        <GroupSettingField
            name={name}
            label={labels[name]()}
            label_text={labels[name]()}
            field={groups.field(name)}
            can_edit={can_edit()}
            on_text_change={texts.on_text_change(name)}
        />
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Other permissions"})}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() => request_from_changes(pending, groups.converters)}
        >
            <Show when={can_summarize()}>{group_field("can_summarize_topics_group")}</Show>
            {group_field("can_create_write_only_bots_group")}
            {group_field("can_create_bots_group")}
            {group_field("can_add_custom_emoji_group")}
        </RealmSubsection>
    );
}
