import {describe, expect, it} from "vitest";

import {find_channel} from "../../src/state/channel_info.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";

describe("find_channel", () => {
    it("finds subscribed, unsubscribed and archived channels", () => {
        const state = make_app_state({
            channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
            unsubscribed_channels: {11: make_channel_info({stream_id: 11, name: "Scotland"})},
            archived_channels: {12: make_channel_info({stream_id: 12, name: "Old"})},
        });
        expect(find_channel(state, 9)?.name).toBe("Denmark");
        expect(find_channel(state, 11)?.name).toBe("Scotland");
        expect(find_channel(state, 12)?.name).toBe("Old");
        expect(find_channel(state, 13)).toBeUndefined();
    });
});
