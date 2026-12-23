import {afterEach, expect, it, vi} from "vitest";

import {delete_attachment, get_attachments} from "../../../src/settings/api/attachments.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("lists and deletes the user's uploads", async () => {
    const attachment = {
        id: 1,
        name: "cat.png",
        path_id: "2/ab/cat.png",
        size: 5,
        create_time: 1_700_000_000,
        message_ids: [3],
    };
    const fetch_mock = stub_fetch_sequence([
        success({attachments: [attachment], upload_space_used: 5}),
        success(),
        success({attachments: [], upload_space_used: 0}),
    ]);
    expect(await get_attachments(account)).toMatchObject({
        attachments: [attachment],
        upload_space_used: 5,
    });
    await delete_attachment(account, 1);
    await get_attachments(account, new AbortController().signal);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "GET", path: "/attachments", params: {}},
        {method: "DELETE", path: "/attachments/1", params: {}},
        {method: "GET", path: "/attachments", params: {}},
    ]);
});
