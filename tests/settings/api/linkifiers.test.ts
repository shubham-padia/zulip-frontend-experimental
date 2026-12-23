import {afterEach, expect, it, vi} from "vitest";

import {ApiError} from "../../../src/api/client.ts";
import {
    add_linkifier,
    delete_linkifier,
    read_linkifier_errors,
    reorder_linkifiers,
    update_linkifier,
} from "../../../src/settings/api/linkifiers.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

const fields = {
    pattern: "#(?P<id>[0-9]+)",
    url_template: "https://tracker.example.com/{id}",
    example_input: "#12",
    reverse_template: "#{id}",
    alternative_url_templates: ["https://old.example.com/{id}"],
};

it("sends the fields that the server knows", async () => {
    const fetch_mock = stub_fetch_sequence([success({id: 1}), success(), success({id: 2})]);
    const {alternative_url_templates, ...examples} = fields;
    const {pattern, url_template} = fields;
    await add_linkifier(account, fields, 478);
    await update_linkifier(account, 1, fields, 471);
    await add_linkifier(account, fields, 470);
    expect(requests_of(fetch_mock)).toEqual([
        {
            method: "POST",
            path: "/realm/filters",
            params: {
                ...examples,
                alternative_url_templates: JSON.stringify(alternative_url_templates),
            },
        },
        {method: "PATCH", path: "/realm/filters/1", params: examples},
        {method: "POST", path: "/realm/filters", params: {pattern, url_template}},
    ]);
});

it("deletes and orders linkifiers", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success()]);
    await delete_linkifier(account, 1);
    await reorder_linkifiers(account, [3, 2]);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "DELETE", path: "/realm/filters/1", params: {}},
        {method: "PATCH", path: "/realm/linkifiers", params: {ordered_linkifier_ids: "[3,2]"}},
    ]);
});

it("reads what the server says of each field", () => {
    const refusal = (body: Record<string, unknown>): ApiError =>
        new ApiError({msg: "", code: "BAD_REQUEST", http_status: 400, body});
    expect(
        read_linkifier_errors(
            refusal({errors: {pattern: ["Bad regular expression", "Too long"], __all__: ["No"]}}),
        ),
    ).toEqual({pattern: "Bad regular expression", __all__: "No"});
    expect(read_linkifier_errors(refusal({}))).toBeUndefined();
    expect(read_linkifier_errors(new TypeError("offline"))).toBeUndefined();
});
