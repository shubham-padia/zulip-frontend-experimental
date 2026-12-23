import {afterEach, expect, it, vi} from "vitest";

import {
    add_realm_domain,
    convert_demo_organization,
    deactivate_realm,
    delete_realm_icon,
    delete_realm_logo,
    remove_realm_domain,
    send_test_welcome_bot_message,
    update_realm,
    update_realm_domain,
    upload_realm_icon,
    upload_realm_logo,
} from "../../../src/settings/api/realm.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("changes the organization's profile", async () => {
    const fetch_mock = stub_fetch_sequence([
        success(),
        success({realm_url: "https://lear.zulip.test"}),
        success(),
        success(),
        success(),
        success(),
    ]);
    await update_realm(account, {name: "Lear"});
    expect(await convert_demo_organization(account, "lear")).toBe("https://lear.zulip.test");
    await upload_realm_icon(account, new File(["x"], "icon.png"));
    await delete_realm_icon(account);
    await upload_realm_logo(account, new File(["x"], "logo.png"), true);
    await delete_realm_logo(account, false);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "PATCH", path: "/realm", params: {name: "Lear"}},
        {method: "PATCH", path: "/realm", params: {string_id: "lear"}},
        {method: "POST", path: "/realm/icon", params: {file: "icon.png"}},
        {method: "DELETE", path: "/realm/icon", params: {}},
        {method: "POST", path: "/realm/logo", params: {file: "logo.png", night: "true"}},
        {method: "DELETE", path: "/realm/logo", params: {night: "false"}},
    ]);
});

it("changes the domains that may join", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success(), success()]);
    await add_realm_domain(account, "zulip.com", false);
    await update_realm_domain(account, "zulip.com", true);
    await remove_realm_domain(account, "zulip.com");
    expect(requests_of(fetch_mock)).toEqual([
        {
            method: "POST",
            path: "/realm/domains",
            params: {domain: "zulip.com", allow_subdomains: "false"},
        },
        {method: "PATCH", path: "/realm/domains/zulip.com", params: {allow_subdomains: "true"}},
        {method: "DELETE", path: "/realm/domains/zulip.com", params: {}},
    ]);
});

it("tries the welcome message, and deactivates the organization", async () => {
    const fetch_mock = stub_fetch_sequence([success({message_id: 7}), success(), success()]);
    expect(await send_test_welcome_bot_message(account, "Hi!")).toBe(7);
    await deactivate_realm(account, 14);
    // The data is kept for ever.
    await deactivate_realm(account, null);
    expect(requests_of(fetch_mock)).toEqual([
        {
            method: "POST",
            path: "/realm/test_welcome_bot_custom_message",
            params: {welcome_message_custom_text: "Hi!"},
        },
        {method: "POST", path: "/realm/deactivate", params: {deletion_delay_days: "14"}},
        {method: "POST", path: "/realm/deactivate", params: {deletion_delay_days: "null"}},
    ]);
});
