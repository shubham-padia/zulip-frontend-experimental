import {createStore, flush, untrack} from "solid-js";
import {expect, it} from "vitest";

import {
    message_outline_groups,
    message_outlines,
    outline_message,
} from "../../src/state/message_outlines.ts";
import type {MessageOutline} from "../../src/state/message_outlines.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

it("follows new, moved and deleted messages, and keeps the other groups", () => {
    const [state, set_state] = createStore(
        make_app_state({
            messages: {
                3: make_channel_message({id: 3, stream_id: 9, topic: "lunch"}),
                5: make_direct_message({id: 5}),
                5000: make_channel_message({id: 5000, stream_id: 9, topic: "dinner"}),
            },
        }),
    );
    const read = (): (readonly MessageOutline[])[] => untrack(() => message_outline_groups(state));
    const expect_up_to_date = (): void => {
        untrack(() => {
            expect(message_outlines(state)).toEqual(
                Object.values(state.messages).map((message) => outline_message(message)),
            );
        });
    };
    expect_up_to_date();
    const [old_group, new_group] = read();
    expect(old_group).toHaveLength(2);

    // A message being sent has a fraction in its id.
    set_state((draft) => {
        draft.messages[5000.01] = make_channel_message({
            id: 5000.01,
            stream_id: 9,
            topic: "dinner",
        });
    });
    flush();
    expect(read()[0]).toBe(old_group);
    expect(read()[1]).not.toBe(new_group);
    expect(read()[1]).toHaveLength(2);

    set_state((draft) => {
        const message = draft.messages[3];
        if (message?.type === "stream") {
            message.stream_id = 10;
            message.topic = "castle";
        }
    });
    flush();
    expect_up_to_date();
    expect(read()[0]![0]).toMatchObject({stream_id: 10, topic: "castle"});

    set_state((draft) => {
        Reflect.deleteProperty(draft.messages, 5000);
        Reflect.deleteProperty(draft.messages, 5000.01);
    });
    flush();
    expect_up_to_date();
    expect(read()).toHaveLength(1);
});
