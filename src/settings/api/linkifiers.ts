// The organization's linkifiers and their requests. See
// https://zulip.com/api/get-linkifiers and the endpoints after it.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {ApiError, api_request} from "../../api/client.ts";
import {expand_url_template} from "../../url_template.ts";
import type {SettingsData} from "../settings_data.ts";
import {read_setting} from "../settings_data.ts";

// From feature level 471: an example the pattern matches, and the
// template that turns a pasted URL back into linkifier text.
export const linkifier_examples_feature_level = 471;
// From feature level 478: more URL templates for that.
export const linkifier_alternative_templates_feature_level = 478;

const linkifier_schema = z.object({
    id: z.number(),
    pattern: z.string(),
    url_template: z.string(),
    example_input: z.optional(z.nullable(z.string())),
    reverse_template: z.optional(z.nullable(z.string())),
    alternative_url_templates: z.optional(z.array(z.string())),
});
export type Linkifier = z.infer<typeof linkifier_schema>;

// In the order the server applies them.
export function read_linkifiers(data: SettingsData): Linkifier[] {
    return read_setting(data, "realm_linkifiers", z.array(linkifier_schema)) ?? [];
}

export type LinkifierFields = {
    pattern: string;
    url_template: string;
    example_input: string;
    reverse_template: string;
    alternative_url_templates: string[];
};

// The server refuses a linkifier as a Django form does: with the
// problems of each field, and "__all__" for those of no single field.
const linkifier_errors_schema = z.object({errors: z.record(z.string(), z.array(z.string()))});

export type LinkifierErrors = Partial<Record<keyof LinkifierFields | "__all__", string>>;

// The first problem of each field; undefined for other errors.
export function read_linkifier_errors(error: unknown): LinkifierErrors | undefined {
    if (!(error instanceof ApiError)) {
        return undefined;
    }
    const parsed = linkifier_errors_schema.safeParse(error.body);
    return parsed.success
        ? Object.fromEntries(
              Object.entries(parsed.data.errors).map(([field, [first]]) => [field, first]),
          )
        : undefined;
}

// The request parameters for the fields the server supports.
function linkifier_params(
    fields: LinkifierFields,
    feature_level: number,
): Record<string, string | string[]> {
    return {
        pattern: fields.pattern,
        url_template: fields.url_template,
        ...(feature_level >= linkifier_examples_feature_level && {
            example_input: fields.example_input,
            reverse_template: fields.reverse_template,
        }),
        ...(feature_level >= linkifier_alternative_templates_feature_level && {
            alternative_url_templates: fields.alternative_url_templates,
        }),
    };
}

export async function add_linkifier(
    account: Account,
    fields: LinkifierFields,
    feature_level: number,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/realm/filters",
        params: linkifier_params(fields, feature_level),
        schema: z.object({id: z.number()}),
    });
}

export async function update_linkifier(
    account: Account,
    linkifier_id: number,
    fields: LinkifierFields,
    feature_level: number,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/realm/filters/${linkifier_id}`,
        params: linkifier_params(fields, feature_level),
        schema: z.object({}),
    });
}

export async function delete_linkifier(account: Account, linkifier_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/realm/filters/${linkifier_id}`,
        schema: z.object({}),
    });
}

export async function reorder_linkifiers(account: Account, ordered_ids: number[]): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/realm/linkifiers",
        params: {ordered_linkifier_ids: ordered_ids},
        schema: z.object({}),
    });
}

// The example text in parts, with the parts the linkifier turns into
// links, as Zulip's Markdown processor would. Patterns are re2
// syntax, close enough to JavaScript's for an example: named groups
// are written (?P<name>...) there. A pattern JavaScript cannot
// compile shows the example as plain text.
export function linkify_example(
    example: string,
    pattern: string,
    url_template: string,
): {text: string; url?: string}[] {
    let regex: RegExp;
    try {
        regex = new RegExp(pattern.replaceAll("(?P<", "(?<"), "gu");
    } catch {
        return [{text: example}];
    }
    const parts: {text: string; url?: string}[] = [];
    let last = 0;
    for (const match of example.matchAll(regex)) {
        if (match[0] === "") {
            continue;
        }
        if (match.index > last) {
            parts.push({text: example.slice(last, match.index)});
        }
        parts.push({text: match[0], url: expand_url_template(url_template, match.groups ?? {})});
        last = match.index + match[0].length;
    }
    if (last < example.length) {
        parts.push({text: example.slice(last)});
    }
    return parts;
}
