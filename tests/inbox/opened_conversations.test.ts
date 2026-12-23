import {createRoot, createSignal, flush} from "solid-js";
import {expect, it} from "vitest";

import type {OpenedConversation} from "../../src/inbox/opened_conversations.ts";
import {create_opened_conversations} from "../../src/inbox/opened_conversations.ts";
import {notify_messages_moved} from "../../src/state/message_moves.ts";
import {topic_key} from "../../src/topics.ts";

function move_message(message_id: number, topic: string): void {
    notify_messages_moved([
        {
            message_ids: [message_id],
            from: {stream_id: 9, topic: "lunch"},
            to: {stream_id: 10, topic},
            propagate_mode: "change_all",
        },
    ]);
    flush();
}

it("keeps the conversations opened, also when they move", () => {
    const [row, set_row] = createSignal<({key: string} & OpenedConversation) | undefined>();
    const {opened, dispose} = createRoot((dispose) => {
        const {opened, follow_open_row} = create_opened_conversations({narrows: {}});
        follow_open_row(row);
        return {opened, dispose};
    });
    flush();
    expect(opened().size).toBe(0);

    set_row({key: topic_key(9, "lunch"), channel_id: 9, topic: "lunch", latest_message_id: 5});
    flush();
    set_row({key: "dm:8", user_ids: [8], latest_message_id: 6});
    flush();
    // Read, so that it has no row of its own any more.
    set_row(undefined);
    flush();
    const dm = ["dm:8", {user_ids: [8], latest_message_id: 6}];
    expect([...opened()]).toEqual([
        [topic_key(9, "lunch"), {channel_id: 9, topic: "lunch", latest_message_id: 5}],
        dm,
    ]);

    move_message(5, "dinner");
    const moved = [
        topic_key(10, "dinner"),
        {channel_id: 10, topic: "dinner", latest_message_id: 5},
    ];
    expect([...opened()]).toEqual([moved, dm]);
    move_message(4, "breakfast");
    expect([...opened()]).toEqual([moved, dm]);
    dispose();
});
