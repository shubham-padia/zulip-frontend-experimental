// How a subsection of the shared preferences and notifications forms
// reads and saves its settings. For the current user's own settings,
// each change is saved at once, and the subsection shows its status,
// as zulip/zulip's settings_preferences.ts and
// settings_notifications.ts do (Apache-2.0). For the organization's
// defaults for new users, changes wait for "Save changes", as its
// settings_realm_user_settings_defaults.ts does; administrators may
// also reset a setting of existing users to the default.

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";
import type * as z from "zod/mini";

import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {update_user_settings} from "../api/account.ts";
import {update_realm_user_settings_defaults, update_users_settings} from "../api/user_settings.ts";
import {SaveDiscardButtons, create_pending_changes} from "../pending_changes.tsx";
import {SaveStatusIndicator, create_save_status, error_message} from "../save_status.tsx";
import {SettingsSelect} from "../settings_controls.tsx";
import type {SettingValue, SettingsSource} from "../user_settings_fields.ts";
import {read_source_setting, settings_object} from "../user_settings_fields.ts";

import {PreferenceIcon} from "./preference_icons.tsx";
import {SettingsDialog} from "./settings_dialog.tsx";

export type SettingsBinding = {
    source: SettingsSource;
    // The value a control shows: an unsaved or saving change, or the
    // server's value.
    value: <T>(name: string, schema: z.ZodMiniType<T>, fallback: T) => T;
    // Resolves to whether the change was saved; for organization
    // defaults, it is only kept until "Save changes".
    set: (name: string, value: SettingValue) => Promise<boolean>;
    // Several settings in one change.
    set_all: (values: Record<string, SettingValue>) => Promise<boolean>;
    // Runs another save of the subsection, such as of a channel's
    // notification settings, and shows its status.
    run: (save: () => Promise<unknown>) => Promise<boolean>;
    read_only: () => boolean;
    // Beside the subsection title.
    status: () => JSX.Element;
    // Beside a field's label: "Reset users to default", for
    // administrators on the organization's defaults.
    reset_button: (properties: string[]) => JSX.Element;
};

// The first feature level whose PATCH /settings takes target_users.
const TARGET_USERS_FEATURE_LEVEL = 444;

// The subsection's name keeps apart the unsaved changes of different
// subsections.
export function create_settings_binding(
    source: SettingsSource,
    subsection: string,
): SettingsBinding {
    return source === "user" ? create_user_binding() : create_realm_default_binding(subsection);
}

// A change that the server's events have not confirmed yet.
type Override = {
    value: SettingValue;
    // The server's value when the change was made.
    server_value: unknown;
    // The unconfirmed changes that this one replaced, oldest first.
    older_values: SettingValue[];
    // The request that saves it.
    request: Record<string, SettingValue>;
    is_saving: boolean;
};

// What is left of an override at a value of the server. While it is
// being saved, it wins. Then a newer value from the server wins, and
// ends the override, which must not count again once the setting is
// back to its old value. A value that the user has replaced since is
// not newer.
function override_at(override: Override, server_value: unknown): Override | undefined {
    if (server_value === override.server_value) {
        return override;
    }
    const position = override.older_values.findIndex((value) => value === server_value);
    if (position !== -1) {
        return {
            ...override,
            server_value,
            older_values: override.older_values.slice(position + 1),
        };
    }
    return override.is_saving ? override : undefined;
}

function map_overrides(
    overrides: Record<string, Override>,
    change: (override: Override, name: string) => Override | undefined,
): Record<string, Override> {
    return Object.fromEntries(
        Object.entries(overrides).flatMap(([name, override]): [string, Override][] => {
            const changed = change(override, name);
            return changed === undefined ? [] : [[name, changed]];
        }),
    );
}

// The status of a save shows beside the title of its subsection.
// Controls without one pass on_failure, to say why a change was not
// saved.
export function create_user_binding(on_failure?: (message: string) => void): SettingsBinding {
    const {state, account, actions} = use_app();
    const save_status = create_save_status();
    const server_value = (name: string): unknown =>
        settings_object(state.settings_data, "user")[name];
    const [overrides, set_overrides] = createSignal(
        (previous: Record<string, Override> = {}): Record<string, Override> => {
            const values = {...settings_object(state.settings_data, "user")};
            return map_overrides(previous, (override, name) => override_at(override, values[name]));
        },
    );

    async function set_all(values: Record<string, SettingValue>): Promise<boolean> {
        if (state.is_spectator) {
            for (const [name, value] of Object.entries(values)) {
                actions.set_spectator_setting(name, value);
            }
            return true;
        }
        set_overrides((all) => ({
            ...all,
            ...Object.fromEntries(
                Object.entries(values).map(([name, value]): [string, Override] => {
                    const replaced = all[name];
                    return [
                        name,
                        {
                            value,
                            server_value: server_value(name),
                            older_values:
                                replaced === undefined
                                    ? []
                                    : [...replaced.older_values, replaced.value],
                            request: values,
                            is_saving: true,
                        },
                    ];
                }),
            ),
        }));
        const saved = await save_status.run(async () => {
            try {
                await update_user_settings(account, values);
            } catch (error) {
                on_failure?.(error_message(error));
                throw error;
            }
        });
        set_overrides((all) =>
            map_overrides(all, (override, name) => {
                // The user has changed it again since.
                if (override.request !== values) {
                    return override;
                }
                return saved
                    ? override_at({...override, is_saving: false}, server_value(name))
                    : undefined;
            }),
        );
        return saved;
    }

    return {
        source: "user",
        value<T>(name: string, schema: z.ZodMiniType<T>, fallback: T): T {
            const override = overrides()[name];
            if (override !== undefined) {
                const parsed = schema.safeParse(override.value);
                if (parsed.success) {
                    return parsed.data;
                }
            }
            return read_source_setting(state.settings_data, "user", name, schema) ?? fallback;
        },
        async set(name, value) {
            return await set_all({[name]: value});
        },
        set_all,
        run: save_status.run,
        read_only: () => false,
        status: () => <SaveStatusIndicator status={save_status.status()} />,
        reset_button: () => undefined,
    };
}

function create_realm_default_binding(subsection: string): SettingsBinding {
    const {state, account} = use_app();
    const pending = create_pending_changes(`default_${subsection}`);
    const reset_status = create_save_status();
    const server_value = (name: string): unknown =>
        settings_object(state.settings_data, "realm_default")[name];
    const read_only = (): boolean => !is_organization_admin(state);

    async function set_all(values: Record<string, SettingValue>): Promise<boolean> {
        for (const [name, value] of Object.entries(values)) {
            pending.set(name, value, server_value(name));
        }
        // Kept until "Save changes", so there is nothing to wait for.
        await Promise.resolve();
        return true;
    }

    return {
        source: "realm_default",
        value<T>(name: string, schema: z.ZodMiniType<T>, fallback: T): T {
            const saved = (): T =>
                read_source_setting(state.settings_data, "realm_default", name, schema) ?? fallback;
            return pending.value(name, saved, schema);
        },
        async set(name, value) {
            return await set_all({[name]: value});
        },
        set_all,
        run: reset_status.run,
        read_only,
        status: () => (
            <>
                <SaveDiscardButtons
                    pending={pending}
                    on_save={async (changes) => {
                        const settings: Record<string, SettingValue> = {};
                        for (const [name, value] of Object.entries(changes)) {
                            if (
                                typeof value === "string" ||
                                typeof value === "number" ||
                                typeof value === "boolean"
                            ) {
                                settings[name] = value;
                            }
                        }
                        await update_realm_user_settings_defaults(account, settings);
                    }}
                />
                <SaveStatusIndicator status={reset_status.status()} />
            </>
        ),
        reset_button: (properties) => (
            <Show
                when={!read_only() && state.realm.zulip_feature_level >= TARGET_USERS_FEATURE_LEVEL}
            >
                <ResetUsersButton
                    properties={properties}
                    default_value={server_value}
                    run={reset_status.run}
                />
            </Show>
        ),
    };
}

// "Reset users to default": sets a setting of existing users to the
// organization's saved default, as the web app's
// confirm_resetting_user_setting_to_default.
function ResetUsersButton(props: {
    properties: string[];
    default_value: (name: string) => unknown;
    run: (save: () => Promise<unknown>) => Promise<boolean>;
}): JSX.Element {
    const {state, account} = use_app();
    const [open, set_open] = createSignal(false);
    const [users_to_reset, set_users_to_reset] = createSignal("everyone");
    const reset = async (): Promise<void> => {
        const settings: Record<string, SettingValue> = {};
        for (const name of props.properties) {
            const value = props.default_value(name);
            if (
                typeof value === "string" ||
                typeof value === "number" ||
                typeof value === "boolean"
            ) {
                settings[name] = value;
            }
        }
        // Deactivated users are included, so that their settings are
        // right if they are reactivated; bots have no such settings.
        const user_ids = Object.values(state.users)
            .filter((user) => !user.is_bot)
            .map((user) => user.user_id);
        await update_users_settings(
            account,
            {user_ids, skip_if_already_edited: users_to_reset() !== "everyone"},
            settings,
        );
    };
    return (
        <>
            <IconButton
                class="settings-reset-users-button"
                label={$t({defaultMessage: "Reset users to default"})}
                icon={(icon) => <PreferenceIcon name="reset" class={icon.class} />}
                size="small"
                onClick={(event) => {
                    event.preventDefault();
                    set_users_to_reset("everyone");
                    set_open(true);
                }}
            />
            <Show when={open()}>
                <SettingsDialog
                    title={$t({defaultMessage: "Reset user configurations?"})}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    on_submit={async () => {
                        await reset();
                        // The dialog shows a failure; the subsection,
                        // that it saved.
                        await props.run(async () => {
                            await Promise.resolve();
                        });
                    }}
                    on_close={() => {
                        set_open(false);
                    }}
                >
                    <p class="settings-dialog-text">
                        {$t({
                            defaultMessage:
                                "User configurations for this setting will be reset to the organization default.",
                        })}
                    </p>
                    <label class="settings-field-label" for="users_to_reset_configuration">
                        {$t({defaultMessage: "Users whose configuration should be changed"})}
                    </label>
                    <SettingsSelect
                        id="users_to_reset_configuration"
                        value={users_to_reset()}
                        options={[
                            {value: "everyone", label: $t({defaultMessage: "Everyone"})},
                            {
                                value: "skip_edited",
                                label: $t({
                                    defaultMessage:
                                        "Users who have not personally configured this setting",
                                }),
                            },
                        ]}
                        on_change={set_users_to_reset}
                    />
                </SettingsDialog>
            </Show>
        </>
    );
}
