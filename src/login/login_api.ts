// Logging in with a password, and the other pages that lead there, as
// the forms of zulip/zulip's templates/zerver/login.html and
// reset.html. The server answers them with those same pages, so what
// went wrong is read from the page.

import * as z from "zod/mini";

import {
    failed_response,
    fetch_csrf_token,
    fetch_signed_in_user_id,
    is_redirect,
    post_form,
    read_page,
} from "../api/browser_session.ts";
import {api_request} from "../api/client.ts";
import {DEACTIVATED_PAGE_PATH} from "../api/server_page.ts";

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
    realm_web_public_access_enabled: z.optional(z.boolean()),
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
    // Whether the organization has web-public channels, which anyone
    // may read.
    spectator_access: boolean;
};

// The organization is deactivated, or has moved to a new URL. The
// server's page at DEACTIVATED_PAGE_PATH explains it.
export class DeactivatedRealmError extends Error {
    constructor() {
        super("The organization is deactivated.");
        this.name = "DeactivatedRealmError";
    }
}

function web_url(url: string, base: string): URL | undefined {
    const parsed = URL.canParse(url, base) ? new URL(url, base) : undefined;
    return ["http:", "https:"].includes(parsed?.protocol ?? "") ? parsed : undefined;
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
    const page = await read_page(login_response);
    // The server redirects to the notice, or, if the organization has
    // moved to a new URL, may show it in place of the login page.
    if (
        (login_response.redirected &&
            new URL(login_response.url).pathname === DEACTIVATED_PAGE_PATH) ||
        page.querySelector(".deactivated-realm-container") !== null
    ) {
        throw new DeactivatedRealmError();
    }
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
        spectator_access: settings.realm_web_public_access_enabled ?? false,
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

// A step of the server's two-factor login (django-two-factor-auth's
// LoginView), which asks for a code.
export type CodeStep = {
    name: string;
    // The form field for the code.
    code_field: string;
    // What the server says about where the code comes from.
    instructions: string;
    // The user's other ways to get a code.
    alternatives: CodeAlternative[];
};

// A button of the server's form, such as one for a backup phone.
export type CodeAlternative = {name: string; value: string; label: string};

export type LoginResult =
    | {kind: "logged_in"}
    // The password is right, and the user has two-factor
    // authentication. errors is about the last code sent, if any.
    | {kind: "code_needed"; step: CodeStep; errors: string[]}
    // Translated by the server. Empty if it gave no reason.
    | {kind: "refused"; errors: string[]};

// As the browser would show it, on one line.
function element_text(element: Element | null | undefined): string {
    return (element?.textContent ?? "").replaceAll(/\s+/g, " ").trim();
}

// login.html has a <div> for each error, and reset.html an alert.
function page_errors(page: Document): string[] {
    const alerts = [...page.querySelectorAll(".alert-error")];
    return alerts
        .flatMap((alert) => [...(alert.children.length > 0 ? alert.children : [alert])])
        .map((element) => element.textContent.trim())
        .filter((text) => text !== "");
}

const step_field = "two_factor_login_view-current_step";

function page_code_step(page: Document): CodeStep | undefined {
    const step = page.querySelector<HTMLInputElement>(`input[name="${CSS.escape(step_field)}"]`);
    const code_field = page.querySelector<HTMLInputElement>('input[name$="-otp_token"]')?.name;
    if (step === null || code_field === undefined) {
        return undefined;
    }
    const buttons = page.querySelectorAll<HTMLButtonElement>(
        "button[name=challenge_device], button[name=wizard_goto_step]",
    );
    return {
        name: step.value,
        code_field,
        instructions: element_text(step.form?.querySelector("p")),
        alternatives: Array.from(buttons, (button) => ({
            name: button.name,
            value: button.value,
            label: element_text(button),
        })),
    };
}

async function read_login_response(response: Response, csrf_token: string): Promise<LoginResult> {
    if (is_redirect(response)) {
        // A redirect may also lead to an explanation of a problem
        // with the server's settings.
        const user_id = await fetch_signed_in_user_id({csrf_token});
        return user_id === undefined ? {kind: "refused", errors: []} : {kind: "logged_in"};
    }
    if (!response.ok) {
        throw failed_response(response);
    }
    const page = await read_page(response);
    const errors = page_errors(page);
    const step = page_code_step(page);
    return step === undefined ? {kind: "refused", errors} : {kind: "code_needed", step, errors};
}

async function submit_login(fields: Record<string, string>): Promise<LoginResult> {
    // Fetched now, since logging in or out in another tab replaces
    // the token.
    const csrf_token = await fetch_csrf_token();
    const response = await post_form("/accounts/login/", {
        csrfmiddlewaretoken: csrf_token,
        next: "/",
        ...fields,
    });
    return read_login_response(response, csrf_token);
}

export async function log_in(username: string, password: string): Promise<LoginResult> {
    return submit_login({username, password});
}

// Sends the code that the server asked for after the password. If the
// user took too long, the server refuses it, and starts over with the
// password.
export async function send_login_code(step: CodeStep, code: string): Promise<LoginResult> {
    return submit_login({[step_field]: step.name, [step.code_field]: code});
}

// Has the server ask for a code from somewhere else, and send that
// code if it is one for a phone.
export async function choose_code_alternative(
    step: CodeStep,
    alternative: CodeAlternative,
): Promise<LoginResult> {
    return submit_login({[step_field]: step.name, [alternative.name]: alternative.value});
}

export type PasswordResetResult =
    // Whether or not the email address has an account, so that nobody
    // learns that here.
    {kind: "sent"} | {kind: "rate_limited"} | {kind: "refused"; errors: string[]};

// Has the server send an email with a link to its page for choosing a
// new password.
export async function request_password_reset(email: string): Promise<PasswordResetResult> {
    const response = await post_form("/accounts/password/reset/", {
        csrfmiddlewaretoken: await fetch_csrf_token(),
        email,
    });
    if (is_redirect(response)) {
        return {kind: "sent"};
    }
    if (response.status === 429) {
        return {kind: "rate_limited"};
    }
    if (!response.ok) {
        throw failed_response(response);
    }
    return {kind: "refused", errors: page_errors(await read_page(response))};
}
