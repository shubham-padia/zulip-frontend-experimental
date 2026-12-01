import {describe, expect, it} from "vitest";

import {call_link_markdown, can_add_call_link} from "../../src/compose/compose_call.ts";
import {make_app_state} from "../fixtures/app_state.ts";

function realm(
    changes: Partial<ReturnType<typeof make_app_state>["realm"]> = {},
): ReturnType<typeof make_app_state>["realm"] {
    return {...make_app_state().realm, ...changes};
}

describe("call_link_markdown", () => {
    it("links a new Jitsi room, with the camera off for a voice call", () => {
        expect(call_link_markdown(realm(), false, () => 0)).toBe(
            "[Join video call.](https://meet.jit.si/100000000000000#config.startWithVideoMuted=false)",
        );
        expect(call_link_markdown(realm(), true, () => 0.5)).toBe(
            "[Join voice call.](https://meet.jit.si/550000000000000#config.startWithVideoMuted=true)",
        );
    });

    it("uses the organization's Jitsi server over the server's", () => {
        expect(
            call_link_markdown(
                realm({realm_jitsi_server_url: "https://jitsi.example.com/rooms/"}),
                false,
                () => 0,
            ),
        ).toBe(
            "[Join video call.](https://jitsi.example.com/rooms/100000000000000#config.startWithVideoMuted=false)",
        );
    });

    it("makes no link without Jitsi Meet or a Jitsi server", () => {
        expect(can_add_call_link(realm())).toBe(true);
        for (const changes of [
            {realm_video_chat_provider: 0},
            {server_jitsi_server_url: null},
            {server_jitsi_server_url: "not a url"},
            {realm_available_video_chat_providers: {disabled: {name: "None", id: 0}}},
        ]) {
            expect(can_add_call_link(realm(changes))).toBe(false);
            expect(call_link_markdown(realm(changes), false)).toBeUndefined();
        }
    });
});
