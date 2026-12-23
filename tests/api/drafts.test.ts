import {afterEach, expect, it, vi} from "vitest";

import {create_drafts, delete_draft, edit_draft} from "../../src/api/drafts.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("creates, edits and deletes drafts on the server", async () => {
    const draft = {
        type: "stream",
        to: [9],
        topic: "lunch",
        content: "Soup?",
        timestamp: 1_700_000_000,
    } as const;
    const sent = {...draft, to: [...draft.to]};
    const {signal} = new AbortController();
    const fetch_mock = stub_fetch_sequence([
        success({ids: [1, 2]}),
        success({ids: []}),
        success(),
        success(),
        success(),
        success(),
    ]);
    expect(await create_drafts(account, [sent, sent])).toEqual([1, 2]);
    await create_drafts(account, [], signal);
    await edit_draft(account, 1, sent);
    await edit_draft(account, 1, sent, signal);
    await delete_draft(account, 1);
    await delete_draft(account, 2, signal);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "POST", path: "/drafts", params: {drafts: JSON.stringify([sent, sent])}},
        {method: "POST", path: "/drafts", params: {drafts: "[]"}},
        {method: "PATCH", path: "/drafts/1", params: {draft: JSON.stringify(sent)}},
        {method: "PATCH", path: "/drafts/1", params: {draft: JSON.stringify(sent)}},
        {method: "DELETE", path: "/drafts/1", params: {}},
        {method: "DELETE", path: "/drafts/2", params: {}},
    ]);
});
