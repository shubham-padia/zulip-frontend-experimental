import {describe, expect, it} from "vitest";

import {message_hash, message_url} from "../src/message_link.ts";
import {make_narrow_url_context} from "../src/state/narrow_url_context.ts";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "./fixtures/example_message.ts";

describe("message links", () => {
    const context = make_narrow_url_context(make_app_state());

    it("link to a channel message's topic, near the message", () => {
        const message = make_channel_message({id: 30, stream_id: 9, topic: "a.b c"});
        expect(message_hash(message, context)).toBe(
            "#narrow/channel/9-Denmark/topic/a.2Eb.20c/near/30",
        );
        expect(message_url(message, context, "http://localhost:9991")).toBe(
            "http://localhost:9991/#narrow/channel/9-Denmark/topic/a.2Eb.20c/near/30",
        );
        expect(message_url(message, context, "https://chat.example.com/")).toBe(
            "https://chat.example.com/#narrow/channel/9-Denmark/topic/a.2Eb.20c/near/30",
        );
    });

    it("link to a direct message by every participant", () => {
        expect(message_hash(make_direct_message({id: 31, recipient_ids: [11]}), context)).toBe(
            "#narrow/dm/11-dm/near/31",
        );
        expect(message_hash(make_direct_message({id: 32, recipient_ids: [8, 11]}), context)).toBe(
            "#narrow/dm/8,11-dm/near/32",
        );
        expect(
            message_hash(make_direct_message({id: 33, recipient_ids: [8, 11, 12]}), context),
        ).toBe("#narrow/dm/8,11,12-group/near/33");
    });
});
