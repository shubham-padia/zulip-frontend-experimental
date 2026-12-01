import {afterEach, describe, expect, it, vi} from "vitest";

import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import {find_emoji} from "../../src/message_actions/message_popovers.tsx";
import {follow_moved_topic} from "../../src/message_actions/move_messages_dialog.tsx";
import type {MessageMove} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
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
