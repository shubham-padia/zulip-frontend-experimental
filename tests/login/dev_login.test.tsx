import {render} from "@solidjs/web";
import {afterEach, describe, expect, it, vi} from "vitest";

import {DevLogin} from "../../src/login/dev_login.tsx";
import type {Account} from "../../src/state/types.ts";
import {
    dev_list_users_payload,
    json_response,
    server_settings_payload,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.unstubAllGlobals();
});

function render_login(): {container: HTMLElement; logins: Account[]} {
    const container = document.createElement("div");
    const logins: Account[] = [];
    dispose = render(
        () => (
            <DevLogin
                on_login={(account) => {
                    logins.push(account);
                }}
            />
        ),
        container,
    );
    return {container, logins};
}

function user_buttons(container: HTMLElement): HTMLButtonElement[] {
    return [...container.querySelectorAll<HTMLButtonElement>(".dev-login-user-button")];
}

const users_routes = {
    "/api/v1/server_settings": () => success_response(server_settings_payload),
    "/api/v1/dev_list_users": () => success_response(dev_list_users_payload),
};

describe("DevLogin", () => {
    it("lists users grouped like the server's dev login page", async () => {
        stub_fetch_routes(users_routes);
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=status]")?.textContent).toBe("Loading users…");
        });

        await vi.waitFor(() => {
            expect(user_buttons(container)).toHaveLength(4);
        });
        expect(container.querySelector("h1")?.textContent).toBe(
            "Click on a user to log in to Zulip Dev.",
        );
        const groups = [...container.querySelectorAll(".dev-login-group")].map((group) => [
            group.querySelector("h2")?.textContent,
            [...group.querySelectorAll("button")].map((button) => button.textContent),
        ]);
        expect(groups).toEqual([
            ["Administrators", ["desdemona@zulip.com", "iago@zulip.com"]],
            ["Normal users", ["aaron@zulip.com", "hamlet@zulip.com"]],
        ]);
    });

    it("logs in as the chosen user", async () => {
        const api_key_response = Promise.withResolvers<Response>();
        stub_fetch_routes({
            ...users_routes,
            "/api/v1/dev_fetch_api_key": async () => await api_key_response.promise,
        });
        const {container, logins} = render_login();
        await vi.waitFor(() => {
            expect(user_buttons(container)).toHaveLength(4);
        });

        const iago_button = user_buttons(container)[1]!;
        iago_button.click();
        await vi.waitFor(() => {
            expect(iago_button.getAttribute("aria-busy")).toBe("true");
        });
        expect(user_buttons(container).every((button) => button.disabled)).toBe(true);

        api_key_response.resolve(success_response({api_key: "abcd1234", email: "iago@zulip.com"}));
        await vi.waitFor(() => {
            expect(logins).toEqual([{email: "iago@zulip.com", api_key: "abcd1234"}]);
        });
    });

    it("shows when the server is unreachable, and tries again", async () => {
        let reachable = false;
        stub_fetch_routes({
            "/api/v1/server_settings"() {
                if (!reachable) {
                    throw new TypeError("Failed to fetch");
                }
                return success_response(server_settings_payload);
            },
            "/api/v1/dev_list_users": () => success_response(dev_list_users_payload),
        });
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")?.textContent).toBe(
                "Could not reach the Zulip server. Is it running?",
            );
        });

        reachable = true;
        container.querySelector<HTMLButtonElement>(".dev-login-retry-button")!.click();
        await vi.waitFor(() => {
            expect(user_buttons(container)).toHaveLength(4);
        });
        expect(container.querySelector("[role=alert]")).toBeNull();
    });

    it("shows when dev login is not enabled", async () => {
        stub_fetch_routes({
            ...users_routes,
            "/api/v1/dev_list_users": () =>
                json_response(400, {
                    result: "error",
                    msg: "DevAuthBackend not enabled.",
                    code: "BAD_REQUEST",
                }),
        });
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")?.textContent).toBe(
                "This Zulip server does not have dev login enabled.",
            );
        });
    });

    it("shows an unexpected response", async () => {
        stub_fetch_routes({
            ...users_routes,
            "/api/v1/dev_list_users": () => success_response({}),
        });
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")?.textContent).toBe(
                "The Zulip server sent a response this app does not understand.",
            );
        });
    });

    it("shows an organization without users", async () => {
        stub_fetch_routes({
            "/api/v1/server_settings": () => success_response({}),
            "/api/v1/dev_list_users": () => success_response({direct_admins: [], direct_users: []}),
        });
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector(".dev-login-status")?.textContent).toBe(
                "This organization has no users to log in as.",
            );
        });
        expect(container.querySelector("h1")?.textContent).toBe("Click on a user to log in.");
        expect(container.querySelector("img")).toBeNull();
    });

    it.each([
        [
            "the server refuses",
            () =>
                json_response(401, {
                    result: "error",
                    msg: "Your username or password is incorrect",
                    code: "AUTHENTICATION_FAILED",
                }),
            "Could not log in as hamlet@zulip.com.",
        ],
        [
            "the server is unreachable",
            () => {
                throw new TypeError("Failed to fetch");
            },
            "Could not reach the Zulip server. Is it running?",
        ],
    ])("shows a failed login when %s", async (_name, route, message) => {
        stub_fetch_routes({...users_routes, "/api/v1/dev_fetch_api_key": route});
        const {container, logins} = render_login();
        await vi.waitFor(() => {
            expect(user_buttons(container)).toHaveLength(4);
        });

        user_buttons(container)[3]!.click();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")?.textContent).toBe(message);
        });
        expect(logins).toEqual([]);
        expect(user_buttons(container).some((button) => button.disabled)).toBe(false);
    });
});
