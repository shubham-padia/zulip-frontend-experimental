// @vitest-environment jsdom

import {createRoot, createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {error_text} from "../../src/api/error_text.ts";
import {
    create_message_actions,
    unread_confirmation,
} from "../../src/message_actions/message_actions.ts";
import type {MessageActions} from "../../src/message_actions/message_actions.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";

const combined_feed: Narrow = {kind: "combined_feed"};

afterEach(() => {
    vi.unstubAllGlobals();
});

function setup(options: {state?: AppState; actions?: Partial<AppActions>; narrow?: Narrow} = {}): {
    message_actions: MessageActions;
    actions: ReturnType<typeof make_fake_actions>;
    dispose: () => void;
} {
    const state =
        options.state ??
        make_feed_state(combined_feed, [
            make_channel_message({id: 1}),
            make_channel_message({id: 2, sender_id: 11}),
        ]);
    const actions = {...make_fake_actions(), ...options.actions};
    return createRoot((dispose) => {
        // The feed selects its newest message at first.
        const [selected_id, set_selected_id] = createSignal<number | undefined>(2);
        const message_actions = create_message_actions({
            narrow: options.narrow ?? combined_feed,
            state,
            actions,
            selection: {selected_id, set_selected_id, read: vi.fn()},
            revealed_messages: {is_revealed: () => false},
        });
        return {message_actions, actions, dispose};
    });
}

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

describe("selection", () => {
    it("is the feed's selection", () => {
        const {message_actions, dispose} = setup();
        expect(message_actions.selected_id()).toBe(2);
        message_actions.select(1);
        flush();
        expect(message_actions.selected_id()).toBe(1);
        dispose();
    });
});

describe("popovers", () => {
    it("opens one popover at a time, and a second press closes it", () => {
        const {message_actions, dispose} = setup();
        message_actions.toggle_menu(1);
        flush();
        expect(message_actions.menu()).toEqual({
            message_id: 1,
            view: {kind: "items"},
            anchor: undefined,
        });
        expect(message_actions.selected_id()).toBe(1);
        message_actions.set_menu_view({kind: "confirm_delete"});
        flush();
        expect(message_actions.menu()?.view).toEqual({kind: "confirm_delete"});
        message_actions.toggle_reaction_picker(1);
        flush();
        expect(message_actions.menu()).toBeUndefined();
        expect(message_actions.reaction_picker()?.message_id).toBe(1);
        message_actions.toggle_reaction_picker(1);
        flush();
        expect(message_actions.reaction_picker()).toBeUndefined();
        message_actions.toggle_menu(2);
        flush();
        message_actions.toggle_menu(2);
        flush();
        expect(message_actions.menu()).toBeUndefined();
        message_actions.set_menu_view({kind: "confirm_delete"});
        message_actions.toggle_reaction_picker(2);
        message_actions.close_reaction_picker();
        message_actions.toggle_menu(2);
        message_actions.close_menu();
        flush();
        expect(message_actions.menu()).toBeUndefined();
        expect(message_actions.reaction_picker()).toBeUndefined();
        dispose();
    });

    it("moves the message, closing the menu", () => {
        const {message_actions, dispose} = setup();
        message_actions.toggle_menu(1);
        message_actions.start_move(1);
        flush();
        expect(message_actions.menu()).toBeUndefined();
        expect(message_actions.moving()).toBe(1);
        message_actions.stop_move();
        flush();
        expect(message_actions.moving()).toBeUndefined();
        dispose();
    });
});

describe("start_edit", () => {
    it("edits the user's recent messages and shows the source of others", () => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(1_000_000 * 1000);
        const state = make_feed_state(combined_feed, [
            make_channel_message({id: 1, timestamp: 999_990}),
            make_channel_message({id: 2, sender_id: 11, timestamp: 999_990}),
        ]);
        const {message_actions, dispose} = setup({state});
        message_actions.start_edit(2);
        flush();
        expect(message_actions.edit_mode(2)).toBe("edit");
        message_actions.start_edit(1);
        flush();
        expect(message_actions.edit_mode(1)).toBe("source");
        // A message has no menu while it is edited.
        message_actions.toggle_menu(1);
        flush();
        expect(message_actions.menu()).toBeUndefined();
        // As in Zulip, several can be open.
        expect(message_actions.edit_mode(2)).toBe("edit");
        message_actions.stop_edit(1);
        message_actions.start_edit(99);
        flush();
        expect(message_actions.edit_mode(1)).toBeUndefined();
        expect(message_actions.edit_mode(2)).toBe("edit");
        expect(message_actions.edit_mode(99)).toBeUndefined();
        vi.useRealTimers();
        dispose();
    });
});

describe("message operations", () => {
    it("stars, reacts and quotes through the app's actions", async () => {
        const {message_actions, actions, dispose} = setup();
        message_actions.toggle_starred(1);
        message_actions.toggle_starred(99);
        message_actions.react_thumbs_up(1);
        message_actions.upvote_first_reaction(1);
        message_actions.delete_message(2);
        await settle();
        expect(actions.calls).toEqual([
            ["toggle_starred", 1],
            [
                "toggle_reaction",
                1,
                {emoji_name: "+1", emoji_code: "1f44d", reaction_type: "unicode_emoji"},
            ],
            ["delete_message", 2],
        ]);
        dispose();
    });

    it("upvotes the message's first reaction", async () => {
        const state = make_feed_state(combined_feed, [
            make_channel_message({
                id: 1,
                reactions: [
                    {
                        emoji_name: "tada",
                        emoji_code: "1f389",
                        reaction_type: "unicode_emoji",
                        user_id: 8,
                    },
                ],
            }),
        ]);
        const {message_actions, actions, dispose} = setup({state});
        message_actions.upvote_first_reaction(1);
        await settle();
        expect(actions.calls).toEqual([
            [
                "toggle_reaction",
                1,
                {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"},
            ],
        ]);
        dispose();
    });

    it("tells the user when a request fails", async () => {
        const {message_actions, dispose} = setup({
            actions: {
                async delete_message() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "You don't have permission to delete this message",
                        code: "BAD_REQUEST",
                        http_status: 400,
                    });
                },
                async toggle_starred() {
                    await Promise.resolve();
                    throw new Error("offline");
                },
            },
        });
        message_actions.delete_message(1);
        await settle();
        expect(message_actions.notice()?.text).toBe(
            "You don't have permission to delete this message",
        );
        message_actions.toggle_starred(1);
        await settle();
        expect(message_actions.notice()?.text).toBe("Could not star the message.");
        dispose();
    });

    it("copies the message's link", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const {message_actions, dispose} = setup();
        message_actions.copy_link(1);
        await settle();
        expect(write_text).toHaveBeenCalledWith(
            "http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/near/1",
        );
        expect(message_actions.notice()?.text).toBe("Message link copied!");
        write_text.mockRejectedValueOnce(new Error("denied"));
        message_actions.copy_link(1);
        await settle();
        expect(message_actions.notice()?.text).toBe("Could not copy the link.");
        message_actions.copy_link(99);
        dispose();
    });
});

describe("mark_as_unread", () => {
    it("marks at once in a view of one conversation, and stops reading", async () => {
        const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
        const state = make_feed_state(narrow, [make_channel_message({id: 1})]);
        const {message_actions, actions, dispose} = setup({state, narrow});
        message_actions.mark_as_unread(1);
        await settle();
        expect(actions.calls).toEqual([["mark_as_unread_from", narrow, 1]]);
        expect(message_actions.reading_prevented()).toBe(true);
        dispose();
    });

    it("asks first where the web app asks", async () => {
        const messages = Array.from({length: 60}, (_, index) =>
            make_channel_message({id: index + 1}),
        );
        const state = make_feed_state(combined_feed, messages);
        const {message_actions, actions, dispose} = setup({state});
        message_actions.toggle_menu(1);
        message_actions.mark_as_unread(1);
        flush();
        expect(message_actions.menu()?.view).toEqual({kind: "confirm_unread", count: "60"});
        expect(actions.calls).toEqual([]);
        message_actions.confirm_mark_as_unread(1);
        await settle();
        expect(message_actions.menu()).toBeUndefined();
        expect(actions.calls).toEqual([["mark_as_unread_from", combined_feed, 1]]);
        dispose();
    });

    it("does not offer unread messages", async () => {
        const state = make_feed_state(combined_feed, [make_channel_message({id: 1})]);
        state.unread_message_ids[1] = true;
        const {message_actions, actions, dispose} = setup({state});
        message_actions.mark_as_unread(1);
        message_actions.mark_as_unread(99);
        await settle();
        expect(actions.calls).toEqual([]);
        dispose();
    });

    it("tells the user when it fails", async () => {
        const narrow: Narrow = {kind: "dm", user_ids: [8]};
        const {message_actions, dispose} = setup({
            narrow,
            actions: {
                async mark_as_unread_from() {
                    await Promise.resolve();
                    throw new Error("offline");
                },
            },
        });
        message_actions.mark_as_unread(1);
        await settle();
        expect(message_actions.notice()?.text).toBe("Could not mark the messages as unread.");
        dispose();
    });
});

describe("unread_confirmation", () => {
    function state_with(count: number, found_newest: boolean): AppState {
        return make_feed_state(
            combined_feed,
            Array.from({length: count}, (_, index) => make_channel_message({id: index + 1})),
            {fields: {found_newest}},
        );
    }

    it("never asks in a view of one conversation", () => {
        const state = state_with(100, false);
        expect(
            unread_confirmation({kind: "topic", channel_id: 9, topic: "lunch"}, state, 1),
        ).toBeUndefined();
        expect(unread_confirmation({kind: "dm", user_ids: [8]}, state, 1)).toBeUndefined();
    });

    it("asks with the exact count when the client has every later message", () => {
        expect(unread_confirmation(combined_feed, state_with(49, true), 1)).toBeUndefined();
        expect(unread_confirmation(combined_feed, state_with(50, true), 1)).toEqual({
            count: "50",
        });
    });

    it("asks with a lower bound otherwise", () => {
        expect(unread_confirmation(combined_feed, state_with(9, false), 1)).toEqual({
            count: undefined,
        });
        expect(unread_confirmation(combined_feed, state_with(12, false), 1)).toEqual({
            count: "12+",
        });
        expect(unread_confirmation(combined_feed, state_with(60, false), 1)).toEqual({
            count: "50+",
        });
        // Unread messages and messages before the one do not count.
        const state = state_with(12, false);
        state.unread_message_ids[12] = true;
        expect(unread_confirmation(combined_feed, state, 2)).toEqual({count: "10+"});
        expect(unread_confirmation({kind: "channel", channel_id: 9}, make_app_state(), 1)).toEqual({
            count: undefined,
        });
    });
});

describe("error_text", () => {
    it("prefers the server's message", () => {
        expect(error_text(new ApiError({msg: "Nope", code: "X", http_status: 400}), "Failed")).toBe(
            "Nope",
        );
        expect(error_text(new ApiError({msg: "", code: "X", http_status: 400}), "Failed")).toBe(
            "Failed",
        );
        expect(error_text(new Error("x"), "Failed")).toBe("Failed");
    });
});
