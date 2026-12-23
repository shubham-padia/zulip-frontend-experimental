// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import {
    fetch_csrf_token,
    fetch_signed_in_user_id,
    is_redirect,
    log_out,
    open_session_channel,
    post_form,
} from "../../src/api/browser_session.ts";
import {ApiError} from "../../src/api/client.ts";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {test_account} from "../fixtures/render_with_app.tsx";

const RESET_PATH = "/accounts/password/reset/";

const token_page = (token: string): Response =>
    new Response(`<form><input name="csrfmiddlewaretoken" value="${token}"></form>`);

const signed_out = (): Response =>
    json_response(401, {result: "error", code: "UNAUTHORIZED", msg: "Not logged in"});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

describe("fetch_csrf_token", () => {
    it("reads the token from the server's page", async () => {
        stub_fetch_routes({[RESET_PATH]: () => token_page("abc")});
        expect(await fetch_csrf_token()).toBe("abc");
    });

    it("fails for a page without one, or no page", async () => {
        stub_fetch_routes({[RESET_PATH]: () => token_page("")});
        await expect(fetch_csrf_token()).rejects.toMatchObject({code: "BAD_RESPONSE"});
        stub_fetch_routes({[RESET_PATH]: () => new Response("<p>Hi</p>")});
        await expect(fetch_csrf_token()).rejects.toMatchObject({code: "BAD_RESPONSE"});
        stub_fetch_routes({[RESET_PATH]: () => new Response("", {status: 502})});
        await expect(fetch_csrf_token()).rejects.toMatchObject({http_status: 502});
    });
});

describe("post_form", () => {
    it("posts the fields, without following where the answer leads", async () => {
        const fetch_mock = stub_fetch_routes({"/accounts/login/": () => new Response("ok")});
        const response = await post_form("/accounts/login/", {username: "iago"});
        expect(is_redirect(response)).toBe(false);
        const init = fetch_mock.mock.calls[0]![1]!;
        expect(init).toMatchObject({method: "POST", redirect: "manual"});
        expect(init.body).toEqual(new URLSearchParams({username: "iago"}));
    });

    it("fails when the server does, but returns a refused form", async () => {
        stub_fetch_routes({"/x/": () => new Response("", {status: 500})});
        await expect(post_form("/x/", {})).rejects.toBeInstanceOf(ApiError);
        stub_fetch_routes({"/x/": () => new Response("", {status: 403})});
        expect((await post_form("/x/", {})).status).toBe(403);
    });
});

describe("fetch_signed_in_user_id", () => {
    it("tells who is signed in, if anyone", async () => {
        stub_fetch_routes({"/json/users/me": () => success_response({user_id: 11})});
        expect(await fetch_signed_in_user_id(test_account)).toBe(11);
        stub_fetch_routes({"/json/users/me": signed_out});
        expect(await fetch_signed_in_user_id(test_account)).toBeUndefined();
    });

    it("does not take another failure for being signed out", async () => {
        stub_fetch_routes({
            "/json/users/me": () => json_response(400, {result: "error", code: "X", msg: "No"}),
        });
        await expect(fetch_signed_in_user_id(test_account)).rejects.toMatchObject({code: "X"});
    });
});

describe("log_out", () => {
    it("ends the session with a new token", async () => {
        const fetch_mock = stub_fetch_routes({
            [RESET_PATH]: () => token_page("new"),
            "/accounts/logout/": () => new Response("ok"),
            "/json/users/me": signed_out,
        });
        await log_out();
        expect(fetch_mock.mock.calls[1]![1]!.body).toEqual(
            new URLSearchParams({csrfmiddlewaretoken: "new"}),
        );
    });

    it("sends the browser to the identity provider while the session lasts", async () => {
        const submitted = Promise.withResolvers<"submitted">();
        vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {
            submitted.resolve("submitted");
        });
        stub_fetch_routes({
            [RESET_PATH]: () => token_page("new"),
            "/accounts/logout/": () => new Response("ok"),
            "/json/users/me": () => success_response({user_id: 11}),
        });
        // The page is on its way out, so nothing goes on after it.
        expect(await Promise.race([log_out(), submitted.promise])).toBe("submitted");
        const form = document.querySelector("form")!;
        expect(form.method).toBe("post");
        expect(new URL(form.action).pathname).toBe("/accounts/logout/");
        expect(new FormData(form).get("csrfmiddlewaretoken")).toBe("new");
    });
});

it("tells the other tabs that this one signed in or out", async () => {
    const on_change = vi.fn<() => void>();
    const on_own_change = vi.fn<() => void>();
    const other = open_session_channel(on_change);
    const own = open_session_channel(on_own_change);
    own.announce();
    await vi.waitFor(() => {
        expect(on_change).toHaveBeenCalledOnce();
    });
    expect(on_own_change).not.toHaveBeenCalled();
    own.close();
    other.close();
});
