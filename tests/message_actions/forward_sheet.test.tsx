import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {mark_keyboard_used} from "../fixtures/keyboard.ts";
import {stub_media_queries} from "../fixtures/media_query.ts";
import {
    clean_up_feed_environment,
    control,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

let app: RenderedApp | undefined;

beforeEach(() => {
    setup_feed_environment();
    stub_media_queries(390);
});

afterEach(() => {
    app?.dispose();
    app = undefined;
    clean_up_feed_environment();
});

function sheet(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".forward-sheet");
}

function options(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>(".forward-sheet [role=option]")];
}

function option_texts(): string[] {
    return options().map((option) =>
        [...option.querySelectorAll(".forward-sheet-name, .forward-sheet-detail")]
            .map((line) => line.textContent)
            .join(" | "),
    );
}

function field(): HTMLInputElement {
    return sheet()!.querySelector("input")!;
}

async function type(text: string): Promise<void> {
    field().value = text;
    field().dispatchEvent(new InputEvent("input", {bubbles: true}));
    await settle();
}

const last_option = "Open in the message box | Add a few words, or start a new topic";

// Opens the sheet for Hamlet's message 1.
async function open(
    actions: Partial<AppActions> = {},
    change: (draft: AppState) => void = () => undefined,
): Promise<RenderedApp> {
    stub_fetch_sequence([[200, server_emoji_data]]);
    app = await render_feed({
        async get_raw_contents(ids) {
            await Promise.resolve();
            return new Map(ids.map((id) => [id, `Raw ${id}`]));
        },
        ...actions,
    });
    app.update((draft) => {
        draft.messages[5] = make_channel_message({id: 5, topic: "dinner", content: "<p>Eat</p>"});
        draft.messages[6] = make_direct_message({id: 6, recipient_ids: [8, 11]});
        change(draft);
    });
    await settle();
    control(app, 1, "menu").click();
    await settle();
    document.querySelector<HTMLElement>(".message-menu-forward")!.click();
    await settle();
    return app;
}

function compose_requests(rendered: RenderedApp): ComposeRequest[] {
    const requests: ComposeRequest[] = [];
    const compose = compose_controller(rendered.state);
    vi.spyOn(compose, "request").mockImplementation((request) => {
        requests.push(request);
        return true;
    });
    return requests;
}

describe("forwarding a message on a phone", () => {
    it("shows the message and the other conversations", async () => {
        await open();
        expect(sheet()!.getAttribute("aria-label")).toBe("Forward message");
        expect(sheet()!.querySelector(".forward-sheet-quote-name")!.textContent).toBe(
            "King Hamlet",
        );
        expect(sheet()!.querySelector(".forward-sheet-quote-text")!.textContent).toBe("Hi");
        expect(option_texts()).toEqual([
            "King Hamlet | Direct message",
            "dinner | # Denmark",
            last_option,
        ]);
        expect(sheet()!.classList).not.toContain("forward-sheet-pulled-up");
        field().focus();
        flush();
        expect(sheet()!.classList).toContain("forward-sheet-pulled-up");
        await type("din");
        expect(option_texts()).toEqual(["dinner | # Denmark", last_option]);
        expect(options()[0]!.querySelector("b")!.textContent).toBe("din");
    });

    it("starts in the field for the keyboard, and counts several messages", async () => {
        await open();
        press("Escape", {}, field());
        await settle();
        const [first, last] = [1, 2].map(
            (id) => row(app!, id).querySelector(":scope .message-content p")!.firstChild!,
        );
        const range = document.createRange();
        range.setStart(first!, 0);
        range.setEnd(last!, 1);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
        mark_keyboard_used();
        press("<", {}, document.body);
        await settle();
        expect(document.activeElement).toBe(field());
        expect(sheet()!.querySelector(".forward-sheet-quote-name")!.textContent).toBe("2 messages");
        press("Escape", {}, field());
        await settle();
        window.getSelection()!.removeAllRanges();
        document.documentElement.classList.remove("keyboard-used");
    });

    it("does not show what a muted user says", async () => {
        await open({}, (draft) => {
            draft.muted_users[8] = 1;
        });
        expect(sheet()!.querySelector(".forward-sheet-quote")!.textContent).toBe(
            "Muted userMessage from a muted user.",
        );
    });

    it("sends with one tap, and offers to take it back or to go there", async () => {
        const calls: unknown[][] = [];
        const send_message = vi.fn<AppActions["send_message"]>(async (to, content, sent) => {
            await Promise.resolve();
            calls.push([to, content]);
            app!.update((draft) => {
                draft.messages[9] = make_channel_message({id: 9, sender_id: 11, topic: "dinner"});
                draft.messages[9].timestamp = Date.now() / 1000;
            });
            sent!.on_sent!({message_id: 9, automatic_new_visibility_policy: undefined});
        });
        const rendered = await open({send_message});
        options()[1]!.click();
        await settle();
        expect(sheet()).toBeNull();
        expect(calls).toHaveLength(1);
        expect(calls[0]![0]).toEqual({kind: "channel", channel_id: 9, topic: "dinner"});
        expect(calls[0]![1]).toContain("```quote\nRaw 1\n```");
        const feedback = hotkey_feedback(rendered.state);
        const notice = feedback.current()!;
        expect(notice).toMatchObject({kind: "done", text: "Sent to dinner", waits: true});
        notice.other_action!.run();
        flush();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/dinner/near/9");
        expect(feedback.current()).toBeUndefined();

        notice.action!.run();
        await settle();
        expect(rendered.actions.calls).toContainEqual(["delete_message", 9]);
        expect(feedback.current()).toBeUndefined();
    });

    it("says when it could not take a message back", async () => {
        const rendered = await open({
            async send_message(_to, _content, sent) {
                await Promise.resolve();
                sent!.on_sent!({message_id: 2, automatic_new_visibility_policy: undefined});
            },
            async delete_message() {
                await Promise.reject(new Error("offline"));
            },
        });
        options()[0]!.click();
        await settle();
        const feedback = hotkey_feedback(rendered.state);
        expect(feedback.current()!.text).toBe("Sent to King Hamlet");
        feedback.current()!.action!.run();
        await settle();
        expect(feedback.current()).toEqual({kind: "failed", text: "Error deleting message"});
        feedback.hide();
    });

    it("offers no more than it can do with a message that is gone", async () => {
        const rendered = await open({
            async send_message(_to, _content, sent) {
                await Promise.resolve();
                sent!.on_sent!({message_id: 99, automatic_new_visibility_policy: undefined});
            },
        });
        options()[0]!.click();
        await settle();
        const notice = hotkey_feedback(rendered.state).current()!;
        expect(notice.action).toBeUndefined();
        expect(notice.other_action).toBeUndefined();
        hotkey_feedback(rendered.state).hide(notice);
    });

    it("offers to send again what failed", async () => {
        let is_offline = true;
        const resend_message = vi.fn<AppActions["resend_message"]>(async () => {
            await (is_offline ? Promise.reject(new Error("offline")) : Promise.resolve());
        });
        let deliver_late: (() => void) | undefined;
        const rendered = await open({
            async send_message(_to, _content, sent) {
                app!.update((draft) => {
                    draft.messages[6.01] = make_channel_message({id: 6.01});
                });
                deliver_late = sent!.on_delivered_late;
                sent!.on_failed!(6.01);
                await Promise.reject(
                    new ApiError({http_status: 400, code: "BAD_REQUEST", msg: "Too fast"}),
                );
            },
            resend_message,
        });
        options()[0]!.click();
        await settle();
        const feedback = hotkey_feedback(rendered.state);
        expect(feedback.current()).toMatchObject({
            kind: "failed",
            title: "Message not sent",
            text: "Too fast",
        });
        feedback.current()!.action!.run();
        await settle();
        expect(resend_message).toHaveBeenLastCalledWith(6.01);
        expect(feedback.current()!.text).toBe("Could not reach the Zulip server.");
        is_offline = false;
        feedback.current()!.action!.run();
        await settle();
        expect(feedback.current()).toBeUndefined();
        expect(resend_message).toHaveBeenCalledTimes(2);
        // The server had it after all, once nothing says otherwise.
        deliver_late!();
        flush();
        expect(feedback.current()).toBeUndefined();
    });

    it("sends anew what the user dismissed, and says while it sends", async () => {
        const {promise, resolve} = Promise.withResolvers<undefined>();
        const send_message = vi.fn<AppActions["send_message"]>(async (_to, _content, sent) => {
            sent!.on_failed!(6.01);
            await promise;
            throw new Error("offline");
        });
        const rendered = await open({send_message});
        const feedback = hotkey_feedback(rendered.state);
        vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
        options()[0]!.click();
        await vi.advanceTimersByTimeAsync(600);
        flush();
        expect(feedback.current()).toMatchObject({text: "Sending…", in_progress: true});
        resolve(undefined);
        await vi.advanceTimersByTimeAsync(10);
        vi.useRealTimers();
        await settle();
        expect(feedback.all()).toHaveLength(1);
        expect(feedback.current()!.title).toBe("Message not sent");
        // The failed message is not in the app any more.
        feedback.current()!.action!.run();
        await settle();
        expect(send_message).toHaveBeenCalledTimes(2);
        expect(rendered.actions.calls.map(([name]) => name)).not.toContain("resend_message");
        feedback.hide(feedback.current());
    });

    it("opens the message box for more than one tap", async () => {
        const rendered = await open();
        const requests = compose_requests(rendered);
        options().at(-1)!.click();
        await settle();
        expect(sheet()).toBeNull();
        expect(requests[0]).toMatchObject({
            kind: "start",
            options: {trigger: "forward_message", channel_id: 9, topic: "lunch"},
        });
    });

    it("opens the message box there when a tap could not be taken back", async () => {
        const nobody = {direct_members: [], direct_subgroups: []};
        const rendered = await open({}, (draft) => {
            draft.realm.realm_can_delete_any_message_group = nobody;
            draft.realm.realm_can_delete_own_message_group = nobody;
            draft.channels[9]!.can_delete_any_message_group = nobody;
            draft.channels[9]!.can_delete_own_message_group = nobody;
        });
        const requests = compose_requests(rendered);
        options()[1]!.click();
        await settle();
        expect(requests[0]).toMatchObject({
            kind: "start",
            options: {message_type: "channel", channel_id: 9, topic: "dinner"},
        });
        expect(requests[1]).toMatchObject({kind: "replace"});
        expect(rendered.actions.calls.map(([name]) => name)).not.toContain("send_message");
    });

    it("opens the message box for a message that is too long with the quote", async () => {
        const rendered = await open({}, (draft) => {
            draft.realm.max_message_length = 10;
        });
        const requests = compose_requests(rendered);
        options()[0]!.click();
        await settle();
        expect(requests[0]).toMatchObject({
            kind: "start",
            options: {message_type: "dm", user_ids: [8]},
        });
    });

    it("moves with the arrow keys, and sends with Enter only then", async () => {
        const actions = make_fake_actions();
        const rendered = await open({send_message: actions.send_message});
        field().focus();
        await type("din");
        press("Enter", {}, field());
        await settle();
        expect(sheet()).not.toBeNull();
        press("ArrowDown", {}, field());
        flush();
        expect(options()[0]!.getAttribute("aria-selected")).toBe("true");
        expect(field().getAttribute("aria-activedescendant")).toBe(options()[0]!.id);
        press("ArrowUp", {}, field());
        flush();
        expect(options()[1]!.getAttribute("aria-selected")).toBe("true");
        press("ArrowUp", {}, field());
        flush();
        press("Enter", {}, field());
        await settle();
        expect(sheet()).toBeNull();
        expect(actions.calls[0]![1]).toEqual({kind: "channel", channel_id: 9, topic: "dinner"});
        hotkey_feedback(rendered.state).hide();
    });

    it("is pulled up by a swipe or the wheel", async () => {
        const pull = async (events: Event[]): Promise<boolean> => {
            await open();
            const content = sheet()!.querySelector(".forward-sheet-content")!;
            for (const event of events) {
                content.dispatchEvent(event);
            }
            flush();
            const is_pulled_up = sheet()!.classList.contains("forward-sheet-pulled-up");
            app!.dispose();
            app = undefined;
            return is_pulled_up;
        };
        const touch = (type: string, y: number): Event =>
            Object.assign(new Event(type, {bubbles: true}), {
                touches: [{clientX: 0, clientY: y}],
            });
        const wheel = (deltaY: number): Event => new WheelEvent("wheel", {bubbles: true, deltaY});
        expect(await pull([touch("touchstart", 300), touch("touchmove", 296)])).toBe(false);
        expect(await pull([touch("touchstart", 300), touch("touchmove", 280)])).toBe(true);
        expect(await pull([wheel(-10)])).toBe(false);
        expect(await pull([wheel(10)])).toBe(true);
    });

    it("leaves room for the keyboard on the screen", async () => {
        const viewport = Object.assign(new EventTarget(), {
            height: window.innerHeight,
            offsetTop: 0,
        });
        vi.stubGlobal("visualViewport", viewport);
        await open();
        const height = (): string => sheet()!.style.getPropertyValue("--height-of-keyboard");
        expect(height()).toBe("0px");
        viewport.height = window.innerHeight - 300;
        viewport.dispatchEvent(new Event("resize"));
        expect(height()).toBe("300px");
        press("Escape", {}, field());
        await settle();
    });

    it("lists what it knows when older messages do not load", async () => {
        await open({
            async load_recent_view_history() {
                await Promise.reject(new Error("offline"));
            },
        });
        expect(option_texts()).toHaveLength(3);
    });

    it("adds what loads later below what it shows", async () => {
        const {promise, resolve} = Promise.withResolvers<undefined>();
        const rendered = await open({
            async load_recent_view_history() {
                await promise;
            },
        });
        const before = option_texts().slice(0, -1);
        rendered.update((draft) => {
            draft.messages[20] = make_channel_message({id: 20, topic: "news"});
        });
        resolve(undefined);
        await settle();
        expect(option_texts()).toEqual([...before, "news | # Denmark", last_option]);
        // The newest first again, once the user types.
        await type("n");
        expect(option_texts()[0]).not.toBe(before[0]);
    });

    it("closes with Escape, and stays when messages arrive", async () => {
        const rendered = await open();
        const before = option_texts();
        rendered.update((draft) => {
            draft.messages[20] = make_channel_message({id: 20, topic: "news"});
        });
        await settle();
        expect(option_texts()).toEqual(before);
        press("Escape", {}, field());
        await settle();
        expect(sheet()).toBeNull();
    });
});
