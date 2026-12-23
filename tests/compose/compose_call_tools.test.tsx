import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {create_call_tools} from "../../src/compose/compose_call_tools.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {AddMenuWith, add_menu_item, use_tool} from "../fixtures/compose_tools.tsx";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {
    json_response,
    request_url,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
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

beforeEach(() => {
    stub_popover_api();
});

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
            <AddMenuWith
                tools={() =>
                    create_call_tools({
                        recipient: () => ({kind: "channel", channel_id: undefined, topic: ""}),
                        insert_block(syntax, padding_newlines) {
                            expect(padding_newlines).toBe(1);
                            inserted.push(syntax);
                        },
                        on_error(message) {
                            errors.push(message);
                        },
                    })
                }
            />
        ),
        {state},
    );
    return {inserted, errors};
}

const VIDEO_CALL = "compose-video-call-item";
const VOICE_CALL = "compose-voice-call-item";

describe("create_call_tools", () => {
    it("offers none when calls are disabled", () => {
        mount(0);
        expect(add_menu_item(VIDEO_CALL)).toBe(null);
        expect(add_menu_item(VOICE_CALL)).toBe(null);
    });

    it("follows the organization's provider live", () => {
        mount(0);
        rendered!.update((state) => {
            state.settings_data["realm_video_chat_provider"] = 1;
        });
        expect(add_menu_item(VIDEO_CALL)?.textContent).toBe("Add video call");
        expect(add_menu_item(VOICE_CALL)?.textContent).toBe("Add voice call");
    });

    it("inserts Jitsi links without asking the server", () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const {inserted} = mount(1);
        use_tool(VIDEO_CALL);
        use_tool(VOICE_CALL);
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
        use_tool(VOICE_CALL);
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
        use_tool(VIDEO_CALL);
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
        use_tool(VIDEO_CALL);
        expect(document.querySelector(".dialog-title")?.textContent).toBe("Continue with Google?");
        button("Cancel")!.click();
        flush();
        expect(document.querySelector(".dialog")).toBeNull();
        expect(open).not.toHaveBeenCalled();

        use_tool(VIDEO_CALL);
        button("Continue")!.click();
        await settle();
        expect(open.mock.calls[0]?.[0]).toBe("/calls/google_meet/register");
        expect(document.querySelector(".dialog")).toBeNull();

        // Another server's app works with any Google account.
        rendered!.update((state) => {
            state.settings_data["server_google_meet_app_internal"] = false;
        });
        use_tool(VIDEO_CALL);
        expect(document.querySelector(".dialog")).toBeNull();
        expect(open).toHaveBeenCalledTimes(2);
    });

    it("names the meeting for BigBlueButton", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/calls/bigbluebutton/create": () =>
                success_response({url: "/calls/bigbluebutton/join?bigbluebutton=a"}),
        });
        const {inserted} = mount(4);
        use_tool(VOICE_CALL);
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
        use_tool(VIDEO_CALL);
        await settle();
        code = "INVALID_VIDEO_CALL_PROVIDER_TOKEN";
        use_tool(VIDEO_CALL);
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
        use_tool(VIDEO_CALL);
        rendered!.dispose();
        rendered = undefined;
        resolve(success_response({url: "https://zoom.us/j/3"}));
        await settle();
        expect(inserted).toEqual([]);
        expect(errors).toEqual([]);
    });
});
