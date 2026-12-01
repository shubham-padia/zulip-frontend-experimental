import {describe, expect, it} from "vitest";

import {
    can_use_empty_topic,
    content_to_send,
    find_stream_wildcard_mention,
    get_user_group_mentions,
    is_empty_topic_only_channel,
    is_topic_considered_empty,
    topic_to_send,
    validate_compose,
} from "../../src/compose/compose_validate.ts";
import type {Realm} from "../../src/state/types.ts";
import {make_app_state, make_channel, make_user, make_user_group} from "../fixtures/app_state.ts";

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
        ).toEqual({field: "channel", message: "Please select a valid channel."});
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

describe("mentions", () => {
    it("finds wildcard and group mentions as the web app does", () => {
        expect(find_stream_wildcard_mention("hi @**all**")).toBe("all");
        expect(find_stream_wildcard_mention("(@**channel** and @**everyone**")).toBe("channel");
        expect(find_stream_wildcard_mention("x@**all** @_**all** @**topic**")).toBeUndefined();
        expect(get_user_group_mentions("@*support* `x @*y` @*z* @_*quiet*")).toEqual([
            "support",
            "y` @",
            "z",
        ]);
    });

    // User 11 sends to Denmark, which has 20 subscribers.
    function mention_state(can_mention_many: boolean): ReturnType<typeof make_app_state> {
        const state = make_app_state({
            user_groups: {
                1: make_user_group({id: 1, name: "leadership", can_mention_group: 2}),
                2: make_user_group({id: 2, name: "role:nobody", is_system_group: true}),
                3: make_user_group({id: 3, name: "support", can_mention_group: 4}),
                4: make_user_group({id: 4, name: "mentioners", members: [11]}),
            },
        });
        state.channels[9]!.subscriber_count = 20;
        state.realm.realm_can_mention_many_users_group = can_mention_many ? 4 : 2;
        return state;
    }
    const check = (
        content: string,
        state: ReturnType<typeof make_app_state>,
        fields: Partial<Parameters<typeof validate_compose>[0]> = {},
    ): ReturnType<typeof validate_compose> =>
        validate_compose({
            ...recipient,
            channel: state.channels[9],
            topic: "lunch",
            content,
            realm: state.realm,
            mention_state: state,
            ...fields,
        });

    it("refuses a mention of a group the user may not mention", () => {
        const state = mention_state(true);
        expect(check("@*support* hi", state)).toBeUndefined();
        expect(check("@_*leadership* hi", state)).toBeUndefined();
        expect(check("hi @*Leadership*", state)).toEqual({
            field: "content",
            message: "You are not allowed to mention user group 'leadership'.",
        });
        expect(check("hi @*leadership*", state, {kind: "dm"})?.message).toBe(
            "You are not allowed to mention user group 'leadership'.",
        );
    });

    it("warns of a wildcard mention in a large channel, until acknowledged", () => {
        const state = mention_state(true);
        expect(check("@**everyone** lunch!", state)).toEqual({
            field: "content",
            message: "Please acknowledge the warning to send the message.",
            wildcard_warning: {
                wildcard_mention: "everyone",
                subscriber_count: 20,
                channel_name: "Denmark",
            },
        });
        expect(check("@**everyone** lunch!", state, {wildcard_acknowledged: true})).toBeUndefined();
        expect(check("@**topic** lunch!", state)).toBeUndefined();
        expect(check("@**all**", state, {kind: "dm"})).toBeUndefined();
        state.channels[9]!.subscriber_count = 15;
        expect(check("@**everyone** lunch!", state)).toBeUndefined();
    });

    it("refuses a wildcard mention in a large channel without permission", () => {
        const state = mention_state(false);
        expect(check("@**channel** lunch!", state, {wildcard_acknowledged: true})).toEqual({
            field: "content",
            message: "You do not have permission to use @channel mentions in this channel.",
        });
    });
});
