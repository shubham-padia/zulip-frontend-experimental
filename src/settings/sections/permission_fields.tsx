// What the sections of Organization permissions share: a group
// setting and a time limit, each as a field that saves with the
// others of its section.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import type {Params} from "../../api/client.ts";
import {$t} from "../../i18n.ts";
import type {GroupSettingValue} from "../../state/types.ts";
import type {PickerTexts} from "../controls/picker_texts.ts";
import type {PendingChanges} from "../pending_changes.tsx";
import {realm_group_setting_labels as labels} from "../realm_group_setting_labels.ts";
import type {TimeLimitInput} from "../realm_settings_data.ts";
import {
    time_limit_input,
    time_limit_options,
    time_limit_param,
    time_limit_seconds,
} from "../realm_settings_data.ts";

import type {RealmField} from "./realm_section_shared.tsx";
import {
    GroupSettingField,
    TimeLimitField,
    create_group_field,
    create_input_field,
    create_realm_field,
    group_setting_param,
    time_limit_input_schema,
} from "./realm_section_shared.tsx";

// The group settings of a subsection, and the parameters that save
// their changes.
export type GroupFields<N extends string> = {
    field: (name: N) => RealmField<GroupSettingValue>;
    converters: Record<string, () => Params>;
};

export function create_group_fields<const N extends string>(
    pending: PendingChanges,
    names: readonly N[],
): GroupFields<N> {
    const fields = new Map<string, RealmField<GroupSettingValue>>();
    for (const name of names) {
        fields.set(name, create_group_field(pending, name));
    }
    return {
        field(name) {
            const field = fields.get(name);
            if (field === undefined) {
                throw new Error(`Unknown group setting: ${name}`);
            }
            return field;
        },
        converters: Object.fromEntries(
            [...fields].map(([name, field]) => [
                name,
                () => ({[name]: group_setting_param(field)}),
            ]),
        ),
    };
}

export type LimitField = {
    input: () => TimeLimitInput;
    set: (input: TimeLimitInput) => void;
    convert: () => Params;
    invalid: () => boolean;
};

// A time limit in seconds, null for any time, as a select and its
// custom input in minutes.
export function create_time_limit_field(pending: PendingChanges, name: string): LimitField {
    const server = create_realm_field(pending, name, z.nullable(z.number()), null);
    const field = create_input_field(
        pending,
        name,
        server.server,
        time_limit_input,
        time_limit_input_schema,
    );
    return {
        input: field.input,
        set: field.set,
        invalid: () => time_limit_seconds(field.input()) === undefined,
        convert() {
            const seconds = time_limit_seconds(field.input());
            return seconds === undefined || seconds === server.server()
                ? {}
                : {[name]: time_limit_param(seconds)};
        },
    };
}

// A group setting whose name is its key in `labels`.
export function PermissionField<N extends keyof typeof labels>(props: {
    name: N;
    groups: GroupFields<N>;
    texts: PickerTexts;
    can_edit: boolean;
    help_url?: string;
}): JSX.Element {
    return (
        <GroupSettingField
            name={props.name}
            label={labels[props.name]()}
            label_text={labels[props.name]()}
            field={props.groups.field(props.name)}
            can_edit={props.can_edit}
            help_url={props.help_url}
            on_text_change={props.texts.on_text_change(props.name)}
        />
    );
}

function minutes_unit(input: TimeLimitInput): string {
    const count = Number.parseFloat(input.custom);
    return $t(
        {defaultMessage: "{count, plural, one {minute} other {minutes}}"},
        {count: Number.isNaN(count) ? 0 : count},
    );
}

export function MessageTimeLimitField(props: {
    label: string;
    // Whom it does not apply to, in parentheses after the label.
    note?: string;
    limit: LimitField;
    disabled: boolean;
}): JSX.Element {
    return (
        <TimeLimitField
            label={
                <>
                    {props.label}
                    <Show when={props.note}>
                        {(note) => (
                            <>
                                {" "}
                                <span class="settings-label-note">({note()})</span>
                            </>
                        )}
                    </Show>
                </>
            }
            options={time_limit_options()}
            input={props.limit.input()}
            on_change={props.limit.set}
            custom_choice="custom_period"
            custom_label={$t({defaultMessage: "Time limit:"})}
            custom_unit={minutes_unit(props.limit.input())}
            disabled={props.disabled}
        />
    );
}
