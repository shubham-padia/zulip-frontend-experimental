import {describe, expect, it} from "vitest";

import {
    can_use_empty_topic,
    content_to_send,
    find_stream_wildcard_mention,
    is_empty_topic_only_channel,
    is_topic_considered_empty,
    topic_to_send,
    validate_compose,
} from "../../src/compose/compose_validate.ts";
import type {Realm} from "../../src/state/types.ts";
import {make_app_state, make_channel, make_channel_info, make_user} from "../fixtures/app_state.ts";

function realm(fields: Partial<Realm> = {}): Realm {
    return {...make_app_state().realm, ...fields};
}

const denmark = make_channel({stream_id: 9, name: "Denmark"});

// A channel message to Denmark; tests change what they check.
const recipient: Pick<
    Parameters<typeof validate_compose>[0],
    "kind" | "channel_id" | "user_ids" | "users"
> = {
    kind: "channel",
    channel_id: 9,
    user_ids: [8],
    users: make_app_state().users,
};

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
                ...recipient,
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
                ...recipient,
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
                    ...recipient,
                    channel: denmark,
                    topic,
                    content: "Hi",
                    realm: strict,
                }),
            ).toEqual({
                field: "topic",
                message:
                    "Sending messages to the general chat topic is not allowed in this channel.",
                banner: {kind: "topic_missing"},
            });
        }
        expect(
            validate_compose({
                ...recipient,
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
            validate_compose({
                ...recipient,
                channel_id: 2,
                channel,
                topic: "",
                content: "Hi",
                realm: realm(),
            })?.field,
        ).toBe("topic");
    });

    it("requires a known channel", () => {
        expect(
            validate_compose({
                ...recipient,
                channel_id: undefined,
                channel: undefined,
                topic: "x",
                content: "Hi",
                realm: realm(),
            }),
        ).toEqual({field: "channel", message: "Please select a channel."});
        expect(
            validate_compose({
                ...recipient,
                channel_id: 404,
                channel: undefined,
                topic: "x",
                content: "Hi",
                realm: realm(),
            }),
        ).toEqual({
            field: "channel",
            message: "Please select a valid channel.",
            banner: {kind: "channel_does_not_exist", channel_id: 404},
        });
    });

    it("requires a subscription to the channel", () => {
        expect(
            validate_compose({
                ...recipient,
                channel_id: 11,
                channel: undefined,
                unsubscribed_channel: make_channel_info({stream_id: 11, name: "Scotland"}),
                topic: "x",
                content: "Hi",
                realm: realm(),
            }),
        ).toEqual({
            field: "channel",
            message:
                "You're not subscribed to this channel. You will not be notified if other users reply to your message.",
            banner: {kind: "not_subscribed", channel_id: 11},
        });
    });

    it("requires active direct message recipients", () => {
        const users = make_app_state().users;
        users[12] = make_user({user_id: 12, is_active: false});
        const dm: Parameters<typeof validate_compose>[0] = {
            ...recipient,
            kind: "dm",
            channel: undefined,
            topic: "",
            users,
            content: "Hi",
            realm: realm(),
        };
        expect(validate_compose({...dm, user_ids: []})).toEqual({
            field: "dm",
            message: "Please add a valid recipient.",
        });
        expect(validate_compose({...dm, user_ids: [8, 12]})).toEqual({
            field: "dm",
            message: "You cannot send messages to deactivated users.",
        });
        expect(validate_compose({...dm, user_ids: [8, 99]})?.field).toBe("dm");
        expect(validate_compose({...dm, user_ids: [8]})).toBeUndefined();
    });

    it("checks the topic before the content", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic"});
        expect(
            validate_compose({
                ...recipient,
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
                ...recipient,
                channel: denmark,
                topic: " 🙂🙂🙂 ",
                content: "Hi",
                realm: short,
            }),
        ).toBeUndefined();
        expect(
            validate_compose({
                ...recipient,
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
                ...recipient,
                kind: "dm",
                channel: undefined,
                topic: "",
                content: "Hi",
                realm: strict,
            }),
        ).toBeUndefined();
        expect(
            validate_compose({
                ...recipient,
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
                    ...recipient,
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
                ...recipient,
                kind: "dm",
                channel: undefined,
                topic: "",
                content: "🙂🙂🙂\n\n",
                realm: short,
            }),
        ).toBeUndefined();
        expect(
            validate_compose({
                ...recipient,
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

    it("waits for uploads to finish", () => {
        expect(
            validate_compose({
                ...recipient,
                kind: "dm",
                channel: undefined,
                topic: "",
                content: "[Uploading a.png…]()",
                realm: realm(),
                upload_in_progress: true,
            }),
        ).toEqual({
            field: "content",
            message: "Cannot send message while files are being uploaded.",
        });
    });
});

describe("find_stream_wildcard_mention", () => {
    it("finds the first channel-wide mention outside a word", () => {
        expect(find_stream_wildcard_mention("@**all** and @**everyone**")).toBe("all");
        expect(find_stream_wildcard_mention("Hi (@**channel**)")).toBe("channel");
        expect(find_stream_wildcard_mention("Hi\n@**stream**")).toBe("stream");
        expect(find_stream_wildcard_mention("Hi @**topic**")).toBeUndefined();
        expect(find_stream_wildcard_mention("x@**all**")).toBeUndefined();
        expect(find_stream_wildcard_mention("@_**all**")).toBeUndefined();
        expect(find_stream_wildcard_mention("@**King Hamlet**")).toBeUndefined();
    });
});

describe("wildcard mentions", () => {
    const large = make_channel({stream_id: 9, name: "Denmark", subscriber_count: 16});
    const message = {
        ...recipient,
        channel: large,
        topic: "lunch",
        content: "@**all** lunch?",
        realm: realm(),
    };

    it("needs the permission to notify a large channel", () => {
        expect(validate_compose(message)).toEqual({
            field: "content",
            message: "You do not have permission to use @all mentions in this channel.",
            banner: {kind: "wildcard_not_allowed", wildcard: "all"},
        });
    });

    it("asks to confirm notifying a large channel", () => {
        expect(validate_compose({...message, can_mention_many_users: true})).toEqual({
            field: "content",
            message: "Please acknowledge the warning to send the message.",
            banner: {
                kind: "wildcard_warning",
                wildcard: "all",
                channel_id: 9,
                subscriber_count: 16,
            },
        });
        expect(
            validate_compose({
                ...message,
                can_mention_many_users: true,
                wildcard_acknowledged: true,
            }),
        ).toBeUndefined();
    });

    it("lets anyone notify a small channel", () => {
        for (const subscriber_count of [15, undefined]) {
            expect(
                validate_compose({
                    ...message,
                    channel: make_channel({stream_id: 9, subscriber_count}),
                }),
            ).toBeUndefined();
        }
        expect(validate_compose({...message, content: "@**topic** lunch?"})).toBeUndefined();
    });
});
