// Organization profile / Deactivate organization, as zulip/zulip's
// organization_profile_admin.hbs, confirm_deactivate_realm.hbs and
// settings_org.ts deactivate_organization (Apache-2.0). Only owners
// see it; the dialog asks when to delete the organization's data.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {deactivate_realm} from "../api/realm.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsButton, SettingsSelect, SettingsSubsection} from "../settings_controls.tsx";

import type {DeletionChoice, DeletionLimits, DeletionUnit} from "./deactivate_organization_data.ts";
import {
    custom_deletion_label,
    custom_deletion_minutes,
    default_deletion_choice,
    deletion_delay_days,
    deletion_description,
    deletion_limits,
    deletion_options,
} from "./deactivate_organization_data.ts";
import {use_help_url, use_realm_permissions, use_realm_setting} from "./realm_section_shared.tsx";

export function DeactivateOrganization(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const [open, set_open] = createSignal(false);
    return (
        <Show when={permissions.is_owner()}>
            <SettingsSubsection
                title={$t({defaultMessage: "Deactivate organization"})}
                help_url={help_url("deactivate-your-organization")}
            >
                <div class="realm-deactivate">
                    <SettingsButton
                        variant="danger"
                        on_click={() => {
                            set_open(true);
                        }}
                    >
                        {$t({defaultMessage: "Deactivate organization"})}
                    </SettingsButton>
                </div>
            </SettingsSubsection>
            <Show when={open()}>
                <DeactivateOrganizationDialog
                    on_close={() => {
                        set_open(false);
                    }}
                />
            </Show>
        </Show>
    );
}

function use_deletion_limits(): () => DeletionLimits {
    const min_days = use_realm_setting(
        "server_min_deactivated_realm_deletion_days",
        z.nullable(z.number()),
        null,
    );
    const max_days = use_realm_setting(
        "server_max_deactivated_realm_deletion_days",
        z.nullable(z.number()),
        null,
    );
    const demo_deletion = use_realm_setting(
        "demo_organization_scheduled_deletion_date",
        z.optional(z.number()),
        undefined,
    );
    const delivery_email = use_realm_setting("delivery_email", z.nullable(z.string()), null);
    // Read once, as the web app does when it opens the dialog.
    const now = new Date();
    return () =>
        deletion_limits({
            server_min_days: min_days(),
            server_max_days: max_days(),
            demo_deletion_timestamp: demo_deletion(),
            owner_email_configured: delivery_email() !== "",
            now,
        });
}

export function DeactivateOrganizationDialog(props: {on_close: () => void}): JSX.Element {
    const {account} = use_app();
    const help_url = use_help_url();
    const limits = use_deletion_limits();
    const options = createMemo(() => deletion_options(limits()));
    const [choice, set_choice] = create_form_value<DeletionChoice>(() =>
        default_deletion_choice(options()),
    );
    const [custom_input, set_custom_input] = create_form_value(() => String(limits().min_days));
    const [custom_unit, set_custom_unit] = createSignal<DeletionUnit>("days");
    const custom_minutes = (): number | undefined =>
        custom_deletion_minutes(limits(), custom_input(), custom_unit());
    const delay_days = (): number | null | undefined =>
        limits().can_set_data_deletion ? deletion_delay_days(choice(), custom_minutes()) : 0;
    const select_id = createUniqueId();
    const custom_id = createUniqueId();
    const description = (): string => deletion_description(delay_days(), new Date());
    const [deactivated, set_deactivated] = createSignal(false);

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Deactivate organization"})}
            help_url={help_url("deactivate-your-organization")}
            submit_label={$t({defaultMessage: "Confirm"})}
            submit_variant="danger"
            submit_disabled={deactivated() || delay_days() === undefined}
            // As the web app, the dialog stays until the server's
            // realm deactivated event ends the session.
            keep_open_on_submit={true}
            on_submit={async () => {
                const days = delay_days();
                if (days === undefined) {
                    return;
                }
                await deactivate_realm(account, days);
                set_deactivated(true);
            }}
            on_close={props.on_close}
        >
            <Show
                when={limits().can_set_data_deletion}
                fallback={
                    <p class="settings-dialog-text">
                        {$t({
                            defaultMessage:
                                "Are you sure you want to deactivate this organization? All data will be immediately deleted.",
                        })}
                    </p>
                }
            >
                <div class="settings-field realm-deletion-field">
                    <label class="settings-field-label" for={select_id}>
                        {$t({
                            defaultMessage:
                                "After how much time should all data for this organization be permanently deleted (users, channels, messages, etc.)?",
                        })}
                    </label>
                    <SettingsSelect
                        id={select_id}
                        value={String(choice())}
                        options={options().map((option) => ({
                            value: String(option.value),
                            label: option.label,
                        }))}
                        on_change={(value) => {
                            const option = options().find(
                                (candidate) => String(candidate.value) === value,
                            );
                            if (option !== undefined) {
                                set_choice(option.value);
                            }
                        }}
                    />
                    <Show when={choice() === "custom"}>
                        <div class="realm-dependent-block realm-time-limit-custom">
                            <label class="realm-time-limit-custom-label" for={custom_id}>
                                {custom_deletion_label(limits())}
                            </label>
                            <input
                                id={custom_id}
                                type="text"
                                autocomplete="off"
                                maxlength={4}
                                class={[
                                    "settings-text-input",
                                    "realm-time-limit-custom-input",
                                    {"realm-input-invalid": custom_minutes() === undefined},
                                ]}
                                aria-invalid={custom_minutes() === undefined ? "true" : "false"}
                                value={custom_input()}
                                onInput={(event) => {
                                    set_custom_input(event.currentTarget.value);
                                }}
                                onKeyDown={(event) => {
                                    // Enter in the custom time does not
                                    // deactivate the organization.
                                    if (event.key === "Enter") {
                                        event.preventDefault();
                                    }
                                }}
                            />
                            <SettingsSelect
                                class="realm-deletion-unit"
                                label={$t({defaultMessage: "Time unit"})}
                                value={custom_unit()}
                                options={limits().units.map((unit) => ({
                                    value: unit,
                                    label:
                                        unit === "weeks"
                                            ? $t({defaultMessage: "weeks"})
                                            : $t({defaultMessage: "days"}),
                                }))}
                                on_change={(value) => {
                                    set_custom_unit(value === "weeks" ? "weeks" : "days");
                                }}
                            />
                        </div>
                    </Show>
                    <p class="realm-dependent-text realm-deletion-description">{description()}</p>
                </div>
                <p class="settings-dialog-text">
                    {$t({
                        defaultMessage:
                            "Are you sure you want to deactivate this organization? All users will lose access to their Zulip accounts.",
                    })}
                </p>
            </Show>
        </SettingsDialog>
    );
}
