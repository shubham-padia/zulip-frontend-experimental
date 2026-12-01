import {afterEach, describe, expect, it, vi} from "vitest";

import {update_settings} from "../../src/api/settings.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("update_settings", () => {
    it("sends the changed settings", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await update_settings(account, {enter_sends: false});
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/settings", params: {enter_sends: "false"}},
        ]);
    });
});
