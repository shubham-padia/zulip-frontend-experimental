import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {close_login_prompt, login_prompt} from "../../src/login/login_prompt.ts";
import {message_hotkey} from "../../src/message_actions/message_hotkeys.ts";
import {
    close_edit_history,
    edit_history_message_id,
} from "../../src/message_edit_history/edit_history_overlay.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {
    clean_up_feed_environment,
    control,
    menu,
    menu_labels,
    menu_message_id,
    narrow,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

describe("message_hotkey", () => {
    it("maps Zulip's shortcuts for the selected message", () => {
        expect(message_hotkey("E")).toBe("edit");
        expect(message_hotkey("I")).toBe("menu");
        expect(message_hotkey("M")).toBe("move");
        expect(message_hotkey("+")).toBe("thumbs_up");
        expect(message_hotkey("=")).toBe("upvote");
        expect(message_hotkey(":")).toBe("react");
        expect(message_hotkey(">")).toBe("quote");
        expect(message_hotkey("<")).toBe("forward");
        expect(message_hotkey("Shift+U")).toBe("mark_unread");
        expect(message_hotkey("Shift+M")).toBe("toggle_topic_mute");
        expect(message_hotkey("Shift+L")).toBe("toggle_link_previews");
        expect(message_hotkey("Shift+V")).toBe("read_receipts");
        expect(message_hotkey("L")).toBe("copy_link");
        expect(message_hotkey("Shift+H")).toBe("edit_history");
        expect(message_hotkey("-")).toBe("toggle_collapse");
        expect(message_hotkey("V")).toBe("show_lightbox");
        expect(message_hotkey("Ctrl+S")).toBe("star");
        expect(message_hotkey("Cmd+S")).toBe("star");
    });

    it("leaves other keys alone", () => {
        expect(message_hotkey("C")).toBeUndefined();
        expect(message_hotkey("S")).toBeUndefined();
        expect(message_hotkey("Alt+E")).toBeUndefined();
        expect(message_hotkey("Ctrl+Shift+S")).toBeUndefined();
    });
});

describe("keyboard shortcuts", () => {
    it("act on the selected message, at first the newest", async () => {
        const app = await render_feed();
        press("+");
        press("s", {ctrlKey: true});
        await settle();
        expect(app.actions.calls).toContainEqual([
            "toggle_reaction",
            2,
            {emoji_name: "+1", emoji_code: "1f44d", reaction_type: "unicode_emoji"},
        ]);
        expect(app.actions.calls).toContainEqual(["toggle_starred", 2]);
        row(app, 1).click();
        flush();
        press("i");
        await settle();
        expect(menu_message_id()).toBe("1");
        app.dispose();
    });

    it("edit the user's message and move a message", async () => {
        const app = await render_feed();
        press("e");
        await settle();
        expect(row(app, 2).querySelector(".message-edit-form")).not.toBeNull();
        press("e");
        press("Escape", {}, row(app, 2).querySelector(".message-edit-textarea")!);
        row(app, 1).click();
        flush();
        press("m");
        await settle();
        expect(document.querySelector(".message-move-dialog")).not.toBeNull();
        // Shortcuts wait while the dialog is open.
        press("i");
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("work while the message's menu is open, and close it", async () => {
        const app = await render_feed();
        press("i");
        await settle();
        // jsdom does not know the selector of open popovers.
        const query = (selector: string): NodeListOf<Element> =>
            document.body.querySelectorAll(selector);
        vi.spyOn(document, "querySelectorAll").mockImplementation((selector: string) =>
            selector.startsWith(":popover-open") ? query("[data-popover-open]") : query(selector),
        );
        // The menu itself shows who read the message.
        press("V", {shiftKey: true, code: "KeyV"}, menu()!);
        await settle();
        expect(menu()).not.toBeNull();
        press("s", {ctrlKey: true}, menu()!);
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_starred", 2]);
        expect(menu()).toBeNull();
        vi.restoreAllMocks();
        app.dispose();
    });

    it("do nothing while the user types", async () => {
        const app = await render_feed();
        const input = document.createElement("input");
        document.body.append(input);
        press("+", {}, input);
        press("s", {metaKey: true}, input);
        await settle();
        expect(app.actions.calls).not.toContainEqual(["toggle_starred", 2]);
        app.dispose();
    });

    it("do nothing in a feed without messages", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.narrows[narrow_key(narrow)]!.message_ids = [];
        });
        const calls_before = app.actions.calls.length;
        press("+");
        press("i");
        await settle();
        expect(app.actions.calls).toHaveLength(calls_before);
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("add to the message's first reaction", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[2]!.reactions = [
                {
                    emoji_name: "tada",
                    emoji_code: "1f389",
                    reaction_type: "unicode_emoji",
                    user_id: 8,
                },
            ];
        });
        press("=");
        await settle();
        expect(app.actions.calls).toContainEqual([
            "toggle_reaction",
            2,
            {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"},
        ]);
        app.dispose();
    });

    it("leave alone a message that is still being sent", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[2]!.is_local_echo = true;
        });
        press("i");
        await settle();
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("do nothing where the message does not allow it", async () => {
        const app = await render_feed();
        app.update((draft) => {
            // Nobody may move messages now, and the message has no
            // links.
            draft.realm.realm_can_move_messages_between_topics_group = -1;
            draft.realm.realm_can_move_messages_between_channels_group = -1;
            // The user leaves the channel.
            draft.unsubscribed_channels[9] = draft.channels[9]!;
            delete draft.channels[9];
        });
        const calls_before = app.actions.calls.length;
        press("m");
        press("M", {shiftKey: true});
        press("L", {shiftKey: true});
        await settle();
        expect(document.querySelector(".message-move-dialog")).toBeNull();
        expect(app.actions.calls).toHaveLength(calls_before);
        app.dispose();
    });

    it("quote the message into the compose box and copy its link", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const app = await render_feed();
        press("l");
        await settle();
        expect(write_text).toHaveBeenCalledWith(
            "http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/near/2",
        );
        expect(hotkey_feedback(app.state).current()?.text).toBe("Message link copied!");
        press(">");
        await settle();
        expect(app.actions.calls).toContainEqual(["get_raw_contents", [2]]);
        press("<");
        await settle();
        expect(app.actions.calls.filter((call) => call[0] === "get_raw_contents")).toHaveLength(2);
        press("U", {shiftKey: true});
        await settle();
        expect(app.actions.calls).toContainEqual(["mark_as_unread_from", narrow, 2]);
        app.dispose();
    });

    it("toggle the mute of the selected message's topic, as in Zulip", async () => {
        const app = await render_feed();
        press("M", {shiftKey: true});
        await settle();
        expect(app.actions.calls).toContainEqual([
            "set_topic_visibility_policy",
            9,
            "lunch",
            "muted",
        ]);
        const notice = hotkey_feedback(app.state).current();
        expect(notice).toMatchObject({
            title: "Topic muted",
            text: "You have muted Denmark > lunch.",
        });
        notice!.action!.run();
        await settle();
        expect(app.actions.calls.at(-1)).toEqual([
            "set_topic_visibility_policy",
            9,
            "lunch",
            undefined,
        ]);
        expect(hotkey_feedback(app.state).current()).toBeUndefined();
        app.update((draft) => {
            draft.user_topics = make_user_topics({9: {lunch: "muted"}});
        });
        press("M", {shiftKey: true});
        await settle();
        expect(app.actions.calls.at(-1)).toEqual([
            "set_topic_visibility_policy",
            9,
            "lunch",
            undefined,
        ]);
        // In a muted channel, the key unmutes the topic.
        app.update((draft) => {
            draft.user_topics[9] = {};
            draft.channels[9]!.is_muted = true;
        });
        press("M", {shiftKey: true});
        await settle();
        expect(app.actions.calls.at(-1)).toEqual([
            "set_topic_visibility_policy",
            9,
            "lunch",
            "unmuted",
        ]);
        app.dispose();
    });

    it("open the edit history of an edited message", async () => {
        const app = await render_feed();
        press("H", {shiftKey: true});
        await settle();
        expect(edit_history_message_id()).toBeUndefined();
        app.update((draft) => {
            draft.messages[2]!.last_edit_timestamp = 1_764_500_100;
        });
        press("H", {shiftKey: true});
        await settle();
        expect(edit_history_message_id()).toBe(2);
        close_edit_history();
        flush();
        app.dispose();
    });
});

describe("a spectator's shortcuts and menu", () => {
    async function render_spectator_feed(): Promise<Awaited<ReturnType<typeof render_feed>>> {
        const app = await render_feed();
        app.update((draft) => {
            draft.is_spectator = true;
            // Nobody's id.
            draft.current_user_id = -1;
            draft.messages[1]!.last_edit_timestamp = 1_764_500_100;
            draft.messages[2]!.last_edit_timestamp = 1_764_500_100;
        });
        return app;
    }

    it.each([
        ["+", {}],
        [":", {}],
        [">", {}],
        ["<", {}],
        ["s", {ctrlKey: true}],
        ["U", {shiftKey: true}],
        ["M", {shiftKey: true}],
        ["V", {shiftKey: true}],
        ["H", {shiftKey: true}],
        ["-", {}],
    ])("ask to log in with %s", async (key, init) => {
        const app = await render_spectator_feed();
        const calls_before = app.actions.calls.length;
        press(key, init);
        await settle();
        expect(login_prompt()).toEqual({});
        close_login_prompt();
        expect(edit_history_message_id()).toBeUndefined();
        expect(app.actions.calls).toHaveLength(calls_before);
        app.dispose();
    });

    it("offer in the menu what anyone may do", async () => {
        const app = await render_spectator_feed();
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).toEqual([
            "View original message",
            "View edit history",
            "Copy link to message",
        ]);
        app.dispose();
    });
});
