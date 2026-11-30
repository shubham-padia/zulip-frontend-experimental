import {describe, expect, it} from "vitest";

import {
    can_use_empty_topic,
    content_to_send,
    is_empty_topic_only_channel,
    is_topic_considered_empty,
    topic_to_send,
    validate_compose,
} from "../../src/compose/compose_validate.ts";
import type {Realm} from "../../src/state/types.ts";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";

function realm(fields: Partial<Realm> = {}): Realm {
    return {...make_app_state().realm, ...fields};
}

const denmark = make_channel({stream_id: 9, name: "Denmark"});

describe("content_to_send", () => {
    it("drops trailing whitespace and leading blank lines", () => {
        expect(content_to_send("\n\r\n  indented\nline  \n\n")).toBe("  indented\nline");
    });
});

describe("topic_to_send", () => {
    it("trims the topic", () => {
        expect(topic_to_send("  lunch ")).toBe("lunch");
    });
});

describe("is_topic_considered_empty", () => {
    it("counts the empty topic's names as empty", () => {
        const custom = realm({realm_empty_topic_display_name: "misc"});
        for (const topic of ["", " ", "(no topic)", " misc "]) {
            expect(is_topic_considered_empty(topic, custom)).toBe(true);
        }
        expect(is_topic_considered_empty("general chat", custom)).toBe(false);
        expect(is_topic_considered_empty("Misc", custom)).toBe(false);
    });
});

describe("channel topics policy", () => {
    const allow = realm();
    const strict = realm({realm_topics_policy: "disable_empty_topic"});

    it("follows the organization when the channel inherits", () => {
        expect(can_use_empty_topic(denmark, allow)).toBe(true);
        expect(can_use_empty_topic(denmark, strict)).toBe(false);
        expect(is_empty_topic_only_channel(denmark, allow)).toBe(false);
    });

    it("lets the channel's own policy win over the organization's", () => {
        const allows = make_channel({stream_id: 1, topics_policy: "allow_empty_topic"});
        const disables = make_channel({stream_id: 2, topics_policy: "disable_empty_topic"});
        const only = make_channel({stream_id: 3, topics_policy: "empty_topic_only"});
        expect(can_use_empty_topic(allows, strict)).toBe(true);
        expect(can_use_empty_topic(disables, allow)).toBe(false);
        expect(can_use_empty_topic(only, strict)).toBe(true);
        expect(is_empty_topic_only_channel(only, allow)).toBe(true);
        expect(is_empty_topic_only_channel(allows, allow)).toBe(false);
    });

    it("allows nothing in an unknown channel", () => {
        expect(can_use_empty_topic(undefined, allow)).toBe(false);
        expect(is_empty_topic_only_channel(undefined, allow)).toBe(false);
    });
});

describe("validate_compose", () => {
    it("accepts a channel message", () => {
        expect(
            validate_compose({
                kind: "channel",
                channel: denmark,
                topic: "lunch",
                content: "Hi",
                realm: realm(),
            }),
        ).toBeUndefined();
    });

    it("accepts the empty topic when the organization allows it", () => {
        expect(
            validate_compose({
                kind: "channel",
                channel: denmark,
                topic: " ",
                content: "Hi",
                realm: realm(),
            }),
        ).toBeUndefined();
    });

    it("requires a topic when the organization disables the empty topic", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic"});
        for (const topic of ["", "  ", "(no topic)", " general chat "]) {
            expect(
                validate_compose({
                    kind: "channel",
                    channel: denmark,
                    topic,
                    content: "Hi",
                    realm: strict,
                }),
            ).toEqual({
                field: "topic",
                message:
                    "Sending messages to the general chat topic is not allowed in this channel.",
            });
        }
        expect(
            validate_compose({
                kind: "channel",
                channel: denmark,
                topic: "lunch",
                content: "Hi",
                realm: strict,
            }),
        ).toBeUndefined();
    });

    it("requires a topic in a channel that disables the empty topic", () => {
        const channel = make_channel({stream_id: 2, topics_policy: "disable_empty_topic"});
        expect(
            validate_compose({kind: "channel", channel, topic: "", content: "Hi", realm: realm()})
                ?.field,
        ).toBe("topic");
        expect(
            validate_compose({
                kind: "channel",
                channel: undefined,
                topic: "",
                content: "Hi",
                realm: realm(),
            })?.field,
        ).toBe("topic");
    });

    it("checks the topic before the content", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic"});
        expect(
            validate_compose({
                kind: "channel",
                channel: denmark,
                topic: "",
                content: "",
                realm: strict,
            })?.field,
        ).toBe("topic");
    });

    it("rejects a topic longer than the server allows, in code points", () => {
        const short = realm({max_topic_length: 3});
        expect(
            validate_compose({
                kind: "channel",
                channel: denmark,
                topic: " 🙂🙂🙂 ",
                content: "Hi",
                realm: short,
            }),
        ).toBeUndefined();
        expect(
            validate_compose({
                kind: "channel",
                channel: denmark,
                topic: "abcd",
                content: "Hi",
                realm: short,
            }),
        ).toEqual({
            field: "topic",
            message: "Topic length shouldn't be greater than 3 characters.",
        });
    });

    it("ignores the topic of a direct message", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic", max_topic_length: 1});
        expect(
            validate_compose({
                kind: "dm",
                channel: undefined,
                topic: "",
                content: "Hi",
                realm: strict,
            }),
        ).toBeUndefined();
        expect(
            validate_compose({
                kind: "dm",
                channel: undefined,
                topic: "long",
                content: "Hi",
                realm: strict,
            }),
        ).toBeUndefined();
    });

    it("rejects an empty message", () => {
        for (const content of ["", " \n\t "]) {
            expect(
                validate_compose({
                    kind: "dm",
                    channel: undefined,
                    topic: "",
                    content,
                    realm: realm(),
                }),
            ).toEqual({
                field: "content",
                message: "Compose a message.",
            });
        }
    });

    it("rejects a message longer than the server allows, in code points", () => {
        const short = realm({max_message_length: 3});
        expect(
            validate_compose({
                kind: "dm",
                channel: undefined,
                topic: "",
                content: "🙂🙂🙂\n\n",
                realm: short,
            }),
        ).toBeUndefined();
        expect(
            validate_compose({
                kind: "dm",
                channel: undefined,
                topic: "",
                content: "abcd",
                realm: short,
            }),
        ).toEqual({
            field: "content",
            message: "Message length shouldn't be greater than 3 characters.",
        });
    });
});
