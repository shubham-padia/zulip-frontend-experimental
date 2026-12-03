import {afterEach, describe, expect, it, vi} from "vitest";

import {create_call} from "../../src/api/calls.ts";
import {ApiError} from "../../src/api/client.ts";
import {
    request_params,
    request_url,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("create_call", () => {
    it("creates a Zoom call, with or without video", async () => {
        const fetch_mock = stub_fetch_routes({
            "/api/v1/calls/zoom/create": () =>
                success_response({url: "https://zoom.us/j/123?pwd=abc"}),
        });
        const controller = new AbortController();
        expect(
            await create_call(account, {provider: "zoom", is_video_call: false}, controller.signal),
        ).toBe("https://zoom.us/j/123?pwd=abc");
        const [, init] = fetch_mock.mock.calls[0]!;
        expect(init?.method).toBe("POST");
        expect(request_params(init)).toEqual({is_video_call: "false"});
        expect(init?.signal).toBe(controller.signal);
    });

    it("creates Webex and Google Meet calls with no parameters", async () => {
        const fetch_mock = stub_fetch_routes({
            "/api/v1/calls/webex/create": () =>
                success_response({url: "https://example.webex.com/meet/1"}),
            "/api/v1/calls/google_meet/create": () =>
                success_response({url: "https://meet.google.com/abc-defg-hij"}),
        });
        expect(await create_call(account, {provider: "webex"})).toBe(
            "https://example.webex.com/meet/1",
        );
        expect(await create_call(account, {provider: "google_meet"})).toBe(
            "https://meet.google.com/abc-defg-hij",
        );
        expect(request_params(fetch_mock.mock.calls[0]![1])).toEqual({});
    });

    it("creates a BigBlueButton call with a GET request", async () => {
        const fetch_mock = stub_fetch_routes({
            "/api/v1/calls/bigbluebutton/create": () =>
                success_response({
                    url: "/calls/bigbluebutton/join?bigbluebutton=a2023a",
                }),
        });
        expect(
            await create_call(account, {
                provider: "big_blue_button",
                meeting_name: "#design > logo meeting",
                voice_only: true,
            }),
        ).toBe("/calls/bigbluebutton/join?bigbluebutton=a2023a");
        const [input, init] = fetch_mock.mock.calls[0]!;
        expect(init?.method).toBe("GET");
        const url = new URL(request_url(input), "http://localhost");
        expect(Object.fromEntries(url.searchParams)).toEqual({
            meeting_name: "#design > logo meeting",
            voice_only: "true",
        });
    });

    it("creates Constructor Groups and Nextcloud Talk calls", async () => {
        const fetch_mock = stub_fetch_routes({
            "/api/v1/calls/constructorgroups/create": () =>
                success_response({url: "https://constructor.app/groups/room/abc"}),
            "/api/v1/calls/nextcloud_talk/create": () =>
                success_response({url: "https://nextcloud.example.com/call/abc"}),
        });
        expect(await create_call(account, {provider: "constructor_groups"})).toBe(
            "https://constructor.app/groups/room/abc",
        );
        expect(
            await create_call(account, {
                provider: "nextcloud_talk",
                room_name: "Hamlet conversation",
            }),
        ).toBe("https://nextcloud.example.com/call/abc");
        expect(request_params(fetch_mock.mock.calls[1]![1])).toEqual({
            room_name: "Hamlet conversation",
        });
    });

    it("rejects with the server's error code", async () => {
        stub_fetch_routes({
            "/api/v1/calls/zoom/create": () =>
                Response.json(
                    {result: "error", msg: "Unknown Zoom user email", code: "UNKNOWN_ZOOM_USER"},
                    {status: 400},
                ),
        });
        const rejection = create_call(account, {provider: "zoom", is_video_call: true});
        await expect(rejection).rejects.toBeInstanceOf(ApiError);
        await expect(rejection).rejects.toMatchObject({code: "UNKNOWN_ZOOM_USER"});
    });
});
