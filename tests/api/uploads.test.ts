import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {get_thumbnail_status, get_upload} from "../../src/api/uploads.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("get_upload", () => {
    it("fetches a file", async () => {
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

describe("get_thumbnail_status", () => {
    it("tells whether an image has a thumbnail", async () => {
        const fetch_mock = stub_fetch_sequence([success({has_thumbnail: true})]);
        expect(await get_thumbnail_status(account, "2/4e/m2A3MSq/photo.png")).toBe(true);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/thumbnail/status/2/4e/m2A3MSq/photo.png", params: {}},
        ]);
    });
});
