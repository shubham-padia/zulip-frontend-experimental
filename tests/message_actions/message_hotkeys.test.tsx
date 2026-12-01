import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {message_hotkey} from "../../src/message_actions/message_hotkeys.ts";
import {
    clean_up_feed_environment,
    menu,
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
    const key = (
        name: string,
        modifiers: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {},
    ): ReturnType<typeof message_hotkey> =>
        message_hotkey({
            key: name,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            shiftKey: false,
            ...modifiers,
        });

    it("maps Zulip's shortcuts for the selected message", () => {
        expect(key("e")).toBe("edit");
        expect(key("i")).toBe("menu");
        expect(key("m")).toBe("move");
        expect(key("+", {shiftKey: true})).toBe("thumbs_up");
        expect(key("=")).toBe("upvote");
        expect(key(":", {shiftKey: true})).toBe("react");
        expect(key(">", {shiftKey: true})).toBe("quote");
        expect(key("U", {shiftKey: true})).toBe("mark_unread");
        expect(key("l")).toBe("copy_link");
        expect(key("s", {ctrlKey: true})).toBe("star");
        expect(key("S", {metaKey: true})).toBe("star");
    });

    it("leaves other keys alone", () => {
        expect(key("c")).toBeUndefined();
        expect(key("x")).toBeUndefined();
        expect(key("s")).toBeUndefined();
        expect(key("e", {altKey: true})).toBeUndefined();
        expect(key("e", {ctrlKey: true})).toBeUndefined();
        expect(key("s", {ctrlKey: true, shiftKey: true})).toBeUndefined();
    });
});

describe("keyboard shortcuts", () => {
    it("act on the newest message until the user selects one", async () => {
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
        expect(menu()?.dataset["messageId"]).toBe("1");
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
        expect(document.querySelector(".message-notice")!.textContent).toBe(
            "Copied link to message.",
        );
        press(">");
        await settle();
        expect(app.actions.calls).toContainEqual(["get_raw_content", 2]);
        press("U", {shiftKey: true});
        await settle();
        expect(app.actions.calls).toContainEqual(["mark_as_unread_from", narrow, 2]);
        app.dispose();
    });
});
