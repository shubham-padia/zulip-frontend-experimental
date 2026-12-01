import {afterEach, describe, expect, it, vi} from "vitest";

import {set_typing_status} from "../../src/api/typing.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("set_typing_status", () => {
    it("notifies direct message recipients and channel topics", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        await set_typing_status(account, {type: "direct", user_ids: [8, 9]}, "start");
        await set_typing_status(account, {type: "stream", stream_id: 9, topic: "lunch"}, "stop");
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/typing", params: {type: "direct", op: "start", to: "[8,9]"}},
            {
                method: "POST",
                path: "/typing",
                params: {type: "stream", op: "stop", stream_id: "9", topic: "lunch"},
            },
        ]);
    });
});
