import {expect, it} from "vitest";

import {fetched_message_schema} from "../../src/api/server_message.ts";
import {convert_fetched_message} from "../../src/state/messages.ts";
import {server_stream_message} from "../fixtures/server_payloads.ts";

it("knows the messages from before the user subscribed", () => {
    const is_historical = (flags: string[], fields: Record<string, unknown> = {}): unknown =>
        convert_fetched_message(
            fetched_message_schema.parse({
                ...server_stream_message({id: 1, stream_id: 9, ...fields}),
                flags,
            }),
        ).is_historical;
    expect(is_historical(["read", "historical"])).toBe(true);
    expect(is_historical(["read"])).toBe(false);
    // Moved here: the flag is about the channel it was sent to.
    const moved_here = {edit_history: [{prev_subject: "tea"}, {prev_stream: 10}]};
    expect(is_historical(["read", "historical"], moved_here)).toBeUndefined();
    // Moved away and back.
    const moved_back = {edit_history: [{prev_stream: 10}, {prev_stream: 9}]};
    expect(is_historical(["read", "historical"], moved_back)).toBe(true);
});
