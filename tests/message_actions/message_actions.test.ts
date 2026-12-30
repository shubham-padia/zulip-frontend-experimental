// @vitest-environment jsdom

import {createRoot, createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {error_text} from "../../src/api/error_text.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {close_login_prompt, login_prompt} from "../../src/login/login_prompt.ts";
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
    // The notice shown to the user.
    notice: () => string | undefined;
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
        const notice = (): string | undefined => {
            const text = hotkey_feedback(state).current()?.text;
            return typeof text === "string" ? text : undefined;
        };
        return {message_actions, notice, actions, dispose};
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

describe("dialogs", () => {
    function add_button(html: string): HTMLButtonElement {
        document.body.insertAdjacentHTML("beforeend", html);
        return document.querySelector<HTMLButtonElement>("button")!;
    }

    afterEach(() => {
        document.body.replaceChildren();
    });

    it("give the focus back to the button of the menu they opened from", async () => {
        const button = add_button(
            `<div class="message-row" data-message-id="1"><button class="message-control-menu"></button></div>`,
        );
        const {message_actions, dispose} = setup();
        message_actions.toggle_menu(1);
        flush();
        message_actions.start_move(1);
        message_actions.stop_move();
        await settle();
        expect(document.activeElement).toBe(button);
        dispose();
    });

    it("leave the focus to the page when a hotkey opened the menu", async () => {
        add_button(
            `<div class="message-row" data-message-id="1"><button class="message-control-menu"></button></div>`,
        );
        const {message_actions, dispose} = setup();
        message_actions.set_opened_from("page");
        message_actions.toggle_menu(1);
        flush();
        message_actions.start_move(1);
        message_actions.stop_move();
        await settle();
        expect(document.activeElement).toBe(document.body);
        dispose();
    });

    it("give the focus back to what had it without a menu", async () => {
        const button = add_button("<button></button>");
        button.focus();
        const {message_actions, dispose} = setup();
        message_actions.start_move(1);
        button.blur();
        message_actions.stop_move();
        await settle();
        expect(document.activeElement).toBe(button);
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

describe("a message being edited", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("gets the focus when the user asks to edit it again", () => {
        const {message_actions, dispose} = setup();
        message_actions.start_edit(2);
        flush();
        document.body.innerHTML = `<div class="message-row" data-message-id="2"><textarea class="message-edit-textarea"></textarea></div>`;
        message_actions.start_edit(2);
        expect(document.activeElement).toBe(document.querySelector("textarea"));
        dispose();
    });

    it("has no menu", () => {
        const {message_actions, dispose} = setup();
        message_actions.start_edit(2);
        flush();
        message_actions.toggle_menu(2);
        message_actions.open_menu_at(2, {x: 10, y: 10});
        flush();
        expect(message_actions.menu()).toBeUndefined();
        message_actions.open_menu_at(1, {x: 10, y: 10});
        flush();
        expect(message_actions.menu()).toEqual({
            message_id: 1,
            view: {kind: "items"},
            anchor: undefined,
            point: {x: 10, y: 10},
        });
        dispose();
    });

    it("opens again with a failed edit, or tells about it in another view", async () => {
        const save = async (
            narrow: Narrow,
        ): Promise<Pick<ReturnType<typeof setup>, "message_actions" | "notice">> => {
            const {message_actions, notice, dispose} = setup({
                narrow,
                actions: {
                    async edit_message(_message_id, _content, options) {
                        options?.on_echo?.();
                        await Promise.resolve();
                        throw new Error("offline");
                    },
                },
            });
            await message_actions.save_edit(2, "New", "Old");
            await settle();
            dispose();
            return {message_actions, notice};
        };
        const here = await save(combined_feed);
        expect(here.message_actions.edit_mode(2)).toBe("edit");
        expect(here.message_actions.selected_id()).toBe(2);
        expect(here.notice()).toBeUndefined();
        const elsewhere = await save({kind: "channel", channel_id: 9});
        expect(elsewhere.message_actions.edit_mode(2)).toBe("edit");
        expect(elsewhere.notice()).toBeDefined();
    });
});

describe("show_readers", () => {
    it("opens the menu only for them, unless it is open already", () => {
        const state = make_feed_state(combined_feed, [make_channel_message({id: 1})]);
        state.realm.realm_enable_read_receipts = true;
        const {message_actions, dispose} = setup({state});
        const is_for_readers = (): boolean => {
            message_actions.show_readers(1);
            flush();
            const view = message_actions.menu()?.view;
            return view?.kind === "items" && view.is_for_readers === true;
        };
        expect(is_for_readers()).toBe(true);
        expect(is_for_readers()).toBe(true);
        message_actions.close_menu();
        flush();
        message_actions.toggle_menu(1);
        flush();
        expect(is_for_readers()).toBe(false);
        dispose();
    });
});

describe("a spectator", () => {
    it("is asked to log in for what needs an account", () => {
        const state = {
            ...make_feed_state(combined_feed, [make_channel_message({id: 1})]),
            is_spectator: true,
        };
        const {message_actions, actions, dispose} = setup({state});
        for (const act of [
            () => {
                message_actions.toggle_hide_link_previews(1);
            },
            () => {
                message_actions.show_readers(1);
            },
            () => {
                message_actions.toggle_starred(1);
            },
        ]) {
            act();
            flush();
            expect(login_prompt()).toBeDefined();
            close_login_prompt();
            flush();
        }
        expect(message_actions.menu()).toBeUndefined();
        expect(actions.calls).toEqual([]);
        dispose();
    });
});

describe("message operations", () => {
    it("tells when a reminder will come", async () => {
        const {message_actions, notice, actions, dispose} = setup();
        message_actions.toggle_menu(1);
        message_actions.schedule_reminder(1, 1_764_500_000, "Bring soup");
        await settle();
        expect(message_actions.menu()).toBeUndefined();
        expect(actions.calls).toEqual([["create_reminder", 1, 1_764_500_000, "Bring soup"]]);
        expect(notice()).toMatch(/^Your reminder has been scheduled for /);
        dispose();
    });

    it("forwards only a message that is there, and only once", async () => {
        const {message_actions, notice, actions, dispose} = setup();
        message_actions.forward({message_ids: [99]});
        flush();
        expect(message_actions.forwarding()).toBeUndefined();
        // As a second tap on a sheet that is about to close.
        message_actions.forward_to({kind: "channel", channel_id: 9, topic: "lunch"});
        await settle();
        expect(actions.calls).toEqual([]);
        expect(notice()).toBeUndefined();
        dispose();
    });

    it("hides the link previews of a message that is there", async () => {
        const {message_actions, actions, dispose} = setup();
        message_actions.toggle_hide_link_previews(99);
        message_actions.toggle_hide_link_previews(1);
        await settle();
        expect(actions.calls).toEqual([["toggle_hide_link_previews", 1]]);
        dispose();
    });

    it("stars, reacts and quotes through the app's actions", async () => {
        const {message_actions, actions, dispose} = setup();
        message_actions.toggle_starred(1);
        message_actions.toggle_starred(99);
        message_actions.upvote_first_reaction(99);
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
        const {message_actions, notice, dispose} = setup({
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
        expect(notice()).toBe("You don't have permission to delete this message");
        message_actions.toggle_starred(1);
        await settle();
        expect(notice()).toBe("Could not star the message.");
        dispose();
    });

    it("copies the message's link", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const {message_actions, notice, dispose} = setup();
        message_actions.copy_link(1);
        await settle();
        expect(write_text).toHaveBeenCalledWith(
            "http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/near/1",
        );
        expect(notice()).toBe("Message link copied!");
        write_text.mockRejectedValueOnce(new Error("denied"));
        message_actions.copy_link(1);
        await settle();
        expect(notice()).toBe("Could not copy the link.");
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
        const {message_actions, notice, dispose} = setup({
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
        expect(notice()).toBe("Could not mark the messages as unread.");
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
