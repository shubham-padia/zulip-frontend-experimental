// @vitest-environment jsdom

import {expect, it} from "vitest";

import {mention_class} from "../../src/message_feed/mention_class.ts";
import type {Message} from "../../src/state/types.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

const me = 11;
const subscribed = (channel_id: number): boolean => channel_id === 9;

function classify(message: Message): ReturnType<typeof mention_class> {
    return mention_class(message, me, subscribed);
}

const direct = '<p><span class="user-mention" data-user-id="11">@Iago</span></p>';

it("leaves messages without a mention of the user alone", () => {
    expect(classify(make_channel_message({id: 1, content: direct}))).toBeUndefined();
});

it("marks a mention of the user by name as direct", () => {
    expect(classify(make_channel_message({id: 1, content: direct, is_mentioned: true}))).toBe(
        "direct",
    );
    expect(classify(make_direct_message({id: 2, content: direct, is_mentioned: true}))).toBe(
        "direct",
    );
});

it("does not mark direct mentions in unsubscribed channels", () => {
    expect(
        classify(make_channel_message({id: 1, stream_id: 10, content: direct, is_mentioned: true})),
    ).toBeUndefined();
});

it("marks group, silent and wildcard mentions as group", () => {
    expect(
        classify(
            make_channel_message({
                id: 1,
                is_mentioned: true,
                content:
                    '<p><span class="user-group-mention" data-user-group-id="3">@support</span> <span class="user-mention silent" data-user-id="11">Iago</span> <span class="user-mention" data-user-id="8">@Hamlet</span></p>',
            }),
        ),
    ).toBe("group");
    expect(
        classify(
            make_channel_message({id: 2, content: direct, is_stream_wildcard_mentioned: true}),
        ),
    ).toBe("group");
    expect(classify(make_channel_message({id: 3, is_topic_wildcard_mentioned: true}))).toBe(
        "group",
    );
});
