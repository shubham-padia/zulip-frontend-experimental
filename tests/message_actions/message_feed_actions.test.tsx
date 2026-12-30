import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {install_keyboard_used} from "../../src/keyboard_used.ts";
import {LONG_PRESS_MS} from "../../src/long_press.ts";
import {message_edits} from "../../src/message_actions/message_edits.ts";
import {
    close_edit_history,
    edit_history_message_id,
} from "../../src/message_edit_history/edit_history_overlay.ts";
import {open_next_feed_at, take_opening_place} from "../../src/message_feed/opening_place.ts";
import {notify_messages_moved} from "../../src/state/message_moves.ts";
import {press_esc_in_dialog} from "../fixtures/dialog.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {stub_media_queries} from "../fixtures/media_query.ts";
import {
    clean_up_feed_environment,
    control,
    menu,
    menu_labels,
    narrow,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import {chip_texts, field_with_files, problem_texts} from "../fixtures/message_files.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

describe("message controls", () => {
    it("offers quoting others' messages and editing the user's own", async () => {
        const app = await render_feed();
        const labels = (id: number): (string | null)[] =>
            [...row(app, id).querySelectorAll(".message-control")].map((button) =>
                button.getAttribute("aria-label"),
            );
        expect(labels(1)).toEqual([
            "Add emoji reaction (:)",
            "Quote message (>)",
            "Star message",
            "Message actions",
        ]);
        expect(labels(2)).toEqual([
            "Add emoji reaction (:)",
            "Edit message (e)",
            "Star message",
            "Message actions",
        ]);
        app.dispose();
    });

    describe("the emoji used the most", () => {
        const labels = (app: RenderedApp, id: number): (string | null)[] =>
            [...row(app, id).querySelectorAll(".message-control-emoji")].map((button) =>
                button.getAttribute("aria-label"),
            );
        const point_at = async (app: RenderedApp, id: number): Promise<void> => {
            row(app, id).dispatchEvent(new Event("pointerenter"));
            await settle();
            await settle();
        };

        beforeEach(() => {
            stub_media_queries(1400);
            stub_fetch_sequence([[200, server_emoji_data]]);
        });

        it("come first once the pointer is on the message, and react", async () => {
            const app = await render_feed();
            expect(labels(app, 1)).toEqual([]);
            await point_at(app, 1);
            expect(labels(app, 1)).toEqual(["+1", "tada", "slight smile"]);
            expect(labels(app, 2)).toEqual([]);

            const button = control(app, 1, "emoji");
            expect(button.getAttribute("aria-pressed")).toBe("false");
            button.click();
            await settle();
            const reaction = {
                emoji_name: "+1",
                emoji_code: "1f44d",
                reaction_type: "unicode_emoji",
            } as const;
            expect(app.actions.calls).toContainEqual(["toggle_reaction", 1, reaction]);
            app.update((draft) => {
                draft.messages[1]!.reactions = [{...reaction, user_id: draft.current_user_id}];
            });
            expect(button.getAttribute("aria-pressed")).toBe("true");
            app.dispose();
        });

        it("come once the keyboard selects the message", async () => {
            const app = await render_feed();
            // The selected one already is selected when the feed opens.
            expect(labels(app, 2)).toEqual([]);
            press("ArrowDown");
            press("End");
            await settle();
            await settle();
            expect(labels(app, 2)).toHaveLength(3);
            press("ArrowUp");
            await settle();
            expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
            expect(labels(app, 1)).toHaveLength(3);
            app.dispose();
        });

        it("come once a key opens the message's menu", async () => {
            const app = await render_feed();
            press("i");
            await settle();
            await settle();
            expect(menu()).not.toBeNull();
            expect(labels(app, 2)).toHaveLength(3);
            app.dispose();
        });

        it("stay away where they don't fit", async () => {
            stub_media_queries(400);
            const app = await render_feed();
            await point_at(app, 1);
            expect(labels(app, 1)).toEqual([]);
            stub_media_queries(1400);
            app.update((draft) => {
                draft.user_settings.emojiset = "text";
            });
            await point_at(app, 1);
            expect(labels(app, 1)).toEqual([]);
            app.dispose();
        });
    });

    it("offers nothing for the text while an edit is being saved", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[2]!.pending_edit = {...draft.messages[2]!, content: "<p>New</p>"};
        });
        expect(control(app, 2, "edit")).toBeNull();
        expect(control(app, 2, "quote")).toBeNull();
        app.dispose();
    });

    it("quotes the message", async () => {
        const app = await render_feed({
            async get_raw_contents() {
                await Promise.resolve();
                return new Map([[1, "Quoted"]]);
            },
        });
        const requests: ComposeRequest[] = [];
        compose_controller(app.state).handle_requests((request) => {
            requests.push(request);
        });
        control(app, 1, "quote").click();
        await settle();
        expect(requests.map((request) => request.kind)).toEqual([
            "start",
            "insert_block",
            "replace",
        ]);
        const last = requests.at(-1)!;
        expect(last.kind === "replace" ? last.replacement : undefined).toContain(
            "```quote\nQuoted\n```",
        );
        app.dispose();
    });

    it("stars the message, and the star pops when it turns on", async () => {
        const app = await render_feed();
        control(app, 1, "star").click();
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_starred", 1]);
        app.update((draft) => {
            draft.messages[1]!.is_starred = true;
        });
        const star = control(app, 1, "star");
        expect(star.classList.contains("message-control-starred")).toBe(true);
        expect(star.getAttribute("aria-label")).toBe("Unstar message");
        expect(star.querySelector(".message-control-star-pop")).not.toBeNull();
        star.dispatchEvent(new Event("animationend", {bubbles: true}));
        flush();
        expect(star.querySelector(".message-control-star-pop")).toBeNull();
        app.dispose();
    });

    it("names each control and its keys in a tooltip, as the web app", async () => {
        const app = await render_feed();
        const tooltip = (button: HTMLButtonElement): (string | undefined)[] => [
            button.dataset["tooltip"],
            button.dataset["tooltipHotkey"],
        ];
        expect(tooltip(control(app, 1, "react"))).toEqual(["Add emoji reaction", ":"]);
        expect(tooltip(control(app, 2, "edit"))).toEqual(["Edit message", "E"]);
        expect(tooltip(control(app, 1, "menu"))).toEqual(["Message actions", "I"]);
        expect(tooltip(control(app, 1, "star"))).toEqual(["Star this message", "Ctrl S"]);
        app.dispose();
    });

    it("selects a message on click", async () => {
        const app = await render_feed();
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(false);
        row(app, 1).click();
        flush();
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
        app.dispose();
    });
});

describe("which message shows its controls", () => {
    // The selected one, else the one under the pointer.
    const is_selected_one = (app: RenderedApp): boolean =>
        app.container
            .querySelector(".message-feed")!
            .classList.contains("message-feed-selects-with-keys");
    const move_pointer = (app: RenderedApp, x: number): void => {
        row(app, 2).dispatchEvent(new PointerEvent("pointermove", {bubbles: true, clientX: x}));
        flush();
    };

    it("is the one with the focus until the pointer moves, after a key", async () => {
        install_keyboard_used(document);
        const app = await render_feed();
        press("Tab");
        control(app, 1, "menu").focus();
        flush();
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
        expect(is_selected_one(app)).toBe(true);
        move_pointer(app, 5);
        expect(is_selected_one(app)).toBe(false);

        control(app, 1, "star").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        control(app, 1, "star").focus();
        flush();
        expect(is_selected_one(app)).toBe(false);
        app.dispose();
    });

    it("is the one whose menu or emoji picker is open", async () => {
        const app = await render_feed();
        for (const name of ["menu", "react"]) {
            control(app, 1, name).click();
            await settle();
            move_pointer(app, name === "menu" ? 5 : 6);
            expect(is_selected_one(app)).toBe(true);
            control(app, 1, name).click();
            await settle();
            expect(is_selected_one(app)).toBe(false);
        }
        app.dispose();
    });
});

describe("touch", () => {
    function touch(target: Element, type: string): void {
        target.dispatchEvent(
            new PointerEvent(type, {
                bubbles: true,
                cancelable: true,
                pointerType: "touch",
                isPrimary: true,
            }),
        );
    }

    function tap(target: Element): void {
        touch(target, "pointerdown");
        touch(target, "pointerup");
        target.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, detail: 1}));
        flush();
    }

    const shows_controls = (element: HTMLElement): boolean =>
        element.classList.contains("message-row-touch-controls");

    it("shows a tapped message's controls until the next tap on it", async () => {
        const app = await render_feed();
        tap(row(app, 1));
        expect(shows_controls(row(app, 1))).toBe(true);
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
        tap(row(app, 1));
        expect(shows_controls(row(app, 1))).toBe(false);
        tap(row(app, 1));
        tap(row(app, 2));
        expect(shows_controls(row(app, 1))).toBe(false);
        expect(shows_controls(row(app, 2))).toBe(true);
        // A tap on a control is the control's.
        tap(control(app, 2, "star"));
        expect(shows_controls(row(app, 2))).toBe(true);
        app.dispose();
    });

    it("leaves the controls to the mouse's hover", async () => {
        const app = await render_feed();
        row(app, 1).click();
        flush();
        expect(shows_controls(row(app, 1))).toBe(false);
        app.dispose();
    });

    it("opens the message actions menu on a long press", async () => {
        const app = await render_feed();
        vi.useFakeTimers();
        touch(row(app, 1), "pointerdown");
        vi.advanceTimersByTime(LONG_PRESS_MS);
        vi.useRealTimers();
        await settle();
        expect(menu()).not.toBeNull();
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
        // Lifting the finger neither closes the menu nor taps.
        touch(row(app, 1), "pointerup");
        row(app, 1).dispatchEvent(
            new MouseEvent("click", {bubbles: true, cancelable: true, detail: 1}),
        );
        await settle();
        expect(menu()).not.toBeNull();
        expect(shows_controls(row(app, 1))).toBe(false);
        app.dispose();
    });
});

describe("message actions menu", () => {
    it("offers what the user may do, and moves with the arrow keys", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        expect(control(app, 1, "menu").getAttribute("aria-expanded")).toBe("true");
        expect(row(app, 1).classList.contains("message-row-popover-open")).toBe(true);
        expect(menu_labels()).toEqual([
            "Quote message",
            "Forward message",
            "Move messages",
            "Mark as unread from here",
            "Remind me about this",
            "Collapse message",
            "View original message",
            "No one has read this message yet.",
            "Copy link to message",
        ]);
        const items = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
        expect(document.activeElement).toBe(items[0]);
        press("ArrowDown", {}, items[0]);
        expect(document.activeElement).toBe(items[1]);
        press("ArrowUp", {}, items[1]);
        press("ArrowUp", {}, items[0]);
        expect(document.activeElement).toBe(items.at(-1));
        press("Home", {}, items.at(-1));
        expect(document.activeElement).toBe(items[0]);
        press("End", {}, items[0]);
        expect(document.activeElement).toBe(items.at(-1));
        press("Escape", {}, items.at(-1));
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(control(app, 1, "menu"));
        app.dispose();
    });

    it("offers editing and deleting the user's own message", async () => {
        const app = await render_feed();
        control(app, 2, "menu").click();
        await settle();
        expect(menu_labels()).toEqual([
            "Quote message",
            "Forward message",
            "Edit message",
            "Move messages",
            "Delete message",
            "Mark as unread from here",
            "Remind me about this",
            "Collapse message",
            "No one has read this message yet.",
            "Copy link to message",
        ]);
        app.dispose();
    });

    it("offers a reaction where the toolbar has no room for it", async () => {
        for (const [width, offers_reaction] of [
            [800, true],
            [1024, false],
        ] as const) {
            stub_media_queries(width);
            const app = await render_feed();
            control(app, 1, "menu").click();
            await settle();
            expect(menu_labels().includes("Add emoji reaction")).toBe(offers_reaction);
            app.dispose();
        }
        vi.unstubAllGlobals();
    });

    it("opens the edit history of an edited or moved message", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.last_moved_timestamp = 1_764_500_100;
        });
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).toContain("View move history");
        const item = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
            (element) => element.textContent.includes("View move history"),
        )!;
        item.click();
        flush();
        expect(menu()).toBeNull();
        expect(edit_history_message_id()).toBe(1);
        close_edit_history();
        app.update((draft) => {
            draft.realm.realm_message_edit_history_visibility_policy = "none";
        });
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).not.toContain("View move history");
        app.dispose();
    });

    it("keeps the focused item when someone edits the message", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        const focused = document.activeElement;
        expect(focused?.role).toBe("menuitem");
        app.update((draft) => {
            draft.messages[1]!.content = "<p>Hello</p>";
            draft.messages[1]!.last_edit_timestamp = 1;
        });
        flush();
        expect(document.activeElement).toBe(focused);
        app.dispose();
    });

    it("asks before deleting", async () => {
        const app = await render_feed();
        control(app, 2, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-delete")!.click();
        await settle();
        expect(document.querySelector(".popover-confirm-question")!.textContent).toBe(
            "Delete message?",
        );
        const confirm = document.querySelector<HTMLButtonElement>(".popover-confirm-accept")!;
        expect(document.activeElement).toBe(confirm);
        confirm.click();
        await settle();
        expect(menu()).toBeNull();
        expect(app.actions.calls).toContainEqual(["delete_message", 2]);
        app.dispose();
    });

    it("closes on a press outside, and a second press on its button", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(menu()).toBeNull();
        control(app, 1, "menu").click();
        await settle();
        control(app, 1, "menu").click();
        flush();
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("marks as unread from the message", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-unread")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["mark_as_unread_from", narrow, 1]);
        expect(menu()).toBeNull();
        app.dispose();
    });
});

describe("quoting a selection", () => {
    it("quotes and forwards only the selected part of the message", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.content = "<p>Hello <strong>bold</strong> world</p>";
        });
        const paragraph = row(app, 1).querySelector(":scope .message-content p")!;
        const range = document.createRange();
        range.setStart(paragraph.firstChild!, 6);
        range.setEnd(paragraph.lastChild!, 0);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels().slice(0, 2)).toEqual(["Quote selection", "Forward selection"]);
        document.querySelector<HTMLButtonElement>(".message-menu-quote")!.click();
        await settle();
        expect(app.actions.calls).not.toContainEqual(["get_raw_contents", [1]]);
        window.getSelection()!.removeAllRanges();
        // A selection in another message leaves this one whole.
        const other = row(app, 2).querySelector(":scope .message-content p")!;
        window.getSelection()!.selectAllChildren(other);
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels().slice(0, 2)).toEqual(["Quote message", "Forward message"]);
        control(app, 1, "menu").click();
        await settle();
        // A selection over both messages quotes both.
        const over_both = document.createRange();
        over_both.setStart(paragraph.firstChild!, 6);
        over_both.setEnd(other.firstChild!, 1);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(over_both);
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels().slice(0, 2)).toEqual([
            "Quote selected messages",
            "Forward selected messages",
        ]);
        document.querySelector<HTMLButtonElement>(".message-menu-quote")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["get_raw_contents", [1, 2]]);
        window.getSelection()!.removeAllRanges();
        app.dispose();
    });
});

describe("reactions", () => {
    it("adds a reaction picked in the emoji picker", async () => {
        stub_fetch_sequence([[200, server_emoji_data]]);
        const app = await render_feed();
        control(app, 1, "react").click();
        await settle();
        const picker = document.querySelector(".message-reaction-picker")!;
        expect(picker).not.toBeNull();
        // The picker fills its later sections as they scroll into
        // view, which the fake IntersectionObserver never reports.
        const filter = picker.querySelector("input")!;
        filter.value = "tada";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        picker.querySelector<HTMLButtonElement>('[aria-label="tada"]')!.click();
        await settle();
        expect(document.querySelector(".message-reaction-picker")).toBeNull();
        expect(app.actions.calls).toContainEqual([
            "toggle_reaction",
            1,
            {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"},
        ]);
        app.dispose();
    });

    it("offers adding one after a message's reactions", async () => {
        stub_fetch_sequence([[200, server_emoji_data]]);
        const app = await render_feed();
        expect(row(app, 1).querySelector(".message-add-reaction")).toBeNull();
        app.update((draft) => {
            draft.messages[1]!.reactions = [
                {
                    emoji_name: "tada",
                    emoji_code: "1f389",
                    reaction_type: "unicode_emoji",
                    user_id: 8,
                },
            ];
        });
        const add = row(app, 1).querySelector<HTMLButtonElement>(".message-add-reaction")!;
        expect(add.getAttribute("aria-label")).toBe("Add emoji reaction (:)");
        add.click();
        await settle();
        expect(document.querySelector(".message-reaction-picker")).not.toBeNull();
        expect(add.getAttribute("aria-expanded")).toBe("true");
        press("Escape", {}, document.querySelector(".emoji-picker-filter-input")!);
        await settle();
        expect(document.querySelector(".message-reaction-picker")).toBeNull();
        app.dispose();
    });
});

describe("reaction pills", () => {
    const tada = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"} as const;
    const thumbs_up = {
        emoji_name: "+1",
        emoji_code: "1f44d",
        reaction_type: "unicode_emoji",
    } as const;

    it("tells the user when a toggle fails, and closes the picker", async () => {
        stub_fetch_sequence([[200, server_emoji_data]]);
        const app = await render_feed({
            async toggle_reaction() {
                await Promise.resolve();
                throw new Error("offline");
            },
        });
        app.update((draft) => {
            draft.messages[1]!.reactions = [{...tada, user_id: 8}];
        });
        row(app, 1).querySelector<HTMLButtonElement>(".message-add-reaction")!.click();
        await settle();
        expect(document.querySelector(".message-reaction-picker")).not.toBeNull();
        row(app, 1).querySelector<HTMLButtonElement>(".message-reaction")!.click();
        await settle();
        expect(document.querySelector(".message-reaction-picker")).toBeNull();
        expect(hotkey_feedback(app.state).current()?.text).toBe("Could not update the reaction.");
        app.dispose();
    });

    it("marks the emoji the user reacted with in the picker, which Shift keeps open", async () => {
        stub_fetch_sequence([[200, server_emoji_data]]);
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.reactions = [
                {...tada, user_id: 11},
                {...thumbs_up, user_id: 8},
            ];
        });
        row(app, 1).querySelector<HTMLButtonElement>(".message-add-reaction")!.click();
        await settle();
        const emoji = (name: string): HTMLButtonElement =>
            document.querySelector<HTMLButtonElement>(
                `.message-reaction-picker .emoji-picker-emoji[aria-label="${CSS.escape(name)}"]`,
            )!;
        expect(emoji("tada").getAttribute("aria-pressed")).toBe("true");
        expect(emoji("tada").classList.contains("emoji-picker-emoji-selected")).toBe(true);
        expect(emoji("+1").getAttribute("aria-pressed")).toBe("false");
        emoji("+1").dispatchEvent(new MouseEvent("click", {bubbles: true, shiftKey: true}));
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_reaction", 1, thumbs_up]);
        expect(document.querySelector(".message-reaction-picker")).not.toBeNull();
        emoji("tada").click();
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_reaction", 1, tada]);
        expect(document.querySelector(".message-reaction-picker")).toBeNull();
        app.dispose();
    });

    it("bumps a pill the user toggles", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.reactions = [{...tada, user_id: 8}];
        });
        const pill = row(app, 1).querySelector<HTMLButtonElement>(".message-reaction")!;
        expect(pill.classList.contains("message-reaction-bump")).toBe(false);
        app.update((draft) => {
            draft.messages[1]!.reactions.push({...tada, user_id: 11});
        });
        expect(pill.classList.contains("message-reaction-bump")).toBe(true);
        pill.dispatchEvent(new Event("animationend", {bubbles: true}));
        flush();
        expect(pill.classList.contains("message-reaction-bump")).toBe(false);
        app.dispose();
    });
});

describe("editing", () => {
    it("edits the message in place", async () => {
        const app = await render_feed();
        const edits = (): unknown[][] =>
            app.actions.calls
                .filter(([name]) => name === "edit_message")
                .map((call) => call.slice(1, 3));
        control(app, 2, "edit").click();
        await settle();
        const textarea = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        expect(textarea.value).toBe("Raw content of 2");
        expect(document.activeElement).toBe(textarea);
        expect(row(app, 2).querySelector(".message-edit-hint")!.textContent).toBe(
            "Ctrl+Enter to save · Esc to cancel",
        );
        textarea.value = "Edited";
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        // Enter alone adds a line, as in the compose box.
        press("Enter", {}, textarea);
        expect(textarea.value).toBe("Edited\n");
        expect(edits()).toEqual([]);
        press("Enter", {ctrlKey: true}, textarea);
        await settle();
        expect(edits()).toEqual([[2, "Edited\n"]]);
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        app.dispose();
    });

    it("shows the error of a failed save, and cancels on Escape", async () => {
        const app = await render_feed({
            async edit_message() {
                await Promise.resolve();
                throw new Error("offline");
            },
        });
        control(app, 2, "edit").click();
        await settle();
        // As Zulip, the message has no controls while it is edited.
        expect(row(app, 2).querySelector(".message-controls")).toBeNull();
        const textarea = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        textarea.value = "Edited";
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.click();
        await settle();
        expect(row(app, 2).querySelector(".message-edit-error")!.textContent).toBe(
            "Could not save the message.",
        );
        press("Escape", {}, textarea);
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        expect(row(app, 2).querySelector(".message-body")!.textContent).toBe("Me");
        expect(document.activeElement).toBe(control(app, 2, "menu"));
        app.dispose();
    });

    it("shows the source of others' messages, read only", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-source")!.click();
        await settle();
        const textarea = row(app, 1).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        expect(textarea.readOnly).toBe(true);
        expect(textarea.value).toBe("Raw content of 1");
        row(app, 1).querySelector<HTMLButtonElement>(".message-edit-close")!.click();
        flush();
        expect(row(app, 1).querySelector(".message-edit-form")).toBeNull();
        app.dispose();
    });
});

describe("long paste while editing", () => {
    function paste(field: HTMLTextAreaElement, text: string): Event {
        const event = new Event("paste", {bubbles: true, cancelable: true});
        Object.defineProperty(event, "clipboardData", {
            value: {files: [], getData: (format: string) => (format === "text" ? text : "")},
        });
        field.dispatchEvent(event);
        flush();
        return event;
    }

    function banner_button(app: RenderedApp, label: string): HTMLButtonElement {
        const button = [
            ...row(app, 2).querySelectorAll<HTMLButtonElement>(
                ":scope .compose-banner-long-paste button",
            ),
        ].find((candidate) => candidate.textContent === label);
        if (button === undefined) {
            throw new Error(`No ${label} button`);
        }
        return button;
    }

    async function edit(app: RenderedApp): Promise<HTMLTextAreaElement> {
        control(app, 2, "edit").click();
        await settle();
        return row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
    }

    it("offers to turn long pasted text into a file", async () => {
        const app = await render_feed();
        const textarea = await edit(app);
        const text = "x".repeat(2500);
        expect(paste(textarea, text).defaultPrevented).toBe(false);
        // The browser pastes.
        textarea.value = `Raw content of 2${text}`;
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        expect(row(app, 2).querySelector(".compose-banner-text")!.textContent).toBe(
            "Do you want to convert the pasted text into a file?",
        );
        banner_button(app, "Yes, convert").click();
        flush();
        expect(field_with_files(row(app, 2))).toBe("Raw content of 2\n‹PastedText.txt›\n");
        expect(chip_texts(row(app, 2))).toEqual(["PastedText.txt0%"]);
        expect(row(app, 2).querySelector(".compose-banner")).toBeNull();
        expect(row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.disabled).toBe(
            true,
        );
        await settle();
        expect(app.actions.calls).toContainEqual(["upload_file", "PastedText.txt"]);
        expect(chip_texts(row(app, 2))).toEqual(["PastedText.txt"]);
        expect(row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.disabled).toBe(
            false,
        );
        app.dispose();
    });

    it("shows why the file did not upload", async () => {
        const app = await render_feed({
            async upload_file() {
                await Promise.resolve();
                throw new Error("offline");
            },
        });
        const textarea = await edit(app);
        const text = "x".repeat(2500);
        paste(textarea, text);
        textarea.value = `Raw content of 2${text}`;
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        banner_button(app, "Yes, convert").click();
        await settle();
        expect(problem_texts(row(app, 2))).toEqual([
            "PastedText.txt:An unknown error occurred.Try again",
        ]);
        app.dispose();
    });

    it("does not upload when uploads are off", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.realm.max_file_upload_size_mib = 0;
        });
        const textarea = await edit(app);
        const text = "x".repeat(2500);
        paste(textarea, text);
        textarea.value = `Raw content of 2${text}`;
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        banner_button(app, "Yes, convert").click();
        flush();
        expect(problem_texts(row(app, 2))).toEqual([
            "PastedText.txt:Your organization has turned uploads off",
        ]);
        expect(app.actions.calls).not.toContainEqual(["upload_file", "PastedText.txt"]);
        app.dispose();
    });

    it("asks before pasting very long text", async () => {
        const app = await render_feed();
        const textarea = await edit(app);
        const text = "y".repeat(6000);
        expect(paste(textarea, text).defaultPrevented).toBe(true);
        await settle();
        expect(textarea.value).toBe("Raw content of 2");
        expect(document.activeElement).toBe(banner_button(app, "Paste"));
        banner_button(app, "Paste").click();
        flush();
        expect(textarea.value).toBe(`Raw content of 2${text}`);
        expect(row(app, 2).querySelector(".compose-banner")).toBeNull();
        app.dispose();
    });

    it("shows text that waits for an answer before it saves", async () => {
        const app = await render_feed();
        const textarea = await edit(app);
        const text = "y".repeat(6000);
        paste(textarea, text);
        await settle();
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.click();
        await settle();
        expect(textarea.value).toBe(`Raw content of 2${text}`);
        expect(app.actions.calls.some(([name]) => name === "edit_message")).toBe(false);
        app.dispose();
    });

    it("keeps text that waits for an answer when the editor goes away", async () => {
        const app = await render_feed();
        const textarea = await edit(app);
        const text = "y".repeat(6000);
        paste(textarea, text);
        await settle();
        app.dispose();
        expect(message_edits(app.state).typed(2)).toEqual({
            original: "Raw content of 2",
            content: `Raw content of 2\n\n${text}`,
        });
    });

    it("offers nothing for a read-only source", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-source")!.click();
        await settle();
        const textarea = row(app, 1).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        paste(textarea, "z".repeat(6000));
        await settle();
        expect(row(app, 1).querySelector(".compose-banner")).toBeNull();
        app.dispose();
    });
});

describe("moving", () => {
    it("moves messages to another topic", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-move")!.click();
        await settle();
        const dialog = document.querySelector<HTMLElement>("dialog.message-move-dialog")!;
        expect(dialog.querySelector(".dialog-title")!.textContent).toBe(
            "Move messages from “lunch”",
        );
        // The first of the topic's messages moves the whole topic.
        expect(dialog.querySelector<HTMLSelectElement>(".message-move-select")!.value).toBe(
            "change_all",
        );
        const confirm = dialog.querySelector<HTMLButtonElement>(".dialog-submit")!;
        expect(confirm.disabled).toBe(true);
        const topic = dialog.querySelector<HTMLInputElement>(".topic-input")!;
        topic.value = "dinner";
        topic.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(confirm.disabled).toBe(false);
        confirm.click();
        await settle();
        expect(app.actions.calls).toContainEqual([
            "move_messages",
            1,
            {
                topic: "dinner",
                stream_id: undefined,
                propagate_mode: "change_all",
                send_notification_to_old_thread: false,
                send_notification_to_new_thread: true,
            },
        ]);
        expect(document.querySelector(".message-move-dialog")).toBeNull();
        app.dispose();
    });

    it("returns the focus to the menu's button when the dialog closes", async () => {
        const app = await render_feed();
        const button = control(app, 1, "menu");
        button.focus();
        button.click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-move")!.click();
        await settle();
        const dialog = document.querySelector<HTMLElement>(".message-move-dialog")!;
        expect(dialog.contains(document.activeElement)).toBe(true);
        press_esc_in_dialog(dialog);
        await settle();
        expect(document.querySelector(".message-move-dialog")).toBeNull();
        expect(document.activeElement).toBe(control(app, 1, "menu"));
        app.dispose();
    });

    it("does not bring a message's controls into view on a phone", async () => {
        stub_media_queries(390);
        const app = await render_feed();
        control(app, 1, "menu").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        control(app, 1, "menu").focus();
        control(app, 1, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-move")!.click();
        await settle();
        press_esc_in_dialog(document.querySelector(".message-move-dialog")!);
        await settle();
        expect(row(app, 1).contains(document.activeElement)).toBe(false);
        app.dispose();
        stub_media_queries(1400);
        vi.unstubAllGlobals();
    });

    it("gives the focus back to the page after a hotkey, so that Enter replies", async () => {
        const app = await render_feed();
        row(app, 2).click();
        await settle();
        const page = document.body;
        press("i", {}, page);
        await settle();
        press("Escape", {}, document.activeElement ?? page);
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(page);

        press("e", {}, page);
        await settle();
        press("Escape", {}, row(app, 2).querySelector(".message-edit-textarea")!);
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        expect(document.activeElement).toBe(page);
        app.dispose();
    });

    it("leaves a message's control when the selection moves on", async () => {
        const app = await render_feed();
        control(app, 2, "menu").click();
        await settle();
        press("Escape", {}, document.activeElement!);
        expect(document.activeElement).toBe(control(app, 2, "menu"));
        press("ArrowUp", {}, control(app, 2, "menu"));
        flush();
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
        expect(document.activeElement).toBe(document.body);
        app.dispose();
    });

    it("keeps Tab in the menu, and returns the focus after an item", async () => {
        const app = await render_feed();
        const button = control(app, 1, "menu");
        button.focus();
        button.click();
        await settle();
        const items = [...menu()!.querySelectorAll<HTMLElement>("[role='menuitem']")];
        expect(document.activeElement).toBe(items[0]);
        press("Tab", {}, items[0]);
        expect(document.activeElement).toBe(items[1]);
        document.querySelector<HTMLButtonElement>(".message-menu-collapse")!.click();
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(button);
        app.dispose();
    });

    it("moves with J and K, and starts a question at its answer", async () => {
        const app = await render_feed();
        control(app, 2, "menu").click();
        await settle();
        const items = [...menu()!.querySelectorAll<HTMLElement>("[role='menuitem']")];
        press("j", {}, items[0]);
        expect(document.activeElement).toBe(items[1]);
        press("k", {}, items[1]);
        expect(document.activeElement).toBe(items[0]);

        document.querySelector<HTMLButtonElement>(".message-menu-delete")!.click();
        await settle();
        const accept = menu()!.querySelector(".popover-confirm-accept");
        expect(accept).not.toBeNull();
        expect(document.activeElement).toBe(accept);
        app.dispose();
    });

    it("follows the selected message to its new topic", async () => {
        const entries = window.history.length;
        const app = await render_feed();
        row(app, 2).click();
        flush();
        const move = {
            from: {stream_id: 9, topic: "lunch"},
            to: {stream_id: 10, topic: "dinner"},
        };
        // Another message moving leaves the view.
        notify_messages_moved([{...move, message_ids: [1], propagate_mode: "change_later"}]);
        expect(window.location.hash).toBe("");
        // A split keeps the old topic in the history.
        notify_messages_moved([{...move, message_ids: [2], propagate_mode: "change_later"}]);
        expect(window.location.hash).toBe("#narrow/channel/10-Verona/topic/dinner");
        expect(window.history).toHaveLength(entries + 1);
        const dinner = {kind: "topic", channel_id: 10, topic: "dinner"} as const;
        expect(take_opening_place(app.state, dinner, undefined)?.message_id).toBe(2);
        window.location.hash = "";
        notify_messages_moved([{...move, message_ids: [1, 2], propagate_mode: "change_all"}]);
        expect(window.location.hash).toBe("#narrow/channel/10-Verona/topic/dinner");
        expect(window.history).toHaveLength(entries + 2);
        app.dispose();
        // A closed feed no longer follows.
        window.location.hash = "";
        notify_messages_moved([{...move, message_ids: [1, 2], propagate_mode: "change_all"}]);
        expect(window.location.hash).toBe("");
    });

    it("opens the new topic at the message the old view had selected", async () => {
        open_next_feed_at(narrow, {message_id: 1});
        const app = await render_feed();
        expect(row(app, 1).classList.contains("message-row-selected")).toBe(true);
        app.dispose();
    });

    it("closes on Escape", async () => {
        const app = await render_feed();
        control(app, 2, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-move")!.click();
        await settle();
        const dialog = document.querySelector<HTMLElement>(".message-move-dialog")!;
        press_esc_in_dialog(dialog);
        expect(document.querySelector(".message-move-dialog")).toBeNull();
        app.dispose();
    });
});

describe("messages in archived channels", () => {
    it("offer no editing or reactions, as Zulip's message controls", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.reactions = [
                {
                    emoji_name: "tada",
                    emoji_code: "1f389",
                    reaction_type: "unicode_emoji",
                    user_id: 8,
                },
            ];
            const channel = draft.channels[9]!;
            channel.is_archived = true;
            draft.archived_channels[9] = channel;
            Reflect.deleteProperty(draft.channels, 9);
        });
        const labels = (id: number): (string | null)[] =>
            [...row(app, id).querySelectorAll(".message-control")].map((button) =>
                button.getAttribute("aria-label"),
            );
        const without_changes = ["Quote message (>)", "Star message", "Message actions"];
        expect(labels(1)).toEqual(without_changes);
        expect(labels(2)).toEqual(without_changes);
        expect(row(app, 1).querySelector(".message-add-reaction")).toBeNull();
        const pill = row(app, 1).querySelector<HTMLButtonElement>(".message-reaction")!;
        expect(pill.disabled).toBe(true);
        control(app, 2, "menu").click();
        await settle();
        expect(menu_labels()).not.toContain("Edit message");
        expect(menu_labels()).not.toContain("Delete message");
        expect(menu_labels()).not.toContain("Add emoji reaction");
        expect(menu_labels()).toContain("Copy link to message");
        app.dispose();
    });
});
