import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../../src/api/client.ts";
import {
    add_linkifier,
    delete_linkifier,
    linkify_example,
    read_linkifier_errors,
    read_linkifiers,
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

it("reads the register's linkifiers, or none", () => {
    const linkifier = {id: 1, pattern: "#(?P<id>[0-9]+)", url_template: "https://x/{id}"};
    expect(read_linkifiers({realm_linkifiers: [linkifier]})).toEqual([linkifier]);
    expect(read_linkifiers({})).toEqual([]);
});

describe("linkify_example", () => {
    it("links the matches of a linkifier, as the server would", () => {
        expect(
            linkify_example(
                "See #2468 and #13.",
                "#(?P<id>[0-9]+)",
                "https://github.com/zulip/zulip/issues/{id}",
            ),
        ).toEqual([
            {text: "See "},
            {text: "#2468", url: "https://github.com/zulip/zulip/issues/2468"},
            {text: " and "},
            {text: "#13", url: "https://github.com/zulip/zulip/issues/13"},
            {text: "."},
        ]);
    });

    it("shows text that does not match, or a pattern JavaScript cannot read, as is", () => {
        expect(linkify_example("nothing", "#(?P<id>[0-9]+)", "https://x/{id}")).toEqual([
            {text: "nothing"},
        ]);
        expect(linkify_example("#1", "(?P<id>[0-9]+", "https://x/{id}")).toEqual([{text: "#1"}]);
        expect(linkify_example("", "#(?P<id>[0-9]+)", "https://x/{id}")).toEqual([]);
        expect(linkify_example("ab", "x*", "https://x/")).toEqual([{text: "ab"}]);
    });
});
