// The organization's authentication methods, as zulip/zulip's
// auth_methods_settings_admin.hbs and settings_org.ts's
// populate_auth_methods (Apache-2.0). Only owners may change them.

import "./auth_methods.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {update_realm} from "../api/organization.ts";
import {
    SaveDiscardButtons,
    SettingsBanner,
    SettingsCheckbox,
    SettingsSubsection,
    create_pending_changes,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {is_organization_owner} from "../settings_permissions.ts";

const auth_methods_schema = z.record(
    z.string(),
    z.object({
        enabled: z.boolean(),
        available: z.boolean(),
        unavailable_reason: z.optional(z.string()),
    }),
);

const enabled_schema = z.record(z.string(), z.boolean());

export function AuthMethodsSection(): JSX.Element {
    const {state, account} = use_app();
    const pending = create_pending_changes();
    const is_owner = createMemo(() => is_organization_owner(state));
    const methods = createMemo(
        () =>
            read_setting(
                state.settings_data,
                "realm_authentication_methods",
                auth_methods_schema,
            ) ?? {},
    );
    const server_enabled = createMemo(() =>
        Object.fromEntries(
            Object.entries(methods()).map(([name, method]) => [name, method.enabled]),
        ),
    );
    const enabled = (): Record<string, boolean> =>
        pending.value("authentication_methods", server_enabled(), enabled_schema);
    const names = createMemo(() => Object.keys(methods()).toSorted((a, b) => a.localeCompare(b)));
    const enabled_count = (): number => Object.values(enabled()).filter(Boolean).length;

    return (
        <div class="auth-methods-section">
            <Show when={!is_owner()}>
                <SettingsBanner variant="info">
                    {$t({defaultMessage: "Only organization owners can edit these settings."})}
                </SettingsBanner>
            </Show>
            <SettingsSubsection
                title={$t({defaultMessage: "Authentication methods"})}
                status={
                    <SaveDiscardButtons
                        pending={pending}
                        on_save={async (changes) => {
                            await update_realm(account, {
                                authentication_methods: enabled_schema.parse(
                                    changes["authentication_methods"],
                                ),
                            });
                        }}
                    />
                }
            >
                <p class="auth-methods-description">
                    {$t({
                        defaultMessage:
                            "Configure the authentication methods for your organization.",
                    })}
                </p>
                <div class="auth-methods-list">
                    <For each={names()}>
                        {(name) => {
                            const method = ():
                                z.infer<typeof auth_methods_schema>[string] | undefined =>
                                methods()[name];
                            const checked = (): boolean => enabled()[name] ?? false;
                            // The organization must keep a method to log in with.
                            const is_last = (): boolean => checked() && enabled_count() <= 1;
                            return (
                                <SettingsCheckbox
                                    label={name}
                                    checked={checked()}
                                    disabled={
                                        !is_owner() ||
                                        (method()?.available === false && !checked()) ||
                                        is_last()
                                    }
                                    {...(method()?.available === false &&
                                    method()?.unavailable_reason !== undefined
                                        ? {description: method()?.unavailable_reason ?? ""}
                                        : {})}
                                    on_change={(value) => {
                                        pending.set(
                                            "authentication_methods",
                                            {...enabled(), [name]: value},
                                            server_enabled(),
                                        );
                                    }}
                                />
                            );
                        }}
                    </For>
                </div>
            </SettingsSubsection>
        </div>
    );
}
