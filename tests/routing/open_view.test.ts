// @vitest-environment jsdom

import {afterEach, expect, it} from "vitest";

import {
    open_channel_topic_list,
    open_message,
    open_narrow,
    open_narrow_near,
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
