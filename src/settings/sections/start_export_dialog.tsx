// The dialog that starts an export of the organization's data, as
// zulip/zulip's web/templates/start_export_modal.hbs
// (Apache-2.0).

import "./org_lists.css";
import "./data_exports.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_owner} from "../../state/permissions.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import type {ExportConsent, ExportType} from "../api/organization.ts";
import {start_export} from "../api/organization.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {SettingsBanner, SettingsField, SettingsSelect} from "../settings_controls.tsx";
import {read_user_setting} from "../settings_data.ts";

import {export_type_description, export_type_options, unusable_users} from "./export_data.ts";

export function StartExportDialog(props: {
    consents: readonly ExportConsent[];
    on_started: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const options = createMemo(() =>
        export_type_options(state.settings_data, is_organization_owner(state)),
    );
    const [type, set_type] = create_form_value<ExportType>(() => options()[1] ?? "public");
    const allows_own_export = (): boolean =>
        read_user_setting(state.settings_data, "allow_private_data_export", z.boolean()) ?? false;
    const consented_count = (): number =>
        props.consents.filter((consent) => consent.consented).length;
    const unusable = createMemo(() => unusable_users(state, props.consents, type()));
    const select_id = createUniqueId();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Start export?"})}
            submit_label={$t({defaultMessage: "Start export"})}
            on_submit={async () => {
                await start_export(account, type(), state.realm.zulip_feature_level);
                props.on_started();
            }}
            on_close={props.on_close}
        >
            <div class="start-export-form">
                <Show when={type() === "full_with_consent" && !allows_own_export()}>
                    <SettingsBanner variant="warning">
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "Do you want to <z-link>allow your private data to be exported</z-link>?",
                            },
                            {
                                "z-link": (chunks) => (
                                    <a href="#settings/account-and-privacy">{chunks}</a>
                                ),
                            },
                        )}
                    </SettingsBanner>
                </Show>
                <SettingsField
                    label={$t({defaultMessage: "Data to export"})}
                    for_id={select_id}
                    help_url="/help/export-your-organization"
                >
                    <SettingsSelect
                        id={select_id}
                        value={type()}
                        options={options().map((option) => ({
                            value: option,
                            label: export_type_description(option),
                        }))}
                        on_change={(value) => {
                            set_type(options().find((option) => option === value) ?? "public");
                        }}
                    />
                </SettingsField>
                <Show when={type() === "full_with_consent"}>
                    <p>
                        {$t(
                            {
                                defaultMessage:
                                    "Exporting private data for {users_consented_for_export_count, plural, one {# user} other {# users}} ({total_users_count, plural, one {# user} other {# users}} total).",
                            },
                            {
                                users_consented_for_export_count: consented_count(),
                                total_users_count: props.consents.length,
                            },
                        )}
                    </p>
                </Show>
                <Show when={unusable().user_ids.length > 0}>
                    <p>
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "You don't have permission to <z-help-link>access</z-help-link> the email {unusable_user_count, plural, one {address} other {addresses}} of {unusable_user_count, plural, one {# user} other {# users}}.",
                            },
                            {
                                unusable_user_count: unusable().user_ids.length,
                                "z-help-link": (chunks) => (
                                    <a
                                        href="/help/configure-email-visibility"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {chunks}
                                    </a>
                                ),
                            },
                        )}{" "}
                        {$t({
                            defaultMessage:
                                "Accounts for users whose emails you can't access will be created with placeholder email addresses. A placeholder email must be updated by an administrator for the user to be able to log in.",
                        })}
                    </p>
                    <Show when={unusable().admin_ids.length > 0}>
                        <p class="settings-dialog-list-intro">
                            {$t(
                                {
                                    defaultMessage:
                                        "The following {unusable_admin_user_count, plural, one {administrator} other {administrators}} will be unable to log in:",
                                },
                                {unusable_admin_user_count: unusable().admin_ids.length},
                            )}
                        </p>
                        <ul class="settings-dialog-list">
                            <For each={unusable().admin_ids}>
                                {(user_id) => (
                                    <li>
                                        <SettingsUserPill user_id={user_id} />
                                    </li>
                                )}
                            </For>
                        </ul>
                    </Show>
                </Show>
            </div>
        </SettingsDialog>
    );
}
