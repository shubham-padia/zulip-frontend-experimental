// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {
    close_beside_inbox,
    link_beside_inbox,
    open_beside_inbox,
} from "../../src/routing/beside_inbox.ts";
import {
    open_channel_topic_list,
    open_message,
    open_narrow,
    open_narrow_near,
    open_next_conversation,
} from "../../src/routing/open_view.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";

afterEach(() => {
    window.location.hash = "";
});

it("opens views", () => {
    const state = make_app_state();
    open_narrow(state, {kind: "channel", channel_id: 9});
    expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    open_narrow_near(state, {kind: "channel", channel_id: 9}, 30);
    expect(window.location.hash).toBe("#narrow/channel/9-Denmark/near/30");
    open_message(state, make_channel_message({id: 31, stream_id: 9, topic: "lunch"}));
    expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch/near/31");
    open_channel_topic_list(state, 9);
    expect(window.location.hash).toBe("#topics/channel/9-Denmark");
});

it("opens the next conversation where the one on screen is", () => {
    const state = make_app_state();
    const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const lunch_hash = "#narrow/channel/9-Denmark/topic/lunch";
    window.location.hash = "#inbox";
    open_beside_inbox("#narrow/dm/8-King-Hamlet");
    open_next_conversation(state, lunch);
    flush();
    expect(link_beside_inbox()).toBe(lunch_hash);
    expect(window.location.hash).toBe("#inbox");
    close_beside_inbox();
    flush();
    open_next_conversation(state, lunch);
    expect(window.location.hash).toBe(lunch_hash);
});
