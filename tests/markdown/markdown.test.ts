import {describe, expect, it} from "vitest";

import type {MarkdownHelpers} from "../../src/markdown/markdown.ts";
import {parse} from "../../src/markdown/markdown.ts";

const helpers: MarkdownHelpers = {
    get_actual_name_from_user_id: () => undefined,
    get_user_id_from_name: () => undefined,
    is_valid_full_name_and_user_id: () => false,
    my_user_id: () => 11,
    is_valid_user_id: () => false,
    get_user_group_from_name: () => undefined,
    is_member_of_user_group: () => false,
    get_stream_by_name: (name) => ({stream_id: 9, name}),
    is_empty_topic_only_channel: () => false,
    stream_hash: () => "#narrow/channel/9",
    stream_topic_hash: () => "#narrow/channel/9/topic/t",
    get_topic_display_name: (topic) => topic,
    get_linkifiers: () => [],
    should_translate_emoticons: () => false,
    get_emoji_name: () => undefined,
    get_emoji_codepoint: () => undefined,
    get_realm_emoji_url: () => undefined,
};

describe("parse", () => {
    it("flags a topic wildcard mention", () => {
        expect(parse("@**topic**", helpers)).toEqual({
            content: '<p><span class="topic-mention">@topic</span></p>',
            flags: ["read", "topic_wildcard_mentioned"],
        });
    });

    it("passes on errors other than backend-only syntax", () => {
        const error = new Error("broken helper");
        expect(() =>
            parse("@**Iago**", {
                ...helpers,
                get_user_id_from_name() {
                    throw error;
                },
            }),
        ).toThrow(error);
    });
});
