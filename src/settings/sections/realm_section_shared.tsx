// Pieces shared by the organization profile, settings and
// permissions sections: subsections that save their changes with
// PATCH /realm, fields that read the server's value and keep the
// user's changes, and the controls the web app's settings_org.ts
// builds for time limits, group settings and plan limits.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import type {Params} from "../../api/client.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin, is_organization_owner} from "../../state/permissions.ts";
import type {GroupSettingValue} from "../../state/types.ts";
import {update_realm} from "../api/realm.ts";
import {GroupSettingPicker} from "../controls/group_setting_picker.tsx";
import type {TimeLimitInput} from "../realm_settings_data.ts";
import {
    empty_group_setting_placeholder,
    get_realm_permission_config,
    group_setting_value_schema,
    normalize_group_setting_value,
} from "../realm_settings_data.ts";
import type {PendingChanges, SelectOption} from "../settings_controls.tsx";
import {
    HelpLink,
    SaveDiscardButtons,
    SettingsBanner,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
    create_pending_changes,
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
    help_url?: string;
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
            {...(props.help_url !== undefined && {help_url: props.help_url})}
            status={
                <Show when={props.can_edit}>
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
                </Show>
            }
        >
            {props.children}
        </SettingsSubsection>
    );
}

export function new_pending_changes(): PendingChanges {
    return create_pending_changes();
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

// Shown where a setting needs a paid plan, as the web app's
// upgrade_tip_widget.hbs. Guests do not see it.
export function UpgradeBanner(): JSX.Element {
    const {state} = use_app();
    const plan_is_not_limited = use_realm_setting("zulip_plan_is_not_limited", z.boolean(), true);
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest === true;
    return (
        <Show when={!plan_is_not_limited() && !is_guest()}>
            <SettingsBanner variant="info">
                <span class="realm-upgrade-banner">
                    {$t({defaultMessage: "Available on Zulip Cloud Standard."})}{" "}
                    <a href="/upgrade/" target="_blank" rel="noopener noreferrer">
                        {$t({defaultMessage: "Upgrade"})}
                    </a>
                </span>
            </SettingsBanner>
        </Show>
    );
}

// A select of a numeric setting.
export function NumberSelect(props: {
    id: string;
    label: string;
    help_url?: string;
    field: RealmField<number>;
    options: readonly {value: string; label: string}[];
    disabled: boolean;
}): JSX.Element {
    return (
        <SettingsField
            label={props.label}
            for_id={props.id}
            {...(props.help_url !== undefined && {help_url: props.help_url})}
        >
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

// A labelled group setting picker, as the web app's
// group_setting_value_pill_input.hbs.
export function GroupSettingField(props: {
    name: string;
    label: JSX.Element;
    // The label as text, for screen readers.
    label_text: string;
    field: RealmField<GroupSettingValue>;
    can_edit: boolean;
    help_url?: string;
    // Reports whether the picker has text that is not a pill yet.
    on_text_change?: (has_text: boolean) => void;
}): JSX.Element {
    const {state} = use_app();
    const id = createUniqueId();
    const config = createMemo(() => get_realm_permission_config(state.settings_data, props.name));
    const waiting_period = use_realm_setting("realm_waiting_period_threshold", z.number(), 0);
    return (
        <Show when={config()}>
            {(setting_config) => (
                <div class="settings-field realm-group-setting">
                    <div class="settings-field-label-row">
                        <label class="settings-field-label" for={id}>
                            {props.label}
                        </label>
                        <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                    </div>
                    <GroupSettingPicker
                        id={id}
                        label={props.label_text}
                        value={props.field.value()}
                        on_change={(value) => {
                            props.field.set(value);
                        }}
                        config={setting_config()}
                        waiting_period_threshold={waiting_period()}
                        disabled={!props.can_edit}
                        placeholder={empty_group_setting_placeholder(props.name, props.can_edit)}
                        {...(props.on_text_change !== undefined && {
                            on_text_change: props.on_text_change,
                        })}
                    />
                </div>
            )}
        </Show>
    );
}

// Tracks which group pickers of a subsection have text that is not a
// pill yet: while any has, the subsection cannot be saved.
export function create_picker_texts(): {
    on_text_change: (name: string) => (has_text: boolean) => void;
    any: () => boolean;
} {
    const [texts, set_texts] = createSignal<Record<string, boolean>>({});
    return {
        on_text_change: (name) => (has_text) => {
            set_texts((all) => ({...all, [name]: has_text}));
        },
        any: () => Object.values(texts()).some(Boolean),
    };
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
    help_url?: string;
    disabled?: boolean;
}): JSX.Element {
    const id = createUniqueId();
    const custom_id = createUniqueId();
    return (
        <div class="settings-field">
            <div class="settings-field-label-row">
                <label class="settings-field-label" for={id}>
                    {props.label}
                </label>
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
            </div>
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
        </div>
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
