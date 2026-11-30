import {afterEach, describe, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import {ApiError, api_request, encode_params} from "../../src/api/client.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function stub_fetch(status: number, body: unknown): FetchMock {
    const fetch_mock = vi.fn<typeof fetch>(async () => {
        await Promise.resolve();
        return new Response(typeof body === "string" ? body : JSON.stringify(body), {status});
    });
    vi.stubGlobal("fetch", fetch_mock);
    return fetch_mock;
}

function request_of(fetch_mock: FetchMock): {url: string; init: RequestInit} {
    const [url, init] = fetch_mock.mock.calls[0]!;
    if (typeof url !== "string") {
        throw new TypeError("Expected a URL string");
    }
    return {url, init: init ?? {}};
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("encode_params", () => {
    it("encodes arrays and objects as JSON and skips undefined", () => {
        const params = encode_params({
            anchor: "newest",
            num_before: 50,
            apply_markdown: true,
            narrow: [{operator: "channel", operand: 9}],
            client_capabilities: {empty_topic_name: true},
            skipped: undefined,
        });
        expect(params.entries().toArray()).toEqual([
            ["anchor", "newest"],
            ["num_before", "50"],
            ["apply_markdown", "true"],
            ["narrow", '[{"operator":"channel","operand":9}]'],
            ["client_capabilities", '{"empty_topic_name":true}'],
        ]);
    });
});

describe("api_request", () => {
    it("sends GET parameters in the query string with Basic auth", async () => {
        const fetch_mock = stub_fetch(200, {result: "success", msg: "", value: 3});
        const result = await api_request({
            account,
            method: "GET",
            path: "/messages",
            params: {anchor: "newest"},
            schema: z.object({value: z.number()}),
        });
        expect(result).toEqual({value: 3});
        const {url, init} = request_of(fetch_mock);
        expect(url).toBe("/api/v1/messages?anchor=newest");
        expect(init.method).toBe("GET");
        expect(init.body).toBeNull();
        expect(new Headers(init.headers).get("Authorization")).toBe(
            `Basic ${btoa("iago@zulip.com:abcd1234")}`,
        );
    });

    it("sends POST parameters as a form body", async () => {
        const fetch_mock = stub_fetch(200, {result: "success", msg: ""});
        await api_request({
            account,
            method: "POST",
            path: "/register",
            params: {apply_markdown: true},
            schema: z.object({}),
        });
        const {url, init} = request_of(fetch_mock);
        expect(url).toBe("/api/v1/register");
        expect(init.body).toEqual(new URLSearchParams({apply_markdown: "true"}));
    });

    it("encodes non-ASCII credentials as UTF-8", async () => {
        const fetch_mock = stub_fetch(200, {result: "success", msg: ""});
        await api_request({
            account: {email: "ö@zulip.com", api_key: "k"},
            method: "GET",
            path: "/users/me",
            schema: z.object({}),
        });
        const {init} = request_of(fetch_mock);
        expect(new Headers(init.headers).get("Authorization")).toBe("Basic w7ZAenVsaXAuY29tOms=");
    });

    it("omits the Authorization header without an account", async () => {
        const fetch_mock = stub_fetch(200, {result: "success", msg: ""});
        await api_request({
            account: undefined,
            method: "GET",
            path: "/dev_list_users",
            schema: z.object({}),
        });
        const {init} = request_of(fetch_mock);
        expect(new Headers(init.headers).has("Authorization")).toBe(false);
    });

    it("throws an ApiError with the error code", async () => {
        stub_fetch(400, {
            result: "error",
            msg: "Bad event queue ID: abc",
            code: "BAD_EVENT_QUEUE_ID",
            queue_id: "abc",
        });
        const promise = api_request({
            account,
            method: "GET",
            path: "/events",
            schema: z.object({}),
        });
        await expect(promise).rejects.toMatchObject({
            name: "ApiError",
            code: "BAD_EVENT_QUEUE_ID",
            http_status: 400,
            queue_id: "abc",
        });
        await expect(promise).rejects.toBeInstanceOf(ApiError);
    });

    it("reports how long to wait after a rate limit", async () => {
        stub_fetch(429, {
            result: "error",
            msg: "API usage exceeded rate limit",
            code: "RATE_LIMIT_HIT",
            "retry-after": 28.7,
        });
        await expect(
            api_request({account, method: "GET", path: "/events", schema: z.object({})}),
        ).rejects.toMatchObject({code: "RATE_LIMIT_HIT", http_status: 429, retry_after: 28.7});
    });

    it("uses BAD_REQUEST for an error without a code", async () => {
        stub_fetch(400, {result: "error", msg: "Invalid narrow"});
        await expect(
            api_request({account, method: "GET", path: "/messages", schema: z.object({})}),
        ).rejects.toMatchObject({code: "BAD_REQUEST", message: "Invalid narrow"});
    });

    it("reports a response that is not JSON", async () => {
        stub_fetch(502, "<html>Bad gateway</html>");
        await expect(
            api_request({account, method: "GET", path: "/messages", schema: z.object({})}),
        ).rejects.toMatchObject({code: "BAD_RESPONSE", http_status: 502});
    });

    it("reports a failed status without an error body", async () => {
        stub_fetch(500, {});
        await expect(
            api_request({account, method: "GET", path: "/messages", schema: z.object({})}),
        ).rejects.toMatchObject({code: "BAD_RESPONSE", http_status: 500});
    });

    it("rejects a success response that does not match the schema", async () => {
        stub_fetch(200, {result: "success", msg: "", value: "three"});
        await expect(
            api_request({
                account,
                method: "GET",
                path: "/messages",
                schema: z.object({value: z.number()}),
            }),
        ).rejects.toThrow();
    });
});
