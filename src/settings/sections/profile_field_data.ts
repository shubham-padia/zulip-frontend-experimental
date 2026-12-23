// The organization's custom profile fields, as the settings read
// them from register's custom_profile_fields, following zulip/zulip's
// web/src/settings_profile_fields.ts and settings_components.ts
// (Apache-2.0).

import * as z from "zod/mini";

import type {FieldChoice} from "../../custom_profile_fields.ts";
import {profile_field_types} from "../../custom_profile_fields.ts";
import {$t} from "../../i18n.ts";
import {strcmp} from "../../util.ts";
import type {SettingsData} from "../settings_data.ts";

// No more than this many fields show on the user card.
export const MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS = 2;

// Why another field cannot be shown on the user card.
export function summary_full_reason(): string {
    return $t({
        defaultMessage: "Only 2 custom profile fields can be displayed on the user card.",
    });
}

const profile_field_schema = z.object({
    id: z.number(),
    type: z.number(),
    order: z.number(),
    name: z.string(),
    hint: z.string(),
    // JSON: the options of a list of options, or an external
    // account's subtype and URL pattern.
    field_data: z.string(),
    display_in_profile_summary: z.optional(z.boolean()),
    required: z.optional(z.boolean()),
    // From feature level 296.
    editable_by_user: z.optional(z.boolean()),
    // From feature level 397.
    use_for_user_matching: z.optional(z.boolean()),
});

export type ProfileField = {
    id: number;
    type: number;
    order: number;
    name: string;
    hint: string;
    field_data: string;
    display_in_profile_summary: boolean;
    required: boolean;
    editable_by_user: boolean;
    use_for_user_matching: boolean;
};

export function read_profile_fields(data: SettingsData): ProfileField[] {
    const fields = data["custom_profile_fields"];
    if (!Array.isArray(fields)) {
        return [];
    }
    const result: ProfileField[] = [];
    for (const field of fields) {
        const parsed = profile_field_schema.safeParse(field);
        if (parsed.success) {
            result.push({
                ...parsed.data,
                display_in_profile_summary: parsed.data.display_in_profile_summary ?? false,
                required: parsed.data.required ?? false,
                editable_by_user: parsed.data.editable_by_user ?? true,
                use_for_user_matching: parsed.data.use_for_user_matching ?? false,
            });
        }
    }
    return result.toSorted((a, b) => a.order - b.order);
}

const field_types_schema = z.record(z.string(), z.object({id: z.number(), name: z.string()}));

// The field types the server offers, as register's
// custom_profile_field_types names them, sorted by name.
export function read_field_types(data: SettingsData): {id: number; name: string}[] {
    const types = field_types_schema.safeParse(data["custom_profile_field_types"]);
    if (!types.success) {
        return [];
    }
    return Object.values(types.data).toSorted((a, b) => strcmp(a.name, b.name));
}

export function field_type_name(data: SettingsData, type_id: number): string {
    return read_field_types(data).find((type) => type.id === type_id)?.name ?? "";
}

// The user card shows any field but a users field.
export function can_display_in_profile_summary(type: number): boolean {
    return type !== profile_field_types.user;
}

export function can_use_for_user_matching(type: number): boolean {
    return type === profile_field_types.short_text || type === profile_field_types.external_account;
}

// The field_data of choices, numbered in order from 1. Empty
// choices are left out.
export function choices_field_data(
    choices: readonly FieldChoice[],
): Record<string, {text: string; order: string}> {
    const data: Record<string, {text: string; order: string}> = {};
    let order = 1;
    for (const choice of choices) {
        if (choice.text.trim() !== "") {
            data[choice.value] = {text: choice.text, order: String(order)};
            order += 1;
        }
    }
    return data;
}

// A value for a new choice, unused by the others.
export function new_choice_value(choices: readonly FieldChoice[]): string {
    let value = 0;
    for (const choice of choices) {
        const number = Number.parseInt(choice.value, 10);
        if (!Number.isNaN(number)) {
            value = Math.max(value, number + 1);
        }
    }
    return String(value);
}

export type ExternalAccountType = {
    key: string;
    // Such as "GitHub".
    text: string;
    // The field's default label and hint.
    name: string;
    hint: string;
};

const default_external_accounts_schema = z.record(
    z.string(),
    z.object({text: z.string(), name: z.string(), hint: z.string()}),
);

// The external account types the server knows, sorted by name.
export function read_external_account_types(data: SettingsData): ExternalAccountType[] {
    const accounts = default_external_accounts_schema.safeParse(
        data["realm_default_external_accounts"],
    );
    if (!accounts.success) {
        return [];
    }
    return Object.entries(accounts.data)
        .map(([key, account]) => ({key, ...account}))
        .toSorted((a, b) => strcmp(a.text, b.text));
}

export function pronouns_defaults(): {name: string; hint: string} {
    return {
        name: $t({defaultMessage: "Pronouns"}),
        hint: $t({defaultMessage: "What pronouns should people use to refer to you?"}),
    };
}
