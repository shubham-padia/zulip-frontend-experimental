import {expect, it} from "vitest";

import {compose_recipient} from "../../src/compose/compose_recipient.ts";

it("replies in the topic of a topic narrow", () => {
    expect(compose_recipient({kind: "topic", channel_id: 9, topic: "lunch"})).toEqual({
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
    });
});

it("starts with an empty topic in a channel narrow", () => {
    expect(compose_recipient({kind: "channel", channel_id: 9})).toEqual({
        kind: "channel",
        channel_id: 9,
        topic: "",
    });
});

it("sends to the participants of a DM narrow", () => {
    expect(compose_recipient({kind: "dm", user_ids: [8, 12]})).toEqual({
        kind: "dm",
        user_ids: [8, 12],
    });
});

it("has no recipient in the combined feed", () => {
    expect(compose_recipient({kind: "combined_feed"})).toEqual({kind: "none"});
});
