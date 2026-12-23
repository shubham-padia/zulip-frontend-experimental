// A group setting among a channel's permissions.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {group_setting_value_schema} from "../api/register.ts";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";
import {GroupSettingPicker} from "../settings/controls/group_setting_picker.tsx";
import type {PickerTexts} from "../settings/controls/picker_texts.ts";
import {normalize_group_setting_value} from "../settings/realm_settings_data.ts";
import type {PendingChanges} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import type {ChannelInfo, GroupSettingValue} from "../state/types.ts";

import {can_change_permissions_requiring_metadata_access} from "./channel_permissions.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

// A setting that names a role, a group or people, for those who may
// change the channel's permissions.
export function ChannelGroupField(props: {
    channel: ChannelInfo;
    pending: PendingChanges;
    texts: PickerTexts;
    name: ChannelGroupSettingName;
    label: string;
    // Drawn in place of the label, when it is more than text.
    rich_label?: JSX.Element;
    help_url?: string;
    // Whether something else than the user's permission to change the
    // channel's permissions disables it, and why, as its tooltip.
    disabled?: boolean;
    disabled_reason?: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    // In the form the picker gives, so that a value compares equal to
    // the server's whenever it shows the same pills.
    const server_value = (): GroupSettingValue =>
        normalize_group_setting_value(props.channel[props.name], state);
    const value = (): GroupSettingValue =>
        props.pending.value(props.name, server_value, group_setting_value_schema);
    const disabled = (): boolean =>
        props.disabled === true ||
        !can_change_permissions_requiring_metadata_access(state, props.channel);
    const id = (): string => `id_${props.name}`;
    return (
        <div class="settings-field" data-tooltip={disabled() ? props.disabled_reason : undefined}>
            <div class="settings-field-label-row">
                <label class="settings-field-label" for={id()}>
                    {props.rich_label ?? props.label}
                </label>
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
            </div>
            <Show when={get_group_permission_setting_config(props.name, "stream", state)}>
                {(config) => (
                    <GroupSettingPicker
                        id={id()}
                        label={props.label}
                        value={value()}
                        config={config()}
                        disabled={disabled()}
                        placeholder={
                            disabled()
                                ? $t({defaultMessage: "Nobody"})
                                : $t({defaultMessage: "Add roles, groups or users"})
                        }
                        on_change={(next) => {
                            props.pending.set(props.name, next, server_value());
                        }}
                        on_text_change={props.texts.on_text_change(props.name)}
                    />
                )}
            </Show>
        </div>
    );
}
