// The picker of a group setting, such as "Who can create public
// channels": a pill for each role, group or user that has the
// permission, as zulip/zulip's group_setting_pill.ts (Apache-2.0). A
// picker that may not be edited shows its pills as plain text.

import "./group_setting_picker.css";

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {MemberPillInput} from "../../pills/member_pill_input.tsx";
import {use_app} from "../../state/app_context.ts";
import type {GroupSettingValue} from "../../state/types.ts";
import type {PermissionSettingConfig} from "../realm_settings_data.ts";
import {
    get_group_setting_suggestions,
    pills_from_value,
    value_from_pills,
} from "../realm_settings_data.ts";

export function GroupSettingPicker(props: {
    id?: string;
    // The setting's label, for screen readers.
    label: string;
    value: GroupSettingValue;
    on_change: (value: GroupSettingValue) => void;
    config: PermissionSettingConfig;
    // Members only count as full members after this many days; 0
    // hides the full members group.
    waiting_period_threshold: number;
    disabled?: boolean;
    // Shown while the picker is empty.
    placeholder: string;
    // Whether the input has text that is not a pill yet, which keeps
    // the setting from being saved.
    on_text_change?: (has_text: boolean) => void;
}): JSX.Element {
    const {state} = use_app();
    const pills = createMemo(() => pills_from_value(props.value, state));
    return (
        <MemberPillInput
            id={props.id}
            class="settings-pill-field group-setting-picker"
            label={props.label}
            placeholder={props.placeholder}
            pills={pills()}
            on_change={(next) => {
                props.on_change(
                    value_from_pills(
                        next.flatMap((pill) => (pill.type === "channel" ? [] : pill)),
                        state,
                    ),
                );
            }}
            suggest={(query) =>
                get_group_setting_suggestions(query, {
                    state,
                    config: props.config,
                    pills: pills(),
                    waiting_period_threshold: props.waiting_period_threshold,
                })
            }
            on_text_change={props.on_text_change}
            disabled={props.disabled}
        />
    );
}
