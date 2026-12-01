import {afterEach, describe, expect, it, vi} from "vitest";

import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import {find_emoji} from "../../src/message_actions/message_popovers.tsx";
import {
    default_propagate_mode,
    follow_moved_topic,
} from "../../src/message_actions/move_messages_dialog.tsx";
import type {MessageMove} from "../../src/state/types.ts";
import {make_app_state, make_channel_message} from "../fixtures/app_state.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("find_emoji", () => {
    it("finds an emoji by its name or an alias", () => {
        const data = build_emoji_data(server_emoji_data, {});
        expect(find_emoji(data, "tada")?.emoji_code).toBe("1f389");
        expect(find_emoji(data, "thumbs_up")?.name).toBe("+1");
        expect(find_emoji(data, "nope")).toBeUndefined();
        expect(find_emoji(undefined, "tada")).toBeUndefined();
    });
});

describe("default_propagate_mode", () => {
    it("follows where the message is among the topic's messages", () => {
        const messages = {
            1: make_channel_message({id: 1}),
            2: make_channel_message({id: 2, topic: "LUNCH"}),
            3: make_channel_message({id: 3}),
            4: make_channel_message({id: 4, topic: "other"}),
            5: make_channel_message({id: 5, is_local_echo: true}),
        };
        const state = make_app_state({messages});
        expect(default_propagate_mode(messages[1], state)).toBe("change_all");
        expect(default_propagate_mode(messages[2], state)).toBe("change_later");
        expect(default_propagate_mode(messages[3], state)).toBe("change_one");
    });
});

describe("follow_moved_topic", () => {
    const move = (fields: Partial<MessageMove>): MessageMove => ({
        topic: "dinner",
        stream_id: undefined,
        propagate_mode: "change_later",
        send_notification_to_old_thread: false,
        send_notification_to_new_thread: true,
        ...fields,
    });
    const from = {stream_id: 9, topic: "lunch"};

    it("follows the moved messages from a view of the old topic", () => {
        const assign = vi.fn();
        const replace = vi.fn();
        vi.stubGlobal("location", {...window.location, assign, replace});
        const state = make_app_state();
        const narrow = {kind: "topic", channel_id: 9, topic: "Lunch"} as const;
        follow_moved_topic(narrow, from, move({stream_id: 10}), state);
        expect(assign).toHaveBeenCalledWith("#narrow/channel/10-Verona/topic/dinner");
        follow_moved_topic(narrow, from, move({propagate_mode: "change_one"}), state);
        follow_moved_topic({kind: "channel", channel_id: 9}, from, move({}), state);
        follow_moved_topic({...narrow, topic: "other"}, from, move({}), state);
        expect(assign).toHaveBeenCalledTimes(1);
        expect(replace).not.toHaveBeenCalled();
    });
});
