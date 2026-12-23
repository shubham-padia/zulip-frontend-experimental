import {expect, it} from "vitest";

import {
    add_local_echo,
    dm_conversations_with_local_echoes,
    remove_local_echo,
    topics_with_local_echoes,
} from "../../src/state/local_echoes.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

it("lists the topics of messages being sent first", () => {
    const state = make_app_state({
        topics: {
            9: [
                {topic: "lunch", max_message_id: 5},
                {topic: "dinner", max_message_id: 3},
            ],
        },
    });
    expect(topics_with_local_echoes(state, 9)).toBe(state.topics[9]);
    expect(topics_with_local_echoes(state, 10)).toEqual([]);

    for (const message of [
        make_channel_message({id: 5.01, stream_id: 9, topic: "Dinner", is_local_echo: true}),
        make_channel_message({id: 5.02, stream_id: 9, topic: "new", is_local_echo: true}),
        make_channel_message({id: 5.03, stream_id: 9, topic: "dinner", is_local_echo: true}),
        make_channel_message({id: 5.04, stream_id: 10, topic: "other", is_local_echo: true}),
        make_direct_message({id: 5.05, is_local_echo: true}),
    ]) {
        add_local_echo(state, message);
    }
    expect(topics_with_local_echoes(state, 9)).toEqual([
        {topic: "dinner", max_message_id: 5.03},
        {topic: "new", max_message_id: 5.02},
        {topic: "lunch", max_message_id: 5},
    ]);

    remove_local_echo(state, 5.02);
    expect(state.messages[5.02]).toBeUndefined();
    expect(topics_with_local_echoes(state, 9).map(({topic}) => topic)).toEqual(["dinner", "lunch"]);
});

it("lists the direct message conversations of messages being sent first", () => {
    const state = make_app_state({
        current_user_id: 11,
        recent_dm_conversations: {"8": 3, "12": 5, "11": 4},
    });
    expect(dm_conversations_with_local_echoes(state)).toEqual(["12", "11", "8"]);
    add_local_echo(
        state,
        make_direct_message({id: 5.01, recipient_ids: [8, 11], is_local_echo: true}),
    );
    add_local_echo(
        state,
        make_direct_message({id: 5.02, recipient_ids: [11, 13], is_local_echo: true}),
    );
    add_local_echo(state, make_channel_message({id: 5.03, is_local_echo: true}));
    expect(dm_conversations_with_local_echoes(state)).toEqual(["13", "8", "12", "11"]);
});
