import {expect, it} from "vitest";

import {TopicStart} from "../../src/message_feed/topic_start.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

it("says who started a topic, where its first message is certain", () => {
    const message = make_channel_message({id: 1, stream_id: 9, topic: "lunch"});
    const state = make_feed_state(lunch, [message]);
    state.channels[9]!.history_public_to_subscribers = true;
    const {container, update} = render_with_app(() => <TopicStart narrow={lunch} />, {state});
    const text = (selector: string): string | undefined =>
        container.querySelector(selector)?.textContent;
    const sender_name = state.users[message.sender_id]!.full_name;
    expect(text(".topic-start-name")).toBe("lunch");
    expect(text(".topic-start-text")).toBe(`${sender_name} started this topic in Denmark.`);

    // There may be earlier messages that the user cannot see.
    update((draft) => {
        draft.channels[9]!.history_public_to_subscribers = false;
    });
    expect(container.querySelector(".topic-start")).toBeNull();
    update((draft) => {
        draft.channels[9]!.history_public_to_subscribers = true;
        draft.narrows["topic:9:lunch"]!.history_limited = true;
    });
    expect(container.querySelector(".topic-start")).toBeNull();
    update((draft) => {
        draft.narrows["topic:9:lunch"]!.history_limited = false;
        draft.narrows["topic:9:lunch"]!.found_oldest = false;
    });
    expect(container.querySelector(".topic-start")).toBeNull();
});
