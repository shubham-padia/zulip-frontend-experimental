// The values of the organization's custom profile fields, and what a
// field's field_data says about them.

import * as z from "zod/mini";

import {parse_json} from "./util.ts";

// The types of custom profile fields, as the API numbers them.
export const profile_field_types = {
    short_text: 1,
    long_text: 2,
    select: 3,
    date: 4,
    url: 5,
    user: 6,
    external_account: 7,
    pronouns: 8,
};

export type FieldChoice = {
    // The option's key in field_data, such as "0".
    value: string;
    text: string;
};

const choices_schema = z.record(z.string(), z.object({text: z.string(), order: z.string()}));

// A list of options' choices, in their order.
export function parse_choices(field_data: string): FieldChoice[] {
    const choices = choices_schema.safeParse(parse_json(field_data));
    if (!choices.success) {
        return [];
    }
    return Object.entries(choices.data)
        .toSorted(([, a], [, b]) => Number(a.order) - Number(b.order))
        .map(([value, choice]) => ({value, text: choice.text}));
}

const external_account_schema = z.object({
    subtype: z.string(),
    url_pattern: z.optional(z.string()),
});

export function parse_external_account(
    field_data: string,
): {subtype: string; url_pattern: string | undefined} | undefined {
    const parsed = external_account_schema.safeParse(parse_json(field_data));
    return parsed.success
        ? {subtype: parsed.data.subtype, url_pattern: parsed.data.url_pattern}
        : undefined;
}

// The user ids of a users field's value, such as "[8, 9]".
export function parse_user_ids(value = ""): number[] {
    const ids = z.array(z.number()).safeParse(parse_json(value));
    return ids.success ? ids.data : [];
}
