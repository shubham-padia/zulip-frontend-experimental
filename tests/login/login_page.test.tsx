import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {leave_for_page} from "../../src/leave_page.ts";
import {LoginPage} from "../../src/login/login_page.tsx";
import type {FetchRoute} from "../fixtures/fetch.ts";
import {
    csrf_page_response,
    json_response,
    login_page_response,
    redirect_response,
    request_params,
    server_settings_payload,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";

vi.mock("../../src/leave_page.ts", () => ({leave_for_page: vi.fn(), reload_page: vi.fn()}));

let dispose: (() => void) | undefined;
const on_login = vi.fn<() => void>();
const on_spectate = vi.fn<() => void>();

const production_settings = {
    ...server_settings_payload,
    authentication_methods: {password: true, dev: false, email: true, github: true},
};

beforeEach(() => {
    on_login.mockReset();
    on_spectate.mockReset();
    window.location.hash = "";
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    window.location.hash = "";
    window.history.replaceState(null, "");
    vi.unstubAllGlobals();
});

// The login page shows with a GET, and logs in with a POST.
function login_route(options: {page?: FetchRoute; submit?: FetchRoute}): FetchRoute {
    return async (init) =>
        init.method === "POST"
            ? await options.submit!(init)
            : await (options.page ?? login_page_response)({});
}

async function render_page(
    options: {
        settings?: Record<string, unknown>;
        page?: FetchRoute;
        submit?: FetchRoute;
        user_reply?: FetchRoute;
        reset?: FetchRoute;
    } = {},
): Promise<{container: HTMLElement; fetch_mock: ReturnType<typeof stub_fetch_routes>}> {
    const fetch_mock = stub_fetch_routes({
        "/api/v1/server_settings": () =>
            success_response({...production_settings, ...options.settings}),
        "/accounts/login/": login_route(options),
        "/accounts/password/reset/": options.reset ?? csrf_page_response,
        "/json/users/me": options.user_reply ?? (() => success_response({user_id: 11})),
    });
    const container = document.createElement("div");
    document.body.append(container);
    dispose = render(() => <LoginPage on_login={on_login} on_spectate={on_spectate} />, container);
    await vi.waitFor(() => {
        expect(container.querySelector("[role=status]")).toBeNull();
    });
    return {container, fetch_mock};
}

function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
}

function submit_password(container: HTMLElement): void {
    const [username, password] = container.querySelectorAll("input");
    type(username!, " iago@zulip.com ");
    type(password!, "a password");
    container.querySelector("form")!.requestSubmit();
}

async function expect_alert(container: HTMLElement, text: string): Promise<void> {
    await vi.waitFor(() => {
        expect(container.querySelector("[role=alert]")?.textContent).toBe(text);
    });
}

describe("LoginPage", () => {
    it("shows the organization and its methods", async () => {
        window.location.hash = "#narrow/is/starred";
        const {container} = await render_page();
        expect(container.querySelector("h1")?.textContent).toBe("Log in to Zulip Dev");
        expect(container.querySelector(".login-realm-description")?.textContent).toBe(
            "The Zulip development environment.",
        );
        expect([...container.querySelectorAll("label")].map((label) => label.textContent)).toEqual([
            "Email",
            "Password",
        ]);
        const github = container.querySelector<HTMLAnchorElement>(".login-external-method")!;
        expect(github.textContent).toBe("Log in with GitHub");
        const url = new URL(github.href);
        expect(url.origin + url.pathname).toBe(
            "http://localhost:9991/accounts/login/social/github",
        );
        // The server sends the browser back to the same narrow.
        expect(url.searchParams.get("next")).toBe("/#narrow/is/starred");
        expect(container.textContent).not.toContain("Sign up");
    });

    it("shows every service at once, by its name", async () => {
        const names = ["Google", "GitHub", "GitLab", "Apple", "SAML"];
        const {container} = await render_page({
            settings: {
                external_authentication_methods: names.map((name) => ({
                    name,
                    display_name: name,
                    display_icon: null,
                    login_url: `/accounts/login/social/${name}`,
                })),
            },
        });
        const links = [...container.querySelectorAll(".login-external-method")];
        expect(links.map((link) => link.textContent)).toEqual(names);
        expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(
            names.map((name) => `Log in with ${name}`),
        );
        expect(container.querySelector("[type=password]")).not.toBeNull();
    });

    it("shows the address of an organization without a description", async () => {
        const {container} = await render_page({settings: {realm_description: undefined}});
        expect(container.querySelector(".login-realm-description")).toBeNull();
        expect(container.querySelector(".login-card-subtitle")?.textContent).toBe(
            "http://localhost:9991",
        );
    });

    it("logs in with a password", async () => {
        const {container, fetch_mock} = await render_page({submit: redirect_response});
        submit_password(container);
        await vi.waitFor(() => {
            expect(on_login).toHaveBeenCalledTimes(1);
        });
        const [, init] = fetch_mock.mock.calls.find(([, call]) => call?.method === "POST")!;
        expect(init?.redirect).toBe("manual");
        expect(request_params(init)).toEqual({
            csrfmiddlewaretoken: "test-csrf-token",
            next: "/",
            username: "iago@zulip.com",
            password: "a password",
        });
    });

    it.each([
        ["Incorrect email or password."],
        ["Your account iago@zulip.com has been deactivated."],
        ["<b>You're making too many attempts to sign in.</b>"],
    ])("shows the server's reason: %s", async (error) => {
        const {container} = await render_page({
            submit: () => login_page_response({errors: [error]}),
        });
        submit_password(container);
        await expect_alert(container, error.replaceAll(/<.*?>/g, ""));
        expect(on_login).not.toHaveBeenCalled();
        expect(container.querySelector<HTMLButtonElement>("[type=submit]")!.disabled).toBe(false);
        // As on the server's page, the user can type the password again.
        const [username, password] = container.querySelectorAll("input");
        expect(username!.value.trim()).toBe("iago@zulip.com");
        expect(password!.value).toBe("");
        expect(document.activeElement).toBe(password);
        // The fields are marked as wrong, with the reason.
        const reason_id = container.querySelector("[role=alert]")!.id;
        for (const field of [username!, password!]) {
            expect(field.getAttribute("aria-invalid")).toBe("true");
            expect(field.getAttribute("aria-describedby")).toBe(reason_id);
        }
    });

    it("sends a password once, and shows that it waits for the server", async () => {
        const {promise, resolve} = Promise.withResolvers<Response>();
        const submit = vi.fn(async () => promise);
        const {container} = await render_page({submit});
        submit_password(container);
        await vi.waitFor(() => {
            expect(submit).toHaveBeenCalledOnce();
        });
        const button = container.querySelector<HTMLButtonElement>("[type=submit]")!;
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(button.disabled).toBe(true);
        resolve(login_page_response({errors: ["Incorrect email or password."]}));
        await expect_alert(container, "Incorrect email or password.");
        expect(button.hasAttribute("aria-busy")).toBe(false);
    });

    it.each<[string, FetchRoute, string]>([
        [
            "the server is unreachable",
            () => {
                throw new TypeError("Failed to fetch");
            },
            "Could not reach the Zulip server.",
        ],
        [
            "the server gives no reason",
            () => login_page_response(),
            "Something went wrong. Please wait a few seconds and try again.",
        ],
        [
            "the token is out of date",
            () => new Response("", {status: 403}),
            "Something went wrong. Please wait a few seconds and try again.",
        ],
        [
            "the server fails",
            () => new Response("", {status: 500}),
            "Something went wrong. Please wait a few seconds and try again.",
        ],
        [
            // Such as to its page about wrong LDAP settings.
            "the server redirects without logging in",
            redirect_response,
            "Something went wrong. Please wait a few seconds and try again.",
        ],
    ])("shows a failure when %s", async (_name, submit, message) => {
        const {container} = await render_page({
            submit,
            user_reply: () => json_response(401, {result: "error", msg: ""}),
        });
        submit_password(container);
        await expect_alert(container, message);
        expect(on_login).not.toHaveBeenCalled();
        // Nothing is wrong with what the user typed.
        expect(container.querySelector("[aria-invalid]")).toBeNull();
    });

    it.each([
        [{require_email_format_usernames: false}, "Email or username"],
        [{require_email_format_usernames: false, email_auth_enabled: false}, "Username"],
    ])("names what to log in with: %o", async (settings, label) => {
        const {container} = await render_page({settings});
        expect(container.querySelector("label")?.textContent).toBe(label);
    });

    it("shows only what the server offers", async () => {
        const {container} = await render_page({
            settings: {
                authentication_methods: {password: false},
                external_authentication_methods: [
                    {
                        name: "evil",
                        display_name: "Evil",
                        display_icon: null,
                        // A URL that would run a script.
                        // eslint-disable-next-line no-script-url
                        login_url: "javascript:alert(1)",
                    },
                ],
                realm_name: undefined,
                realm_description: undefined,
            },
            page: () => login_page_response({content: '<p class="invite-hint"></p>'}),
        });
        expect(container.querySelector("h1")?.textContent).toBe("Log in to Zulip");
        expect(container.querySelector("form, a")).toBeNull();
        expect(container.textContent).toContain("No authentication backends are enabled");
        expect(container.textContent).toContain("You need to be invited");
    });

    it("links to sign up if anyone may", async () => {
        const {container} = await render_page({
            page: () => login_page_response({content: '<form class="signup-form"></form>'}),
        });
        const link = [...container.querySelectorAll("a")].find(
            (element) => element.textContent === "Sign up",
        );
        expect(link?.href).toBe("http://localhost:9991/register/");
    });

    it.each([
        [
            "is deactivated",
            () =>
                Object.defineProperties(login_page_response(), {
                    redirected: {value: true},
                    url: {value: "http://localhost:9991/accounts/deactivated/"},
                }),
        ],
        [
            "has a new URL",
            () => new Response('<div class="white-box deactivated-realm-container"></div>'),
        ],
    ])("goes to the server's notice when the organization %s", async (_state, login_response) => {
        window.location.hash = "#narrow/is/starred";
        vi.mocked(leave_for_page).mockClear();
        stub_fetch_routes({
            "/api/v1/server_settings": () => success_response(production_settings),
            "/accounts/login/": login_response,
        });
        dispose = render(
            () => <LoginPage on_login={on_login} on_spectate={on_spectate} />,
            document.createElement("div"),
        );
        await vi.waitFor(() => {
            expect(leave_for_page).toHaveBeenCalledWith("/accounts/deactivated/#narrow/is/starred");
        });
    });

    it("shows when the server is unreachable, and tries again", async () => {
        let reachable = false;
        stub_fetch_routes({
            "/api/v1/server_settings": () => success_response(production_settings),
            "/accounts/login/"() {
                if (!reachable) {
                    throw new TypeError("Failed to fetch");
                }
                return login_page_response();
            },
        });
        const container = document.createElement("div");
        dispose = render(
            () => <LoginPage on_login={on_login} on_spectate={on_spectate} />,
            container,
        );
        await expect_alert(container, "Could not reach the Zulip server.");
        reachable = true;
        container.querySelector("button")!.click();
        await vi.waitFor(() => {
            expect(container.querySelector("form")).not.toBeNull();
        });
    });

    describe("with two-factor authentication", () => {
        const code_page = (errors: string[] = []): Response =>
            login_page_response({
                errors,
                content: `
                    <input type="hidden" name="two_factor_login_view-current_step" value="token">
                    <input type="text" name="token-otp_token">`,
            });

        async function render_code_form(
            reply: FetchRoute,
        ): Promise<{container: HTMLElement; sent: () => Record<string, string>}> {
            const requests: RequestInit[] = [];
            const {container} = await render_page({
                async submit(init) {
                    requests.push(init);
                    return requests.length === 1 ? code_page() : reply(init);
                },
            });
            submit_password(container);
            await vi.waitFor(() => {
                expect(container.querySelector("h1")?.textContent).toBe(
                    "Two factor authentication",
                );
            });
            expect(container.querySelector("[role=alert]")).toBeNull();
            expect(on_login).not.toHaveBeenCalled();
            type(container.querySelector("input")!, "123 456");
            container.querySelector("form")!.requestSubmit();
            return {container, sent: () => request_params(requests.at(-1))};
        }

        it("logs in with the code", async () => {
            const {sent} = await render_code_form(redirect_response);
            await vi.waitFor(() => {
                expect(on_login).toHaveBeenCalledTimes(1);
            });
            expect(sent()).toEqual({
                csrfmiddlewaretoken: "test-csrf-token",
                next: "/",
                "two_factor_login_view-current_step": "token",
                "token-otp_token": "123456",
            });
        });

        it("asks again after a wrong code", async () => {
            const {container} = await render_code_form(() => code_page(["Invalid token."]));
            await expect_alert(container, "Invalid token.");
            expect(container.querySelector("input")!.value).toBe("");
            expect(document.activeElement).toBe(container.querySelector("input"));
            container.querySelector<HTMLButtonElement>(".login-card-link")!.click();
            await vi.waitFor(() => {
                expect(container.querySelector("h1")?.textContent).toBe("Log in to Zulip Dev");
            });
            expect(container.querySelector("[role=alert]")).toBeNull();
        });

        it("lets the user use a backup token instead", async () => {
            const with_backup = login_page_response({
                content: `
                    <form>
                        <input type="hidden" name="two_factor_login_view-current_step" value="token">
                        <p>Please enter the 6-digit number\n from your token generator.</p>
                        <input type="text" name="token-otp_token">
                        <button name="challenge_device" value="phone/7" type="submit">
                            Send text message to +31 ** *** **21
                        </button>
                        <button name="wizard_goto_step" value="backup" type="submit">
                            Use backup token
                        </button>
                        <button name="button" type="submit">Log in</button>
                    </form>`,
            });
            const backup = login_page_response({
                content: `
                    <form>
                        <input type="hidden" name="two_factor_login_view-current_step" value="backup">
                        <p>Please enter one of these backup tokens.</p>
                        <input type="text" name="backup-otp_token">
                    </form>`,
            });
            const replies = [with_backup, backup, redirect_response()];
            const requests: Record<string, string>[] = [];
            const {container} = await render_page({
                submit(init) {
                    requests.push(request_params(init));
                    return replies.shift()!;
                },
            });
            submit_password(container);
            await vi.waitFor(() => {
                expect(container.querySelector(".login-form-text")?.textContent).toBe(
                    "Please enter the 6-digit number from your token generator.",
                );
            });
            const buttons = [
                ...container.querySelectorAll<HTMLButtonElement>("button[type=submit]"),
            ];
            expect(buttons.map((button) => button.textContent)).toEqual([
                "Log in",
                "Send text message to +31 ** *** **21",
                "Use backup token",
            ]);
            expect(buttons[2]!.formNoValidate).toBe(true);
            // jsdom validates the form all the same.
            type(container.querySelector("input")!, "1");
            buttons[2]!.click();
            await vi.waitFor(() => {
                expect(container.querySelector("label")?.textContent).toBe("Backup token");
            });
            expect(container.querySelector("[role=alert]")).toBeNull();
            expect(document.activeElement).toBe(container.querySelector("input"));
            expect(requests[1]).toEqual({
                csrfmiddlewaretoken: "test-csrf-token",
                next: "/",
                "two_factor_login_view-current_step": "token",
                wizard_goto_step: "backup",
            });

            type(container.querySelector("input")!, "jfmibhkt");
            container.querySelector("form")!.requestSubmit();
            await vi.waitFor(() => {
                expect(on_login).toHaveBeenCalledTimes(1);
            });
            expect(requests[2]).toMatchObject({
                "two_factor_login_view-current_step": "backup",
                "backup-otp_token": "jfmibhkt",
            });
        });

        it("starts over with the password when the server says so", async () => {
            const {container} = await render_code_form(() =>
                login_page_response({errors: ["Your session has timed out. Please login again."]}),
            );
            await expect_alert(container, "Your session has timed out. Please login again.");
            expect(container.querySelector("h1")?.textContent).toBe("Log in to Zulip Dev");
        });
    });

    describe("password reset", () => {
        async function render_reset_form(reply: FetchRoute): Promise<HTMLElement> {
            const {container} = await render_page({
                reset: async (init) =>
                    init.method === "POST" ? reply(init) : csrf_page_response(),
            });
            type(container.querySelector("input")!, "iago@zulip.com");
            flush();
            container.querySelector<HTMLButtonElement>(".login-form-forgot")!.click();
            await vi.waitFor(() => {
                expect(container.querySelector("h1")?.textContent).toBe("Reset your password");
            });
            expect(container.querySelector("input")!.value).toBe("iago@zulip.com");
            container.querySelector("form")!.requestSubmit();
            return container;
        }

        it("has the server send an email", async () => {
            let sent: Record<string, string> | undefined;
            const container = await render_reset_form((init) => {
                sent = request_params(init);
                return redirect_response();
            });
            await vi.waitFor(() => {
                expect(container.querySelector("[role=status]")?.textContent).toBe(
                    "Check your email in a few minutes to finish the process.",
                );
            });
            expect(sent).toEqual({
                csrfmiddlewaretoken: "test-csrf-token",
                email: "iago@zulip.com",
            });
            container.querySelector<HTMLButtonElement>(".login-card-link")!.click();
            await vi.waitFor(() => {
                expect(container.querySelector("h1")?.textContent).toBe("Log in to Zulip Dev");
            });
        });

        it("has a history entry of its own", async () => {
            const container = await render_reset_form(() => redirect_response());
            const title = (): string | undefined => container.querySelector("h1")?.textContent;
            await vi.waitFor(() => {
                expect(title()).toBe("Password reset sent!");
            });
            expect(document.activeElement).toBe(container.querySelector(".login-card-link"));
            window.history.back();
            await vi.waitFor(() => {
                flush();
                expect(title()).toBe("Log in to Zulip Dev");
            });
            window.history.forward();
            await vi.waitFor(() => {
                flush();
                expect(title()).toBe("Reset your password");
            });
            expect(container.querySelector("input")!.value).toBe("iago@zulip.com");
        });

        it.each<[string, FetchRoute, string]>([
            [
                "a refused address",
                () =>
                    new Response(
                        '<div class="alert alert-error">Enter a valid email address.</div>',
                    ),
                "Enter a valid email address.",
            ],
            [
                "too many requests",
                () => new Response("", {status: 429}),
                "You have exceeded the limit for how often a user can perform this action.",
            ],
            [
                "a failure",
                () => new Response("", {status: 403}),
                "Something went wrong. Please wait a few seconds and try again.",
            ],
        ])("shows %s", async (_name, reply, message) => {
            const container = await render_reset_form(reply);
            await expect_alert(container, message);
            // Only a refused address is marked as wrong.
            expect(container.querySelector("[aria-invalid]") !== null).toBe(
                message === "Enter a valid email address.",
            );
        });

        it("is not offered for passwords that Zulip does not keep", async () => {
            const {container} = await render_page({settings: {email_auth_enabled: false}});
            expect(container.querySelector(".login-form-forgot")).toBeNull();
        });
    });
});

describe("viewing without an account", () => {
    function spectate_link(container: HTMLElement): HTMLButtonElement | undefined {
        return [...container.querySelectorAll("button")].find(
            (button) => button.textContent === "View without an account",
        );
    }

    it("is offered where the organization has web-public channels", async () => {
        const {container} = await render_page({
            settings: {realm_web_public_access_enabled: true},
        });
        spectate_link(container)!.click();
        expect(on_spectate).toHaveBeenCalledOnce();
    });

    it("is not offered elsewhere", async () => {
        const {container} = await render_page({
            settings: {realm_web_public_access_enabled: false},
        });
        expect(spectate_link(container)).toBeUndefined();
    });
});
