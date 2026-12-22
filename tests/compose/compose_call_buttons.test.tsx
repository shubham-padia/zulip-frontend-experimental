import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ComposeCallButtons} from "../../src/compose/compose_call_buttons.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {
    json_response,
    request_url,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const available_providers = {
    disabled: {name: "None", id: 0},
    jitsi_meet: {name: "Jitsi Meet", id: 1},
    zoom: {name: "Zoom (User OAuth integration)", id: 3},
    big_blue_button: {name: "BigBlueButton", id: 4},
    google_meet: {name: "Google Meet", id: 8},
};

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

async function settle(): Promise<void> {
    for (let step = 0; step < 3; step += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function mount(
    provider_id: number,
    fields: Record<string, unknown> = {},
): {inserted: string[]; errors: string[]} {
    const inserted: string[] = [];
    const errors: string[] = [];
    const state = make_app_state({
        settings_data: {
            realm_video_chat_provider: provider_id,
            realm_available_video_chat_providers: available_providers,
            realm_jitsi_server_url: null,
            server_jitsi_server_url: "https://meet.jit.si",
            delivery_email: "iago@zulip.com",
            ...fields,
        },
    });
    rendered = render_with_app(
        () => (
            <ComposeCallButtons
                disabled={false}
                recipient={() => ({kind: "channel", channel_id: undefined, topic: ""})}
                insert_block={(syntax, padding_newlines) => {
                    expect(padding_newlines).toBe(1);
                    inserted.push(syntax);
                }}
                on_error={(message) => {
                    errors.push(message);
                }}
            />
        ),
        {state},
    );
    return {inserted, errors};
}

function video_button(): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>(".compose-video-call-button");
}

function voice_button(): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>(".compose-voice-call-button");
}

describe("ComposeCallButtons", () => {
    it("shows no buttons when calls are disabled", () => {
        mount(0);
        expect(video_button()).toBe(null);
        expect(voice_button()).toBe(null);
    });

    it("follows the organization's provider live", () => {
        mount(0);
        rendered!.update((state) => {
            state.settings_data["realm_video_chat_provider"] = 1;
        });
        expect(video_button()?.getAttribute("aria-label")).toBe("Add video call");
        expect(voice_button()?.getAttribute("aria-label")).toBe("Add voice call");
    });

    it("inserts Jitsi links without asking the server", () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const {inserted} = mount(1);
        video_button()!.click();
        voice_button()!.click();
        expect(inserted).toEqual([
            "[Join video call.](https://meet.jit.si/100000000000000#config.startWithVideoMuted=false)",
            "[Join voice call.](https://meet.jit.si/100000000000000#config.startWithVideoMuted=true)",
        ]);
    });

    it("creates a Zoom call when the user has a token", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/calls/zoom/create": () => success_response({url: "https://zoom.us/j/1"}),
        });
        const {inserted} = mount(3, {has_zoom_token: true});
        voice_button()!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        expect(inserted).toEqual(["[Join voice call.](https://zoom.us/j/1)"]);
    });

    it("runs the OAuth flow first, and creates the call once the token arrives", async () => {
        const open = vi.fn<typeof window.open>(() => null);
        vi.stubGlobal("open", open);
        const fetch_mock = stub_fetch_routes({
            "/json/calls/zoom/create": () => success_response({url: "https://zoom.us/j/2"}),
        });
        const {inserted} = mount(3, {has_zoom_token: false});
        video_button()!.click();
        await settle();
        expect(open).toHaveBeenCalledWith(
            "/calls/zoom/register",
            "_blank",
            "width=800,height=500,noopener,noreferrer",
        );
        expect(fetch_mock).not.toHaveBeenCalled();
        rendered!.update((state) => {
            state.settings_data["has_zoom_token"] = true;
        });
        await settle();
        expect(inserted).toEqual(["[Join video call.](https://zoom.us/j/2)"]);
        // The waiting call runs once.
        rendered!.update((state) => {
            state.settings_data["has_zoom_token"] = false;
        });
        rendered!.update((state) => {
            state.settings_data["has_zoom_token"] = true;
        });
        await settle();
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("explains a Google app that is only for the organization's workspace", async () => {
        stub_dialog_api();
        const open = vi.fn<typeof window.open>(() => null);
        vi.stubGlobal("open", open);
        const button = (label: string): HTMLButtonElement | undefined =>
            [...document.querySelectorAll<HTMLButtonElement>(".dialog-footer button")].find(
                (candidate) => candidate.textContent === label,
            );
        mount(8, {has_google_meet_token: false, server_google_meet_app_internal: true});
        video_button()!.click();
        flush();
        expect(document.querySelector(".dialog-title")?.textContent).toBe("Continue with Google?");
        button("Cancel")!.click();
        flush();
        expect(document.querySelector(".dialog")).toBeNull();
        expect(open).not.toHaveBeenCalled();

        video_button()!.click();
        flush();
        button("Continue")!.click();
        await settle();
        expect(open.mock.calls[0]?.[0]).toBe("/calls/google_meet/register");
        expect(document.querySelector(".dialog")).toBeNull();

        // Another server's app works with any Google account.
        rendered!.update((state) => {
            state.settings_data["server_google_meet_app_internal"] = false;
        });
        video_button()!.click();
        flush();
        expect(document.querySelector(".dialog")).toBeNull();
        expect(open).toHaveBeenCalledTimes(2);
    });

    it("names the meeting for BigBlueButton", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/calls/bigbluebutton/create": () =>
                success_response({url: "/calls/bigbluebutton/join?bigbluebutton=a"}),
        });
        const {inserted} = mount(4);
        voice_button()!.click();
        await settle();
        const url = new URL(request_url(fetch_mock.mock.calls[0]![0]), "http://localhost");
        expect(url.searchParams.get("meeting_name")).toBe("meeting");
        expect(url.searchParams.get("voice_only")).toBe("true");
        expect(inserted).toEqual(["[Join voice call.](/calls/bigbluebutton/join?bigbluebutton=a)"]);
    });

    it("shows the web app's errors", async () => {
        let code = "UNKNOWN_ZOOM_USER";
        stub_fetch_routes({
            "/json/calls/zoom/create": () => json_response(400, {result: "error", msg: "", code}),
        });
        const {inserted, errors} = mount(3, {has_zoom_token: true});
        video_button()!.click();
        await settle();
        code = "INVALID_VIDEO_CALL_PROVIDER_TOKEN";
        video_button()!.click();
        await settle();
        expect(inserted).toEqual([]);
        expect(errors).toEqual([
            "Your Zulip account email (iago@zulip.com) is not linked to this organization's Zoom account.",
            "Failed to create video call.",
        ]);
    });

    it("drops a call that finishes after the compose box is gone", async () => {
        const {promise, resolve} = Promise.withResolvers<Response>();
        stub_fetch_routes({"/json/calls/zoom/create": async () => promise});
        const {inserted, errors} = mount(3, {has_zoom_token: true});
        video_button()!.click();
        rendered!.dispose();
        rendered = undefined;
        resolve(success_response({url: "https://zoom.us/j/3"}));
        await settle();
        expect(inserted).toEqual([]);
        expect(errors).toEqual([]);
    });
});
