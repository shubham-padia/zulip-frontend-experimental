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
