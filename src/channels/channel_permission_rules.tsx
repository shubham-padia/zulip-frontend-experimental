// Who may do what in a channel, as a rule for each permission, such as
// "Moderators can delete any message in this channel."

import "./channel_permission_rules.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CheckIcon, CloseIcon} from "../icons.tsx";
import {PermissionRule} from "../permission_rule/permission_rule.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import type {GroupSettingValue} from "../state/types.ts";

import type {GroupSettingSection} from "./channel_permission_sections.ts";
import {
    channel_permission_sections,
    text_for_nobody_in_channel,
} from "./channel_permission_sections.ts";
import {everyone_can_subscribe_note} from "./channel_setting_fields.tsx";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

// Whether the person being checked has a permission.
function PermissionMark(props: {is_allowed: boolean}): JSX.Element {
    return (
        <Show
            when={props.is_allowed}
            fallback={
                <span
                    class="channel-permission-not-allowed"
                    role="img"
                    aria-label={$t({defaultMessage: "Not allowed"})}
                >
                    <CloseIcon class="channel-permission-mark-icon" />
                </span>
            }
        >
            <span
                class="channel-permission-allowed"
                role="img"
                aria-label={$t({defaultMessage: "Allowed"})}
            >
                <CheckIcon class="channel-permission-mark-icon" />
            </span>
        </Show>
    );
}

export function ChannelPermissionRules(props: {
    // Undefined for a setting that the channel does not have.
    value: (name: ChannelGroupSettingName) => GroupSettingValue | undefined;
    is_disabled: (name: ChannelGroupSettingName) => boolean;
    // Why a setting is disabled, if there is more to say.
    disabled_reason: (name: ChannelGroupSettingName) => string | undefined;
    is_private: boolean;
    // Whether the person being checked has the permission, if there is
    // one.
    is_allowed: (name: ChannelGroupSettingName) => boolean | undefined;
    on_change: (name: ChannelGroupSettingName, value: GroupSettingValue) => void;
}): JSX.Element {
    const {state} = use_app();
    // Whether this server has any permission of a section.
    const is_shown = (section: GroupSettingSection): boolean =>
        section.fields.some(
            ({name}) =>
                props.value(name) !== undefined &&
                get_group_permission_setting_config(name, "stream", state) !== undefined,
        );
    return (
        <For each={channel_permission_sections()}>
            {(section) => (
                <Show when={is_shown(section)}>
                    <SettingsSubsection class="channel-permission-section" title={section.title()}>
                        <For each={section.fields}>
                            {(field) => (
                                <Show
                                    when={get_group_permission_setting_config(
                                        field.name,
                                        "stream",
                                        state,
                                    )}
                                >
                                    {(config) => (
                                        <Show when={props.value(field.name)}>
                                            {(value) => (
                                                <PermissionRule
                                                    sentence={field.sentence}
                                                    label={field.label()}
                                                    help_url={field.help_url}
                                                    value={value()}
                                                    config={config()}
                                                    disabled={props.is_disabled(field.name)}
                                                    tooltip={props.disabled_reason(field.name)}
                                                    nobody_text={text_for_nobody_in_channel(
                                                        field.name,
                                                        props.is_private,
                                                    )}
                                                    note={
                                                        field.name === "can_subscribe_group" &&
                                                        !props.is_private
                                                            ? everyone_can_subscribe_note()
                                                            : undefined
                                                    }
                                                    mark={
                                                        <Show
                                                            when={
                                                                props.is_allowed(field.name) !==
                                                                undefined
                                                            }
                                                        >
                                                            <PermissionMark
                                                                is_allowed={
                                                                    props.is_allowed(field.name) ===
                                                                    true
                                                                }
                                                            />
                                                        </Show>
                                                    }
                                                    on_change={(next) => {
                                                        props.on_change(field.name, next);
                                                    }}
                                                />
                                            )}
                                        </Show>
                                    )}
                                </Show>
                            )}
                        </For>
                    </SettingsSubsection>
                </Show>
            )}
        </For>
    );
}
