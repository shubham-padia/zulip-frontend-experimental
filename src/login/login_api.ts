// Logging in with a password, and the other pages that lead there, as
// the forms of zulip/zulip's templates/zerver/login.html and
// reset.html. The server answers them with those same pages, so what
// went wrong is read from the page.

import * as z from "zod/mini";

import {
    fetch_csrf_token,
    fetch_signed_in_user_id,
    is_redirect,
    post_form,
    read_page,
} from "../api/browser_session.ts";
import {ApiError, api_request} from "../api/client.ts";

const server_settings_schema = z.object({
    // By name in lower case, such as "password" and "dev".
    authentication_methods: z.record(z.string(), z.boolean()),
    email_auth_enabled: z.boolean(),
    require_email_format_usernames: z.boolean(),
    realm_url: z.string(),
    // Present when the request is for an organization's URL.
    realm_name: z.optional(z.string()),
    realm_icon: z.optional(z.string()),
    realm_description: z.optional(z.string()),
    external_authentication_methods: z.array(
        z.object({
            name: z.string(),
            display_name: z.string(),
            display_icon: z.nullable(z.string()),
            login_url: z.string(),
        }),
    ),
});

export type LoginRealm = {
    url: string;
    name: string | undefined;
    icon_url: string | undefined;
    // Rendered by the server.
    description_html: string;
};

export type ExternalLoginMethod = {
    name: string;
    display_name: string;
    icon_url: string | undefined;
    login_url: URL;
};

export type LoginOptions = {
    realm: LoginRealm;
    dev_login: boolean;
    password_login: boolean;
    // Whether passwords are Zulip's own, so that they can be reset
    // here, rather than LDAP's.
    can_reset_password: boolean;
    username_kind: "email" | "username" | "email_or_username";
    external_methods: ExternalLoginMethod[];
    // The page to create an account, if anyone may.
    sign_up_url: URL | undefined;
    invite_required: boolean;
};

// The organization no longer exists; url explains it.
export class DeactivatedRealmError extends Error {
    readonly url: string;

    constructor(url: string) {
        super("The organization is deactivated.");
        this.name = "DeactivatedRealmError";
        this.url = url;
    }
}

function web_url(url: string, base: string): URL | undefined {
    const parsed = URL.parse(url, base);
    return parsed !== null && ["http:", "https:"].includes(parsed.protocol) ? parsed : undefined;
}

export async function fetch_login_options(): Promise<LoginOptions> {
    const [settings, login_response] = await Promise.all([
        api_request({
            account: undefined,
            method: "GET",
            path: "/server_settings",
            schema: server_settings_schema,
        }),
        // Only the page says who may sign up.
        fetch("/accounts/login/", {cache: "no-store"}),
    ]);
    if (login_response.redirected) {
        const url = new URL(login_response.url);
        if (url.pathname === "/accounts/deactivated/") {
            throw new DeactivatedRealmError(url.href);
        }
    }
    const page = await read_page(login_response);
    const email_only = settings.require_email_format_usernames;
    const {realm_url} = settings;
    const external_methods: ExternalLoginMethod[] = [];
    for (const method of settings.external_authentication_methods) {
        const login_url = web_url(method.login_url, realm_url);
        if (login_url !== undefined) {
            external_methods.push({
                name: method.name,
                display_name: method.display_name,
                icon_url: method.display_icon ?? undefined,
                login_url,
            });
        }
    }
    return {
        realm: {
            url: realm_url,
            name: settings.realm_name,
            icon_url: settings.realm_icon,
            description_html: settings.realm_description ?? "",
        },
        dev_login: settings.authentication_methods["dev"] === true,
        password_login: settings.authentication_methods["password"] === true,
        can_reset_password: settings.email_auth_enabled,
        username_kind: email_only
            ? "email"
            : settings.email_auth_enabled
              ? "email_or_username"
              : "username",
        external_methods,
        sign_up_url:
            page.querySelector(".signup-form") === null
                ? undefined
                : web_url("/register/", realm_url),
        invite_required: page.querySelector(".invite-hint") !== null,
    };
}

// The link to log in with an external method. The server then sends
// the browser back to where it is now.
export function external_login_href(method: ExternalLoginMethod, location: Location): string {
    const url = new URL(method.login_url);
    url.searchParams.set("next", `${location.pathname}${location.search}${location.hash}`);
    return url.href;
}

export type LoginResult =
    | {kind: "logged_in"}
    // Translated by the server. Empty if it gave no reason.
    | {kind: "refused"; errors: string[]};

// login.html has a <div> for each error, and reset.html an alert.
function page_errors(page: Document): string[] {
    const alerts = [...page.querySelectorAll(".alert-error")];
    return alerts
        .flatMap((alert) => [...(alert.children.length > 0 ? alert.children : [alert])])
        .map((element) => element.textContent.trim())
        .filter((text) => text !== "");
}

async function read_login_response(response: Response, csrf_token: string): Promise<LoginResult> {
    if (is_redirect(response)) {
        // A redirect may also lead to an explanation of a problem
        // with the server's settings.
        const user_id = await fetch_signed_in_user_id({csrf_token});
        return user_id === undefined ? {kind: "refused", errors: []} : {kind: "logged_in"};
    }
    if (!response.ok) {
        throw new ApiError({
            msg: response.statusText,
            code: "BAD_RESPONSE",
            http_status: response.status,
        });
    }
    return {kind: "refused", errors: page_errors(await read_page(response))};
}

export async function log_in(username: string, password: string): Promise<LoginResult> {
    // Fetched now, since logging in or out in another tab replaces
    // the token.
    const csrf_token = await fetch_csrf_token();
    const response = await post_form("/accounts/login/", {
        csrfmiddlewaretoken: csrf_token,
        next: "/",
        username,
        password,
    });
    return read_login_response(response, csrf_token);
}
