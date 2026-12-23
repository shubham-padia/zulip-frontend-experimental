// The server's own home page, which has zulip/zulip's web app, and
// the parameters it gives that app. They tell a few things about the
// server that the API does not, such as whether it can send email.

import * as z from "zod/mini";

import {parse_json} from "../util.ts";

import {is_redirect, read_page} from "./browser_session.ts";

// A server that serves this client has its own page at this address;
// see docs/production.md.
export const SERVER_PAGE_PATH = "/zulip-web-app";

// The server's notice that the organization is deactivated, or where
// it has moved.
export const DEACTIVATED_PAGE_PATH = "/accounts/deactivated/";

// As the web app's own reloads, asks for the page without the
// organization's data, which would be slow to collect.
const SERVER_PAGE_URL = `${SERVER_PAGE_PATH}?state_data=deferred`;

// The part of home_params_schema in the web app's base_page_params.ts
// that this client uses. A server of another version may leave some
// out.
export const page_params_schema = z.object({
    apps_page_url: z._default(z.string(), "https://zulip.com/apps/"),
    // Whether this is Zulip Cloud.
    corporate_enabled: z._default(z.boolean(), false),
    development_environment: z._default(z.boolean(), false),
    embedded_bots_enabled: z._default(z.boolean(), false),
    // When the user last marked a message as read, in seconds since
    // the epoch.
    furthest_read_time: z._default(z.nullable(z.number()), null),
    is_cloud_realm_with_discounted_plan: z._default(z.boolean(), false),
    non_workplace_pricing_eligible: z._default(z.boolean(), false),
    promote_sponsoring_zulip: z._default(z.boolean(), false),
    // Whether the server has two factor authentication, and whether
    // the user has set it up.
    two_fa_enabled: z._default(z.boolean(), false),
    two_fa_enabled_user: z._default(z.boolean(), false),
    // Whether the server has yet to be set up to send email.
    warn_no_email: z._default(z.boolean(), false),
});

export type PageParams = z.infer<typeof page_params_schema>;

export const default_page_params: PageParams = page_params_schema.parse({});

export type ServerPage = {
    page_params: PageParams;
    // Whether the page asks the user to accept the terms of service,
    // rather than showing the app.
    asks_for_terms: boolean;
};

// Undefined if the server does not show the page, such as when the
// browser is signed out.
export async function fetch_server_page(signal?: AbortSignal): Promise<ServerPage | undefined> {
    const response = await fetch(SERVER_PAGE_URL, {
        cache: "no-store",
        redirect: "manual",
        ...(signal !== undefined && {signal}),
    });
    if (!response.ok || is_redirect(response)) {
        return undefined;
    }
    const page = await read_page(response);
    const params = page.querySelector("#page-params")?.getAttribute("data-params") ?? "{}";
    const parsed = page_params_schema.safeParse(parse_json(params));
    return {
        page_params: parsed.success ? parsed.data : default_page_params,
        asks_for_terms: page.querySelector('form[action="/accounts/accept_terms/"]') !== null,
    };
}
