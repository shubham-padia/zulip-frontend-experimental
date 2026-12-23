// The organization's authentication methods, as zulip/zulip's
// auth_methods_settings_admin.hbs and settings_org.ts's
// populate_auth_methods (Apache-2.0). Only owners may change them.

import "./auth_methods.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_owner} from "../../state/permissions.ts";
import {strcmp} from "../../util.ts";
import {update_realm} from "../api/realm.ts";
import {SaveDiscardButtons, create_pending_changes} from "../pending_changes.tsx";
import {SettingsCheckbox, SettingsSubsection} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

import {OwnerOnlyBanner} from "./realm_section_shared.tsx";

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
    const pending = create_pending_changes("auth_methods");
    const is_owner = createMemo(() => is_organization_owner(state));
    const read_methods = (): z.infer<typeof auth_methods_schema> =>
        read_setting(state.settings_data, "realm_authentication_methods", auth_methods_schema) ??
        {};
    const methods = createMemo(read_methods);
    // Not a memo: unsaved changes compare with it while another
    // section shows.
    const server_enabled = (): Record<string, boolean> =>
        Object.fromEntries(
            Object.entries(read_methods()).map(([name, method]) => [name, method.enabled]),
        );
    const enabled = (): Record<string, boolean> =>
        pending.value("authentication_methods", server_enabled, enabled_schema);
    const names = createMemo(() => Object.keys(methods()).toSorted(strcmp));
    const enabled_count = (): number => Object.values(enabled()).filter(Boolean).length;

    return (
        <div class="auth-methods-section">
            <Show when={!is_owner()}>
                <OwnerOnlyBanner />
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
                <div>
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
