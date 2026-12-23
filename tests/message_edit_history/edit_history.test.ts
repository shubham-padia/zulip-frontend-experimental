// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import type {MessageHistoryEntry} from "../../src/api/messages.ts";
import {
    edit_history_access,
    edit_history_title,
    edit_history_versions,
    edit_notice_tooltip,
    edit_time_string,
    is_edited,
    view_history_label,
} from "../../src/message_edit_history/edit_history.ts";
import type {AppState, Message, MessageEditHistoryVisibilityPolicy} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";

function state_with_policy(policy: MessageEditHistoryVisibilityPolicy): AppState {
    const state = make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
        },
        channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
        unsubscribed_channels: {10: make_channel_info({stream_id: 10, name: "Verona"})},
    });
    state.realm.realm_message_edit_history_visibility_policy = policy;
    state.realm.realm_empty_topic_display_name = "general chat";
    return state;
}

const edited = make_channel_message({id: 1, last_edit_timestamp: 1_764_500_100});
const moved = make_channel_message({id: 2, last_moved_timestamp: 1_764_500_200});
const both = make_channel_message({
    id: 3,
    last_edit_timestamp: 1_764_500_100,
    last_moved_timestamp: 1_764_500_200,
});
const plain = make_channel_message({id: 4});

describe("an edited poll", () => {
    const with_events = (...events: unknown[]): Message =>
        make_channel_message({
            id: 1,
            submessages: [
                {widget_type: "poll", extra_data: {question: "Lunch?", options: []}},
                ...events,
            ].map((content, id) => ({
                id,
                message_id: 1,
                sender_id: 8,
                msg_type: "widget",
                content: JSON.stringify(content),
            })),
        });

    it("counts changes of its question and options, not votes", () => {
        expect(is_edited(with_events())).toBe(false);
        expect(is_edited(with_events({type: "vote", key: "canned,0", vote: 1}))).toBe(false);
        expect(is_edited(with_events({type: "question", question: "Dinner?"}))).toBe(true);
        expect(is_edited(with_events({type: "new_option", idx: 1, option: "Soup"}))).toBe(true);
    });

    it("has no history or time", () => {
        const all = state_with_policy("all");
        const poll = with_events({type: "question", question: "Dinner?"});
        expect(edit_history_access(all, poll)).toBeUndefined();
        expect(edit_notice_tooltip(all, poll, new Date())).toEqual(["This poll has been edited."]);
    });
});

describe("edit_history_access", () => {
    it("follows the organization's policy", () => {
        const all = state_with_policy("all");
        expect(edit_history_access(all, edited)).toBe("all");
        expect(edit_history_access(all, moved)).toBe("all");
        expect(edit_history_access(all, plain)).toBeUndefined();
        expect(edit_history_access(all, {...edited, is_local_echo: true})).toBeUndefined();

        const moves = state_with_policy("moves");
        expect(edit_history_access(moves, edited)).toBeUndefined();
        expect(edit_history_access(moves, moved)).toBe("moves");
        expect(edit_history_access(moves, both)).toBe("moves");

        const none = state_with_policy("none");
        expect(edit_history_access(none, both)).toBeUndefined();
    });

    it("names the history by what the user may see", () => {
        const all = state_with_policy("all");
        expect(view_history_label(all, edited)).toBe("View edit history");
        expect(view_history_label(all, moved)).toBe("View move history");
        expect(view_history_label(all, both)).toBe("View edit and move history");
        expect(view_history_label(state_with_policy("moves"), both)).toBe("View move history");
        expect(edit_history_title(all, edited)).toBe("Message edit history");
        expect(edit_history_title(all, moved)).toBe("Message move history");
        expect(edit_history_title(all, both)).toBe("Message edit and move history");
        expect(edit_history_title(state_with_policy("moves"), both)).toBe("Message move history");
    });
});

describe("edit_time_string", () => {
    it("names today and yesterday in lower case, unless capitalized", () => {
        const now = new Date(2025, 6, 27, 18, 0);
        const today = new Date(2025, 6, 27, 15, 4).getTime() / 1000;
        const yesterday = new Date(2025, 6, 26, 15, 4).getTime() / 1000;
        const earlier = new Date(2025, 6, 20, 15, 4).getTime() / 1000;
        expect(edit_time_string(today, now, false)).toBe("today at 3:04 PM");
        expect(edit_time_string(today, now, true, true)).toBe("Today at 15:04");
        expect(edit_time_string(yesterday, now, false)).toBe("yesterday at 3:04 PM");
        expect(edit_time_string(earlier, now, false)).toBe("Jul 20 at 3:04 PM");
    });
});

describe("edit_notice_tooltip", () => {
    const now = new Date(2025, 6, 27, 18, 0);
    const at = new Date(2025, 6, 27, 15, 4).getTime() / 1000;
    const later = new Date(2025, 6, 27, 16, 30).getTime() / 1000;

    it("offers the history and says when the message was edited and moved", () => {
        const message = {...both, last_edit_timestamp: at, last_moved_timestamp: later};
        expect(edit_notice_tooltip(state_with_policy("all"), message, now)).toEqual([
            "View edit and move history",
            "Last edited today at 3:04 PM.",
            "Last moved today at 4:30 PM.",
        ]);
        expect(edit_notice_tooltip(state_with_policy("none"), message, now)).toEqual([
            "Last edited today at 3:04 PM.",
            "Last moved today at 4:30 PM.",
        ]);
        expect(
            edit_notice_tooltip(
                state_with_policy("moves"),
                {...edited, last_edit_timestamp: at},
                now,
            ),
        ).toEqual(["Last edited today at 3:04 PM."]);
    });
});

function entry(fields: Partial<MessageHistoryEntry>): MessageHistoryEntry {
    return {timestamp: 1_764_500_000, user_id: 8, topic: "lunch", ...fields};
}

describe("edit_history_versions", () => {
    it("shows the original, then each edit and move", () => {
        const message = make_channel_message({id: 1, stream_id: 9, topic: "dinner"});
        const history = [
            entry({rendered_content: "<p>Hello</p>", topic: "", timestamp: 1}),
            entry({
                prev_content: "Hello",
                content_html_diff: "<p>diff</p>",
                topic: "",
                timestamp: 2,
            }),
            entry({user_id: 11, prev_topic: "", topic: "lunch", prev_stream: 10, timestamp: 3}),
            entry({user_id: 11, prev_topic: "lunch", topic: "dinner", timestamp: 4}),
            entry({
                user_id: 99,
                prev_content: "x",
                prev_topic: "dinner",
                topic: "dinner",
                content_html_diff: "<p>both</p>",
                timestamp: 5,
            }),
        ];
        const versions = edit_history_versions(history, message, state_with_policy("all"));
        expect(versions).toEqual([
            {
                timestamp: 1,
                notice: "Posted by King Hamlet",
                stream_id: 10,
                content_html: "<p>Hello</p>",
                channel: undefined,
                topic: undefined,
            },
            {
                timestamp: 2,
                notice: "Edited by King Hamlet",
                stream_id: 10,
                content_html: "<p>diff</p>",
                channel: undefined,
                topic: undefined,
            },
            {
                timestamp: 3,
                notice: "Moved by Iago",
                stream_id: 9,
                content_html: undefined,
                channel: {name: "Denmark", prev_name: "Verona"},
                topic: {
                    name: {name: "lunch", is_empty: false},
                    prev_name: {name: "general chat", is_empty: true},
                },
            },
            {
                timestamp: 4,
                notice: "Moved by Iago",
                stream_id: 9,
                content_html: undefined,
                channel: undefined,
                topic: {
                    name: {name: "dinner", is_empty: false},
                    prev_name: {name: "lunch", is_empty: false},
                },
            },
            {
                timestamp: 5,
                notice: "Edited by Unknown user",
                stream_id: 9,
                content_html: "<p>both</p>",
                channel: undefined,
                topic: {
                    name: {name: "dinner", is_empty: false},
                    prev_name: {name: "dinner", is_empty: false},
                },
            },
        ]);
    });

    it("leaves out versions without a user", () => {
        const message = make_direct_message({id: 1});
        const versions = edit_history_versions(
            [
                entry({rendered_content: "<p>Hi</p>"}),
                entry({user_id: null, prev_content: "Hi", content_html_diff: "<p>x</p>"}),
            ],
            message,
            state_with_policy("all"),
        );
        expect(versions.map((version) => version.notice)).toEqual(["Posted by King Hamlet"]);
        expect(versions[0]!.stream_id).toBeUndefined();
    });

    it("shows no content of a version that the server sent without", () => {
        const [version] = edit_history_versions(
            [entry({rendered_content: undefined})],
            make_direct_message({id: 1}),
            state_with_policy("all"),
        );
        expect(version?.content_html).toBeUndefined();
    });

    it("tells of images deleted before they had a thumbnail", () => {
        const [version] = edit_history_versions(
            [
                entry({
                    rendered_content:
                        '<p><img class="inline-image image-loading-placeholder" alt="cat.png" src="/static/loader.png"></p>',
                }),
            ],
            make_direct_message({id: 1}),
            state_with_policy("all"),
        );
        expect(version?.content_html).toBe(
            '<p><img class="inline-image" alt="This file does not exist or has been deleted." src="/static/images/errors/image-not-exist.png"></p>',
        );
    });

    it("shows where the message was first sent when only moves are visible", () => {
        const message = make_channel_message({id: 1, stream_id: 9, topic: "dinner"});
        const versions = edit_history_versions(
            [
                entry({topic: "lunch", timestamp: 1}),
                entry({prev_topic: "lunch", topic: "dinner", prev_stream: 404, timestamp: 2}),
            ],
            message,
            state_with_policy("moves"),
        );
        expect(versions[0]).toMatchObject({
            notice: "Posted by King Hamlet",
            content_html: undefined,
            channel: {name: "Unknown channel", prev_name: undefined},
            topic: {name: {name: "lunch", is_empty: false}, prev_name: undefined},
        });
        expect(versions[1]).toMatchObject({
            notice: "Moved by King Hamlet",
            channel: {name: "Denmark", prev_name: "Unknown channel"},
        });
    });
});
