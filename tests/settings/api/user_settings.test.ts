import {afterEach, expect, it, vi} from "vitest";

import {
    update_realm_user_settings_defaults,
    update_users_settings,
} from "../../../src/settings/api/user_settings.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("changes the settings of new users, and of others", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success()]);
    await update_realm_user_settings_defaults(account, {starred_message_counts: false});
    await update_users_settings(
        account,
        {user_ids: [8, 12], skip_if_already_edited: true},
        {web_font_size_px: 16},
    );
    expect(requests_of(fetch_mock)).toEqual([
        {
            method: "PATCH",
            path: "/realm/user_settings_defaults",
            params: {starred_message_counts: "false"},
        },
        {
            method: "PATCH",
            path: "/settings",
            params: {
                web_font_size_px: "16",
                target_users: '{"user_ids":[8,12],"skip_if_already_edited":true}',
            },
        },
    ]);
});
