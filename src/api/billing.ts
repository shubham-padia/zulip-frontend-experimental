// GET /self-hosted-billing, which is not in the API documentation:
// the web app uses it in the desktop app (desktop_integration.ts,
// Apache-2.0).

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// The address of the plan management page of a self-hosted server,
// signed in as this user.
export async function fetch_billing_access_url(account: Account): Promise<string> {
    const {billing_access_url} = await api_request({
        account,
        method: "GET",
        path: "/self-hosted-billing",
        params: {},
        schema: z.object({billing_access_url: z.string()}),
    });
    return billing_access_url;
}
