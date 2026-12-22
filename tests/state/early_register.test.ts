import {afterEach, expect, it, vi} from "vitest";

import {start_early_register, take_early_register} from "../../src/state/early_register.ts";
import {register_payload, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("gives the early response once", async () => {
    const fetch_mock = stub_fetch_sequence([
        success(register_payload({queue_id: "early"})),
        success(register_payload({queue_id: "later"})),
    ]);
    start_early_register(account);
    expect(fetch_mock).toHaveBeenCalledTimes(1);
    expect((await take_early_register({...account})).queue_id).toBe("early");
    expect(fetch_mock).toHaveBeenCalledTimes(1);
    expect((await take_early_register(account)).queue_id).toBe("later");
});

it("registers again for another account", async () => {
    stub_fetch_sequence([
        success(register_payload({queue_id: "early"})),
        success(register_payload({queue_id: "other"})),
    ]);
    start_early_register(account);
    const other = {email: "hamlet@zulip.com", api_key: "efgh5678"};
    expect((await take_early_register(other)).queue_id).toBe("other");
});

it("passes on the failure of the early request", async () => {
    stub_fetch_sequence([[401, {result: "error", msg: "", code: "INVALID_API_KEY"}]]);
    start_early_register(account);
    await expect(take_early_register(account)).rejects.toMatchObject({http_status: 401});
});
