import {afterEach, describe, expect, it, vi} from "vitest";

import {get_thumbnail_status} from "../../src/api/uploads.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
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
