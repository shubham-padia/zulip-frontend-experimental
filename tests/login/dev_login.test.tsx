import {render} from "@solidjs/web";
import {afterEach, describe, expect, it, vi} from "vitest";

import {DevLogin} from "../../src/login/dev_login.tsx";
import type {LoginRealm} from "../../src/login/login_api.ts";
import {
    dev_list_users_payload,
    json_response,
    redirect_response,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";

const on_normal_login = vi.fn<() => void>();
const realm: LoginRealm = {
    url: "http://localhost:9991",
    name: "Zulip Dev",
    icon_url: "/static/images/logo/zulip-icon-square.svg",
    description_html: "",
};

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.unstubAllGlobals();
});

function render_login(): {container: HTMLElement; on_login: ReturnType<typeof vi.fn>} {
    const container = document.createElement("div");
    const on_login = vi.fn<() => void>();
    dispose = render(
        () => (
            <DevLogin
                realm={realm}
                on_login={on_login}
                on_normal_login={on_normal_login}
                on_spectate={undefined}
            />
        ),
        container,
    );
    return {container, on_login};
}

function user_buttons(container: HTMLElement): HTMLButtonElement[] {
    return [...container.querySelectorAll<HTMLButtonElement>(".dev-login-user-button")];
}

const users_routes = {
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
        const login_response = Promise.withResolvers<Response>();
        stub_fetch_routes({
            ...users_routes,
            "/accounts/login/local/": async () => await login_response.promise,
        });
        const {container, on_login} = render_login();
        await vi.waitFor(() => {
            expect(user_buttons(container)).toHaveLength(4);
        });

        const iago_button = user_buttons(container)[1]!;
        iago_button.click();
        await vi.waitFor(() => {
            expect(iago_button.getAttribute("aria-busy")).toBe("true");
        });
        expect(user_buttons(container).every((button) => button.disabled)).toBe(true);

        login_response.resolve(redirect_response());
        await vi.waitFor(() => {
            expect(on_login).toHaveBeenCalledTimes(1);
        });
    });

    it("shows when the server is unreachable, and tries again", async () => {
        let reachable = false;
        stub_fetch_routes({
            "/api/v1/dev_list_users"() {
                if (!reachable) {
                    throw new TypeError("Failed to fetch");
                }
                return success_response(dev_list_users_payload);
            },
        });
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")?.textContent).toBe(
                "Could not reach the Zulip server. Is it running?",
            );
        });

        reachable = true;
        container.querySelector("button")!.click();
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
            "/api/v1/dev_list_users": () => success_response({direct_admins: [], direct_users: []}),
        });
        const {container} = render_login();
        await vi.waitFor(() => {
            expect(container.querySelector(".login-card-status-message")?.textContent).toBe(
                "This organization has no users to log in as.",
            );
        });
        container.querySelector<HTMLButtonElement>(".login-card-link")!.click();
        expect(on_normal_login).toHaveBeenCalledTimes(1);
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
        stub_fetch_routes({...users_routes, "/accounts/login/local/": route});
        const {container, on_login} = render_login();
        await vi.waitFor(() => {
            expect(user_buttons(container)).toHaveLength(4);
        });

        user_buttons(container)[3]!.click();
        await vi.waitFor(() => {
            expect(container.querySelector("[role=alert]")?.textContent).toBe(message);
        });
        expect(on_login).not.toHaveBeenCalled();
        expect(user_buttons(container).some((button) => button.disabled)).toBe(false);
    });
});
