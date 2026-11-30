import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {get_upload} from "../../src/api/uploads.ts";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("get_upload", () => {
    it("fetches a file with the API key", async () => {
        const fetch_mock = stub_fetch_sequence([[200, "file contents"]]);
        const controller = new AbortController();
        const blob = await get_upload(
            account,
            "/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp",
            controller.signal,
        );
        expect(await blob.text()).toBe('"file contents"');
        const [input, init] = fetch_mock.mock.calls[0]!;
        expect(input).toBe("/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp");
        expect(new Headers(init?.headers).get("Authorization")).toBe(
            "Basic aWFnb0B6dWxpcC5jb206YWJjZDEyMzQ=",
        );
        expect(init?.signal).toBe(controller.signal);
    });

    it("rejects with an ApiError when the server refuses", async () => {
        stub_fetch_sequence([[404, {result: "error", msg: "", code: "BAD_REQUEST"}]]);
        const rejection = expect(get_upload(account, "/user_uploads/2/ab/x.png")).rejects;
        await rejection.toBeInstanceOf(ApiError);
        stub_fetch_sequence([[404, {result: "error", msg: "", code: "BAD_REQUEST"}]]);
        await expect(get_upload(account, "/user_uploads/2/ab/x.png")).rejects.toMatchObject({
            code: "BAD_RESPONSE",
            http_status: 404,
        });
    });
});
