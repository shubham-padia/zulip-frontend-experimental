import {afterEach, expect, it, vi} from "vitest";

import {
    custom_emoji_display_name,
    deactivate_custom_emoji,
    upload_custom_emoji,
} from "../../../src/settings/api/custom_emoji.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("adds and removes the organization's emoji", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success()]);
    await upload_custom_emoji(account, "green tick", new File(["x"], "tick.png"));
    await deactivate_custom_emoji(account, "green_tick");
    expect(requests_of(fetch_mock)).toEqual([
        {method: "POST", path: "/realm/emoji/green%20tick", params: {"file-0": "tick.png"}},
        {method: "DELETE", path: "/realm/emoji/green_tick", params: {}},
    ]);
    expect(custom_emoji_display_name("big_green_tick")).toBe("big green tick");
});
