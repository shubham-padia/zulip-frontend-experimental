import {describe, expect, it} from "vitest";

import {
    call_link_syntax,
    call_request,
    current_call_provider,
    has_call_token,
    jitsi_call_url,
    jitsi_server_url,
    oauth_call_provider,
    recipient_label,
    show_video_call_button,
    show_voice_call_button,
} from "../../src/compose/compose_call.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";

// From the register example in zerver/openapi/zulip.yaml.
const available_providers = {
    disabled: {name: "None", id: 0},
    jitsi_meet: {name: "Jitsi Meet", id: 1},
    zoom: {name: "Zoom (User OAuth integration)", id: 3},
    zoom_server_to_server: {name: "Zoom (Server to Server OAuth integration)", id: 6},
    big_blue_button: {name: "BigBlueButton", id: 4},
    constructor_groups: {name: "Constructor Groups", id: 7},
    nextcloud_talk: {name: "Nextcloud Talk", id: 8},
    webex: {name: "Webex", id: 9},
    google_meet: {name: "Google Meet", id: 10},
};

function settings(
    provider_id: number,
    fields: Record<string, unknown> = {},
): Record<string, unknown> {
    return {
        realm_video_chat_provider: provider_id,
        realm_available_video_chat_providers: available_providers,
        realm_jitsi_server_url: null,
        server_jitsi_server_url: "https://meet.jit.si",
        ...fields,
    };
}

function state_with(settings_data: Record<string, unknown>): AppState {
    return make_app_state({settings_data});
}

describe("call buttons", () => {
    it("shows no buttons to users who may not create calls", () => {
        const nobody = {direct_members: [], direct_subgroups: []};
        const forbidden = state_with(settings(1, {realm_can_create_calls_group: nobody}));
        expect(show_video_call_button(forbidden)).toBe(false);
        expect(show_voice_call_button(forbidden)).toBe(false);
        const allowed = make_app_state();
        allowed.settings_data = settings(1, {
            realm_can_create_calls_group: {
                direct_members: [allowed.current_user_id],
                direct_subgroups: [],
            },
        });
        expect(show_video_call_button(allowed)).toBe(true);
        expect(show_voice_call_button(allowed)).toBe(true);
    });

    it("shows no buttons when calls are disabled or unknown", () => {
        for (const data of [settings(0), settings(42), {}]) {
            expect(current_call_provider(data)).toBe(undefined);
            expect(show_video_call_button(state_with(data))).toBe(false);
            expect(show_voice_call_button(state_with(data))).toBe(false);
        }
    });

    it("shows both buttons for Jitsi with a server, and none without", () => {
        expect(show_video_call_button(state_with(settings(1)))).toBe(true);
        expect(show_voice_call_button(state_with(settings(1)))).toBe(true);
        const no_server = settings(1, {server_jitsi_server_url: null});
        expect(show_video_call_button(state_with(no_server))).toBe(false);
        expect(show_voice_call_button(state_with(no_server))).toBe(false);
    });

    it("shows the voice call button only where the provider offers it", () => {
        const voice = new Set([3, 4, 6]);
        for (const id of [3, 4, 6, 7, 8, 9, 10]) {
            expect(show_video_call_button(state_with(settings(id)))).toBe(true);
            expect(show_voice_call_button(state_with(settings(id)))).toBe(voice.has(id));
        }
    });

    it("ignores a provider the server does not offer", () => {
        const data = settings(10, {
            realm_available_video_chat_providers: {jitsi_meet: {name: "Jitsi Meet", id: 1}},
        });
        expect(current_call_provider(data)).toBe(undefined);
    });
});

describe("OAuth providers", () => {
    it("maps providers to their OAuth flows", () => {
        expect(oauth_call_provider("zoom")).toBe("zoom");
        expect(oauth_call_provider("zoom_server_to_server")).toBe("zoom");
        expect(oauth_call_provider("webex")).toBe("webex");
        expect(oauth_call_provider("google_meet")).toBe("google_meet");
        expect(oauth_call_provider("big_blue_button")).toBe(undefined);
    });

    it("reads whether the user has the token", () => {
        expect(has_call_token(settings(3), "zoom")).toBe(false);
        expect(has_call_token(settings(3, {has_zoom_token: true}), "zoom")).toBe(true);
        expect(has_call_token(settings(6), "zoom_server_to_server")).toBe(true);
        expect(has_call_token(settings(9, {has_webex_token: true}), "webex")).toBe(true);
        expect(has_call_token(settings(10), "google_meet")).toBe(false);
        expect(has_call_token(settings(4), "big_blue_button")).toBe(true);
    });
});

describe("Jitsi links", () => {
    it("prefers the organization's server and adds the call id", () => {
        expect(jitsi_server_url(settings(1), "123")?.href).toBe("https://meet.jit.si/123");
        expect(
            jitsi_server_url(settings(1, {realm_jitsi_server_url: "https://jitsi.example.com/"}))
                ?.href,
        ).toBe("https://jitsi.example.com/");
        expect(
            jitsi_server_url(
                settings(1, {realm_jitsi_server_url: "https://jitsi.example.com/rooms/"}),
                "9",
            )?.href,
        ).toBe("https://jitsi.example.com/rooms/9");
        expect(jitsi_server_url(settings(1, {server_jitsi_server_url: "not a url"}))).toBe(
            undefined,
        );
    });

    it("mutes video for voice calls only", () => {
        expect(jitsi_call_url(settings(1), false, () => 0)).toBe(
            "https://meet.jit.si/100000000000000#config.startWithVideoMuted=false",
        );
        expect(jitsi_call_url(settings(1), true, () => 0.5)).toBe(
            "https://meet.jit.si/550000000000000#config.startWithVideoMuted=true",
        );
        expect(jitsi_call_url(settings(1, {server_jitsi_server_url: null}), true)).toBe(undefined);
    });

    it("formats the inserted links as the web app", () => {
        expect(call_link_syntax("https://meet.jit.si/1", false)).toBe(
            "[Join video call.](https://meet.jit.si/1)",
        );
        expect(call_link_syntax("https://meet.jit.si/1", true)).toBe(
            "[Join voice call.](https://meet.jit.si/1)",
        );
    });
});

describe("call requests", () => {
    const state = make_app_state({
        current_user_id: 1,
        users: {
            1: make_user({user_id: 1, full_name: "Iago"}),
            2: make_user({user_id: 2, full_name: "Othello"}),
            3: make_user({user_id: 3, full_name: "Cordelia"}),
        },
        channels: {5: make_channel({stream_id: 5, name: "design"})},
    });

    it("labels the recipient as the web app's compose box", () => {
        expect(recipient_label({kind: "channel", channel_id: 5, topic: "logo"}, state)).toBe(
            "#design > logo",
        );
        expect(recipient_label({kind: "channel", channel_id: 5, topic: ""}, state)).toBe(
            `#design > ${state.realm.realm_empty_topic_display_name}`,
        );
        expect(recipient_label({kind: "channel", channel_id: undefined, topic: ""}, state)).toBe(
            "",
        );
        expect(recipient_label({kind: "channel", channel_id: 99, topic: "x"}, state)).toBe("");
        expect(recipient_label({kind: "dm", user_ids: [2, 1, 3]}, state)).toBe("Cordelia, Othello");
        expect(recipient_label({kind: "dm", user_ids: [1]}, state)).toBe("");
    });

    it("builds each provider's request", () => {
        expect(call_request("jitsi_meet", false, "x")).toBe(undefined);
        expect(call_request("zoom", true, "x")).toEqual({provider: "zoom", is_video_call: false});
        expect(call_request("zoom_server_to_server", false, "x")).toEqual({
            provider: "zoom",
            is_video_call: true,
        });
        expect(call_request("webex", false, "x")).toEqual({provider: "webex"});
        expect(call_request("google_meet", false, "x")).toEqual({provider: "google_meet"});
        expect(call_request("constructor_groups", false, "x")).toEqual({
            provider: "constructor_groups",
        });
        expect(call_request("big_blue_button", true, "#design > logo")).toEqual({
            provider: "big_blue_button",
            meeting_name: "#design > logo meeting",
            voice_only: true,
        });
        expect(call_request("big_blue_button", false, "")).toEqual({
            provider: "big_blue_button",
            meeting_name: "meeting",
            voice_only: false,
        });
        expect(call_request("nextcloud_talk", false, "Othello")).toEqual({
            provider: "nextcloud_talk",
            room_name: "Othello conversation",
        });
    });
});
