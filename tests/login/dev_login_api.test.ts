import {afterEach, describe, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import {ApiError} from "../../src/api/client.ts";
import {dev_log_in, dev_login_error_kind, fetch_dev_users} from "../../src/login/dev_login_api.ts";
import {
    dev_list_users_payload,
    redirect_response,
    request_params,
    server_settings_payload,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("fetch_dev_users", () => {
    it("lists this organization's users, grouped and sorted", async () => {
        stub_fetch_routes({
            "/api/v1/server_settings": () => success_response(server_settings_payload),
            "/api/v1/dev_list_users": () => success_response(dev_list_users_payload),
        });
        expect(await fetch_dev_users()).toEqual({
            realm_name: "Zulip Dev",
            realm_icon: "/static/images/logo/zulip-icon-square.svg",
            admin_emails: ["desdemona@zulip.com", "iago@zulip.com"],
            user_emails: ["aaron@zulip.com", "hamlet@zulip.com"],
        });
    });

    it("lists every user when the server names no organization", async () => {
        stub_fetch_routes({
            "/api/v1/server_settings": () => success_response({zulip_feature_level: 527}),
            "/api/v1/dev_list_users": () => success_response(dev_list_users_payload),
        });
        const users = await fetch_dev_users();
        expect(users.realm_name).toBeUndefined();
        expect(users.admin_emails).toContain("iago@zephyr.example.com");
    });
});

describe("dev_log_in", () => {
    it("posts the user's email", async () => {
        const fetch_mock = stub_fetch_routes({"/accounts/login/local/": redirect_response});
        await dev_log_in("iago@zulip.com");
        const init = fetch_mock.mock.calls[0]![1]!;
        expect(init.method).toBe("POST");
        expect(init.redirect).toBe("manual");
        expect(request_params(init)).toEqual({direct_email: "iago@zulip.com"});
    });

    it("rejects when the server shows an error page", async () => {
        stub_fetch_routes({"/accounts/login/local/": () => new Response("<p>Oops</p>")});
        await expect(dev_log_in("iago@zulip.com")).rejects.toBeInstanceOf(ApiError);
    });
});

describe("dev_login_error_kind", () => {
    it("classifies network failures and server errors as unreachable", () => {
        expect(dev_login_error_kind(new TypeError("Failed to fetch"))).toBe("unreachable");
        expect(
            dev_login_error_kind(
                new ApiError({msg: "Bad Gateway", code: "BAD_RESPONSE", http_status: 502}),
            ),
        ).toBe("unreachable");
    });

    it("classifies refused requests as dev login being disabled", () => {
        expect(
            dev_login_error_kind(
                new ApiError({
                    msg: "DevAuthBackend not enabled.",
                    code: "BAD_REQUEST",
                    http_status: 400,
                }),
            ),
        ).toBe("dev_login_disabled");
        expect(
            dev_login_error_kind(
                new ApiError({msg: "Not Found", code: "BAD_RESPONSE", http_status: 404}),
            ),
        ).toBe("dev_login_disabled");
    });

    it("classifies anything else as unexpected", () => {
        expect(dev_login_error_kind(z.safeParse(z.string(), 1).error)).toBe("unexpected");
        expect(
            dev_login_error_kind(new ApiError({msg: "", code: "BAD_RESPONSE", http_status: 200})),
        ).toBe("unexpected");
    });
});
