// @vitest-environment jsdom

import {expect, it} from "vitest";

import {mention_kind} from "../../src/message_feed/mention_kind.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

const state = make_app_state();
const me = state.current_user_id;
const my_email = state.users[me]!.email;

const mention = (attributes: string, class_name = "user-mention"): string =>
    `<p><span class="${class_name}" ${attributes}>@Someone</span> hi</p>`;

function mentioning(content: string, flags: Partial<Message> = {}): Message {
    const message = make_channel_message({
        id: 1,
        content,
        is_mentioned: true,
        is_mentioned_directly: true,
    });
    return Object.assign(message, flags);
}

it("tells mentions of the user from those of a group or everyone", () => {
    expect(mention_kind(mentioning(mention(`data-user-id="${me}"`)), state)).toBe("direct");
    // Old messages have the email instead.
    expect(mention_kind(mentioning(mention(`data-user-email="${my_email}"`)), state)).toBe(
        "direct",
    );
    const group = mention('data-user-group-id="14"', "user-group-mention");
    expect(mention_kind(mentioning(group), state)).toBe("group");
    // A silent mention does not count.
    const silent = mention(`data-user-id="${me}"`, "user-mention silent");
    expect(mention_kind(mentioning(silent + group), state)).toBe("group");
    expect(
        mention_kind(
            mentioning(mention('data-user-id="*"'), {is_mentioned_directly: false}),
            state,
        ),
    ).toBe("group");
    expect(
        mention_kind(
            mentioning(silent, {is_mentioned: false, is_mentioned_directly: false}),
            state,
        ),
    ).toBeUndefined();
});

it("marks mentions of the user only in their channels and direct messages", () => {
    const content = mention(`data-user-id="${me}"`);
    expect(mention_kind(mentioning(content, {stream_id: 999}), state)).toBeUndefined();
    const direct_message = make_direct_message({
        id: 2,
        content,
        is_mentioned: true,
        is_mentioned_directly: true,
    });
    expect(mention_kind(direct_message, state)).toBe("direct");
});
