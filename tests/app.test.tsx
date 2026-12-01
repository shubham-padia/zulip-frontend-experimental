import {render} from "@solidjs/web";
import {createStore} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../src/api/client.ts";
import {App} from "../src/app.tsx";
import {set_language} from "../src/i18n.ts";
import type {AppContextValue} from "../src/state/app_context.ts";
import {type Session, type SessionOptions, start_session} from "../src/state/session.ts";
import type {Account} from "../src/state/types.ts";
import {ACCOUNT_STORAGE_KEY, load_account, save_account} from "../src/storage/account_storage.ts";

import {make_app_state, make_fake_actions} from "./fixtures/app_state.ts";
import {
    dev_list_users_payload,
    server_settings_payload,
    stub_fetch_routes,
    success_response,
} from "./fixtures/fetch.ts";
import {stub_media_queries} from "./fixtures/media_query.ts";

vi.mock("../src/state/session.ts", () => ({start_session: vi.fn()}));

// The layout has its own tests; this stub shows that it gets the
// session's state.
vi.mock("../src/layout/app_layout.tsx", async () => {
    const {use_app} = await import("../src/state/app_context.ts");
    const {$t} = await import("../src/i18n.ts");
    return {
        AppLayout() {
            const {state} = use_app();
            // Translated once, as a layout's strings are.
            const log_out_label = $t({defaultMessage: "Log out"});
            return (
                <>
                    <div class="stub-app-layout">{state.realm.realm_name}</div>
                    <span class="stub-translated">{log_out_label}</span>
                </>
            );
        },
    };
});

const start_session_mock = vi.mocked(start_session);
const account: Account = {email: "iago@zulip.com", api_key: "abcd1234"};

type PendingSession = {
    account: Account;
    options: SessionOptions;
    stop: ReturnType<typeof vi.fn>;
    resolve: () => void;
    reject: (error: unknown) => void;
};

// Each start_session call waits until the test resolves or rejects
// it.
let sessions: PendingSession[] = [];
let dispose: (() => void) | undefined;

beforeEach(() => {
    localStorage.clear();
    stub_media_queries(1440);
    sessions = [];
    start_session_mock.mockImplementation(async (session_account, options) => {
        const pending = Promise.withResolvers<Session>();
        const stop = vi.fn();
        const [state] = createStore(make_app_state());
        const context: AppContextValue = {
            state,
            actions: make_fake_actions(),
            account: session_account,
            on_received_messages: () => () => undefined,
        };
        sessions.push({
            account: session_account,
            options,
            stop,
            resolve() {
                pending.resolve({context, stop});
            },
            reject: pending.reject,
        });
        return await pending.promise;
    });
    stub_fetch_routes({
        "/api/v1/server_settings": () => success_response(server_settings_payload),
        "/api/v1/dev_list_users": () => success_response(dev_list_users_payload),
        "/api/v1/dev_fetch_api_key": () =>
            success_response({api_key: "abcd1234", email: "iago@zulip.com"}),
    });
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.unstubAllGlobals();
    start_session_mock.mockReset();
});

function render_app(): HTMLElement {
    const container = document.createElement("div");
    dispose = render(() => <App />, container);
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
    it("logs in, keeps the account, and starts a session", async () => {
        const container = render_app();
        await wait_for_login(container);
        expect(start_session_mock).not.toHaveBeenCalled();

        container.querySelector<HTMLButtonElement>(".dev-login-user-button")!.click();
        const session = await wait_for_session();
        expect(session.account).toEqual(account);
        expect(load_account()).toEqual(account);
        await vi.waitFor(() => {
            expect(text(container, "[role=status]")).toBe("Loading…");
        });

        session.resolve();
        await vi.waitFor(() => {
            expect(text(container, ".stub-app-layout")).toBe("Zulip Dev");
        });
    });

    it("starts a session for a stored account without logging in", async () => {
        save_account(account);
        const container = render_app();
        const session = await wait_for_session();
        expect(session.account).toEqual(account);
        session.resolve();
        await vi.waitFor(() => {
            expect(container.querySelector(".stub-app-layout")).not.toBeNull();
        });
    });

    it("draws the app again in a new language, in the same session", async () => {
        save_account(account);
        const container = render_app();
        const session = await wait_for_session();
        session.resolve();
        await vi.waitFor(() => {
            expect(text(container, ".stub-translated")).toBe("Log out");
        });

        await set_language("de");
        await vi.waitFor(() => {
            expect(text(container, ".stub-translated")).toBe("Abmelden");
        });
        expect(start_session_mock).toHaveBeenCalledOnce();
        expect(session.stop).not.toHaveBeenCalled();
        await set_language("en");
    });

    it.each(["log_out", "unauthorized"] as const)(
        "returns to login when the session ends (%s)",
        async (reason) => {
            save_account(account);
            const container = render_app();
            const session = await wait_for_session();
            session.resolve();
            await vi.waitFor(() => {
                expect(container.querySelector(".stub-app-layout")).not.toBeNull();
            });

            session.options.on_end(reason);
            await wait_for_login(container);
            expect(localStorage.getItem(ACCOUNT_STORAGE_KEY)).toBeNull();
            expect(container.querySelector(".stub-app-layout")).toBeNull();
            expect(session.stop).toHaveBeenCalled();
        },
    );

    it("shows a failed start, and tries again", async () => {
        save_account(account);
        const container = render_app();
        (await wait_for_session()).reject(new TypeError("Failed to fetch"));
        await vi.waitFor(() => {
            expect(text(container, "[role=alert]")).toBe("Could not reach the Zulip server.");
        });

        container.querySelector<HTMLButtonElement>(".app-status-button-primary")!.click();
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
        [new ApiError({msg: "Bad Gateway", code: "BAD_RESPONSE", http_status: 502}), "reach"],
        [new ApiError({msg: "Oops", code: "BAD_REQUEST", http_status: 400}), "load"],
        [new Error("Invalid register response"), "load"],
    ])("explains a failed start: %s", async (error, verb) => {
        save_account(account);
        const container = render_app();
        (await wait_for_session()).reject(error);
        await vi.waitFor(() => {
            expect(text(container, "[role=alert]")).toBe(
                verb === "reach"
                    ? "Could not reach the Zulip server."
                    : "Could not load your Zulip organization.",
            );
        });
    });

    it("logs out after a failed start", async () => {
        save_account(account);
        const container = render_app();
        (await wait_for_session()).reject(new Error("Invalid register response"));
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")).not.toBeNull();
        });

        const log_out = [
            ...container.querySelectorAll<HTMLButtonElement>(".app-status-button"),
        ].find((button) => button.textContent === "Log out")!;
        log_out.click();
        await wait_for_login(container);
        expect(load_account()).toBeUndefined();
    });

    it("returns to login when the API key is refused", async () => {
        save_account(account);
        const container = render_app();
        (await wait_for_session()).reject(
            new ApiError({msg: "Invalid API key", code: "UNAUTHORIZED", http_status: 401}),
        );
        await wait_for_login(container);
        expect(load_account()).toBeUndefined();
    });

    it("stops the session when the app goes away", async () => {
        save_account(account);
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
        save_account(account);
        render_app();
        const session = await wait_for_session();
        dispose?.();
        dispose = undefined;
        session.options.on_end("unauthorized");
        expect(load_account()).toEqual(account);

        session.resolve();
        await vi.waitFor(() => {
            expect(session.stop).toHaveBeenCalled();
        });
    });

    it("ignores a failure after the app went away", async () => {
        save_account(account);
        render_app();
        const session = await wait_for_session();
        dispose?.();
        dispose = undefined;
        session.reject(new ApiError({msg: "", code: "UNAUTHORIZED", http_status: 401}));
        await Promise.resolve();
        await Promise.resolve();
        expect(load_account()).toEqual(account);
    });
});
