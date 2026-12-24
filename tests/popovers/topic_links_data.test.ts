// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import {topic_links_from, topic_links_to} from "../../src/popovers/topic_links_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

function link(href: string, text = "link"): string {
    return `<a href="${href}">${text}</a>`;
}

function make_state(): AppState {
    const state = make_app_state();
    state.messages = {
        // Denmark > lunch links to Verona > plans, twice, and to a
        // message, which has moved since, and to just a channel.
        1: make_channel_message({
            id: 1,
            content: `<p>${link("#narrow/channel/10-Verona/topic/plans")} ${link(
                "http://localhost:9991/#narrow/channel/10-Verona/topic/Plans/with/1",
            )}</p>`,
        }),
        2: make_channel_message({
            id: 2,
            content: `<p>${link("#narrow/channel/10-Verona/topic/old/near/5")} ${link(
                "#narrow/channel/10-Verona",
            )}</p>`,
        }),
        // A link to itself, and one to another server.
        3: make_channel_message({
            id: 3,
            content: `<p>${link("#narrow/channel/9-Denmark/topic/lunch")} ${link(
                "https://example.com/#narrow/channel/10-Verona/topic/away",
            )}</p>`,
        }),
        5: make_channel_message({id: 5, stream_id: 10, topic: "moved"}),
        // Verona > plans links back to Denmark > lunch.
        6: make_channel_message({
            id: 6,
            stream_id: 10,
            topic: "plans",
            content: `<p>${link("#narrow/channel/9-Denmark/topic/lunch/near/1")}</p>`,
        }),
        7: make_channel_message({
            id: 7,
            stream_id: 10,
            topic: "plans",
            content: `<p>${link("#narrow/channel/9-Denmark/topic/lunch")}</p>`,
        }),
        // Direct messages do not count.
        8: make_direct_message({
            id: 8,
            content: `<p>${link("#narrow/channel/9-Denmark/topic/lunch")}</p>`,
        }),
    };
    return state;
}

describe("topic_links_from", () => {
    it("lists each topic and message linked to, where it is now", () => {
        expect(topic_links_from(make_state(), 9, "Lunch")).toEqual([
            {channel_id: 10, topic: "plans", message_id: undefined, kind: "topic"},
            {channel_id: 10, topic: "moved", message_id: 5, kind: "message"},
        ]);
    });

    it("leaves out muted users' messages, and channels the user cannot see", () => {
        const state = make_state();
        state.messages[5]!.sender_id = 50;
        state.muted_users = {50: 1_764_000_000};
        expect(topic_links_from(state, 9, "lunch")).toEqual([
            {channel_id: 10, topic: "plans", message_id: undefined, kind: "topic"},
        ]);
        Reflect.deleteProperty(state.channels, 10);
        state.unsubscribed_channels[10] = make_channel_info({stream_id: 10, name: "Verona"});
        expect(topic_links_from(state, 9, "lunch")).toHaveLength(1);
        Reflect.deleteProperty(state.unsubscribed_channels, 10);
        expect(topic_links_from(state, 9, "lunch")).toEqual([]);
    });

    it("leaves out deleted messages, and links to the last topic of a permalink's", () => {
        const state = make_state();
        state.messages[2]!.content += link("#narrow/channel/10-Verona/topic/old/with/5");
        Reflect.deleteProperty(state.messages, 5);
        state.topics_of_deleted_messages = {5: {channel_id: 10, topic: "moved"}};
        expect(topic_links_from(state, 9, "lunch")).toEqual([
            {channel_id: 10, topic: "plans", message_id: undefined, kind: "topic"},
            {channel_id: 10, topic: "moved", message_id: undefined, kind: "topic"},
        ]);
    });

    it("follows a linked message that moved before it was loaded", () => {
        const state = make_state();
        Reflect.deleteProperty(state.messages, 5);
        state.moves_of_unloaded_messages = [
            {message_ids: [4, 5], channel_id: 10, topic: "first"},
            {message_ids: [5], channel_id: 10, topic: "second"},
            {message_ids: [4], channel_id: 10, topic: "third"},
        ];
        expect(topic_links_from(state, 9, "lunch")[1]).toEqual({
            channel_id: 10,
            topic: "second",
            message_id: 5,
            kind: "message",
        });
    });

    it("follows a message's edited content", () => {
        const state = make_state();
        state.messages[1]!.content = "<p>No links now.</p>";
        expect(topic_links_from(state, 9, "lunch")).toEqual([
            {channel_id: 10, topic: "moved", message_id: 5, kind: "message"},
        ]);
    });
});

it("skips links that are no URLs", () => {
    const state = make_state();
    state.messages = {
        1: make_channel_message({
            id: 1,
            content: `<p>${link("http://[")} ${link("#narrow/channel/10-Verona/topic/plans")}</p>`,
        }),
    };
    expect(topic_links_from(state, 9, "lunch").map((each) => each.topic)).toEqual(["plans"]);
});

describe("topic_links_to", () => {
    it("lists the first message of each topic that links here", () => {
        expect(topic_links_to(make_state(), 9, "lunch")).toEqual([
            {channel_id: 10, topic: "plans", message_id: 6, kind: "message"},
        ]);
        expect(topic_links_to(make_state(), 10, "moved")).toEqual([
            {channel_id: 9, topic: "lunch", message_id: 2, kind: "message"},
        ]);
        expect(topic_links_to(make_state(), 10, "nothing")).toEqual([]);
    });
});
