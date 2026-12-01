// Requests of the organization's settings, as zulip/zulip's
// web/src/settings_*.ts make them (Apache-2.0).

import * as z from "zod/mini";

import type {Account, Params} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";

const empty_schema = z.object({});

export type ProfileFieldParams = {
    name?: string;
    hint?: string;
    field_type?: number;
    // A JSON object, such as the options of a list of options.
    field_data?: Record<string, unknown>;
    display_in_profile_summary?: boolean;
    required?: boolean;
    editable_by_user?: boolean;
    use_for_user_matching?: boolean;
};

export async function create_profile_field(
    account: Account,
    field: ProfileFieldParams,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/realm/profile_fields",
        params: field,
        schema: z.object({id: z.number()}),
    });
}

export async function update_profile_field(
    account: Account,
    field_id: number,
    changes: ProfileFieldParams,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/realm/profile_fields/${field_id}`,
        params: changes,
        schema: empty_schema,
    });
}

export async function delete_profile_field(account: Account, field_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/realm/profile_fields/${field_id}`,
        schema: empty_schema,
    });
}

// The order of all fields, by id.
export async function reorder_profile_fields(account: Account, order: number[]): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/realm/profile_fields",
        params: {order},
        schema: empty_schema,
    });
}

export async function update_realm(account: Account, changes: Params): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/realm",
        params: changes,
        schema: empty_schema,
    });
}

export const export_type_schema = z.enum(["public", "full_with_consent", "full_without_consent"]);
export type ExportType = z.infer<typeof export_type_schema>;

export const realm_export_schema = z.object({
    id: z.number(),
    acting_user_id: z.number(),
    // Seconds since the epoch.
    export_time: z.number(),
    export_url: z.nullable(z.string()),
    deleted_timestamp: z.nullable(z.number()),
    failed_timestamp: z.nullable(z.number()),
    pending: z.boolean(),
    // From feature level 304; before, every export was public.
    export_type: z.optional(z.union([export_type_schema, z.number()])),
    export_from_prior_server: z.optional(z.boolean()),
});
export type RealmExport = z.infer<typeof realm_export_schema>;

export async function get_exports(account: Account): Promise<RealmExport[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: "/export/realm",
        schema: z.object({exports: z.array(realm_export_schema)}),
    });
    return response.exports;
}

// Before feature level 449, export types were numbers: 1 public, 2
// with consent.
export async function start_export(
    account: Account,
    export_type: ExportType,
    feature_level: number,
): Promise<void> {
    const legacy_type = export_type === "public" ? 1 : 2;
    await api_request({
        account,
        method: "POST",
        path: "/export/realm",
        params: {export_type: feature_level >= 449 ? export_type : legacy_type},
        schema: z.object({id: z.optional(z.number())}),
    });
}

export async function delete_export(account: Account, export_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/export/realm/${export_id}`,
        schema: empty_schema,
    });
}

export const export_consent_schema = z.object({
    user_id: z.number(),
    consented: z.boolean(),
    // From feature level 430: 1 everyone ... 5 nobody.
    email_address_visibility: z.optional(z.number()),
});
export type ExportConsent = z.infer<typeof export_consent_schema>;

export async function get_export_consents(account: Account): Promise<ExportConsent[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: "/export/realm/consents",
        schema: z.object({export_consents: z.array(export_consent_schema)}),
    });
    return response.export_consents;
}
