// Pieces shared by the organization profile, settings and
// permissions sections: subsections that save their changes with
// PATCH /realm, fields that read the server's value and keep the
// user's changes, and the controls the web app's settings_org.ts
// builds for time limits, group settings and plan limits.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import type {Params} from "../../api/client.ts";
import {$t} from "../../i18n.ts";
import type {OtherHolders, PermissionSentence} from "../../permission_rule/permission_rule.tsx";
import {PermissionRule} from "../../permission_rule/permission_rule.tsx";
import {use_app} from "../../state/app_context.ts";
import {get_group_permission_setting_config} from "../../state/group_permission_settings.ts";
import {
    get_group_setting_members,
    normalize_group_setting_value,
} from "../../state/group_setting_value.ts";
import {is_organization_admin, is_organization_owner} from "../../state/permissions.ts";
import type {GroupSettingValue} from "../../state/types.ts";
import {
    get_user_group_from_name,
    is_setting_group_set_to_nobody_group,
} from "../../state/user_groups.ts";
import {update_realm} from "../api/realm.ts";
import type {PendingChanges} from "../pending_changes.tsx";
import {SaveDiscardButtons} from "../pending_changes.tsx";
import {other_holders} from "../realm_group_setting_labels.ts";
import type {TimeLimitInput} from "../realm_settings_data.ts";
import {do_administrators_always_have, group_setting_value_schema} from "../realm_settings_data.ts";
import type {SelectOption} from "../settings_controls.tsx";
import {
    SettingsBanner,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

// A setting of the organization: the server's value, as register and
// realm events keep it, and the value the subsection shows, which is
// the user's unsaved change, if any.
export type RealmField<T> = {
    server: () => T;
    value: () => T;
    set: (value: T) => void;
};

export function create_realm_field<T>(
    pending: PendingChanges,
    name: string,
    schema: z.ZodMiniType<T>,
    fallback: T,
): RealmField<T> {
    const {state} = use_app();
    const server = (): T => read_setting(state.settings_data, `realm_${name}`, schema) ?? fallback;
    return {
        server,
        value: () => pending.value(name, server, schema),
        set(value) {
            pending.set(name, value, server());
        },
    };
}

// A field whose control is not one API value, such as a time limit
// select with its custom input. The pending change is the controls'
// state; to_input gives it for the server's value.
export function create_input_field<T, I>(
    pending: PendingChanges,
    key: string,
    server: () => T,
    to_input: (value: T) => I,
    schema: z.ZodMiniType<I>,
): {server_input: () => I; input: () => I; set: (input: I) => void} {
    const server_input = (): I => to_input(server());
    return {
        server_input,
        input: () => pending.value(key, server_input, schema),
        set(input) {
            pending.set(key, input, server_input());
        },
    };
}

export const time_limit_input_schema = z.object({choice: z.string(), custom: z.string()});

// A group setting, such as can_create_groups, kept in the form its
// picker gives, so that a value compares equal to the server's
// whenever it shows the same pills.
export function create_group_field(
    pending: PendingChanges,
    name: string,
): RealmField<GroupSettingValue> {
    const {state} = use_app();
    const field = create_realm_field<GroupSettingValue>(pending, name, group_setting_value_schema, {
        direct_members: [],
        direct_subgroups: [],
    });
    const server = (): GroupSettingValue => normalize_group_setting_value(field.server(), state);
    return {
        server,
        value: () => pending.value(name, server, group_setting_value_schema),
        set(value) {
            pending.set(name, value, server());
        },
    };
}

// The request for a group setting, as the web app sends it: the new
// value and the one it replaces, so that the server refuses a change
// made over someone else's.
export function group_setting_param(field: RealmField<GroupSettingValue>): Params[string] {
    return {new: field.value(), old: field.server()};
}

export function use_realm_permissions(): {is_admin: () => boolean; is_owner: () => boolean} {
    const {state} = use_app();
    return {
        is_admin: () => is_organization_admin(state),
        is_owner: () => is_organization_owner(state),
    };
}

export function use_realm_setting<T>(key: string, schema: z.ZodMiniType<T>, fallback: T): () => T {
    const {state} = use_app();
    return () => read_setting(state.settings_data, key, schema) ?? fallback;
}

// A subsection of organization settings, with Save changes and
// Discard while it has changes, for users who may make them.
// build_request turns the pending changes into the parameters of
// PATCH /realm.
export function RealmSubsection(props: {
    title: string;
    help_url?: string | undefined;
    can_edit: boolean;
    pending: PendingChanges;
    build_request: () => Params;
    // Why the changes cannot be saved, if they cannot.
    invalid?: () => string | boolean;
    children: JSX.Element;
}): JSX.Element {
    const {account} = use_app();
    const invalid = (): string | boolean => props.invalid?.() ?? false;
    return (
        <SettingsSubsection
            title={props.title}
            help_url={props.help_url}
            status={
                props.can_edit ? (
                    <SaveDiscardButtons
                        pending={props.pending}
                        save_disabled={invalid() !== false}
                        save_disabled_reason={
                            typeof invalid() === "string" ? String(invalid()) : undefined
                        }
                        on_save={async () => {
                            const params = props.build_request();
                            if (Object.keys(params).length > 0) {
                                await update_realm(account, params);
                            }
                        }}
                    />
                ) : undefined
            }
        >
            {props.children}
        </SettingsSubsection>
    );
}

// Shown above an organization section to users who may not change
// it, as the web app's organization_settings_tip.hbs.
export function AdminOnlyBanner(): JSX.Element {
    const permissions = use_realm_permissions();
    return (
        <Show when={!permissions.is_admin()}>
            <SettingsBanner variant="info">
                {$t({defaultMessage: "Only organization administrators can edit these settings."})}
            </SettingsBanner>
        </Show>
    );
}

// Shown above settings that only owners may change, to others.
export function OwnerOnlyBanner(): JSX.Element {
    return (
        <SettingsBanner variant="info">
            {$t({defaultMessage: "Only organization owners can edit these settings."})}
        </SettingsBanner>
    );
}

// A select of a numeric setting.
export function NumberSelect(props: {
    id: string;
    label: string;
    help_url?: string | undefined;
    field: RealmField<number>;
    options: readonly {value: string; label: string}[];
    disabled: boolean;
}): JSX.Element {
    return (
        <SettingsField label={props.label} for_id={props.id} help_url={props.help_url}>
            <SettingsSelect
                id={props.id}
                value={String(props.field.value())}
                options={props.options}
                disabled={props.disabled}
                on_change={(value) => {
                    props.field.set(Number.parseInt(value, 10));
                }}
            />
        </SettingsField>
    );
}

// Who has one of the organization's permissions.
export function GroupSettingField(props: {
    name: string;
    sentence: PermissionSentence;
    label: string;
    field: RealmField<GroupSettingValue>;
    can_edit: boolean;
    help_url?: string | undefined;
    tooltip?: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    const always_has_administrators = (): boolean => do_administrators_always_have(props.name);
    // Naming nobody means the administrators then.
    const value = (): GroupSettingValue => {
        const own_value = props.field.value();
        return always_has_administrators() && is_setting_group_set_to_nobody_group(own_value, state)
            ? (get_user_group_from_name("role:administrators", state)?.id ?? own_value)
            : own_value;
    };
    const config = createMemo(() => {
        const setting_config = get_group_permission_setting_config(props.name, "realm", state);
        return setting_config !== undefined && always_has_administrators()
            ? {...setting_config, allow_nobody_group: false}
            : setting_config;
    });
    // Every role has the administrators in it but the owners'.
    const others = (): OtherHolders | undefined =>
        always_has_administrators() &&
        get_group_setting_members(value(), state).group_ids.some((group_id) => {
            const group = state.user_groups[group_id];
            return group?.is_system_group === true && group.name !== "role:owners";
        })
            ? undefined
            : other_holders(props.name);
    return (
        <Show when={config()}>
            {(setting_config) => (
                <PermissionRule
                    sentence={props.sentence}
                    label={props.label}
                    value={value()}
                    config={setting_config()}
                    on_change={props.field.set}
                    disabled={!props.can_edit}
                    others={others()}
                    help_url={props.help_url}
                    tooltip={props.tooltip}
                />
            )}
        </Show>
    );
}

// A select of fixed choices with a custom number below it, as the
// web app's time-limit-setting: such as "Up to 10 minutes after
// posting" or "Custom", with "Time limit: [ 15 ] minutes".
export function TimeLimitField(props: {
    label: JSX.Element;
    options: readonly SelectOption[];
    input: TimeLimitInput;
    on_change: (input: TimeLimitInput) => void;
    custom_choice: string;
    // Before and after the custom input, such as "Time limit:" and
    // "minutes".
    custom_label: string;
    custom_unit?: string;
    help_url?: string | undefined;
    disabled?: boolean;
}): JSX.Element {
    const id = createUniqueId();
    const custom_id = createUniqueId();
    return (
        <SettingsField label={props.label} for_id={id} help_url={props.help_url}>
            <SettingsSelect
                id={id}
                value={props.input.choice}
                options={props.options}
                disabled={props.disabled === true}
                on_change={(choice) => {
                    props.on_change({...props.input, choice});
                }}
            />
            <Show when={props.input.choice === props.custom_choice}>
                <div class="realm-dependent-block realm-time-limit-custom">
                    <label class="realm-time-limit-custom-label" for={custom_id}>
                        {props.custom_label}
                    </label>
                    <SettingsTextInput
                        id={custom_id}
                        class="realm-time-limit-custom-input"
                        value={props.input.custom}
                        disabled={props.disabled === true}
                        on_input={(custom) => {
                            props.on_change({...props.input, custom});
                        }}
                    />
                    <Show when={props.custom_unit}>
                        {(unit) => <span class="realm-time-limit-unit">{unit()}</span>}
                    </Show>
                </div>
            </Show>
        </SettingsField>
    );
}

// The parameters of PATCH /realm for a subsection's changes. A change
// is sent as it is, unless convert names a key: then convert gives
// the parameters for it, such as both old and new values of a group
// setting.
export function request_from_changes(
    pending: PendingChanges,
    convert: Record<string, (() => Params) | undefined> = {},
): Params {
    const params: Params = {};
    for (const [key, value] of Object.entries(pending.changes())) {
        const converter = convert[key];
        if (converter !== undefined) {
            Object.assign(params, converter());
        } else if (
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
        ) {
            params[key] = value;
        }
    }
    return params;
}

// A page of the help center, on the organization's server.
export function use_help_url(): (path: string) => string {
    const {state} = use_app();
    return (path) => `${state.realm.realm_url}/help/${path}`;
}

// For a message with <i> tags, such as "Who can configure the
// per-channel <i>general chat</i> topic configuration": pass
// {i: italic_tag} to $t, and show its result with Italicized.
const italic_mark = "\0";
export function italic_tag(chunks: string[]): string {
    return `${italic_mark}${chunks.join("")}${italic_mark}`;
}

export function Italicized(props: {text: string}): JSX.Element {
    const parts = createMemo(() =>
        props.text.split(italic_mark).map((text, index) => ({text, italic: index % 2 === 1})),
    );
    return <For each={parts()}>{(part) => (part.italic ? <i>{part.text}</i> : part.text)}</For>;
}
