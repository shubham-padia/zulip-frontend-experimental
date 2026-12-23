import {afterEach, expect, it, vi} from "vitest";

import {update_settings} from "../../../src/api/settings.ts";
import {
    clear_profile_field,
    deactivate_own_user,
    delete_avatar,
    fetch_api_key,
    regenerate_api_key,
    update_profile_field,
    update_user_role,
    update_user_settings,
    upload_avatar,
} from "../../../src/settings/api/account.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("changes the user's settings and profile", async () => {
    const fetch_mock = stub_fetch_sequence(Array.from({length: 8}, () => success()));
    await update_user_settings(account, {full_name: "Iago"});
    await update_user_settings(account, {old_password: "a", new_password: "b"});
    await update_profile_field(account, 4, [8, 12]);
    await clear_profile_field(account, 4);
    await upload_avatar(account, new File(["x"], "me.png"));
    await delete_avatar(account);
    await update_user_role(account, 11, 400);
    await deactivate_own_user(account);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "PATCH", path: "/settings", params: {full_name: "Iago"}},
        {method: "PATCH", path: "/settings", params: {old_password: "a", new_password: "b"}},
        {
            method: "PATCH",
            path: "/users/me/profile_data",
            params: {data: '[{"id":4,"value":[8,12]}]'},
        },
        {method: "DELETE", path: "/users/me/profile_data", params: {data: "[4]"}},
        {method: "POST", path: "/users/me/avatar", params: {file: "me.png"}},
        {method: "DELETE", path: "/users/me/avatar", params: {}},
        {method: "PATCH", path: "/users/11", params: {role: "400"}},
        {method: "DELETE", path: "/users/me", params: {}},
    ]);
});

it("shows the API key for the user's password, and replaces it with the old key", async () => {
    const fetch_mock = stub_fetch_sequence([success({api_key: "old"}), success({api_key: "new"})]);
    expect(await fetch_api_key(account, "secret")).toBe("old");
    expect(await regenerate_api_key("iagö@zulip.com", "old")).toBe("new");
    expect(requests_of(fetch_mock)).toEqual([
        {method: "POST", path: "/fetch_api_key", params: {password: "secret"}},
        {method: "POST", path: "/api/v1/users/me/api_key/regenerate", params: {}},
    ]);
    const {headers, credentials} = fetch_mock.mock.calls[1]![1]!;
    expect(credentials).toBe("omit");
    const encoded = new Headers(headers).get("Authorization")!.replace("Basic ", "");
    const bytes = Uint8Array.from(atob(encoded), (byte) => byte.codePointAt(0)!);
    expect(new TextDecoder().decode(bytes)).toBe("iagö@zulip.com:old");
});

it("fails to replace the API key when the server sends a page", async () => {
    vi.stubGlobal(
        "fetch",
        vi.fn<typeof fetch>(async () => {
            await Promise.resolve();
            return new Response("<h1>Bad gateway</h1>", {status: 502});
        }),
    );
    await expect(regenerate_api_key("iago@zulip.com", "old")).rejects.toMatchObject({
        http_status: 502,
    });
});

it("saves a setting after an earlier change from a menu", async () => {
    const answers: ((response: Response) => void)[] = [];
    const fetch_mock = vi.fn<typeof fetch>().mockImplementation(
        async () =>
            new Promise((resolve) => {
                answers.push(resolve);
            }),
    );
    vi.stubGlobal("fetch", fetch_mock);
    const from_menu = update_settings(account, {starred_message_counts: false});
    const from_settings = update_user_settings(account, {starred_message_counts: true});
    await vi.waitFor(() => {
        expect(answers).toHaveLength(1);
    });
    answers[0]!(Response.json({result: "success", msg: ""}));
    await from_menu;
    await vi.waitFor(() => {
        expect(answers).toHaveLength(2);
    });
    answers[1]!(Response.json({result: "success", msg: ""}));
    await from_settings;
    expect(requests_of(fetch_mock).map(({params}) => params)).toEqual([
        {starred_message_counts: "false"},
        {starred_message_counts: "true"},
    ]);
});
