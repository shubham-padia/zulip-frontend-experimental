// Who may do what in a channel, as a table: a row for each permission,
// and a column for each role, of which the lowest that has it is
// chosen. Groups and people come in addition. Where there is no room
// for the table, each permission has a menu of the roles.

import "./channel_permission_grid.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon, CloseIcon, PlusIcon} from "../icons.tsx";
import {min_width_query, user_font_size_px} from "../layout/information_density.ts";
import {create_media_query} from "../layout/media_query.ts";
import {Popover} from "../popovers/popover.tsx";
import {GroupSettingPicker} from "../settings/controls/group_setting_picker.tsx";
import {SettingsField, SettingsSelect, SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import type {GroupSettingValue} from "../state/types.ts";

import type {GroupSettingField, GroupSettingSection} from "./channel_permission_sections.ts";
import {channel_permission_sections} from "./channel_permission_sections.ts";
import type {LevelRole} from "./channel_role_level.ts";
import {
    includes_role,
    is_role_allowed,
    lowest_role,
    lowest_role_name,
    other_holder_names,
    role_plural_name,
    roles_to_choose,
    with_lowest_role,
} from "./channel_role_level.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

// From this width, the table fits beside the list of channels.
const TABLE_MIN_WINDOW_WIDTH_PX = 1060;

export type PermissionGridProps = {
    // Undefined for a setting that the channel does not have.
    value: (name: ChannelGroupSettingName) => GroupSettingValue | undefined;
    is_disabled: (name: ChannelGroupSettingName) => boolean;
    // Why a setting is disabled, if there is more to say.
    disabled_reason: (name: ChannelGroupSettingName) => string | undefined;
    // What else decides who has the permission, under its name.
    note: (name: ChannelGroupSettingName) => string | undefined;
    // Whether the person being checked has the permission, if there is
    // one.
    is_allowed: (name: ChannelGroupSettingName) => boolean | undefined;
    on_change: (name: ChannelGroupSettingName, value: GroupSettingValue) => void;
};

type PermissionProps = {
    field: GroupSettingField;
    config: GroupPermissionSettingConfig;
    value: GroupSettingValue;
    roles: readonly LevelRole[];
    grid: PermissionGridProps;
};

function PermissionName(props: {field: GroupSettingField; grid: PermissionGridProps}): JSX.Element {
    const allowed = (): boolean | undefined => props.grid.is_allowed(props.field.name);
    return (
        <>
            <span class="channel-permission-name">
                {props.field.short_label()}
                <Show when={props.field.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                <Show when={allowed() === true}>
                    <span
                        class="channel-permission-allowed"
                        role="img"
                        aria-label={$t({defaultMessage: "Allowed"})}
                    >
                        <CheckIcon class="channel-permission-mark-icon" />
                    </span>
                </Show>
                <Show when={allowed() === false}>
                    <span
                        class="channel-permission-not-allowed"
                        role="img"
                        aria-label={$t({defaultMessage: "Not allowed"})}
                    >
                        <CloseIcon class="channel-permission-mark-icon" />
                    </span>
                </Show>
            </span>
            <Show when={props.grid.note(props.field.name)}>
                {(note) => <span class="channel-permission-note">{note()}</span>}
            </Show>
        </>
    );
}

// The groups and people that have a permission besides a role. Opens the
// picker of the whole setting.
function OtherHolders(props: PermissionProps): JSX.Element {
    const {state} = use_app();
    const [anchor, set_anchor] = createSignal<HTMLElement>();
    const names = createMemo(() => other_holder_names(props.value, state));
    const disabled = (): boolean => props.grid.is_disabled(props.field.name);
    const chips = (): JSX.Element => (
        <For each={names()}>
            {(name) => (
                <span dir="auto" class="channel-permission-holder">
                    {name}
                </span>
            )}
        </For>
    );
    return (
        <Show
            when={!disabled()}
            fallback={<span class="channel-permission-holders">{chips()}</span>}
        >
            <button
                type="button"
                class="channel-permission-holders channel-permission-holders-button"
                aria-label={
                    names().length === 0
                        ? $t(
                              {defaultMessage: "{permission}: add groups or people"},
                              {permission: props.field.short_label()},
                          )
                        : $t(
                              {defaultMessage: "{permission}: change groups and people"},
                              {permission: props.field.short_label()},
                          )
                }
                aria-haspopup="dialog"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            >
                {chips()}
                <PlusIcon class="channel-permission-plus" />
            </button>
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement="bottom-end"
                        label={props.field.label()}
                        role="dialog"
                        class="channel-permission-popover"
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <p class="channel-permission-popover-title">{props.field.label()}</p>
                        <GroupSettingPicker
                            id={`id_${props.field.name}`}
                            label={props.field.label()}
                            value={props.value}
                            config={props.config}
                            placeholder={$t({defaultMessage: "Add roles, groups or users"})}
                            on_change={(value) => {
                                props.grid.on_change(props.field.name, value);
                            }}
                        />
                    </Popover>
                )}
            </Show>
        </Show>
    );
}

function PermissionTableRow(props: PermissionProps): JSX.Element {
    const {state} = use_app();
    const radio_name = createUniqueId();
    const lowest = (): LevelRole | undefined => lowest_role(props.value, state);
    const set_lowest = (role: LevelRole | undefined): void => {
        props.grid.on_change(props.field.name, with_lowest_role(props.value, role, state));
    };
    // Choosing the chosen role again takes the permission from every
    // role. Returns whether it did.
    const take_from_all_roles = (role: LevelRole): boolean => {
        if (lowest() !== role || !is_role_allowed(undefined, props.config)) {
            return false;
        }
        set_lowest(undefined);
        return true;
    };
    return (
        <tr data-tooltip={props.grid.disabled_reason(props.field.name)}>
            <th scope="row" data-tooltip={props.field.label()}>
                <PermissionName field={props.field} grid={props.grid} />
            </th>
            <For each={props.roles}>
                {(role) => (
                    <td
                        class={{
                            "channel-permission-cell": true,
                            "is-included": includes_role(lowest(), role),
                            "is-lowest": lowest() === role,
                        }}
                    >
                        <label class="channel-permission-choice">
                            <input
                                type="radio"
                                class="visually-hidden"
                                name={radio_name}
                                aria-label={$t(
                                    {defaultMessage: "{permission}: {who}"},
                                    {
                                        permission: props.field.short_label(),
                                        who: lowest_role_name(role),
                                    },
                                )}
                                checked={lowest() === role}
                                disabled={
                                    props.grid.is_disabled(props.field.name) ||
                                    !is_role_allowed(role, props.config)
                                }
                                onClick={() => {
                                    take_from_all_roles(role);
                                }}
                                // Browsers send no click for Space on
                                // a chosen one.
                                onKeyUp={(event) => {
                                    if (event.key === " " && take_from_all_roles(role)) {
                                        event.preventDefault();
                                    }
                                }}
                                onChange={() => {
                                    set_lowest(role);
                                }}
                            />
                            <span class="channel-permission-dot">
                                <CheckIcon class="channel-permission-check" />
                            </span>
                        </label>
                    </td>
                )}
            </For>
            <td class="channel-permission-others">
                <OtherHolders {...props} />
            </td>
        </tr>
    );
}

function PermissionMenuRow(props: PermissionProps): JSX.Element {
    const {state} = use_app();
    const id = createUniqueId();
    const lowest = (): LevelRole | undefined => lowest_role(props.value, state);
    const options = createMemo(() => [
        ...props.roles
            .filter((role) => is_role_allowed(role, props.config) || role === lowest())
            .map((role) => ({value: role, label: lowest_role_name(role)})),
        ...(is_role_allowed(undefined, props.config) || lowest() === undefined
            ? [
                  {
                      value: "",
                      label:
                          other_holder_names(props.value, state).length === 0
                              ? lowest_role_name(undefined)
                              : $t({defaultMessage: "No role"}),
                  },
              ]
            : []),
    ]);
    return (
        <SettingsField
            class="channel-permission-field"
            label={<PermissionName field={props.field} grid={props.grid} />}
            for_id={id}
            tooltip={props.grid.disabled_reason(props.field.name)}
        >
            <div class="channel-permission-controls">
                <SettingsSelect
                    id={id}
                    label={props.field.label()}
                    value={lowest() ?? ""}
                    options={options()}
                    disabled={props.grid.is_disabled(props.field.name)}
                    on_change={(value) => {
                        props.grid.on_change(
                            props.field.name,
                            with_lowest_role(
                                props.value,
                                props.roles.find((role) => role === value),
                                state,
                            ),
                        );
                    }}
                />
                <OtherHolders {...props} />
            </div>
        </SettingsField>
    );
}

export function ChannelPermissionGrid(props: PermissionGridProps): JSX.Element {
    const {state} = use_app();
    const has_room_for_table = create_media_query(() =>
        min_width_query(TABLE_MIN_WINDOW_WIDTH_PX, user_font_size_px(state.settings_data)),
    );
    const sections = channel_permission_sections();
    // Whether this server has any permission of a section.
    const is_shown = (section: GroupSettingSection): boolean =>
        section.fields.some(
            ({name}) =>
                props.value(name) !== undefined &&
                get_group_permission_setting_config(name, "stream", state) !== undefined,
        );
    const roles = createMemo(() =>
        roles_to_choose(
            sections.flatMap((section) =>
                section.fields.flatMap(({name}) => props.value(name) ?? []),
            ),
            state,
            state.realm.realm_waiting_period_threshold,
        ),
    );
    const rows = (
        section: GroupSettingSection,
        Row: (row_props: PermissionProps) => JSX.Element,
    ): JSX.Element => (
        <For each={section.fields}>
            {(field) => (
                <Show when={get_group_permission_setting_config(field.name, "stream", state)}>
                    {(config) => (
                        <Show when={props.value(field.name)}>
                            {(value) => (
                                <Row
                                    field={field}
                                    config={config()}
                                    value={value()}
                                    roles={roles()}
                                    grid={props}
                                />
                            )}
                        </Show>
                    )}
                </Show>
            )}
        </For>
    );
    return (
        <Show
            when={has_room_for_table()}
            fallback={
                <For each={sections}>
                    {(section) => (
                        <Show when={is_shown(section)}>
                            <SettingsSubsection
                                class="channel-permission-section"
                                title={section.title()}
                            >
                                {rows(section, PermissionMenuRow)}
                            </SettingsSubsection>
                        </Show>
                    )}
                </For>
            }
        >
            <div class="settings-card channel-permission-card">
                <table class="channel-permission-table">
                    <thead>
                        <tr>
                            <td />
                            <For each={roles()}>
                                {(role) => <th scope="col">{role_plural_name(role)}</th>}
                            </For>
                            <th scope="col" class="channel-permission-others">
                                {$t({defaultMessage: "Groups and people"})}
                            </th>
                        </tr>
                    </thead>
                    <For each={sections}>
                        {(section) => (
                            <Show when={is_shown(section)}>
                                <tbody>
                                    <tr class="channel-permission-group">
                                        <th scope="rowgroup" colspan={roles().length + 2}>
                                            {section.title()}
                                        </th>
                                    </tr>
                                    {rows(section, PermissionTableRow)}
                                </tbody>
                            </Show>
                        )}
                    </For>
                </table>
            </div>
        </Show>
    );
}
