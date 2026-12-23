import {afterEach, describe, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import {
    ApiError,
    api_request,
    encode_params,
    watch_session,
    while_replacing_session,
} from "../../src/api/client.ts";

const account = {csrf_token: "test-csrf-token"};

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
    it("sends GET parameters in the query string", async () => {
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
        expect(url).toBe("/json/messages?anchor=newest");
        expect(init.method).toBe("GET");
        expect(init.body).toBeNull();
        expect(new Headers(init.headers).has("X-CSRFToken")).toBe(false);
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
        expect(url).toBe("/json/register");
        expect(init.body).toEqual(new URLSearchParams({apply_markdown: "true"}));
        expect(new Headers(init.headers).get("X-CSRFToken")).toBe("test-csrf-token");
    });

    it("uses the public API without an account", async () => {
        const fetch_mock = stub_fetch(200, {result: "success", msg: ""});
        await api_request({
            account: undefined,
            method: "GET",
            path: "/dev_list_users",
            schema: z.object({}),
        });
        expect(request_of(fetch_mock).url).toBe("/api/v1/dev_list_users");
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

describe("watch_session", () => {
    async function get_messages(session: {csrf_token: string}): Promise<void> {
        try {
            await api_request({
                account: session,
                method: "GET",
                path: "/messages",
                schema: z.object({}),
            });
        } catch {
            // Only the report matters here.
        }
    }

    it.each([
        [401, "UNAUTHORIZED", 1],
        [403, "CSRF_FAILED", 1],
        [403, "BAD_REQUEST", 0],
        [400, "BAD_REQUEST", 0],
    ])("reports whether %i %s means the session is gone", async (status, code, times) => {
        const session = {csrf_token: "test-csrf-token"};
        const on_lost = vi.fn();
        watch_session(session, on_lost);
        stub_fetch(status, {result: "error", msg: "", code});
        await get_messages(session);
        expect(on_lost).toHaveBeenCalledTimes(times);
        // Another page load's session is not affected.
        await get_messages({csrf_token: "test-csrf-token"});
        expect(on_lost).toHaveBeenCalledTimes(times);
    });

    it("ignores a 401 of a request that overlaps with replacing the session", async () => {
        const session = {csrf_token: "test-csrf-token"};
        const on_lost = vi.fn();
        watch_session(session, on_lost);
        const reply = Promise.withResolvers<Response>();
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof fetch>(async () => await reply.promise),
        );
        const overlapping = get_messages(session);
        await while_replacing_session(session, async () => {
            await Promise.resolve();
        });
        reply.resolve(Response.json({result: "error", msg: ""}, {status: 401}));
        await overlapping;
        expect(on_lost).not.toHaveBeenCalled();

        stub_fetch(401, {result: "error", msg: ""});
        await get_messages(session);
        expect(on_lost).toHaveBeenCalledTimes(1);
    });
});

it("makes the request of a session that nothing watches", async () => {
    const request = vi.fn(async () => {
        await Promise.resolve();
    });
    await while_replacing_session({csrf_token: "other"}, request);
    expect(request).toHaveBeenCalledOnce();
});
