import {render} from "@solidjs/web";
import {createStore} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {SESSION_CHANNEL_NAME} from "../src/api/browser_session.ts";
import {ApiError} from "../src/api/client.ts";
import type {Account} from "../src/api/client.ts";
import {App} from "../src/app.tsx";
import {leave_for_page, reload_page} from "../src/leave_page.ts";
import type {AppContextValue} from "../src/state/app_context.ts";
import {type Session, type SessionOptions, start_session} from "../src/state/session.ts";
import {API_KEY_STORAGE_KEY} from "../src/storage/stored_api_key.ts";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_fake_connection} from "./fixtures/connection.ts";
import {make_fake_actions} from "./fixtures/fake_actions.ts";
import {
    csrf_page_response,
    dev_list_users_payload,
    json_response,
    login_page_response,
    redirect_response,
    request_params,
    server_settings_payload,
    stub_fetch_routes,
    success_response,
} from "./fixtures/fetch.ts";
import {stub_media_queries} from "./fixtures/media_query.ts";

vi.mock("../src/leave_page.ts", () => ({leave_for_page: vi.fn(), reload_page: vi.fn()}));

vi.mock("../src/state/session.ts", () => ({start_session: vi.fn()}));

// The layout has its own tests; this stub shows that it gets the
// session's state.
vi.mock("../src/layout/app_layout.tsx", async () => {
    const {use_app} = await import("../src/state/app_context.ts");
    return {
        AppLayout() {
            const {state} = use_app();
            return <div class="stub-app-layout">{state.realm.realm_name}</div>;
        },
    };
});

const start_session_mock = vi.mocked(start_session);
const account: Account = {csrf_token: "test-csrf-token"};

type PendingSession = {
    account: Account;
    options: SessionOptions;
    stop: ReturnType<typeof vi.fn<() => Promise<void>>>;
    resolve: () => void;
    reject: (error: unknown) => void;
};

// Each start_session call waits until the test resolves or rejects
// it.
let sessions: PendingSession[] = [];
let dispose: (() => void) | undefined;
// Whether the browser has the server's session cookie, and how the
// server answers a request to log out.
let signed_in = false;
let log_out_reply: () => Response = redirect_response;
// Whether the organization has web-public channels, which a browser
// that is not signed in gets a session of.
let has_public_channels = false;
let fetch_mock: ReturnType<typeof stub_fetch_routes>;

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    stub_media_queries(1440);
    sessions = [];
    signed_in = false;
    has_public_channels = false;
    log_out_reply = () => {
        signed_in = false;
        return redirect_response();
    };
    start_session_mock.mockImplementation(async (session_account, options) => {
        if (!signed_in && !(has_public_channels && options.may_spectate === true)) {
            throw new ApiError({msg: "", code: "UNAUTHORIZED", http_status: 401});
        }
        const pending = Promise.withResolvers<Session>();
        const stop = vi.fn<() => Promise<void>>(async () => {
            await Promise.resolve();
        });
        const [state] = createStore(make_app_state({is_spectator: !signed_in}));
        const context: AppContextValue = {
            state,
            actions: make_fake_actions(),
            account: session_account,
            on_received_messages: () => () => undefined,
            connection: make_fake_connection(),
        };
        sessions.push({
            account: session_account,
            options,
            stop,
            resolve() {
                pending.resolve({context, terms_accepted: Promise.resolve(undefined), stop});
            },
            reject: pending.reject,
        });
        return await pending.promise;
    });
    fetch_mock = stub_fetch_routes({
        "/api/v1/server_settings": () =>
            success_response({
                ...server_settings_payload,
                realm_web_public_access_enabled: has_public_channels,
            }),
        "/api/v1/dev_list_users": () => success_response(dev_list_users_payload),
        "/accounts/password/reset/": csrf_page_response,
        "/accounts/login/": () => login_page_response(),
        "/accounts/login/local/"() {
            signed_in = true;
            return redirect_response();
        },
        "/accounts/logout/": () => log_out_reply(),
        "/json/users/me": () =>
            signed_in
                ? success_response({user_id: 11})
                : json_response(401, {result: "error", msg: "", code: "UNAUTHORIZED"}),
    });
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    start_session_mock.mockReset();
    vi.mocked(reload_page).mockReset();
});

function render_app(): HTMLElement {
    const container = document.createElement("div");
    function load(): void {
        dispose = render(() => <App />, container);
    }
    // Loading the page anew leaves nothing of the old one.
    vi.mocked(reload_page).mockImplementation(() => {
        dispose?.();
        container.replaceChildren();
        load();
    });
    load();
    return container;
}

function text(container: HTMLElement, selector: string): string | null | undefined {
    return container.querySelector(selector)?.textContent;
}

async function wait_for_login(container: HTMLElement): Promise<void> {
    await vi.waitFor(() => {
        expect(container.querySelector(".dev-login-user-button")).not.toBeNull();
    });
}

async function wait_for_session(count = 1): Promise<PendingSession> {
    await vi.waitFor(() => {
        expect(sessions).toHaveLength(count);
    });
    return sessions.at(-1)!;
}

describe("App", () => {
    it("logs in, and starts a session", async () => {
        localStorage.setItem(API_KEY_STORAGE_KEY, "{}");
        const container = render_app();
        await wait_for_login(container);
        expect(sessions).toHaveLength(0);
        // The key that earlier versions stored.
        expect(localStorage.getItem(API_KEY_STORAGE_KEY)).toBeNull();

        container.querySelector<HTMLButtonElement>(".dev-login-user-button")!.click();
        const session = await wait_for_session();
        expect(session.account).toEqual(account);
        await vi.waitFor(() => {
            expect(text(container, "[role=status]")).toBe("Loading…");
        });

        session.resolve();
        await vi.waitFor(() => {
            expect(text(container, ".stub-app-layout")).toBe("Zulip Dev");
        });
        expect(localStorage).toHaveLength(0);
    });

    async function render_ready_app(): Promise<{container: HTMLElement; session: PendingSession}> {
        signed_in = true;
        const container = render_app();
        const session = await wait_for_session();
        session.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });
        return {container, session};
    }

    it("logs out of the server before it shows the login", async () => {
        const {container, session} = await render_ready_app();
        session.options.on_end("log_out");
        await wait_for_login(container);
        expect(reload_page).toHaveBeenCalledOnce();
        expect(session.stop).toHaveBeenCalled();
        const [, init] = fetch_mock.mock.calls.find(([url]) => url === "/accounts/logout/")!;
        expect(request_params(init)).toEqual({csrfmiddlewaretoken: "test-csrf-token"});
        expect(init?.redirect).toBe("manual");
    });

    it("says so when logging out fails, and tries again", async () => {
        const {container, session} = await render_ready_app();
        const log_out = log_out_reply;
        log_out_reply = () => {
            throw new TypeError("Failed to fetch");
        };
        session.options.on_end("log_out");
        await vi.waitFor(() => {
            expect(text(container, "[role=alert] .centered-page-title")).toBe(
                "Could not log out. You may still be logged in.",
            );
        });
        log_out_reply = log_out;
        container
            .querySelector<HTMLButtonElement>(
                ":scope .centered-page-buttons .action-button-primary",
            )!
            .click();
        await wait_for_login(container);
    });

    it("sends the browser itself to log out when the session goes on", async () => {
        const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockReturnValue();
        const {session} = await render_ready_app();
        // As with SAML single logout.
        log_out_reply = redirect_response;
        session.options.on_end("log_out");
        await vi.waitFor(() => {
            expect(submit).toHaveBeenCalledTimes(1);
        });
        const form = document.querySelector<HTMLFormElement>("form")!;
        expect(form.getAttribute("action")).toBe("/accounts/logout/");
        expect(new FormData(form).get("csrfmiddlewaretoken")).toBe("test-csrf-token");
        form.remove();
        submit.mockRestore();
    });

    it("loads the page anew when the server's session has ended", async () => {
        const {container, session} = await render_ready_app();
        signed_in = false;
        session.options.on_end("session_lost");
        await wait_for_login(container);
        expect(reload_page).toHaveBeenCalledOnce();
    });

    it("shows a spectator the app, until they log in, and from the login page", async () => {
        has_public_channels = true;
        vi.spyOn(navigator, "languages", "get").mockReturnValue(["en"]);
        const container = render_app();
        const session = await wait_for_session();
        session.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });

        session.options.on_end("log_in");
        await wait_for_login(container);
        expect(session.stop).toHaveBeenCalled();
        expect(sessions).toHaveLength(1);

        const spectate = [...container.querySelectorAll("button")].find(
            (button) => button.textContent === "View without an account",
        )!;
        spectate.click();
        const next = await wait_for_session(2);
        next.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });
    });

    it("shows the login, not public channels, to someone whose session has ended", async () => {
        const {container, session} = await render_ready_app();
        signed_in = false;
        has_public_channels = true;
        session.options.on_end("session_lost");
        await wait_for_login(container);
    });

    it("loads again when the browser is signed in as someone else", async () => {
        const {container, session} = await render_ready_app();
        session.options.on_end("session_lost");
        const next = await wait_for_session(2);
        expect(session.stop).toHaveBeenCalled();
        expect(container.querySelector(".stub-app-layout")).toBeNull();
        next.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });
    });

    it("follows another tab that signs out", async () => {
        const {container, session} = await render_ready_app();
        signed_in = false;
        const other_tab = new BroadcastChannel(SESSION_CHANNEL_NAME);
        other_tab.postMessage("changed");
        await wait_for_login(container);
        expect(reload_page).toHaveBeenCalledOnce();
        other_tab.close();
        expect(session.stop).toHaveBeenCalled();
    });

    it("shows the login, not public channels, when another tab signs out", async () => {
        const {container} = await render_ready_app();
        signed_in = false;
        has_public_channels = true;
        const other_tab = new BroadcastChannel(SESSION_CHANNEL_NAME);
        other_tab.postMessage("changed");
        await wait_for_login(container);
        other_tab.close();
    });

    it("goes to the server's notice when the organization is deactivated", async () => {
        signed_in = true;
        const container = render_app();
        const session = await wait_for_session();
        session.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });

        session.options.on_end("realm_deactivated");
        expect(leave_for_page).toHaveBeenCalledWith("http://localhost:9991/accounts/deactivated/");
    });

    it.each([
        // From the page with the CSRF token, and from registering.
        new ApiError({msg: "Not Found", code: "BAD_RESPONSE", http_status: 404}),
        new ApiError({msg: "Invalid subdomain", code: "NONEXISTENT_SUBDOMAIN", http_status: 404}),
    ])("goes to the server's page when the address has no organization: %s", async (error) => {
        signed_in = true;
        const container = render_app();
        (await wait_for_session()).reject(error);
        await vi.waitFor(() => {
            expect(leave_for_page).toHaveBeenCalledWith("/zulip-web-app");
        });
        expect(container.querySelector("[role=alert]")).toBeNull();
    });

    it("loads by itself once the server works again", async () => {
        signed_in = true;
        const container = render_app();
        const first = await wait_for_session();
        vi.useFakeTimers();
        const error = new ApiError({msg: "", code: "BAD_RESPONSE", http_status: 502});
        first.reject(error);
        await vi.advanceTimersByTimeAsync(0);
        expect(text(container, ".centered-page-description")).toBe(
            "Something went wrong. Sorry about that! Zulip will load automatically once it is working again.",
        );

        // The message stays while it tries.
        await vi.advanceTimersByTimeAsync(1500);
        expect(sessions).toHaveLength(2);
        expect(text(container, "[role=alert] .centered-page-title")).toBe("Internal server error");
        sessions[1]!.reject(error);
        await vi.advanceTimersByTimeAsync(2000);
        expect(sessions).toHaveLength(3);
        sessions[2]!.resolve();
        await vi.advanceTimersByTimeAsync(0);
        expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        await vi.advanceTimersByTimeAsync(600_000);
        expect(sessions).toHaveLength(3);
    });

    it("stops trying once the app goes away", async () => {
        signed_in = true;
        render_app();
        const first = await wait_for_session();
        vi.useFakeTimers();
        first.reject(new TypeError("Failed to fetch"));
        await vi.advanceTimersByTimeAsync(0);
        dispose?.();
        dispose = undefined;
        await vi.advanceTimersByTimeAsync(600_000);
        expect(sessions).toHaveLength(1);
    });

    it("shows a failed start, and tries again", async () => {
        signed_in = true;
        const container = render_app();
        (await wait_for_session()).reject(new TypeError("Failed to fetch"));
        await vi.waitFor(() => {
            expect(text(container, "[role=alert] .centered-page-title")).toBe(
                "Could not reach the Zulip server.",
            );
        });

        container
            .querySelector<HTMLButtonElement>(
                ":scope .centered-page-buttons .action-button-primary",
            )!
            .click();
        const retry = await wait_for_session(2);
        await vi.waitFor(() => {
            expect(text(container, "[role=status]")).toBe("Loading…");
        });
        retry.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });
    });

    it.each([
        {
            error: new ApiError({msg: "Bad Gateway", code: "BAD_RESPONSE", http_status: 502}),
            title: "Internal server error",
            loads_itself: true,
        },
        {
            error: new TypeError("Failed to fetch"),
            title: "Could not reach the Zulip server.",
            loads_itself: true,
        },
        {
            error: new ApiError({msg: "Oops", code: "BAD_REQUEST", http_status: 400}),
            title: "Could not load your Zulip organization.",
            loads_itself: false,
        },
        {
            error: new Error("Invalid register response"),
            title: "Could not load your Zulip organization.",
            loads_itself: false,
        },
    ])("explains a failed start: $error", async ({error, title, loads_itself}) => {
        signed_in = true;
        const container = render_app();
        (await wait_for_session()).reject(error);
        await vi.waitFor(() => {
            expect(text(container, "[role=alert] .centered-page-title")).toBe(title);
        });
        const description =
            container.querySelector(".centered-page-description")?.textContent ?? "";
        expect(
            description.endsWith("Zulip will load automatically once it is working again."),
        ).toBe(loads_itself);
    });

    it("logs out after a failed start", async () => {
        signed_in = true;
        const container = render_app();
        (await wait_for_session()).reject(new Error("Invalid register response"));
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")).not.toBeNull();
        });

        const log_out = [
            ...container.querySelectorAll<HTMLButtonElement>(
                ":scope .centered-page-buttons button",
            ),
        ].find((button) => button.textContent === "Log out")!;
        log_out.click();
        await wait_for_login(container);
    });

    it("stops the session when the app goes away", async () => {
        signed_in = true;
        const container = render_app();
        const session = await wait_for_session();
        session.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });
        expect(session.stop).not.toHaveBeenCalled();
        dispose?.();
        dispose = undefined;
        expect(session.stop).toHaveBeenCalled();
    });

    it("stops and ignores a session that starts after the app went away", async () => {
        signed_in = true;
        render_app();
        const session = await wait_for_session();
        dispose?.();
        dispose = undefined;
        session.options.on_end("session_lost");
        await Promise.resolve();
        expect(sessions).toHaveLength(1);

        session.resolve();
        await vi.waitFor(() => {
            expect(session.stop).toHaveBeenCalled();
        });
    });

    it("ignores a failure after the app went away", async () => {
        signed_in = true;
        const container = render_app();
        const session = await wait_for_session();
        dispose?.();
        dispose = undefined;
        session.reject(new ApiError({msg: "", code: "UNAUTHORIZED", http_status: 401}));
        await Promise.resolve();
        await Promise.resolve();
        expect(container.querySelector(".login-page")).toBeNull();
    });
});
