// Who can join the organization, the first section of Organization
// permissions.

import "./organization_settings.css";
import "../../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {$t, intl} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {create_picker_texts} from "../controls/picker_texts.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import type {OrgJoinRestriction} from "../realm_settings_data.ts";
import {
    org_join_restriction,
    org_join_restriction_params,
    waiting_period_days,
    waiting_period_input,
    waiting_period_options,
} from "../realm_settings_data.ts";
import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings_controls.tsx";
import {read_setting, realm_domains_schema} from "../settings_data.ts";

import {PermissionField, create_group_fields} from "./permission_fields.tsx";
import {RealmDomainsDialog} from "./realm_domains_dialog.tsx";
import {
    OwnerOnlyBanner,
    RealmSubsection,
    TimeLimitField,
    create_input_field,
    create_realm_field,
    request_from_changes,
    time_limit_input_schema,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

export function JoinSettings(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("joining");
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
        pending.value("org_join_restrictions", server_restriction, restriction_schema);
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
        const list = names.length === 0 ? $t({defaultMessage: "None"}) : intl.formatList(names);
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
            {/* Others see that they cannot change any section. */}
            <Show when={permissions.is_admin() && !permissions.is_owner()}>
                <OwnerOnlyBanner />
            </Show>
            <SettingsCheckbox
                label={$t({
                    defaultMessage: "Invitations are required for joining this organization",
                })}
                checked={invite_required.value()}
                disabled={!can_edit() || !has_email()}
                on_change={invite_required.set}
            />
            <PermissionField
                name="can_invite_users_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="create_multiuse_invite_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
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
                                class="text-link"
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
