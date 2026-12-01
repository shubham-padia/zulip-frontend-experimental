import {describe, expect, it} from "vitest";

import {reply_options} from "../../src/compose/compose_reply.ts";
import {make_channel_message, make_direct_message} from "../fixtures/app_state.ts";

describe("reply_options", () => {
    it("replies to a channel message's topic", () => {
        expect(
            reply_options(
                make_channel_message({id: 1, stream_id: 10, topic: "plays"}),
                "conversation",
                11,
            ),
        ).toEqual({
            message_type: "channel",
            trigger: "message_reply",
            channel_id: 10,
            topic: "plays",
        });
    });

    it("replies to a direct message's other participants", () => {
        const group = make_direct_message({id: 2, recipient_ids: [8, 11, 12]});
        expect(reply_options(group, "conversation", 11)).toEqual({
            message_type: "dm",
            trigger: "message_reply",
            user_ids: [8, 12],
        });
        const with_self = make_direct_message({id: 3, recipient_ids: [11]});
        expect(reply_options(with_self, "conversation", 11)).toMatchObject({user_ids: [11]});
    });

    it("replies to the sender alone for R", () => {
        const group = make_direct_message({id: 2, sender_id: 12, recipient_ids: [8, 11, 12]});
        expect(reply_options(group, "personal", 11)).toEqual({
            message_type: "dm",
            trigger: "message_reply",
            user_ids: [12],
        });
        expect(
            reply_options(make_channel_message({id: 1, sender_id: 8}), "personal", 11),
        ).toMatchObject({
            user_ids: [8],
        });
    });
});
