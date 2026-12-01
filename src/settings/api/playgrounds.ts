// The organization's code playgrounds and their requests. See
// https://zulip.com/api/add-code-playground.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";
import type {SettingsData} from "../settings_data.ts";
import {read_setting} from "../settings_data.ts";

const playground_schema = z.object({
    id: z.number(),
    name: z.string(),
    pygments_language: z.string(),
    url_template: z.string(),
});
export type Playground = z.infer<typeof playground_schema>;

export function read_playgrounds(data: SettingsData): Playground[] {
    return read_setting(data, "realm_playgrounds", z.array(playground_schema)) ?? [];
}

export async function add_playground(
    account: Account,
    playground: Omit<Playground, "id">,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/realm/playgrounds",
        params: playground,
        schema: z.object({id: z.number()}),
    });
}

export async function delete_playground(account: Account, playground_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/realm/playgrounds/${playground_id}`,
        schema: z.object({}),
    });
}
