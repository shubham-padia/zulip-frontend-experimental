// The organization's custom profile fields, as the settings read
// them from register's custom_profile_fields, following zulip/zulip's
// web/src/settings_profile_fields.ts and settings_components.ts
// (Apache-2.0).

import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import type {SettingsData} from "../settings_data.ts";

export const SHORT_TEXT = 1;
export const LONG_TEXT = 2;
export const SELECT = 3;
export const DATE = 4;
export const URL_FIELD = 5;
export const USER = 6;
export const EXTERNAL_ACCOUNT = 7;
export const PRONOUNS = 8;

// No more than this many fields show on the user card.
export const MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS = 2;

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
    return Object.values(types.data).toSorted((a, b) => a.name.localeCompare(b.name));
}

export function field_type_name(data: SettingsData, type_id: number): string {
    return read_field_types(data).find((type) => type.id === type_id)?.name ?? "";
}

// The user card shows any field but a users field.
export function can_display_in_profile_summary(type: number): boolean {
    return type !== USER;
}

export function can_use_for_user_matching(type: number): boolean {
    return type === SHORT_TEXT || type === EXTERNAL_ACCOUNT;
}

export type FieldChoice = {
    // The option's key in field_data, such as "0".
    value: string;
    text: string;
};

const choices_schema = z.record(z.string(), z.object({text: z.string(), order: z.string()}));

// A list of options' choices, in their order.
export function parse_choices(field_data: string): FieldChoice[] {
    let raw: unknown;
    try {
        raw = JSON.parse(field_data);
    } catch {
        return [];
    }
    const choices = choices_schema.safeParse(raw);
    if (!choices.success) {
        return [];
    }
    return Object.entries(choices.data)
        .toSorted(([, a], [, b]) => Number(a.order) - Number(b.order))
        .map(([value, choice]) => ({value, text: choice.text}));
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

const external_account_schema = z.object({
    subtype: z.string(),
    url_pattern: z.optional(z.string()),
});

export function parse_external_account(
    field_data: string,
): {subtype: string; url_pattern: string | undefined} | undefined {
    let raw: unknown;
    try {
        raw = JSON.parse(field_data);
    } catch {
        return undefined;
    }
    const parsed = external_account_schema.safeParse(raw);
    return parsed.success
        ? {subtype: parsed.data.subtype, url_pattern: parsed.data.url_pattern}
        : undefined;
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
        .toSorted((a, b) => a.text.localeCompare(b.text));
}

// The user ids of a users field's value, such as "[8, 9]".
export function parse_user_ids(value: string | undefined): number[] {
    if (value === undefined || value === "") {
        return [];
    }
    try {
        const ids = z.array(z.number()).safeParse(JSON.parse(value));
        return ids.success ? ids.data : [];
    } catch {
        return [];
    }
}

export function pronouns_defaults(): {name: string; hint: string} {
    return {
        name: $t({defaultMessage: "Pronouns"}),
        hint: $t({defaultMessage: "What pronouns should people use to refer to you?"}),
    };
}
