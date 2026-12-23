import {afterEach, expect, it, vi} from "vitest";

import {get_invites, resend_invite, revoke_invite} from "../../../src/settings/api/users.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("lists, revokes and resends invitations", async () => {
    const fields = {
        invited_by_user_id: 11,
        invited: 1_700_000_000,
        expiry_date: null,
        invited_as: 400,
    };
    const invites = [
        {...fields, id: 1, is_multiuse: false, email: "hamlet@zulip.com"} as const,
        {...fields, id: 1, is_multiuse: true, link_url: "https://zulip.test/join/x/"} as const,
    ];
    const fetch_mock = stub_fetch_sequence([success({invites}), success(), success(), success()]);
    expect(await get_invites(account)).toEqual(invites);
    await revoke_invite(account, invites[0]!);
    // Links have ids of their own.
    await revoke_invite(account, invites[1]!);
    await resend_invite(account, 1);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "GET", path: "/invites", params: {}},
        {method: "DELETE", path: "/invites/1", params: {}},
        {method: "DELETE", path: "/invites/multiuse/1", params: {}},
        {method: "POST", path: "/invites/1/resend", params: {}},
    ]);
});
