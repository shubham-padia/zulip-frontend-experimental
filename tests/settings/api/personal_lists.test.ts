import {afterEach, expect, it, vi} from "vitest";

import {
    add_alert_words,
    remove_alert_words,
    unmute_user,
} from "../../../src/settings/api/personal_lists.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("changes the alert words and muted users", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success(), success()]);
    await add_alert_words(account, ["lunch", "tea, please"]);
    await remove_alert_words(account, ["lunch"]);
    await unmute_user(account, 8);
    expect(requests_of(fetch_mock)).toEqual([
        {
            method: "POST",
            path: "/users/me/alert_words",
            params: {alert_words: '["lunch","tea, please"]'},
        },
        {method: "DELETE", path: "/users/me/alert_words", params: {alert_words: '["lunch"]'}},
        {method: "DELETE", path: "/users/me/muted_users/8", params: {}},
    ]);
});
