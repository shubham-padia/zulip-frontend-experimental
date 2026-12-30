import {Show, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, onTestFinished, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {reply_button_label} from "../../src/compose/compose_bar.tsx";
import type {EmojiButtonContext} from "../../src/compose/compose_box.tsx";
import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {global_time_syntax} from "../../src/compose/compose_time_picker.tsx";
import {should_enter_send} from "../../src/compose/enter_sends.ts";
import {info_overlay} from "../../src/help/info_overlay_state.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {feed_selection} from "../../src/message_feed/message_selection.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {scheduled_message_editing} from "../../src/scheduled_messages/scheduled_message_editing.ts";
import {use_app} from "../../src/state/app_context.ts";
import type {AppActions, AppState, Message, ScheduledMessage} from "../../src/state/types.ts";
import {view_reply_target} from "../../src/views/reply_target.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {add_menu_item, use_tool} from "../fixtures/compose_tools.tsx";
import {pick_day, picked_day, picker_submit, type_time} from "../fixtures/date_time_picker.ts";
import {press_esc_in_dialog, stub_dialog_api} from "../fixtures/dialog.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group, system_group_ids} from "../fixtures/example_group.ts";
import {
    make_channel_message,
    make_direct_message,
    make_scheduled_message,
} from "../fixtures/example_message.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {chip_texts, field_with_files, problem_texts} from "../fixtures/message_files.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let cleanup: (() => void) | undefined;

beforeEach(() => {
    // jsdom does not lay out, and has no popover API.
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
    // Nor execCommand, so the typeahead's insertions take the
    // fallback.
    Object.defineProperty(document, "execCommand", {
        value: vi.fn(() => false),
        configurable: true,
    });
});

// A realm where everyone may send direct messages, so that the
// recipient field suggests people.
function dm_state(): AppState {
    const state = make_app_state();
    const everyone = {direct_members: [8, 11, 12], direct_subgroups: []};
    state.realm.realm_direct_message_permission_group = everyone;
    state.realm.realm_direct_message_initiator_group = everyone;
    return state;
}

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.replaceChildren();
    localStorage.clear();
});

function mount(
    narrow: Narrow | undefined,
    options: {
        state?: AppState;
        actions?: AppActions & {calls: unknown[][]};
        open?: boolean;
        on_emoji_button?: (context: EmojiButtonContext) => void;
        start_narrow?: Narrow;
    } = {},
): {
    container: HTMLElement;
    calls: unknown[][];
    typing_calls: unknown[][];
    set_narrow: (narrow: Narrow | undefined) => void;
    // The store that the box reads, and a way to change it.
    app: RenderedApp;
} {
    const [current_narrow, set_current_narrow] = createSignal<Narrow | undefined>(narrow);
    const app = render_with_app(
        () => (
            <ComposeBox
                narrow={current_narrow()}
                start_narrow={options.start_narrow}
                {...(options.on_emoji_button !== undefined && {
                    on_emoji_button: options.on_emoji_button,
                })}
            />
        ),
        {...options, state: options.state ?? dm_state()},
    );
    cleanup = app.dispose;
    const reply = app.container.querySelector<HTMLButtonElement>(".compose-reply-button");
    if (options.open !== false && reply !== null) {
        reply.click();
        flush();
    }
    return {
        container: app.container,
        calls: app.actions.calls,
        typing_calls: app.actions.typing_calls,
        app,
        set_narrow(next) {
            set_current_narrow(next);
            flush();
        },
    };
}

function unmount(): void {
    cleanup?.();
    cleanup = undefined;
}

function textarea(container: HTMLElement): HTMLTextAreaElement {
    return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
}

function topic_input(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>(".topic-input")!;
}

function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function press_enter(
    field: HTMLElement,
    modifiers: {shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean} = {},
): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        ...modifiers,
    });
    field.dispatchEvent(event);
    flush();
    return event;
}

function dm_input(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>(".dm-recipient-input")!;
}

function pills(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".pill-name")].map((pill) => pill.textContent);
}

// The options shown, leaving out those of closed popovers.
function options(container: HTMLElement): string[] {
    return [...container.querySelectorAll('[role="option"]')]
        .filter((option) => option.closest("[popover]") === null)
        .map((option) => option.textContent ?? "");
}

function is_open(container: HTMLElement): boolean {
    return container.querySelector(".compose-box") !== null;
}

function click(container: HTMLElement, selector: string): void {
    container.querySelector<HTMLElement>(selector)!.click();
    flush();
}

function press_key(
    target: EventTarget,
    key: string,
    modifiers: {
        shiftKey?: boolean;
        ctrlKey?: boolean;
        metaKey?: boolean;
        altKey?: boolean;
        code?: string;
    } = {},
): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...modifiers,
    });
    target.dispatchEvent(event);
    flush();
    return event;
}

function banners(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".compose-banner-text")].map(
        (banner) => banner.textContent,
    );
}

function hints(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".compose-field-hint")].map((hint) => hint.textContent);
}

function content_description(container: HTMLElement): string | undefined {
    const id = textarea(container).getAttribute("aria-describedby");
    return id === null
        ? undefined
        : document.querySelector(`[id="${CSS.escape(id)}"]`)?.textContent;
}

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

describe("should_enter_send", () => {
    type Keys = Parameters<typeof should_enter_send>[0];
    const keys = (modifiers: Partial<Keys> = {}): Keys => ({
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        ...modifiers,
    });

    it("sends on Enter alone when Enter sends", () => {
        expect(should_enter_send(keys(), true)).toBe(true);
        for (const modifier of ["shiftKey", "ctrlKey", "metaKey", "altKey"]) {
            expect(should_enter_send(keys({[modifier]: true}), true)).toBe(false);
        }
    });

    it("sends on Ctrl, Cmd or Alt+Enter otherwise", () => {
        expect(should_enter_send(keys(), false)).toBe(false);
        expect(should_enter_send(keys({shiftKey: true}), false)).toBe(false);
        for (const modifier of ["ctrlKey", "metaKey", "altKey"]) {
            expect(should_enter_send(keys({[modifier]: true}), false)).toBe(true);
        }
        expect(should_enter_send(keys({shiftKey: true, ctrlKey: true}), false)).toBe(true);
    });
});

describe("recipient row", () => {
    it("shows the channel and topic of a topic narrow", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("Denmark");
        expect(topic_input(container).value).toBe("lunch");
        expect(textarea(container).placeholder).toBe("Message #Denmark > lunch");
    });

    it("leaves the topic empty in a channel narrow", () => {
        const {container} = mount({kind: "channel", channel_id: 10});
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("Verona");
        expect(topic_input(container).value).toBe("");
        expect(textarea(container).placeholder).toBe("Message #Verona > general chat");
    });

    it("names no topic in the placeholder while the user picks one", () => {
        const {container} = mount({kind: "channel", channel_id: 10});
        topic_input(container).focus();
        flush();
        expect(textarea(container).placeholder).toBe("Message #Verona");
        topic_input(container).blur();
        flush();
        expect(textarea(container).placeholder).toBe("Message #Verona > general chat");
    });

    it("names no topic in the placeholder where topics are required", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {container} = mount({kind: "channel", channel_id: 10}, {state});
        expect(textarea(container).placeholder).toBe("Message #Verona");
    });

    it("disables the topic in a channel that only has the empty topic", () => {
        const state = make_app_state();
        state.channels[9] = make_channel({
            stream_id: 9,
            name: "Denmark",
            topics_policy: "empty_topic_only",
        });
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        const topic = topic_input(container);
        expect(topic.disabled).toBe(true);
        expect(topic.value).toBe("");
        expect(topic.placeholder).toBe("general chat");
        expect(topic.classList.contains("topic-input-empty-topic")).toBe(true);
        expect(textarea(container).placeholder).toBe("Message #Denmark > general chat");
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([
            ["send_message", {kind: "channel", channel_id: 9, topic: ""}, "Hi"],
        ]);
    });

    it("marks a private channel with a lock", () => {
        const state = make_app_state();
        state.channels[9] = make_channel({stream_id: 9, name: "Denmark", invite_only: true});
        const {container} = mount({kind: "channel", channel_id: 9}, {state});
        expect(
            container
                .querySelector(":scope .channel-picker-button .channel-sign")!
                .classList.contains("zulip-icon-lock"),
        ).toBe(true);
    });

    it("asks for a channel where the narrow has none", () => {
        const {container} = mount({kind: "channel", channel_id: 99});
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe(
            "Select a channel",
        );
        // As the web app, the picker opens to choose one.
        expect(
            container.querySelector(".channel-picker-button")!.getAttribute("aria-expanded"),
        ).toBe("true");
        expect(
            document.querySelector(".channel-picker-popover")!.contains(document.activeElement),
        ).toBe(true);
        expect(textarea(container).placeholder).toBe("Compose your message here");
    });

    it("lists the recipients of a DM narrow as pills", () => {
        const {container} = mount({kind: "dm", user_ids: [8, 12]});
        expect(pills(container)).toEqual(["King Hamlet", "Othello, the Moor of Venice"]);
        expect(container.querySelector(".topic-input")).toBeNull();
        expect(textarea(container).placeholder).toBe(
            "Message King Hamlet and Othello, the Moor of Venice",
        );
    });

    it("shows the status of the one recipient of a DM", () => {
        const state = make_app_state({user_status_texts: {8: "In a meeting"}});
        const {container, set_narrow} = mount({kind: "dm", user_ids: [8]}, {state});
        expect(textarea(container).placeholder).toBe("Message King Hamlet (In a meeting)");
        set_narrow({kind: "dm", user_ids: [8, 12]});
        flush();
        expect(textarea(container).placeholder).toBe(
            "Message King Hamlet and Othello, the Moor of Venice",
        );
    });

    it("offers a note to self in a DM with yourself", () => {
        const {container} = mount({kind: "dm", user_ids: [11]});
        expect(textarea(container).placeholder).toBe("Write yourself a note");
    });
});

describe("sending", () => {
    it("sends to the topic on Ctrl+Enter, then clears and keeps focus", async () => {
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        const field = textarea(container);
        field.focus();
        type(field, "Hello\n\n");
        const event = press_enter(field, {ctrlKey: true});
        expect(event.defaultPrevented).toBe(true);
        expect(calls).toEqual([
            ["send_message", {kind: "channel", channel_id: 9, topic: "lunch"}, "Hello"],
        ]);
        expect(field.value).toBe("");
        expect(document.activeElement).toBe(field);
        await settle();
        expect(hints(container)).toEqual([]);
    });

    it("runs a command instead of sending it, whoever it was for", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/zcommand": () => success_response({msg: "Changed to dark theme!"}),
        });
        const {container, calls} = mount({kind: "dm", user_ids: []});
        const field = textarea(container);
        type(field, "/dark");
        press_enter(field, {ctrlKey: true});
        await settle();
        expect(fetch_mock.mock.calls.map(([url]) => url)).toContain("/json/zcommand");
        expect(calls.filter(([name]) => name === "send_message")).toEqual([]);
        expect(field.value).toBe("");
        expect(container.querySelector(".compose-error")).toBeNull();
        vi.unstubAllGlobals();
    });

    it("sends to the topic the user typed in a channel narrow", () => {
        const {container, calls} = mount({kind: "channel", channel_id: 10});
        type(topic_input(container), " plans ");
        expect(textarea(container).placeholder).toBe("Message #Verona > plans");
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        // The topic field loads the channel's topics to suggest them.
        expect(calls.filter(([name]) => name !== "load_channel_topics")).toEqual([
            ["send_message", {kind: "channel", channel_id: 10, topic: "plans"}, "Hi"],
        ]);
    });

    it("sends a direct message with the Send button", () => {
        const {container, calls} = mount({kind: "dm", user_ids: [8]});
        type(textarea(container), "Hi");
        container.querySelector<HTMLButtonElement>(".compose-send-button")!.click();
        flush();
        expect(calls).toEqual([["send_message", {kind: "dm", user_ids: [8]}, "Hi"]]);
        expect(textarea(container).value).toBe("");
    });

    it("adds a newline on Enter and Shift+Enter by default", () => {
        const {container, calls} = mount({kind: "dm", user_ids: [8]});
        const field = textarea(container);
        type(field, "Hi");
        press_enter(field);
        press_enter(field, {shiftKey: true});
        expect(field.value).toBe("Hi\n\n");
        expect(calls).toEqual([]);
        type(field, "Hi");
        press_enter(field, {metaKey: true});
        expect(calls).toEqual([["send_message", {kind: "dm", user_ids: [8]}, "Hi"]]);
    });

    it("continues a list on Enter, and moves its items with Ctrl+] and Ctrl+[", () => {
        const {container} = mount({kind: "dm", user_ids: [8]});
        const field = textarea(container);
        type(field, "- one");
        press_enter(field);
        expect(field.value).toBe("- one\n- ");
        expect(press_key(field, "]", {ctrlKey: true}).defaultPrevented).toBe(true);
        expect(field.value).toBe("- one\n  - ");
        press_key(field, "[", {ctrlKey: true});
        expect(field.value).toBe("- one\n- ");
        press_enter(field);
        expect(field.value).toBe("- one\n");
        // Outside of a list the keys are the browser's.
        expect(press_key(field, "]", {ctrlKey: true}).defaultPrevented).toBe(false);
    });

    it("sends on Enter when the enter_sends setting is on", () => {
        const state = dm_state();
        state.user_settings.enter_sends = true;
        const {container, calls} = mount({kind: "dm", user_ids: [8]}, {state});
        const field = textarea(container);
        type(field, "Hi");
        press_enter(field, {shiftKey: true});
        expect(field.value).toBe("Hi\n");
        expect(calls).toEqual([]);

        // Ctrl+Enter adds a newline where the cursor is.
        field.setSelectionRange(1, 3);
        expect(press_enter(field, {ctrlKey: true}).defaultPrevented).toBe(true);
        expect(field.value).toBe("H\n");
        expect(calls).toEqual([]);

        expect(press_enter(field).defaultPrevented).toBe(true);
        expect(calls).toEqual([["send_message", {kind: "dm", user_ids: [8]}, "H"]]);
    });

    it("ignores Enter while an input method is composing", () => {
        const state = make_app_state();
        state.user_settings.enter_sends = true;
        const {container, calls} = mount({kind: "dm", user_ids: [8]}, {state});
        type(textarea(container), "Hi");
        const event = new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
            isComposing: true,
        });
        textarea(container).dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        expect(calls).toEqual([]);
    });

    it("goes to the end and to the start of the text with Page Down and Up", () => {
        const {container} = mount({kind: "dm", user_ids: [8]});
        const box = textarea(container);
        type(box, "one\ntwo\nthree");
        box.setSelectionRange(5, 5);
        expect(press_key(box, "PageDown").defaultPrevented).toBe(true);
        expect(box.selectionStart).toBe(13);
        expect(press_key(box, "PageUp").defaultPrevented).toBe(true);
        expect(box.selectionEnd).toBe(0);
        // With Shift they select, as the browser does it.
        expect(press_key(box, "PageDown", {shiftKey: true}).defaultPrevented).toBe(false);
    });

    it("moves from the topic to the message on Enter", () => {
        const {container, calls} = mount({kind: "channel", channel_id: 9});
        topic_input(container).focus();
        press_enter(topic_input(container));
        expect(document.activeElement).toBe(textarea(container));
        expect(calls).toEqual([]);
    });

    it("shows no error in the box when sending fails, and keeps the draft", async () => {
        const actions = make_fake_actions();
        actions.send_message = async () => {
            await Promise.resolve();
            throw new ApiError({msg: "Not allowed", code: "BAD_REQUEST", http_status: 400});
        };
        const {container} = mount({kind: "dm", user_ids: [8]}, {actions});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        await settle();
        // The failed message stays in the feed, not in the box.
        expect(textarea(container).value).toBe("");
        expect(hints(container)).toEqual([]);
        expect(textarea(container).getAttribute("aria-invalid")).toBeNull();

        // Its conversation shows it, so it does not come back in the box.
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(textarea(container).value).toBe("");
    });

    it("deletes the draft when a resend succeeds", async () => {
        const actions = make_fake_actions();
        const resent: (() => void)[] = [];
        actions.send_message = async (_to, _content, options) => {
            if (options?.on_delivered_late !== undefined) {
                resent.push(options.on_delivered_late);
            }
            await Promise.resolve();
            throw new TypeError("Failed to fetch");
        };
        const {container, app} = mount({kind: "dm", user_ids: [8]}, {actions});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        await settle();
        expect(Object.keys(compose_drafts(app.state).get_all())).toHaveLength(1);
        resent[0]?.();
        expect(compose_drafts(app.state).get_all()).toEqual({});
    });

    it("keeps text typed while a failed send was in flight", async () => {
        const actions = make_fake_actions();
        actions.send_message = async () => {
            await Promise.resolve();
            throw new TypeError("Failed to fetch");
        };
        const {container} = mount({kind: "dm", user_ids: [8]}, {actions});
        type(textarea(container), "First");
        press_enter(textarea(container), {ctrlKey: true});
        type(textarea(container), "Second");
        await settle();
        expect(textarea(container).value).toBe("Second");
        expect(hints(container)).toEqual([]);
    });
});

describe("validation", () => {
    it("shows Send as disabled, and says why, for each reason it can't be sent", () => {
        const state = make_app_state();
        state.channels[9]!.subscriber_count = 40;
        state.realm.realm_can_mention_many_users_group = {
            direct_members: [11],
            direct_subgroups: [],
        };
        const {container, app} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        const send_button = container.querySelector<HTMLElement>(".compose-send-button")!;
        const reason = (): string | undefined =>
            send_button.classList.contains("compose-send-button-disabled")
                ? send_button.dataset["tooltip"]
                : undefined;
        type(textarea(container), "@**all** lunch is here");
        expect(reason()).toBeUndefined();
        // Once sending has shown the warning about the mention.
        press_enter(textarea(container), {ctrlKey: true});
        expect(reason()).toBe("Please acknowledge the warning to send the message.");
        type(textarea(container), "Lunch is here");
        expect(reason()).toBeUndefined();
        // Live, as another client or an administrator changes it.
        app.update((draft) => {
            draft.channels[9]!.can_send_message_group = system_group_ids.nobody;
        });
        expect(reason()).toBe("You do not have permission to post in this channel.");
        app.update((draft) => {
            draft.realm.realm_topics_policy = "disable_empty_topic";
        });
        type(topic_input(container), "");
        expect(reason()).toBe(
            "Sending messages to the general chat topic is not allowed in this channel.",
        );
    });

    it("warns before a wildcard mention notifies a large channel", () => {
        const state = make_app_state();
        state.channels[9]!.subscriber_count = 40;
        state.realm.realm_can_mention_many_users_group = {
            direct_members: [11],
            direct_subgroups: [],
        };
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        type(textarea(container), "@**all** lunch is here");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        expect(hints(container)).toEqual([]);
        const banner = container.querySelector(".compose-banner-warning");
        expect(banner?.textContent).toBe(
            "Are you sure you want to send @-mention notifications to the 40 users subscribed to #Denmark? If not, please edit your message to remove the @all mention.Yes, send",
        );
        // It is a question, and nothing is wrong yet.
        expect(container.querySelector(".compose-missing-field")).toBeNull();
        expect(textarea(container).getAttribute("aria-invalid")).toBeNull();
        click(container, ".compose-banner-warning .action-button");
        expect(calls).toEqual([
            [
                "send_message",
                {kind: "channel", channel_id: 9, topic: "lunch"},
                "@**all** lunch is here",
            ],
        ]);
        expect(container.querySelector(".compose-banner-warning")).toBeNull();
    });

    it("asks for a message when it is empty", () => {
        const {container, calls} = mount({kind: "dm", user_ids: [8]});
        type(textarea(container), " ".repeat(3));
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        expect(hints(container)).toEqual(["Compose a message."]);
        expect(
            container.querySelector(".compose-content-field.compose-missing-field"),
        ).not.toBeNull();
    });

    it("rejects a message that is too long", () => {
        const state = dm_state();
        state.realm.max_message_length = 5;
        const {container, calls} = mount({kind: "dm", user_ids: [8]}, {state});
        type(textarea(container), "Too long");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        // The line below the text says it, except to a screen reader.
        expect(container.querySelector(".message-problem-reason")!.textContent).toBe(
            "3 characters too many",
        );
        expect(hints(container)).toEqual([]);
        expect(content_description(container)).toBe(
            "Message length shouldn't be greater than 5 characters.",
        );
    });

    it("shows a recipient error at once, and disables the message", () => {
        const state = dm_state();
        state.realm.realm_direct_message_permission_group = {
            direct_members: [12],
            direct_subgroups: [],
        };
        const {container, calls, app} = mount({kind: "dm", user_ids: [8]}, {state, open: false});
        press_key(document.body, "r");
        // As in Zulip, before any send.
        expect(hints(container)).toEqual([
            "This conversation does not include any users who can authorize it. Learn more.",
        ]);
        expect(
            container.querySelector<HTMLAnchorElement>(":scope .compose-field-hint a")!.pathname,
        ).toBe("/help/restrict-direct-messages");
        expect(textarea(container).disabled).toBe(true);
        expect(container.querySelector<HTMLButtonElement>(".compose-emoji-button")?.disabled).toBe(
            true,
        );
        expect(dm_input(container).getAttribute("aria-describedby")).not.toBeNull();
        // What the user types next goes to the recipients, rather than
        // to the page's hotkeys.
        expect(document.activeElement).toBe(dm_input(container));
        click(container, ".compose-send-button");
        expect(calls).toEqual([]);
        // Adding someone who may authorize it clears the error.
        type(dm_input(container), "othello");
        press_key(dm_input(container), "Enter");
        expect(hints(container)).toEqual([]);
        expect(textarea(container).disabled).toBe(false);
        // A recipient's deactivation shows live, from its event.
        app.update((draft) => {
            draft.users[12]!.is_active = false;
        });
        expect(hints(container)).toEqual(["You cannot send messages to deactivated users."]);
        expect(textarea(container).disabled).toBe(true);
    });

    it("keeps the focus in the message when its recipient is deactivated", () => {
        const {container, app} = mount({kind: "dm", user_ids: [8]});
        const set_active = (is_active: boolean): void => {
            app.update((draft) => {
                draft.users[8]!.is_active = is_active;
            });
        };
        textarea(container).focus();
        flush();
        set_active(false);
        expect(hints(container)).toEqual(["You cannot send messages to deactivated users."]);
        expect(textarea(container).disabled).toBe(false);
        expect(textarea(container).readOnly).toBe(true);
        set_active(true);
        expect(textarea(container).readOnly).toBe(false);
        set_active(false);
        textarea(container).blur();
        flush();
        expect(textarea(container).disabled).toBe(true);
    });

    it("shakes the topic field when the organization requires topics", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {container, calls} = mount({kind: "channel", channel_id: 9}, {state});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        const topic = topic_input(container);
        expect(topic.classList.contains("topic-input-invalid")).toBe(true);
        expect(topic.classList.contains("compose-shake")).toBe(true);
        expect(topic.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(topic);
        expect(hints(container)).toEqual([]);
        expect(banners(container)).toEqual([
            "Sending messages to the general chat topic is not allowed in this channel.",
        ]);
        expect(document.querySelector(`#${topic.getAttribute("aria-describedby") ?? ""}`)).toBe(
            container.querySelector(".compose-banner-topic-missing"),
        );
        expect(textarea(container).value).toBe("Hi");

        topic.dispatchEvent(new Event("animationend", {bubbles: true}));
        flush();
        expect(topic.classList.contains("compose-shake")).toBe(false);

        type(topic, "lunch");
        expect(topic.classList.contains("topic-input-invalid")).toBe(false);
        expect(banners(container)).toEqual([]);
    });

    it("rejects a topic that is too long", () => {
        const state = make_app_state();
        state.realm.max_topic_length = 3;
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        expect(hints(container)).toEqual(["Topic length shouldn't be greater than 3 characters."]);
    });

    it("asks for a channel, shaking its button", () => {
        const {container, calls} = mount({kind: "combined_feed"});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        const button = container.querySelector<HTMLButtonElement>(".channel-picker-button")!;
        expect(hints(container)).toEqual(["Please select a channel."]);
        expect(button.classList.contains("compose-shake")).toBe(true);
        expect(button.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(button);
        button.dispatchEvent(new Event("animationend", {bubbles: true}));
        flush();
        expect(button.classList.contains("compose-shake")).toBe(false);
    });

    it("asks for direct message recipients", () => {
        const {container, calls} = mount({kind: "combined_feed"}, {open: false});
        click(container, ".compose-new-dm-button");
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        expect(hints(container)).toEqual(["Please add a valid recipient."]);
        expect(document.activeElement).toBe(dm_input(container));
        expect(container.querySelector(".dm-recipient-field.dm-recipient-invalid")).not.toBeNull();
        type(dm_input(container), "hamlet");
        press_key(dm_input(container), "Enter");
        expect(hints(container)).toEqual([]);
    });

    it("clears an error on the first Esc, and closes on the second", () => {
        const {container} = mount({kind: "dm", user_ids: [8]});
        press_enter(textarea(container), {ctrlKey: true});
        expect(hints(container)).toEqual(["Compose a message."]);
        press_key(textarea(container), "Escape");
        expect(hints(container)).toEqual([]);
        expect(is_open(container)).toBe(true);
        press_key(textarea(container), "Escape");
        expect(is_open(container)).toBe(false);
    });
});

describe("drafts", () => {
    it("saves the text when the box closes, and restores it", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        type(textarea(container), "Lunch plans");
        click(container, ".compose-close-button");
        expect(is_open(container)).toBe(false);
        expect(document.activeElement).toBe(document.body);
        click(container, ".compose-reply-button");
        expect(textarea(container).value).toBe("Lunch plans ");
    });

    it("saves a draft for the topic the user typed", () => {
        const {container, set_narrow} = mount({kind: "channel", channel_id: 9});
        type(topic_input(container), "dinner");
        type(textarea(container), "Pasta?");
        click(container, ".compose-close-button");
        set_narrow({kind: "topic", channel_id: 9, topic: "Dinner"});
        click(container, ".compose-reply-button");
        expect(textarea(container).value).toBe("Pasta? ");
    });
});

describe("reply_button_label", () => {
    const state = make_app_state();

    it("names the narrow's conversation", () => {
        expect(reply_button_label({kind: "topic", channel_id: 9, topic: "lunch"}, state)).toBe(
            "Message #Denmark > lunch",
        );
        expect(reply_button_label({kind: "topic", channel_id: 9, topic: ""}, state)).toBe(
            "Message #Denmark > general chat",
        );
        expect(
            reply_button_label(
                {
                    kind: "filter",
                    terms: [
                        {operator: "channel", operand: 9, negated: false},
                        {operator: "topic", operand: "lunch", negated: false},
                        {operator: "search", operand: "soup", negated: false},
                    ],
                },
                state,
            ),
        ).toBe("Message #Denmark > lunch");
        expect(reply_button_label({kind: "dm", user_ids: [8, 12]}, state)).toBe(
            "Message King Hamlet, Othello, the Moor of Venice",
        );
        expect(reply_button_label({kind: "dm", user_ids: [11]}, state)).toBe(
            "Write yourself a note",
        );
    });

    it("names a conversation with someone the user may not see", () => {
        const guest_state = make_app_state();
        guest_state.user_groups[1] = make_user_group({
            id: 1,
            name: "role:members",
            is_system_group: true,
            members: [99],
        });
        expect(reply_button_label({kind: "dm", user_ids: [99]}, guest_state)).toBe(
            "Message Unknown user",
        );
        expect(reply_button_label({kind: "dm", user_ids: [98]}, guest_state)).toBe(
            "Compose message",
        );
    });

    it("says compose message without a known conversation", () => {
        expect(reply_button_label({kind: "combined_feed"}, state)).toBe("Compose message");
        expect(reply_button_label({kind: "channel", channel_id: 9}, state)).toBe("Compose message");
        expect(reply_button_label({kind: "topic", channel_id: 99, topic: "lunch"}, state)).toBe(
            "Compose message",
        );
        expect(reply_button_label(undefined, state)).toBe("Compose message");
    });
});

describe("opening and closing", () => {
    it("starts closed in a channel narrow, and opens to reply", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        expect(is_open(container)).toBe(false);
        expect(container.querySelector(".compose-reply-button")!.textContent).toBe(
            "Message #Denmark > lunch",
        );
        click(container, ".compose-reply-button");
        expect(is_open(container)).toBe(true);
        expect(document.activeElement).toBe(textarea(container));
        expect(topic_input(container).value).toBe("lunch");
    });

    it("opens by itself in a DM narrow", () => {
        const {container} = mount({kind: "dm", user_ids: [8]}, {open: false});
        expect(is_open(container)).toBe(true);
        expect(document.activeElement).toBe(textarea(container));
    });

    it.each<{narrow: Narrow | undefined; can_create_topics: boolean; tooltip: string}>([
        {
            narrow: {kind: "channel", channel_id: 9},
            can_create_topics: true,
            tooltip: "New topic",
        },
        {
            narrow: {kind: "channel", channel_id: 9},
            can_create_topics: false,
            tooltip: "New message",
        },
        {
            narrow: {
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "search", operand: "soup", negated: false},
                ],
            },
            can_create_topics: true,
            tooltip: "New topic",
        },
        {narrow: undefined, can_create_topics: true, tooltip: "New channel message"},
    ])("says what c starts: $tooltip", ({narrow, can_create_topics, tooltip}) => {
        const state = dm_state();
        state.channels[9]!.can_create_topic_group = {
            direct_members: can_create_topics ? [state.current_user_id] : [],
            direct_subgroups: [],
        };
        const {container} = mount(narrow, {open: false, state});
        const button = container.querySelector<HTMLElement>(".compose-new-conversation-button")!;
        expect(button.dataset).toMatchObject({tooltip, tooltipHotkey: "C"});
    });

    it("starts a new topic in the narrow's channel", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        click(container, ".compose-new-conversation-button");
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe("Denmark");
        expect(topic_input(container).value).toBe("");
        expect(document.activeElement).toBe(topic_input(container));
    });

    it("starts a new topic in no channel from the plus button", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        click(container, ".compose-new-message-button");
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe(
            "Select a channel",
        );
    });

    it("starts a mention in a reply from the closed box", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        click(container, ".compose-bar-mention-button");
        expect(textarea(container).value).toBe("@");
        expect(document.activeElement).toBe(textarea(container));
    });

    it("picks an emoji for a reply from the closed box", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        click(container, ".compose-bar-emoji-button");
        expect(is_open(container)).toBe(true);
        expect(textarea(container).value).toBe(":");
    });

    it("starts a new direct message", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        click(container, ".compose-new-dm-button");
        expect(pills(container)).toEqual([]);
        expect(document.activeElement).toBe(dm_input(container));
    });

    it("says in the close button's tooltip whether it saves a draft", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        const button = container.querySelector<HTMLElement>(".compose-close-button")!;
        expect(button.getAttribute("aria-label")).toBe("Cancel compose");
        vi.useFakeTimers();
        const tooltip = (): string | undefined => {
            button.dispatchEvent(new PointerEvent("pointerenter", {bubbles: true}));
            vi.advanceTimersByTime(750);
            flush();
            const text = document.querySelector(".tooltip")?.textContent;
            button.dispatchEvent(new PointerEvent("pointerleave"));
            flush();
            return text;
        };
        expect(tooltip()).toBe("Cancel composeEsc");
        type(textarea(container), "Hi!");
        expect(tooltip()).toBe("Cancel compose and save draftEsc");
        vi.useRealTimers();
    });

    it("starts a conversation with no recipient in a view that is not a narrow", () => {
        const {container} = mount(undefined, {open: false});
        const channel_picker = (): HTMLElement =>
            container.querySelector<HTMLElement>(".channel-picker-button")!;
        click(container, ".compose-new-conversation-button");
        expect(channel_picker().textContent).toBe("Select a channel");
        expect(topic_input(container).value).toBe("");
        expect(channel_picker().getAttribute("aria-expanded")).toBe("true");
        click(container, ".compose-close-button");
        press_key(document.body, "c");
        expect(channel_picker().textContent).toBe("Select a channel");
        click(container, ".compose-close-button");
        press_key(document.body, "x");
        expect(pills(container)).toEqual([]);
        expect(document.activeElement).toBe(dm_input(container));
        click(container, ".compose-close-button");
        click(container, ".compose-new-dm-button");
        expect(pills(container)).toEqual([]);
    });

    it("starts in the channel whose list of topics is shown", () => {
        const {container, app} = mount(undefined, {
            open: false,
            start_narrow: {kind: "channel", channel_id: 9},
        });
        view_reply_target(app.state).take();
        expect(container.querySelector(".compose-reply-button")!.textContent).toBe(
            "Compose message",
        );
        for (const start of [
            () => {
                click(container, ".compose-reply-button");
            },
            () => press_key(document.body, "r"),
            () => press_key(document.body, "c"),
        ]) {
            start();
            expect(container.querySelector(".channel-picker-button")!.textContent).toBe("Denmark");
            expect(document.activeElement).toBe(topic_input(container));
            click(container, ".compose-close-button");
        }
    });

    it("replies to the focused row's conversation in a view that is not a narrow", () => {
        const {container, app} = mount(undefined, {open: false});
        const target = view_reply_target(app.state);
        // As Inbox or Recent conversations does when it mounts.
        target.take();
        const label = (): string | null =>
            container.querySelector(".compose-reply-button")!.textContent;
        expect(label()).toBe("Compose message");

        target.set({kind: "topic", channel_id: 9, topic: "lunch"});
        flush();
        expect(label()).toBe("Message #Denmark > lunch");
        click(container, ".compose-reply-button");
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe("Denmark");
        expect(topic_input(container).value).toBe("lunch");
        expect(document.activeElement).toBe(textarea(container));
        click(container, ".compose-close-button");

        target.set({kind: "dm", user_ids: [8]});
        flush();
        expect(label()).toBe("Message King Hamlet");
        press_key(document.body, "r");
        expect(pills(container)).toEqual(["King Hamlet"]);
        click(container, ".compose-close-button");

        // A channel's header row keeps the standard label, and r
        // starts a topic in the channel.
        target.set({kind: "channel", channel_id: 9});
        flush();
        expect(label()).toBe("Compose message");
        press_key(document.body, "r");
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe("Denmark");
        expect(topic_input(container).value).toBe("");
        click(container, ".compose-close-button");

        target.set(undefined);
        flush();
        press_key(document.body, "r");
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe(
            "Select a channel",
        );
    });

    it("closes with Esc and the close button", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        press_key(document.body, "Escape");
        expect(is_open(container)).toBe(false);
        // Esc in a closed box is left to others.
        expect(press_key(document.body, "Escape").defaultPrevented).toBe(false);
        click(container, ".compose-reply-button");
        click(container, ".compose-close-button");
        expect(is_open(container)).toBe(false);
    });

    it("leaves Esc to a handler that took it first", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        const take_escape = (event: KeyboardEvent): void => {
            event.preventDefault();
        };
        document.addEventListener("keydown", take_escape);
        press_key(document.body, "Escape");
        document.removeEventListener("keydown", take_escape);
        expect(is_open(container)).toBe(true);
    });

    it("closes with a click on an empty part of the app, saving a draft", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        const outside = document.createElement("div");
        outside.innerHTML =
            '<p>Text</p><button>Button</button><a target="_blank">Link</a><dialog><p>Dialog</p></dialog><div class="resize-handle"></div>';
        document.body.append(outside);
        const click_outside = (selector: string): void => {
            outside.querySelector<HTMLElement>(selector)!.click();
            flush();
        };
        type(textarea(container), "Lunch plans");
        click_outside("button");
        click_outside("dialog p");
        click_outside(".resize-handle");
        textarea(container).click();
        flush();
        expect(is_open(container)).toBe(true);
        // A link to another site leads back to writing.
        textarea(container).blur();
        click_outside("a");
        expect(document.activeElement).toBe(textarea(container));
        // Text can be selected to copy it into the message.
        document.getSelection()!.selectAllChildren(outside.querySelector("p")!);
        click_outside("p");
        expect(is_open(container)).toBe(true);
        document.getSelection()!.removeAllRanges();
        click_outside("p");
        expect(is_open(container)).toBe(false);
        click(container, ".compose-reply-button");
        expect(textarea(container).value).toBe("Lunch plans ");
    });

    it("closes when the user goes to read another narrow", () => {
        const {container, set_narrow} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        set_narrow({kind: "channel", channel_id: 10});
        expect(is_open(container)).toBe(false);
    });

    it("stays open with new text in another narrow", () => {
        const {container, set_narrow} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        type(textarea(container), "Hi");
        set_narrow({kind: "channel", channel_id: 10});
        expect(is_open(container)).toBe(true);
        expect(topic_input(container).value).toBe("lunch");
    });
});

describe("keyboard shortcuts", () => {
    it("starts a new topic with c and a direct message with x", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        expect(press_key(document.body, "c").defaultPrevented).toBe(true);
        expect(topic_input(container).value).toBe("");
        expect(document.activeElement).toBe(topic_input(container));
        // Only a closed box opens.
        press_key(document.body, "x");
        expect(container.querySelector(".dm-recipient-field")).toBeNull();
        click(container, ".compose-close-button");
        press_key(document.body, "x");
        expect(document.activeElement).toBe(dm_input(container));
    });

    it("leaves keys to text fields and modified keys alone", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        const input = document.createElement("input");
        document.body.append(input);
        input.focus();
        expect(press_key(input, "c").defaultPrevented).toBe(false);
        input.blur();
        expect(press_key(document.body, "c", {ctrlKey: true}).defaultPrevented).toBe(false);
        expect(press_key(document.body, "q").defaultPrevented).toBe(false);
        expect(is_open(container)).toBe(false);
    });

    function select_message(app: RenderedApp, message: Message): void {
        app.update((draft) => {
            draft.messages[message.id] = message;
        });
        feed_selection(app.state).set_selected_id(message.id);
    }

    it("names and replies to the selected message's conversation from the bar", () => {
        const {container, app} = mount({kind: "channel", channel_id: 10}, {open: false});
        const label = (): string | null | undefined =>
            container.querySelector(".compose-reply-button-label")?.textContent;
        expect(label()).toBe("Compose message");
        select_message(app, make_channel_message({id: 5, stream_id: 10, topic: "plays"}));
        flush();
        expect(label()).toBe("Message #Verona > plays");
        click(container, ".compose-reply-button");
        expect(topic_input(container).value).toBe("plays");

        click(container, ".compose-close-button");
        select_message(app, make_direct_message({id: 6, sender_id: 8, recipient_ids: [8, 11]}));
        flush();
        expect(label()).toBe("Message King Hamlet");
        click(container, ".compose-reply-button");
        expect(pills(container)).toEqual(["King Hamlet"]);
    });

    it("keeps each name in the bar apart on a right-to-left page", () => {
        document.documentElement.dir = "rtl";
        onTestFinished(() => {
            document.documentElement.dir = "";
        });
        const {container, app} = mount({kind: "combined_feed"}, {open: false});
        select_message(app, make_channel_message({id: 5, stream_id: 10, topic: "plays"}));
        flush();
        const label = container.querySelector(".compose-reply-button-label")!;
        const names = (): (string | null)[] =>
            [...label.querySelectorAll("bdi")].map((name) => name.textContent);
        expect(names()).toEqual(["Verona", "plays"]);
        expect(label.textContent).toBe("Message #Verona > plays");
        feed_selection(app.state).set_selected_id(undefined);
        flush();
        expect(names()).toEqual([]);
        expect(label.textContent).toBe("Compose message");
    });

    it("replies to the selected message with r and Enter", () => {
        const {container, app} = mount({kind: "combined_feed"}, {open: false});
        select_message(app, make_channel_message({id: 5, stream_id: 10, topic: "plays"}));
        expect(press_key(document.body, "r").defaultPrevented).toBe(true);
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("Verona");
        expect(topic_input(container).value).toBe("plays");
        expect(document.activeElement).toBe(textarea(container));

        click(container, ".compose-close-button");
        select_message(app, make_direct_message({id: 6, sender_id: 8, recipient_ids: [8, 11, 12]}));
        press_key(document.body, "Enter");
        expect(pills(container)).toEqual(["King Hamlet", "Othello, the Moor of Venice"]);
    });

    it("goes from a search to the selected message's conversation with Enter", () => {
        const {container, app} = mount(
            {kind: "filter", terms: [{operator: "search", operand: "plays", negated: false}]},
            {open: false},
        );
        select_message(app, make_channel_message({id: 5, stream_id: 10, topic: "plays"}));
        expect(press_key(document.body, "Enter").defaultPrevented).toBe(true);
        expect(is_open(container)).toBe(false);
        expect(window.location.hash).toContain("/topic/plays/near/5");
        window.location.hash = "";
        // r replies in every view.
        press_key(document.body, "r");
        expect(topic_input(container).value).toBe("plays");
    });

    it("replies to the sender of the selected message with R", () => {
        const {container, app} = mount({kind: "combined_feed"}, {open: false});
        expect(press_key(document.body, "R", {shiftKey: true}).defaultPrevented).toBe(false);
        select_message(app, make_channel_message({id: 5, sender_id: 8}));
        press_key(document.body, "R", {shiftKey: true});
        expect(pills(container)).toEqual(["King Hamlet"]);
    });

    it("replies with a mention of the sender with @", () => {
        const {container, app} = mount({kind: "combined_feed"}, {open: false});
        expect(press_key(document.body, "@", {shiftKey: true}).defaultPrevented).toBe(false);
        select_message(app, make_channel_message({id: 5, stream_id: 10, topic: "plays"}));
        expect(press_key(document.body, "@", {shiftKey: true}).defaultPrevented).toBe(true);
        expect(topic_input(container).value).toBe("plays");
        expect(textarea(container).value).toBe("@**King Hamlet** ");
        expect(document.activeElement).toBe(textarea(container));
    });

    it("replies to the focused row's last message with Shift+R and @ in a view", () => {
        const {container, app} = mount(undefined, {open: false});
        app.update((draft) => {
            draft.messages[5] = make_channel_message({id: 5, stream_id: 10, topic: "plays"});
        });
        const target = view_reply_target(app.state);
        target.take();
        target.set({kind: "topic", channel_id: 10, topic: "plays"}, 5);
        flush();
        press_key(document.body, "R", {shiftKey: true});
        expect(pills(container)).toEqual(["King Hamlet"]);
        click(container, ".compose-close-button");
        expect(press_key(document.body, "@", {shiftKey: true}).defaultPrevented).toBe(true);
        expect(topic_input(container).value).toBe("plays");
        expect(textarea(container).value).toBe("@**King Hamlet** ");
        type(textarea(container), "");
        click(container, ".compose-close-button");

        // Without the row's last message, as on an Inbox topic row,
        // they reply to the row's conversation, as r does.
        target.set({kind: "topic", channel_id: 9, topic: "lunch"});
        flush();
        press_key(document.body, "R", {shiftKey: true});
        expect(topic_input(container).value).toBe("lunch");
        expect(pills(container)).toEqual([]);
    });

    it("says why r does not reply to a focused row", () => {
        const {container, app} = mount(undefined, {open: false});
        app.update((draft) => {
            draft.channels[10]!.can_send_message_group = system_group_ids.nobody;
        });
        const target = view_reply_target(app.state);
        target.take();
        target.set({kind: "topic", channel_id: 10, topic: "plays"});
        flush();
        expect(press_key(document.body, "r").defaultPrevented).toBe(true);
        flush();
        expect(is_open(container)).toBe(false);
        expect(hotkey_feedback(app.state).current()?.title).toBe("Reply not allowed");
        hotkey_feedback(app.state).hide();
    });

    it("marks a message read when replying to it", () => {
        const {container, app} = mount({kind: "combined_feed"}, {open: false});
        const read_ids: number[] = [];
        feed_selection(app.state).take((message_id) => {
            read_ids.push(message_id);
        });
        select_message(app, make_channel_message({id: 5}));
        press_key(document.body, "r");
        expect(read_ids).toEqual([5]);
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(read_ids).toEqual([5, 5]);
    });

    it("replies to the narrow with r when no message is selected", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        press_key(document.body, "r");
        expect(topic_input(container).value).toBe("lunch");
        expect(document.activeElement).toBe(textarea(container));
    });

    it("keeps the box closed in an archived channel", () => {
        const state = make_app_state();
        state.archived_channels[30] = make_channel({stream_id: 30, name: "Old", is_archived: true});
        const {container, app} = mount(
            {kind: "topic", channel_id: 30, topic: "lunch"},
            {state, open: false},
        );
        const button = container.querySelector<HTMLButtonElement>(".compose-reply-button")!;
        expect(button.textContent).toBe("Message #Old > lunch");
        expect(button.disabled).toBe(true);
        expect(button.dataset["tooltip"]).toBe(
            "You do not have permission to post in this channel.",
        );
        const feedback = hotkey_feedback(app.state);
        expect(press_key(document.body, "r").defaultPrevented).toBe(true);
        expect(is_open(container)).toBe(false);
        expect(feedback.current()).toEqual({
            kind: "failed",
            title: "Reply not allowed",
            text: "You don't have permission to reply to this conversation.",
        });
        feedback.hide();
        select_message(app, make_channel_message({id: 5, stream_id: 30, topic: "lunch"}));
        // As Zulip, Enter says nothing; r and @ say why.
        press_key(document.body, "Enter");
        expect(is_open(container)).toBe(false);
        flush();
        expect(feedback.current()).toBeUndefined();
        press_key(document.body, "@", {shiftKey: true});
        expect(is_open(container)).toBe(false);
        expect(feedback.current()?.title).toBe("Reply not allowed");
        feedback.hide();
    });

    it("disables the reply button where the user may not write", () => {
        const state = dm_state();
        state.channels[9]!.can_send_message_group = system_group_ids.nobody;
        state.realm.realm_direct_message_permission_group = system_group_ids.nobody;
        const button = (container: HTMLElement): HTMLButtonElement =>
            container.querySelector<HTMLButtonElement>(".compose-reply-button")!;
        const topic = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state, open: false});
        expect(button(topic.container).disabled).toBe(true);
        expect(button(topic.container).dataset["tooltip"]).toBe(
            "You do not have permission to post in this channel.",
        );
        topic.app.dispose();
        const search = mount(
            {
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "topic", operand: "lunch", negated: false},
                    {operator: "search", operand: "soup", negated: false},
                ],
            },
            {state, open: false},
        );
        expect(button(search.container).disabled).toBe(true);
        search.app.dispose();
        // Another channel can be picked where there is no topic yet.
        const channel = mount({kind: "channel", channel_id: 9}, {state, open: false});
        expect(button(channel.container).disabled).toBe(false);
        channel.app.dispose();
        const dm = mount({kind: "dm", user_ids: [8]}, {state, open: false});
        expect(button(dm.container).disabled).toBe(true);
        expect(button(dm.container).dataset["tooltip"]).toBe(
            "Direct messages are disabled in this organization.",
        );
    });

    it("replies in a channel the user is not subscribed to, offering to subscribe", () => {
        const state = make_app_state();
        state.unsubscribed_channels[30] = make_channel_info({
            stream_id: 30,
            name: "Rome",
        });
        const {container} = mount({kind: "topic", channel_id: 30, topic: "lunch"}, {state});
        expect(is_open(container)).toBe(true);
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe("Rome");
        expect(topic_input(container).value).toBe("lunch");
        expect(textarea(container).placeholder).toBe("Message #Rome > lunch");
        expect(banners(container)).toEqual([
            "You're not subscribed to this channel. You will not be notified if other users reply to your message.",
        ]);
    });

    it("opens the box for another channel from an archived channel's view", () => {
        const state = make_app_state();
        state.archived_channels[30] = make_channel({stream_id: 30, name: "Old", is_archived: true});
        const {container} = mount({kind: "channel", channel_id: 30}, {state, open: false});
        press_key(document.body, "r");
        expect(is_open(container)).toBe(true);
        expect(container.querySelector(".channel-picker-button")!.textContent).toBe(
            "Select a channel",
        );
    });

    it("enables the reply button again when the channel is unarchived", () => {
        const state = make_app_state();
        state.archived_channels[30] = make_channel({stream_id: 30, name: "Old", is_archived: true});
        const {container, app} = mount({kind: "channel", channel_id: 30}, {state, open: false});
        app.update((draft) => {
            const channel = draft.archived_channels[30]!;
            channel.is_archived = false;
            Reflect.deleteProperty(draft.archived_channels, 30);
            draft.channels[30] = make_channel({stream_id: 30, name: "Old"});
        });
        const button = container.querySelector<HTMLButtonElement>(".compose-reply-button")!;
        expect(button.disabled).toBe(false);
        expect(button.dataset["tooltip"]).toBe("Reply to selected message");
        expect(button.dataset["tooltipHotkey"]).toBe("R");
        click(container, ".compose-reply-button");
        expect(is_open(container)).toBe(true);
    });

    it("leaves Enter on buttons to the browser", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {open: false});
        const button = container.querySelector<HTMLButtonElement>(".compose-new-dm-button")!;
        button.focus();
        expect(press_key(button, "Enter").defaultPrevented).toBe(false);
        expect(is_open(container)).toBe(false);
    });

    it("leaves Enter, and r outside Inbox and Recent, to a view that is not a narrow", () => {
        const {container, app} = mount(undefined, {open: false});
        select_message(app, make_channel_message({id: 5}));
        expect(press_key(document.body, "Enter").defaultPrevented).toBe(false);
        expect(is_open(container)).toBe(false);
        expect(container.querySelector(".compose-reply-button")!.textContent).toBe(
            "Compose message",
        );
        // Other views, such as Drafts, leave r alone.
        expect(press_key(document.body, "r").defaultPrevented).toBe(false);
        expect(is_open(container)).toBe(false);
        // In Inbox and Recent conversations, r with no focused row
        // opens an empty box, as the web app's respond_to_message.
        view_reply_target(app.state).take();
        expect(press_key(document.body, "r").defaultPrevented).toBe(true);
        expect(container.querySelector(".channel-picker-name")).toBeNull();
        expect(topic_input(container).value).toBe("");
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(container.querySelector(".channel-picker-name")).toBeNull();
        expect(topic_input(container).value).toBe("");
    });
});

describe("recipient fields", () => {
    function picker_popover(container: HTMLElement): HTMLElement {
        return container.querySelector<HTMLElement>(".channel-picker-popover")!;
    }

    it("picks a channel from the picker", () => {
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        picker_popover(container).showPopover();
        flush();
        expect(options(container)).toEqual(["Direct message", "Denmark", "Verona"]);
        container.querySelectorAll<HTMLElement>('[role="option"]')[2]!.click();
        flush();
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("Verona");
        expect(document.activeElement).toBe(topic_input(container));
        expect(topic_input(container).value).toBe("lunch");
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([
            ["send_message", {kind: "channel", channel_id: 10, topic: "lunch"}, "Hi"],
        ]);
    });

    it("leaves the recipient row alone as the user types", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        picker_popover(container).showPopover();
        flush();
        const option = container.querySelector(".channel-picker-option");
        expect(option).not.toBeNull();
        type(textarea(container), "Hi");
        expect(container.querySelector(".channel-picker-option")).toBe(option);
    });

    it("switches to a direct message from the picker, and back", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        picker_popover(container).showPopover();
        flush();
        container.querySelector<HTMLElement>('[role="option"]')!.click();
        flush();
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("DM");
        expect(topic_input(container)).toBeNull();
        expect(document.activeElement).toBe(dm_input(container));
        expect(textarea(container).placeholder).toBe("Compose your message here");

        picker_popover(container).showPopover();
        flush();
        container.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
        flush();
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("Denmark");
        expect(document.activeElement).toBe(topic_input(container));
    });

    it("lists direct messages last where no one may send them", () => {
        const state = make_app_state();
        state.realm.realm_direct_message_permission_group = system_group_ids.nobody;
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        picker_popover(container).showPopover();
        flush();
        expect(options(container)).toEqual(["Denmark", "Verona", "Direct message"]);
    });

    it("adds and removes direct message recipients", () => {
        const {container, calls} = mount({kind: "dm", user_ids: [8]});
        type(dm_input(container), "othello");
        press_key(dm_input(container), "Enter");
        expect(pills(container)).toEqual(["King Hamlet", "Othello, the Moor of Venice"]);
        press_key(dm_input(container), "Backspace");
        press_key(document.activeElement!, "Backspace");
        expect(pills(container)).toEqual(["King Hamlet"]);
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([["send_message", {kind: "dm", user_ids: [8]}, "Hi"]]);
    });

    it("switches to a direct message with a person from the topic field", () => {
        const state = dm_state();
        state.messages[5] = make_channel_message({id: 5, sender_id: 8});
        state.narrows["topic:9:lunch"] = {
            message_ids: [5],
            found_oldest: true,
            found_newest: true,
            loading: false,
            failed: false,
        };
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        topic_input(container).focus();
        type(topic_input(container), "king");
        expect(options(container)).toEqual(["King HamletDM"]);
        press_key(topic_input(container), "Enter");
        expect(pills(container)).toEqual(["King Hamlet"]);
        expect(container.querySelector(".channel-picker-name")!.textContent).toBe("DM");
        expect(document.activeElement).toBe(textarea(container));
    });
});

describe("typeahead", () => {
    it("picks a mention with Enter instead of sending", () => {
        const state = dm_state();
        state.user_settings.enter_sends = true;
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        const field = textarea(container);
        type(field, "Hi @King");
        expect(options(container)).toEqual(["King Hamlet"]);
        expect(field.getAttribute("aria-activedescendant")).toBe(
            container.querySelector(':scope .compose-typeahead [role="option"]')!.id,
        );
        expect(press_enter(field).defaultPrevented).toBe(true);
        expect(field.value).toBe("Hi @**King Hamlet** ");
        const sends = (): unknown[][] => calls.filter(([name]) => name === "send_message");
        expect(sends()).toEqual([]);
        press_enter(field);
        expect(sends()).toEqual([
            [
                "send_message",
                {kind: "channel", channel_id: 9, topic: "lunch"},
                "Hi @**King Hamlet**",
            ],
        ]);
    });

    it("closes its list on Esc, and the box on the next", () => {
        const {container} = mount({kind: "dm", user_ids: [8]});
        const field = textarea(container);
        type(field, "@oth");
        expect(options(container)).toEqual(["Othello, the Moor of Venice"]);
        press_key(field, "Escape");
        expect(options(container)).toEqual([]);
        expect(is_open(container)).toBe(true);
        press_key(field, "Escape");
        expect(is_open(container)).toBe(false);
    });
});

describe("toolbar", () => {
    const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "greetings"};

    function show_formatting(container: HTMLElement): void {
        click(container, ".compose-formatting-toggle");
    }

    function select(field: HTMLTextAreaElement, start: number, end: number): void {
        field.setSelectionRange(start, end);
    }

    it("formats the selection with a button", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "hello world");
        show_formatting(container);
        select(textarea(container), 6, 11);
        click(container, '[data-format-type="bold"]');
        expect(textarea(container).value).toBe("hello **world**");
        expect(textarea(container).selectionStart).toBe(8);
        expect(textarea(container).selectionEnd).toBe(13);
    });

    it("shows the formatting buttons with Aa, and remembers that", () => {
        const {container} = mount(topic_narrow);
        const bold = (): Element | null => container.querySelector('[data-format-type="bold"]');
        const toggle = container.querySelector<HTMLElement>(".compose-formatting-toggle")!;
        expect(bold()).toBeNull();
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        show_formatting(container);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(bold()).not.toBeNull();
        show_formatting(container);
        expect(bold()).toBeNull();
        cleanup?.();
        document.body.replaceChildren();
        expect(mount(topic_narrow).container.querySelector('[data-format-type="bold"]')).toBeNull();
    });

    it("has all its buttons in the tab order", () => {
        const {container} = mount(topic_narrow);
        show_formatting(container);
        const buttons = [
            ...container.querySelectorAll<HTMLButtonElement>(".compose-toolbar-button"),
        ];
        expect(buttons.length).toBeGreaterThan(10);
        expect(buttons.every((button) => button.tabIndex === 0)).toBe(true);
    });

    it("opens the message formatting help, as the web app's ? button", () => {
        const {container, app} = mount(topic_narrow);
        show_formatting(container);
        const button = container.querySelector<HTMLButtonElement>(".compose-help-button")!;
        expect(button.getAttribute("aria-label")).toBe("Message formatting");
        button.click();
        flush();
        expect(info_overlay(app.state).tab()).toBe("message-formatting");
    });

    it("keeps the formatted text as the draft content", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "hi");
        show_formatting(container);
        select(textarea(container), 0, 2);
        click(container, '[data-format-type="code"]');
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(textarea(container).value).toBe("`hi` ");
    });

    it("formats with keyboard shortcuts", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "word");
        select(textarea(container), 0, 4);
        const event = press_key(textarea(container), "i", {ctrlKey: true});
        expect(event.defaultPrevented).toBe(true);
        expect(textarea(container).value).toBe("*word*");
        press_key(textarea(container), "l", {ctrlKey: true, shiftKey: true});
        // The selection is the word inside the italic syntax.
        expect(textarea(container).value).toBe("*[word](url)*");
    });

    it("leaves other shortcuts to the browser", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "word");
        const event = press_key(textarea(container), "i", {ctrlKey: true, shiftKey: true});
        expect(event.defaultPrevented).toBe(false);
        expect(textarea(container).value).toBe("word");
    });

    it("labels the buttons with their shortcuts", () => {
        const {container} = mount(topic_narrow);
        show_formatting(container);
        const bold = container.querySelector('[data-format-type="bold"]')!;
        expect(bold.getAttribute("aria-label")).toBe("Bold");
        expect(bold.getAttribute("aria-keyshortcuts")).toMatch(/^(Control|Meta)\+B$/);
        expect(
            container
                .querySelector('[data-format-type="quote"]')!
                .hasAttribute("aria-keyshortcuts"),
        ).toBe(false);
    });

    it("types a colon from the emoji button without a picker", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "hi ");
        select(textarea(container), 3, 3);
        click(container, ".compose-emoji-button");
        expect(textarea(container).value).toBe("hi :");
        expect(textarea(container).selectionStart).toBe(4);
    });

    it("starts a mention from its button, after a space", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "ask them");
        select(textarea(container), 3, 3);
        click(container, ".compose-mention-button");
        expect(textarea(container).value).toBe("ask @ them");
        expect(textarea(container).selectionStart).toBe(5);
        select(textarea(container), 0, 3);
        click(container, ".compose-mention-button");
        expect(textarea(container).value).toBe("@ @ them");
    });

    it("inserts the emoji that a picker chooses", () => {
        const contexts: EmojiButtonContext[] = [];
        const {container} = mount(topic_narrow, {
            on_emoji_button(context) {
                contexts.push(context);
            },
        });
        type(textarea(container), "hi");
        select(textarea(container), 2, 2);
        click(container, ".compose-emoji-button");
        expect(contexts[0]?.anchor).toBe(container.querySelector(".compose-emoji-button"));
        contexts[0]?.insert_emoji("smile");
        flush();
        expect(textarea(container).value).toBe("hi :smile: ");
    });

    it("inserts a global time at the cursor", () => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(new Date(2026, 11, 1, 19, 42));
        const {container} = mount(topic_narrow);
        type(textarea(container), "meet at");
        select(textarea(container), 7, 7);
        use_tool("compose-time-item", container);
        pick_day("2026-12-24");
        picker_submit().click();
        flush();
        expect(textarea(container).value).toBe(
            `meet at ${global_time_syntax(new Date(2026, 11, 24, 19, 0))}`,
        );
        expect(document.activeElement).toBe(textarea(container));
        vi.useRealTimers();
    });

    it("moves between buttons with arrow keys", () => {
        const {container} = mount(topic_narrow);
        const toolbar = container.querySelector<HTMLElement>('[role="toolbar"]')!;
        const buttons = [...toolbar.querySelectorAll("button")];
        buttons[0]!.focus();
        press_key(buttons[0]!, "ArrowRight");
        expect(document.activeElement).toBe(buttons[1]);
        press_key(buttons[1]!, "End");
        expect(document.activeElement).toBe(buttons.at(-1));
        press_key(buttons.at(-1)!, "ArrowRight");
        expect(document.activeElement).toBe(buttons[0]);
        press_key(buttons[0]!, "ArrowLeft");
        expect(document.activeElement).toBe(buttons.at(-1));
        press_key(buttons.at(-1)!, "Home");
        expect(document.activeElement).toBe(buttons[0]);
        const other = press_key(buttons[0]!, "a");
        expect(other.defaultPrevented).toBe(false);
    });

    it("leaves the arrow keys in the + menu to the menu", () => {
        const {container} = mount(topic_narrow);
        const poll = add_menu_item("compose-add-poll-item", container)!;
        poll.focus();
        press_key(poll, "End");
        expect(document.activeElement?.closest(".compose-add-menu")).not.toBeNull();
        press_key(document.activeElement!, "Home");
        expect(document.activeElement?.closest(".compose-add-menu")).not.toBeNull();
    });
});

describe("poll and to-do list buttons", () => {
    const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "plans"};

    beforeEach(() => {
        stub_dialog_api();
    });

    function dialog(): HTMLDialogElement | null {
        return document.querySelector(".compose-widget-dialog");
    }

    function fill(input: HTMLInputElement, value: string): void {
        input.value = value;
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    }

    function row_inputs(selector = ".compose-widget-row-input"): HTMLInputElement[] {
        return [...dialog()!.querySelectorAll<HTMLInputElement>(selector)];
    }

    it("adds a poll from its dialog", () => {
        const {container, calls} = mount(topic_narrow);
        use_tool("compose-add-poll-item", container);
        expect(dialog()?.open).toBe(true);
        expect(dialog()!.querySelector("h2")!.textContent).toBe("Create a poll");
        const submit = dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!;
        expect(submit.disabled).toBe(true);
        expect(submit.dataset["tooltip"]).toBe("Please enter a question.");
        fill(dialog()!.querySelector(".compose-widget-heading-input")!, "Lunch?");
        expect(submit.disabled).toBe(false);
        expect(submit.dataset["tooltip"]).toBeUndefined();
        expect(row_inputs()).toHaveLength(3);
        fill(row_inputs()[0]!, "Pizza");
        // Typing in the last row adds another; the typed row keeps
        // its field.
        const last = row_inputs()[2]!;
        fill(last, "Tacos");
        expect(row_inputs()).toHaveLength(4);
        expect(row_inputs()[2]).toBe(last);
        submit.click();
        flush();
        expect(dialog()).toBeNull();
        expect(textarea(container).value).toBe("/poll Lunch?\nPizza\nTacos ");
        expect(document.activeElement).toBe(textarea(container));
        expect(calls.some((call) => call[0] === "send_message")).toBe(false);
    });

    it("adds a to-do list from its dialog", () => {
        const {container} = mount(topic_narrow);
        use_tool("compose-add-todo-item", container);
        const title = dialog()!.querySelector<HTMLInputElement>(".compose-widget-heading-input")!;
        expect(title.value).toBe("Task list");
        const description = row_inputs(".compose-widget-row-description")[0]!;
        expect(description.disabled).toBe(true);
        expect(description.dataset["tooltip"]).toBe("Enter a task before adding a description.");
        fill(row_inputs()[0]!, "Write docs");
        expect(description.disabled).toBe(false);
        expect(description.dataset["tooltip"]).toBeUndefined();
        fill(description, "for users");
        fill(row_inputs()[1]!, "Ship");
        // A task's delete button removes it.
        dialog()!.querySelectorAll<HTMLButtonElement>(".compose-widget-row-delete")[1]!.click();
        flush();
        fill(row_inputs()[1]!, "Celebrate");
        dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
        flush();
        expect(textarea(container).value).toBe(
            "/todo Task list\nWrite docs: for users\nCelebrate ",
        );
    });

    it("goes from field to field with Tab, past the handles last", () => {
        const {container} = mount(topic_narrow);
        use_tool("compose-add-poll-item", container);
        fill(row_inputs()[0]!, "Soup");
        const row = dialog()!.querySelector(".compose-widget-row")!;
        expect([...row.children].map((element) => element.classList[0])).toEqual([
            "field-input",
            "icon-button",
            "row-move-handle",
        ]);
    });

    it("puts options in another order, with the empty row last", () => {
        const {container} = mount(topic_narrow);
        use_tool("compose-add-poll-item", container);
        fill(dialog()!.querySelector(".compose-widget-heading-input")!, "Lunch?");
        for (const [index, option] of ["Pizza", "Tacos", "Soup"].entries()) {
            fill(row_inputs()[index]!, option);
        }
        const pizza = row_inputs()[0]!;
        const handles = (): HTMLButtonElement[] => [
            ...dialog()!.querySelectorAll<HTMLButtonElement>(".row-move-handle"),
        ];
        expect(handles()).toHaveLength(3);
        handles()[0]!.dispatchEvent(
            new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}),
        );
        flush();
        expect(row_inputs().map((input) => input.value)).toEqual(["Tacos", "Pizza", "Soup", ""]);
        expect(row_inputs()[1]).toBe(pizza);
        // Dragged past the others, onto the empty row.
        handles()[0]!.dispatchEvent(
            Object.assign(new Event("dragstart", {bubbles: true}), {dataTransfer: null}),
        );
        flush();
        const rows = dialog()!.querySelectorAll(".compose-widget-row");
        expect(rows[0]!.matches("[data-movable-row='dragged']")).toBe(true);
        // jsdom has no layout: every row's middle is at 0.
        rows[2]!.dispatchEvent(new MouseEvent("dragover", {bubbles: true, clientY: 1}));
        flush();
        rows[3]!.dispatchEvent(new MouseEvent("dragover", {bubbles: true, clientY: 1}));
        flush();
        rows[3]!.dispatchEvent(new MouseEvent("drop", {bubbles: true}));
        flush();
        dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
        flush();
        expect(textarea(container).value).toBe("/poll Lunch?\nPizza\nSoup\nTacos ");
    });

    it("asks for a task's title where it has only a description", () => {
        const {container} = mount(topic_narrow);
        use_tool("compose-add-todo-item", container);
        fill(row_inputs()[0]!, "A");
        fill(row_inputs(".compose-widget-row-description")[0]!, "details");
        fill(row_inputs()[0]!, "");
        dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
        flush();
        expect(dialog()!.querySelector(".dialog-error")!.textContent).toBe(
            "Please enter task title.",
        );
        expect(textarea(container).value).toBe("");
    });

    it("works only in an empty box", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "Some text");
        const button = add_menu_item("compose-add-poll-item", container)!;
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(button.textContent).toBe("Poll");
        expect(button.getAttribute("aria-label")).toBe("Add poll");
        expect(button.dataset["tooltipNote"]).toBe("A poll must be an entire message.");
        button.click();
        flush();
        expect(dialog()).toBeNull();
    });

    it("closes on Esc and Cancel, leaving the box open", () => {
        const {container} = mount(topic_narrow);
        use_tool("compose-add-poll-item", container);
        press_esc_in_dialog(dialog()!);
        expect(dialog()).toBeNull();
        expect(is_open(container)).toBe(true);
        use_tool("compose-add-poll-item", container);
        [...dialog()!.querySelectorAll<HTMLButtonElement>("button")]
            .find((button) => button.textContent === "Cancel")!
            .click();
        flush();
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(textarea(container));
    });
});

describe("preview", () => {
    const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "greetings"};

    function preview(container: HTMLElement): HTMLElement | null {
        return container.querySelector(".compose-preview");
    }

    it("leaves Enter to the links and buttons of a message in it", async () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "**hi**");
        click(container, ".compose-formatting-toggle");
        click(container, ".compose-preview-button");
        await new Promise((resolve) => setTimeout(resolve, 0));
        const link = document.createElement("a");
        preview(container)!.append(link);
        expect(press_key(link, "Enter").defaultPrevented).toBe(false);
        expect(preview(container)).not.toBeNull();
        expect(press_key(preview(container)!, "Enter").defaultPrevented).toBe(true);
    });

    it("shows the server's rendering in place of the textarea", async () => {
        const {container, calls} = mount(topic_narrow);
        type(textarea(container), "**hi**");
        click(container, ".compose-formatting-toggle");
        click(container, ".compose-preview-button");
        expect(preview(container)?.getAttribute("aria-busy")).toBe("true");
        expect(textarea(container).hidden).toBe(true);
        expect(
            container.querySelector('.compose-preview-button[aria-pressed="true"]'),
        ).not.toBeNull();
        expect(
            container.querySelector<HTMLButtonElement>('[data-format-type="bold"]')!.disabled,
        ).toBe(true);
        expect(document.activeElement).toBe(container.querySelector(".compose-preview-button"));
        await settle();
        expect(calls).toContainEqual(["render_message", "**hi**"]);
        expect(preview(container)?.querySelector(".rendered-markdown")?.innerHTML).toBe(
            "<p>**hi**</p>",
        );
        expect(preview(container)?.hasAttribute("aria-busy")).toBe(false);

        click(container, ".compose-preview-button");
        expect(preview(container)).toBeNull();
        expect(textarea(container).hidden).toBe(false);
        expect(document.activeElement).toBe(textarea(container));
    });

    it("shows a local rendering, or a loading message, until the server's", async () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "*hi*");
        click(container, ".compose-preview-button");
        expect(preview(container)?.querySelector(".rendered-markdown")?.innerHTML).toBe(
            "<p><em>hi</em></p>",
        );
        expect(preview(container)?.getAttribute("aria-busy")).toBe("true");
        expect(
            container.querySelector(".compose-preview-button")!.getAttribute("data-tooltip"),
        ).toBe("Exit preview mode");
        await settle();
        expect(preview(container)?.querySelector(".rendered-markdown")?.innerHTML).toBe(
            "<p>*hi*</p>",
        );
        click(container, ".compose-preview-button");
        // Only the server renders slash commands.
        type(textarea(container), "/poll Lunch?");
        click(container, ".compose-preview-button");
        expect(preview(container)?.querySelector(".compose-preview-loading")?.textContent).toBe(
            "Loading…",
        );
    });

    it("sends with Ctrl+Enter from the preview's button, or with nothing focused", () => {
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        for (const focus_button of [true, false]) {
            type(textarea(container), "Hi");
            click(container, ".compose-preview-button");
            const button = container.querySelector<HTMLElement>(".compose-preview-button")!;
            expect(document.activeElement).toBe(button);
            press_enter(focus_button ? button : document.body, {ctrlKey: true});
            flush();
            expect(preview(container)).toBeNull();
            expect(textarea(container).value).toBe("");
        }
        expect(calls.filter((call) => call[0] === "send_message")).toHaveLength(2);
    });

    it("focuses the message once it shows again after sending", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        type(textarea(container), "Hi");
        click(container, ".compose-preview-button");
        // jsdom focuses hidden elements too, unlike browsers.
        const hidden_at_focus: boolean[] = [];
        textarea(container).addEventListener("focus", () => {
            hidden_at_focus.push(textarea(container).closest("[hidden]") !== null);
        });
        press_enter(container.querySelector(".compose-preview-button")!, {ctrlKey: true});
        expect(hidden_at_focus).toEqual([false]);
    });

    it("goes back to the message with Enter when nothing has the focus", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        type(textarea(container), "Hi");
        click(container, ".compose-preview-button");
        container.querySelector<HTMLElement>(".compose-preview-button")!.blur();
        press_enter(document.body);
        flush();
        expect(preview(container)).toBeNull();
        expect(document.activeElement).toBe(textarea(container));
    });

    it("shows previews of websites when the server has fetched them", async () => {
        const {container, app} = mount(topic_narrow);
        const embed = (content: string, title: string): void => {
            app.update((draft) => {
                draft.url_embed_preview = {content, rendered_content: `<p>${title}</p>`};
            });
        };
        const link = "https://example.com/";
        embed(link, "Old");
        type(textarea(container), link);
        click(container, ".compose-preview-button");
        await settle();
        // Those from before this rendering are not newer than it.
        expect(preview(container)?.textContent).toBe(link);
        embed("something else", "Other");
        expect(preview(container)?.textContent).toBe(link);
        embed(link, "Example Domain");
        expect(preview(container)?.textContent).toBe("Example Domain");
    });

    it("starts a /me message with the user's name", async () => {
        const state = dm_state();
        state.users[state.current_user_id]!.full_name = "Iago <3";
        const {container} = mount(topic_narrow, {state});
        type(textarea(container), "/me waves");
        click(container, ".compose-preview-button");
        await settle();
        expect(preview(container)?.querySelector(".rendered-markdown")?.innerHTML).toBe(
            "<p><strong>Iago &lt;3</strong> waves</p>",
        );
    });

    it("shows a new image once its thumbnail is ready", async () => {
        const actions = make_fake_actions();
        const link = '<a href="/user_uploads/2/ab/cat.png">';
        const renderings = [
            `${link}<img class="image-loading-placeholder" src="/static/loader.svg"></a>`,
            "ready",
        ];
        actions.render_message = async () => {
            await Promise.resolve();
            return renderings.shift()!;
        };
        const {container, calls} = mount(topic_narrow, {actions});
        type(textarea(container), "[cat.png](/user_uploads/2/ab/cat.png)");
        click(container, ".compose-preview-button");
        await vi.waitFor(() => {
            expect(preview(container)?.textContent).toBe("ready");
        });
        expect(calls).toContainEqual(["has_thumbnail", "2/ab/cat.png"]);
        expect(renderings).toEqual([]);
    });

    it("keeps the height of the text", () => {
        const {container} = mount(topic_narrow);
        const textarea = container.querySelector(".compose-textarea")!;
        Object.defineProperty(textarea, "offsetHeight", {value: 165});
        click(container, ".compose-preview-button");
        expect(preview(container)?.style.getPropertyValue("--message-text-height")).toBe("165px");
    });

    it("has nothing to preview for an empty message", () => {
        const {container, calls} = mount(topic_narrow);
        click(container, ".compose-preview-button");
        expect(preview(container)?.textContent).toBe("Nothing to preview");
        expect(calls.some((call) => call[0] === "render_message")).toBe(false);
    });

    it("says when the preview failed", async () => {
        const actions = make_fake_actions();
        actions.render_message = async () => {
            await Promise.resolve();
            throw new Error("offline");
        };
        const {container} = mount(topic_narrow, {actions});
        type(textarea(container), "hi");
        click(container, ".compose-preview-button");
        await settle();
        expect(preview(container)?.textContent).toBe("Failed to generate preview");
    });

    it("ignores a rendering that arrives after preview mode ended", async () => {
        const actions = make_fake_actions();
        const pending: ((html: string) => void)[] = [];
        actions.render_message = async () =>
            new Promise((resolve) => {
                pending.push(resolve);
            });
        const {container} = mount(topic_narrow, {actions});
        type(textarea(container), "one");
        click(container, ".compose-preview-button");
        click(container, ".compose-preview-button");
        click(container, ".compose-preview-button");
        pending[0]?.("<p>stale</p>");
        await settle();
        expect(preview(container)?.getAttribute("aria-busy")).toBe("true");
        pending[1]?.("<p>fresh</p>");
        await settle();
        expect(preview(container)?.textContent).toBe("fresh");
    });

    it("toggles with Alt+P", () => {
        const {container} = mount(topic_narrow);
        press_key(window, "p", {altKey: true, code: "KeyP"});
        expect(preview(container)).not.toBeNull();
        press_key(window, "p", {altKey: true, code: "KeyP"});
        expect(preview(container)).toBeNull();
    });

    it("sends or edits on Enter, by the enter_sends setting", async () => {
        const state = make_app_state();
        state.user_settings.enter_sends = false;
        const {container, calls} = mount(topic_narrow, {state});
        type(textarea(container), "hello");
        click(container, ".compose-preview-button");
        press_enter(preview(container)!);
        expect(preview(container)).toBeNull();
        click(container, ".compose-preview-button");
        press_enter(preview(container)!, {ctrlKey: true});
        await settle();
        expect(calls).toContainEqual([
            "send_message",
            {kind: "channel", channel_id: 9, topic: "greetings"},
            "hello",
        ]);
        expect(preview(container)).toBeNull();
    });

    it("ends when the box closes", () => {
        const {container} = mount(topic_narrow);
        click(container, ".compose-preview-button");
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(preview(container)).toBeNull();
    });

    it("ends when the narrow changes the recipient", () => {
        const {container, set_narrow} = mount(topic_narrow);
        click(container, ".compose-preview-button");
        set_narrow({kind: "dm", user_ids: [11]});
        expect(is_open(container)).toBe(true);
        expect(preview(container)).toBeNull();
        expect(textarea(container).hidden).toBe(false);
    });

    it("ends when the narrow closes the box", () => {
        const {container, set_narrow} = mount(topic_narrow);
        click(container, ".compose-preview-button");
        set_narrow({kind: "channel", channel_id: 9});
        expect(is_open(container)).toBe(false);
        set_narrow({kind: "dm", user_ids: [11]});
        expect(preview(container)).toBeNull();
    });
});

describe("enter_sends menu", () => {
    it("changes the setting and returns to the message", () => {
        const state = make_app_state();
        state.user_settings.enter_sends = false;
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        click(container, ".compose-send-options");
        click(document.body, '[role="menuitemradio"]');
        expect(calls).toContainEqual(["change_settings", {enter_sends: true}]);
        expect(document.activeElement).toBe(textarea(container));
    });

    it("keeps going when the change fails", async () => {
        const actions = make_fake_actions();
        actions.change_settings = async () => {
            await Promise.resolve();
            throw new Error("offline");
        };
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {actions});
        click(container, ".compose-send-options");
        click(document.body, '[role="menuitemradio"] + [role="menuitemradio"]');
        await settle();
        expect(is_open(container)).toBe(true);
    });

    it("saves a draft and starts a new message, once there is one to save", () => {
        const {container} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        const new_message_item = (): HTMLElement | undefined =>
            [...document.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
                (item) => item.textContent === "Save draft and start a new message",
            );
        click(container, ".compose-send-options");
        expect(new_message_item()).toBeUndefined();
        type(textarea(container), "Later");
        new_message_item()!.click();
        flush();
        expect(textarea(container).value).toBe("");
        expect(document.activeElement).toBe(textarea(container));
        expect(new_message_item()).toBeUndefined();
        expect(container.querySelector(".compose-drafts-link")?.textContent).toContain("1");
    });
});

describe("uploads", () => {
    const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "files"};

    // Uploads that the test finishes, by file name.
    function pending_uploads(): {
        actions: ReturnType<typeof make_fake_actions>;
        finish: (name: string, result?: {url: string; filename: string}) => void;
        fail: (name: string, error: Error) => void;
        progress: (name: string, fraction: number) => void;
        signals: Map<string, AbortSignal>;
    } {
        const actions = make_fake_actions();
        const resolvers = new Map<string, PromiseWithResolvers<{url: string; filename: string}>>();
        const progress_callbacks = new Map<string, (fraction: number) => void>();
        const signals = new Map<string, AbortSignal>();
        actions.upload_file = async (file, options) => {
            const resolver = Promise.withResolvers<{url: string; filename: string}>();
            resolvers.set(file.name, resolver);
            if (options.on_progress !== undefined) {
                progress_callbacks.set(file.name, options.on_progress);
            }
            if (options.signal !== undefined) {
                signals.set(file.name, options.signal);
                options.signal.addEventListener("abort", () => {
                    resolver.reject(new DOMException("canceled", "AbortError"));
                });
            }
            return resolver.promise;
        };
        return {
            actions,
            signals,
            finish(name, result) {
                resolvers
                    .get(name)
                    ?.resolve(result ?? {url: `/user_uploads/2/ab/${name}`, filename: name});
            },
            fail(name, error) {
                resolvers.get(name)?.reject(error);
            },
            progress(name, fraction) {
                progress_callbacks.get(name)?.(fraction);
                flush();
            },
        };
    }

    function choose_files(container: HTMLElement, files: File[]): void {
        const input = container.querySelector<HTMLInputElement>(".compose-file-input")!;
        Object.defineProperty(input, "files", {value: files, configurable: true});
        input.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
    }

    // jsdom has no DataTransfer, so the events carry a stand-in.
    function transfer(options: {files?: File[]; text?: string; folder?: boolean}): {
        files: File[];
        types: string[];
        items: {kind: string; webkitGetAsEntry: () => {isDirectory: boolean; name: string}}[];
        getData: (format: string) => string;
    } {
        const files = options.files ?? [];
        return {
            files,
            getData: (format) => (format === "text" ? (options.text ?? "") : ""),
            types: [
                ...(files.length > 0 ? ["Files"] : []),
                ...(options.text === undefined ? [] : ["text/plain"]),
            ],
            items: files.map(({name}) => ({
                kind: "file",
                webkitGetAsEntry: () => ({isDirectory: options.folder === true, name}),
            })),
        };
    }

    function dispatch(
        target: EventTarget,
        type: string,
        data: ReturnType<typeof transfer> | null,
    ): Event {
        const event = new Event(type, {bubbles: true, cancelable: true});
        Object.defineProperty(event, type === "paste" ? "clipboardData" : "dataTransfer", {
            value: data,
        });
        target.dispatchEvent(event);
        flush();
        return event;
    }

    const text_file = (name = "notes.txt", size = 5): File =>
        new File(["x".repeat(size)], name, {type: "text/plain"});

    it("uploads a chosen file into the message", async () => {
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {actions: uploads.actions});
        type(textarea(container), "See");
        choose_files(container, [text_file()]);
        expect(field_with_files(container)).toBe("See\n‹notes.txt›\n");
        expect(chip_texts(container)).toEqual(["notes.txt0%"]);
        uploads.progress("notes.txt", 0.5);
        expect(chip_texts(container)).toEqual(["notes.txt50%"]);
        expect(container.querySelector('[role="progressbar"]')!.getAttribute("aria-valuenow")).toBe(
            "50",
        );
        uploads.finish("notes.txt");
        await settle();
        expect(field_with_files(container)).toBe("See\n‹notes.txt›\n");
        expect(chip_texts(container)).toEqual(["notes.txt"]);
        click(container, ".compose-send-button");
        expect(uploads.actions.calls).toContainEqual([
            "send_message",
            expect.anything(),
            "See\n[notes.txt](/user_uploads/2/ab/notes.txt)",
        ]);
        expect(textarea(container).value).toBe("");
        expect(chip_texts(container)).toEqual([]);
    });

    it("goes on asking about a long paste when an upload ends", async () => {
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {actions: uploads.actions});
        choose_files(container, [text_file()]);
        const text = "word ".repeat(3000);
        dispatch(textarea(container), "paste", transfer({text}));
        await settle();
        const question = "Paste text directly or convert to a file?";
        expect(banners(container)).toEqual([question]);
        const paste_button = document.activeElement;
        expect(paste_button?.textContent).toBe("Paste");

        uploads.finish("notes.txt");
        await settle();
        expect(chip_texts(container)).toEqual(["notes.txt"]);
        expect(banners(container)).toEqual([question]);
        expect(document.activeElement).toBe(paste_button);

        // Nor when the user adds files or writes on, as the text is not
        // in the message yet.
        choose_files(container, [text_file("more.txt")]);
        type(textarea(container), `${textarea(container).value}Log: `);
        expect(chip_texts(container)).toEqual(["notes.txt", "more.txt0%"]);
        expect(banners(container)).toEqual([question]);
        click(container, ".compose-banner-paste-button");
        expect(textarea(container).value).toMatch(new RegExp(`Log: ${text}$`));
        expect(banners(container)).toEqual([]);
    });

    it("keeps what was typed when pasted text becomes a file", async () => {
        const {container} = mount(topic_narrow, {actions: pending_uploads().actions});
        dispatch(textarea(container), "paste", transfer({text: "word ".repeat(3000)}));
        await settle();
        type(textarea(container), "See");
        click(container, ".compose-banner-paste-button + button");
        expect(field_with_files(container)).toBe("See\n‹PastedText.txt›\n");
    });

    it("saves pasted text with the draft while it asks about it", async () => {
        const {container, app} = mount(topic_narrow);
        type(textarea(container), "See");
        const text = "word".repeat(3000);
        dispatch(textarea(container), "paste", transfer({text}));
        await settle();
        click(container, ".compose-close-button");
        const contents = Object.values(compose_drafts(app.state).get_all()).map(
            ({content}) => content,
        );
        expect(contents).toEqual([`See\n\n${text}`]);
        click(container, ".compose-reply-button");
        expect(textarea(container).value.trimEnd()).toBe(`See\n\n${text}`);
        expect(banners(container)).toEqual([]);
    });

    it("pastes text that waits for an answer before the next long text", async () => {
        const {container} = mount(topic_narrow);
        const first = "first ".repeat(1000);
        dispatch(textarea(container), "paste", transfer({text: first}));
        await settle();
        dispatch(textarea(container), "paste", transfer({text: "next ".repeat(2000)}));
        expect(textarea(container).value).toBe(first);
        expect(banners(container)).toEqual(["Paste text directly or convert to a file?"]);
    });

    it("opens the box for files dropped elsewhere in the app", () => {
        const {container, calls} = mount(topic_narrow, {open: false});
        expect(is_open(container)).toBe(false);
        // A drag from within the page, such as of an image, is not
        // an upload.
        document.body.dispatchEvent(new Event("dragstart", {bubbles: true}));
        const files = transfer({files: [text_file("dropped.txt")]});
        expect(dispatch(document.body, "drop", files).defaultPrevented).toBe(false);
        document.body.dispatchEvent(new Event("dragend", {bubbles: true}));
        expect(is_open(container)).toBe(false);
        // The dragged element can go before its drag ends.
        document.body.dispatchEvent(new Event("dragstart", {bubbles: true}));
        document.body.dispatchEvent(new Event("pointermove", {bubbles: true}));

        expect(dispatch(document.body, "dragover", files).defaultPrevented).toBe(true);
        expect(dispatch(document.body, "drop", files).defaultPrevented).toBe(true);
        expect(is_open(container)).toBe(true);
        expect(field_with_files(container)).toBe("‹dropped.txt›\n");
        expect(calls).toContainEqual(["upload_file", "dropped.txt"]);
        // A drop on the box uploads once.
        dispatch(container.querySelector(".compose-box")!, "drop", files);
        expect(calls.filter((call) => call[0] === "upload_file")).toHaveLength(2);
    });

    it("does not take files dropped on a dialog over the page", () => {
        const {container, calls} = mount(topic_narrow);
        const dialog = document.createElement("dialog");
        dialog.open = true;
        document.body.append(dialog);
        const files = {...transfer({files: [text_file("dropped.txt")]}), dropEffect: "copy"};
        // The browser must not open the file either.
        expect(dispatch(dialog, "dragover", files).defaultPrevented).toBe(true);
        expect(files.dropEffect).toBe("none");
        expect(dispatch(dialog, "drop", files).defaultPrevented).toBe(true);
        dialog.remove();
        expect(textarea(container).value).toBe("");
        expect(calls.filter((call) => call[0] === "upload_file")).toEqual([]);
    });

    it("focuses the message for files dropped where it has no recipient yet", () => {
        const {container} = mount(undefined, {open: false});
        dispatch(document.body, "drop", transfer({files: [text_file()]}));
        flush();
        expect(field_with_files(container)).toBe("‹notes.txt›\n");
        expect(document.activeElement).toBe(textarea(container));
    });

    it("embeds images", async () => {
        const state = make_app_state();
        state.realm.zulip_feature_level = 500;
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {state, actions: uploads.actions});
        choose_files(container, [new File(["x"], "cat.png", {type: "image/png"})]);
        uploads.finish("cat.png");
        await settle();
        click(container, ".compose-send-button");
        expect(uploads.actions.calls).toContainEqual([
            "send_message",
            expect.anything(),
            "![cat.png](/user_uploads/2/ab/cat.png)",
        ]);
    });

    it("stops an upload whose chip the user deletes, until it is back", async () => {
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {actions: uploads.actions});
        choose_files(container, [text_file()]);
        const with_file = textarea(container).value;
        type(textarea(container), "gone");
        expect(uploads.signals.get("notes.txt")?.aborted).toBe(true);
        await settle();
        expect(textarea(container).value).toBe("gone");
        expect(chip_texts(container)).toEqual([]);
        // As undoing does.
        type(textarea(container), with_file);
        expect(uploads.signals.get("notes.txt")?.aborted).toBe(false);
        expect(chip_texts(container)).toEqual(["notes.txt0%"]);
    });

    it("uploads pasted files", () => {
        const {container, calls} = mount(topic_narrow);
        const event = dispatch(
            textarea(container),
            "paste",
            transfer({files: [text_file("pasted.txt")]}),
        );
        expect(event.defaultPrevented).toBe(true);
        expect(calls).toContainEqual(["upload_file", "pasted.txt"]);
    });

    it("leaves pasted text to the browser", () => {
        const {container} = mount(topic_narrow);
        expect(
            dispatch(textarea(container), "paste", transfer({text: "hello"})).defaultPrevented,
        ).toBe(false);
        expect(dispatch(textarea(container), "paste", null).defaultPrevented).toBe(false);
    });

    it("links selected text to a pasted URL", () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "Read the docs");
        textarea(container).setSelectionRange(9, 13);
        const event = dispatch(
            textarea(container),
            "paste",
            transfer({text: "https://zulip.com/help"}),
        );
        expect(event.defaultPrevented).toBe(true);
        expect(textarea(container).value).toBe("Read the [docs](https://zulip.com/help)");
        expect(textarea(container).selectionStart).toBe(39);
        textarea(container).setSelectionRange(0, 4);
        expect(
            dispatch(textarea(container), "paste", transfer({text: "plain"})).defaultPrevented,
        ).toBe(false);
    });

    it("uploads dropped files, but not folders", () => {
        const {container, calls} = mount(topic_narrow);
        const form = container.querySelector<HTMLElement>(".compose-box")!;
        const files = transfer({files: [text_file("dropped.txt")]});
        expect(dispatch(form, "dragover", files).defaultPrevented).toBe(true);
        expect(form.classList.contains("compose-box-dragging-files")).toBe(true);
        dispatch(form, "dragleave", files);
        expect(form.classList.contains("compose-box-dragging-files")).toBe(false);
        expect(dispatch(form, "dragover", transfer({text: "x"})).defaultPrevented).toBe(false);
        expect(dispatch(form, "drop", transfer({text: "x"})).defaultPrevented).toBe(false);
        expect(dispatch(form, "drop", null).defaultPrevented).toBe(false);
        expect(dispatch(form, "drop", files).defaultPrevented).toBe(true);
        expect(calls).toContainEqual(["upload_file", "dropped.txt"]);

        dispatch(form, "drop", transfer({files: [text_file("folder")], folder: true}));
        expect(field_with_files(container)).toBe("‹dropped.txt›\n‹folder›\n");
        expect(problem_texts(container)).toEqual(["folder:Folders can't be addedChoose files"]);
        expect(calls).not.toContainEqual(["upload_file", "folder"]);
    });

    it("refuses files over the size limit", () => {
        const state = make_app_state();
        state.realm.max_file_upload_size_mib = 1;
        const {container, calls} = mount(topic_narrow, {state});
        choose_files(container, [text_file("big.zip", 1024 * 1024 + 1), text_file("ok.txt")]);
        expect(chip_texts(container)).toEqual(["big.zip", "ok.txt0%"]);
        expect(problem_texts(container)).toEqual([
            "big.zip:Too large: 1.1 MB, limit 1 MBChoose another",
        ]);
        expect(calls.filter((call) => call[0] === "upload_file")).toEqual([
            ["upload_file", "ok.txt"],
        ]);
        click(container, ".compose-file-chip-failed .compose-file-chip-remove");
        expect(chip_texts(container)).toEqual(["ok.txt0%"]);
        expect(problem_texts(container)).toEqual([]);
    });

    it("has no upload button where uploads are off", () => {
        const state = make_app_state();
        state.realm.max_file_upload_size_mib = 0;
        const {container, calls} = mount(topic_narrow, {state});
        expect(container.querySelector(".compose-upload-files-button")).toBeNull();
        expect(add_menu_item("compose-files-item", container)).toBeNull();
        dispatch(textarea(container), "paste", transfer({files: [text_file()]}));
        expect(problem_texts(container)).toEqual([
            "notes.txt:Your organization has turned uploads off",
        ]);
        expect(calls.some((call) => call[0] === "upload_file")).toBe(false);
    });

    it("shows why files did not upload, and sends the rest", async () => {
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {actions: uploads.actions});
        choose_files(container, [text_file("a.txt"), text_file("b.txt")]);
        uploads.fail(
            "a.txt",
            new ApiError({
                msg: "Upload would exceed your quota.",
                code: "BAD_REQUEST",
                http_status: 400,
            }),
        );
        uploads.fail("b.txt", new TypeError("Network error"));
        await settle();
        expect(field_with_files(container)).toBe("‹a.txt›\n‹b.txt›\n");
        expect(problem_texts(container)).toEqual([
            "a.txt:Upload would exceed your quota.Try again",
            "b.txt:Connection lost at 0%Try again",
        ]);
        // They are not in the message.
        type(textarea(container), `Here: ${textarea(container).value}`);
        expect(container.querySelector(".compose-send-button")!.textContent).toBe(
            "Send without 2 files",
        );
        click(container, ".message-problem-fix");
        expect(chip_texts(container)).toEqual(["a.txt0%", "b.txt"]);
        uploads.finish("a.txt");
        await settle();
        click(container, ".compose-send-button");
        expect(uploads.actions.calls).toContainEqual([
            "send_message",
            expect.anything(),
            "Here: [a.txt](/user_uploads/2/ab/a.txt)",
        ]);
    });

    it("cancels an upload", async () => {
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {actions: uploads.actions});
        type(textarea(container), "Here:");
        choose_files(container, [text_file()]);
        click(container, ".compose-file-chip-remove");
        await settle();
        expect(uploads.signals.get("notes.txt")?.aborted).toBe(true);
        expect(textarea(container).value).toBe("Here:\n");
        expect(chip_texts(container)).toEqual([]);
        expect(document.activeElement).toBe(textarea(container));
    });

    it("waits for uploads before sending", () => {
        const uploads = pending_uploads();
        const {container, calls} = mount(topic_narrow, {actions: uploads.actions});
        choose_files(container, [text_file()]);
        expect(container.querySelector(".compose-send-button-disabled")).not.toBeNull();
        click(container, ".compose-send-button");
        // The Send button says it, except to a screen reader.
        expect(hints(container)).toEqual([]);
        expect(content_description(container)).toBe(
            "Cannot send message while files are being uploaded.",
        );
        expect(calls.some((call) => call[0] === "send_message")).toBe(false);
    });

    it("cancels uploads when the box closes, keeping the draft clean", async () => {
        const uploads = pending_uploads();
        const {container} = mount(topic_narrow, {actions: uploads.actions});
        type(textarea(container), "Draft text");
        choose_files(container, [text_file()]);
        click(container, ".compose-close-button");
        await settle();
        expect(uploads.signals.get("notes.txt")?.aborted).toBe(true);
        click(container, ".compose-reply-button");
        expect(textarea(container).value).toBe("Draft text\n ");
        expect(chip_texts(container)).toEqual([]);
    });

    it("leaves preview mode to upload", () => {
        const {container} = mount(topic_narrow);
        click(container, ".compose-preview-button");
        expect(
            container.querySelector<HTMLButtonElement>(".compose-upload-files-button")!.disabled,
        ).toBe(true);
        dispatch(
            container.querySelector(".compose-box")!,
            "drop",
            transfer({files: [text_file()]}),
        );
        expect(container.querySelector(".compose-preview")).toBeNull();
        expect(field_with_files(container)).toBe("‹notes.txt›\n");
    });

    it("opens the file chooser from its button and from the + menu", () => {
        const {container} = mount(topic_narrow);
        const input = container.querySelector<HTMLInputElement>(".compose-file-input")!;
        let opened = 0;
        input.addEventListener("click", (event) => {
            opened += 1;
            event.preventDefault();
        });
        click(container, ".compose-upload-files-button");
        expect(opened).toBe(1);
        use_tool("compose-files-item", container);
        expect(opened).toBe(2);
        choose_files(container, []);
        expect(chip_texts(container)).toEqual([]);
    });
});

describe("typing notifications", () => {
    it("tells the recipients while the user types, and stops on send", async () => {
        const {container, typing_calls} = mount({kind: "dm", user_ids: [8]});
        type(textarea(container), "H");
        type(textarea(container), "Hi");
        expect(typing_calls).toEqual([[{type: "direct", user_ids: [8]}, "start"]]);
        press_enter(textarea(container), {ctrlKey: true});
        await settle();
        expect(typing_calls).toEqual([
            [{type: "direct", user_ids: [8]}, "start"],
            [{type: "direct", user_ids: [8]}, "stop"],
        ]);
    });

    it("stops when the text goes or the box closes", () => {
        const {container, typing_calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        const to = {type: "stream", stream_id: 9, topic: "lunch"};
        type(textarea(container), "a");
        type(textarea(container), "");
        type(textarea(container), "b");
        click(container, ".compose-close-button");
        expect(typing_calls).toEqual([
            [to, "start"],
            [to, "stop"],
            [to, "start"],
            [to, "stop"],
        ]);
    });

    it("stops when the box goes away", () => {
        const {container, typing_calls} = mount({kind: "dm", user_ids: [8]});
        type(textarea(container), "x");
        unmount();
        expect(typing_calls.at(-1)?.[1]).toBe("stop");
    });
});

it("focuses the field that code outside the box asked for", async () => {
    const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const [visible, set_visible] = createSignal(false);
    let app_state: AppState | undefined;
    const app = render_with_app(
        () => {
            app_state = use_app().state;
            return (
                <Show when={visible()}>
                    <ComposeBox narrow={lunch} />
                </Show>
            );
        },
        {state: dm_state()},
    );
    cleanup = app.dispose;
    const compose = compose_controller(app_state!);
    compose.start({message_type: "channel", trigger: "restore_draft", content: "Hi"}, lunch);
    compose.request_when_shown({kind: "focus", field: "content"});
    set_visible(true);
    flush();
    // The box takes the request once it has finished showing.
    await Promise.resolve();
    expect(textarea(app.container).value).toBe("Hi");
    expect(document.activeElement).toBe(textarea(app.container));

    textarea(app.container).blur();
    compose.request_when_shown({kind: "focus", field: "content"});
    expect(document.activeElement).toBe(textarea(app.container));
});

describe("scheduling", () => {
    const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

    beforeEach(() => {
        // Tuesday, Dec 1, 2026, 8:00 AM.
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(new Date(2026, 11, 1, 8));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const tomorrow_at_nine = new Date(2026, 11, 2, 9).getTime() / 1000;

    // Schedules the message for tomorrow at 9:00 AM from the menu.
    function schedule_tomorrow(container: HTMLElement): void {
        click(container, ".compose-send-options");
        click(document.body, '[role="menuitem"]');
        click(document.body, '[data-send-later-option="tomorrow_nine_am"]');
    }

    function banner_text(container: HTMLElement): string | undefined {
        return container.querySelector(".compose-schedule-banner-text")?.textContent;
    }

    // The card about the message that waits to be sent.
    function card_texts(container: HTMLElement): Record<string, string | null> | undefined {
        const card = container.querySelector(".waiting-message");
        if (card === null) {
            return undefined;
        }
        const part = (name: string): Element => card.querySelector(`:scope .${name}`)!;
        return {
            day: part("waiting-message-day").getAttribute("aria-label"),
            tile: part("waiting-message-day").textContent,
            title: part("waiting-message-title").textContent,
            content: part("waiting-message-content").textContent,
        };
    }

    // As the server's event does.
    function add_scheduled_message(app: ReturnType<typeof mount>["app"], timestamp: number): void {
        app.update((draft) => {
            draft.scheduled_messages[70] = make_scheduled_message({
                scheduled_message_id: 70,
                stream_id: 9,
                topic: "lunch",
                content: "Lunch **tomorrow**?",
                rendered_content: "<p>Lunch <strong>tomorrow</strong>?</p>",
                scheduled_delivery_timestamp: timestamp,
            });
        });
    }

    it("schedules the message, then empties the box", async () => {
        const {container, calls} = mount(topic_narrow);
        type(textarea(container), "Lunch tomorrow?\n");
        schedule_tomorrow(container);
        expect(calls).toContainEqual([
            "schedule_message",
            {kind: "channel", channel_id: 9, topic: "lunch"},
            "Lunch tomorrow?",
            tomorrow_at_nine,
        ]);
        await settle();
        expect(textarea(container).value).toBe("");
        expect(is_open(container)).toBe(true);
        expect(card_texts(container)).toEqual({
            day: "Wednesday, December 2, 2026",
            tile: "Wed2",
            title: "Goes out at 9:00 AM",
            content: "Lunch tomorrow?",
        });
        expect(document.activeElement).toBe(textarea(container));
    });

    describe("on a slow connection", () => {
        function slow_scheduling(): {
            actions: ReturnType<typeof make_fake_actions>;
            request: ReturnType<typeof vi.fn>;
            answer: () => Promise<void>;
            refuse: () => Promise<void>;
        } {
            const actions = make_fake_actions();
            const pending = Promise.withResolvers<number>();
            const request = vi.fn(async () => pending.promise);
            actions.schedule_message = request;
            return {
                actions,
                request,
                async answer() {
                    pending.resolve(70);
                    await settle();
                },
                async refuse() {
                    pending.reject(new Error("No answer"));
                    await settle();
                },
            };
        }

        it("neither sends nor schedules the message twice", async () => {
            const {actions, request, answer} = slow_scheduling();
            const send_message = vi.spyOn(actions, "send_message");
            const {container} = mount(topic_narrow, {actions});
            type(textarea(container), "Lunch tomorrow?");
            schedule_tomorrow(container);
            expect(textarea(container).value).toBe("Lunch tomorrow?");
            schedule_tomorrow(container);
            click(container, ".compose-send-button");
            await answer();
            expect(request).toHaveBeenCalledOnce();
            expect(send_message).not.toHaveBeenCalled();
            expect(textarea(container).value).toBe("");
        });

        it("keeps what the user went on to write", async () => {
            const {actions, answer} = slow_scheduling();
            const {container, app} = mount(topic_narrow, {actions});
            type(textarea(container), "Lunch tomorrow?");
            schedule_tomorrow(container);
            type(textarea(container), "Lunch tomorrow? Or today?");
            await answer();
            expect(textarea(container).value).toBe("Lunch tomorrow? Or today?");
            expect(card_texts(container)?.["content"]).toBe("Lunch tomorrow?");
            expect(Object.values(compose_drafts(app.state).get_all())).toMatchObject([
                {content: "Lunch tomorrow? Or today?", is_sending_saving: false},
            ]);
        });

        it("keeps another message, and no draft of the scheduled one", async () => {
            const {actions, answer} = slow_scheduling();
            const {container, app} = mount(topic_narrow, {actions});
            type(textarea(container), "Lunch tomorrow?");
            schedule_tomorrow(container);
            const compose = compose_controller(app.state);
            compose.start(
                {message_type: "dm", trigger: "user_card", user_ids: [12]},
                {kind: "dm", user_ids: [12]},
            );
            flush();
            expect(textarea(container).value).toBe("");
            type(textarea(container), "To someone else");
            await answer();
            expect(textarea(container).value).toBe("To someone else");
            expect(Object.values(compose_drafts(app.state).get_all())).toMatchObject([
                {content: "To someone else"},
            ]);
        });

        it("keeps the draft of a refused message whose box closed", async () => {
            const {actions, refuse} = slow_scheduling();
            const {container, app} = mount(topic_narrow, {actions});
            type(textarea(container), "Lunch tomorrow?");
            schedule_tomorrow(container);
            compose_controller(app.state).cancel();
            flush();
            await refuse();
            expect(Object.values(compose_drafts(app.state).get_all())).toMatchObject([
                {content: "Lunch tomorrow?", is_sending_saving: false},
            ]);
        });
    });

    it("schedules a message once its wildcard mention is confirmed", async () => {
        const state = make_app_state();
        state.channels[9]!.subscriber_count = 40;
        state.realm.realm_can_mention_many_users_group = {
            direct_members: [11],
            direct_subgroups: [],
        };
        const {container, calls} = mount({kind: "topic", channel_id: 9, topic: "lunch"}, {state});
        type(textarea(container), "@**all** lunch is here");
        schedule_tomorrow(container);
        expect(calls).toEqual([]);
        const button = container.querySelector(":scope .compose-banner-warning .action-button");
        expect(button?.textContent).toBe("Yes, schedule");
        click(container, ".compose-banner-warning .action-button");
        await settle();
        expect(calls).toEqual([
            [
                "schedule_message",
                {kind: "channel", channel_id: 9, topic: "lunch"},
                "@**all** lunch is here",
                expect.any(Number),
            ],
        ]);
        expect(container.querySelector(".compose-banner-warning")).toBeNull();
    });

    it("checks the message as sending does", () => {
        const {container, calls} = mount(topic_narrow);
        click(container, ".compose-send-options");
        [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
            .find((item) => item.textContent === "Schedule message")!
            .click();
        flush();
        expect(calls.filter((call) => call[0] === "schedule_message")).toEqual([]);
        expect(container.querySelector(".compose-field-hint")?.textContent).toBe(
            "Compose a message.",
        );
    });

    it("shows the server's error, and keeps the message", async () => {
        const actions = make_fake_actions();
        actions.schedule_message = async () => {
            await Promise.resolve();
            throw new ApiError({
                msg: "Scheduled delivery time must be in the future.",
                code: "BAD_REQUEST",
                http_status: 400,
            });
        };
        const {container} = mount(topic_narrow, {actions});
        type(textarea(container), "Too late");
        schedule_tomorrow(container);
        await settle();
        expect(banner_text(container)).toBe("Scheduled delivery time must be in the future.");
        expect(
            container
                .querySelector(".compose-schedule-banner")
                ?.classList.contains("compose-schedule-banner-error"),
        ).toBe(true);
        expect(textarea(container).value).toBe("Too late");
    });

    it("undoes scheduling, and schedules again for the same time", async () => {
        const {container, calls, app} = mount(topic_narrow);
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        click(container, ".waiting-message-cancel");
        await settle();
        expect(card_texts(container)).toBeUndefined();
        expect(calls).toContainEqual(["delete_scheduled_message", 70]);
        expect(textarea(container).value).toBe("Lunch **tomorrow**?");
        expect(banner_text(container)).toBe("This message is no longer scheduled to be sent.");
        const again = container.querySelector<HTMLButtonElement>(
            ":scope .compose-schedule-banner .action-button",
        )!;
        expect(again.textContent).toBe("Schedule for Dec 2, 2026 at 9:00 AM");
        // The send menu offers the same time.
        click(container, ".compose-send-options");
        expect(
            [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent),
        ).toContain("Schedule for Dec 2, 2026 at 9:00 AM");
        click(container, ".compose-send-options");
        again.click();
        flush();
        expect(calls.filter((call) => call[0] === "schedule_message")).toHaveLength(2);
    });

    it("says which files the scheduled message will not have", async () => {
        const state = dm_state();
        state.realm.max_file_upload_size_mib = 1;
        const {container, app} = mount(topic_narrow, {state});
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        click(container, ".waiting-message-cancel");
        await settle();
        const input = container.querySelector<HTMLInputElement>(".compose-file-input")!;
        const too_large = new File([new Uint8Array(2 * 1024 * 1024)], "menu.pdf");
        Object.defineProperty(input, "files", {value: [too_large], configurable: true});
        input.dispatchEvent(new Event("change", {bubbles: true}));
        flush();

        expect(banner_text(container)).toContain("Send without menu.pdf");
        click(container, ".compose-send-options");
        const [schedule, schedule_for] =
            document.querySelectorAll<HTMLElement>('[role="menuitem"]');
        expect(schedule_for!.textContent).toContain("Send without menu.pdf");
        schedule!.click();
        flush();
        expect(document.querySelector(".send-later-pages")!.textContent).toContain(
            "Send without menu.pdf",
        );
    });

    it("changes when the message goes out", async () => {
        const {container, calls, app} = mount(topic_narrow);
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        click(container, ".waiting-message-change");
        click(document.body, '[data-send-later-option="custom"]');
        // The calendar starts at the time that the message has.
        expect(picked_day()).toBe("2026-12-02");
        type_time("2:30 pm");
        expect(picker_submit().textContent).toBe("Send tomorrow, 2:30 PM");
        picker_submit().click();
        await settle();
        const half_past_two = new Date(2026, 11, 2, 14, 30).getTime() / 1000;
        expect(calls).toContainEqual(["reschedule_message", 70, half_past_two]);
        expect(document.activeElement).toBe(container.querySelector(".waiting-message-change"));
        // The card follows the server's event, whoever made the change.
        add_scheduled_message(app, half_past_two);
        expect(card_texts(container)?.["title"]).toBe("Goes out at 2:30 PM");
        add_scheduled_message(app, new Date(2027, 0, 12, 16).getTime() / 1000);
        expect(card_texts(container)).toMatchObject({tile: "Jan12", title: "Goes out at 4:00 PM"});
    });

    it("tells what time it is for the readers when the message moves", async () => {
        const state = make_app_state();
        state.users[8]!.timezone = "Asia/Kolkata";
        const {container, app} = mount({kind: "dm", user_ids: [8]}, {state});
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        app.update((draft) => {
            draft.scheduled_messages[70] = make_scheduled_message({
                scheduled_message_id: 70,
                type: "private",
                scheduled_delivery_timestamp: tomorrow_at_nine,
            });
        });
        click(container, ".waiting-message-change");
        click(document.body, '[data-send-later-option="custom"]');
        expect(document.querySelectorAll(".waiting-message-times .reader-times-row")).toHaveLength(
            1,
        );
    });

    it("shows the message without its Markdown", async () => {
        const {container, app} = mount(topic_narrow);
        type(textarea(container), "Lunch **tomorrow**?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        const content = (): string | null | undefined => card_texts(container)?.["content"];
        expect(content()).toBe("Lunch tomorrow?");
        const set_rendered = (rendered_content: string): void => {
            app.update((draft) => {
                draft.scheduled_messages[70]!.rendered_content = rendered_content;
            });
        };
        // Zulip renders math as MathML with its TeX, and as HTML.
        set_rendered(
            '<p>Is <span class="katex"><math><mi>x</mi><annotation>x^2</annotation></math>' +
                '<span class="katex-html">x2</span></span>?</p>',
        );
        expect(content()).toBe("Is x^2?");
        // An image has no text of its own.
        set_rendered('<p><img src="/lunch.png"></p>');
        expect(content()).toBe("Lunch **tomorrow**?");
    });

    it("keeps the message on Cancel, even before the server's event about it", async () => {
        const {container, calls} = mount({kind: "dm", user_ids: [12]});
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        expect(textarea(container).value).toBe("");
        click(container, ".waiting-message-cancel");
        await settle();
        expect(calls).toContainEqual(["delete_scheduled_message", 70]);
        expect(textarea(container).value).toBe("Lunch tomorrow?");
        expect(banner_text(container)).toBe("This message is no longer scheduled to be sent.");
    });

    it("shows a second message whose event is yet to come", async () => {
        const actions = make_fake_actions();
        const ids = [70, 71];
        actions.schedule_message = async () => {
            await Promise.resolve();
            return ids.shift()!;
        };
        const {container, app} = mount(topic_narrow, {actions});
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        type(textarea(container), "And cake.");
        schedule_tomorrow(container);
        await settle();
        expect(card_texts(container)?.["content"]).toBe("And cake.");
    });

    it("closes the card in another conversation, and when sending failed", async () => {
        const {container, app, set_narrow} = mount({kind: "dm", user_ids: [12]});
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        expect(card_texts(container)).toBeDefined();
        set_narrow({kind: "dm", user_ids: [8]});
        flush();
        expect(card_texts(container)).toBeUndefined();

        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        expect(card_texts(container)).toBeDefined();
        // The choice of another time goes with it, and gives the focus back.
        click(container, ".waiting-message-change");
        app.update((draft) => {
            draft.scheduled_messages[70]!.failed = true;
        });
        expect(card_texts(container)).toBeUndefined();
        expect(document.activeElement).toBe(textarea(container));
    });

    it("explains a time that was moved to the soonest that the server allows", async () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "Lunch tomorrow?");
        click(container, ".compose-send-options");
        click(document.body, '[role="menuitem"]');
        click(document.body, '[data-send-later-option="custom"]');
        type_time("8:02 am");
        expect(picker_submit().textContent).toBe("Send today, 8:05 AM");
        picker_submit().click();
        await settle();
        expect(card_texts(container)?.["title"]).toBe("Goes out at 8:05 AM");
        expect(container.querySelector(":scope .waiting-message-text p")?.textContent).toBe(
            "Messages must be scheduled at least 5 minutes in the future.",
        );
    });

    it("says why the time could not be changed", async () => {
        const actions = make_fake_actions();
        actions.reschedule_message = async () => {
            await Promise.resolve();
            throw new ApiError({
                msg: "Scheduled message was already sent",
                code: "BAD_REQUEST",
                http_status: 400,
            });
        };
        const {container} = mount(topic_narrow, {actions});
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        click(container, ".waiting-message-change");
        click(document.body, '[data-send-later-option="monday_nine_am"]');
        await settle();
        expect(banner_text(container)).toBe("Scheduled message was already sent");
        expect(card_texts(container)?.["title"]).toBe("Goes out at 9:00 AM");
    });

    it("hides the card once its message is sent or deleted, or on dismiss", async () => {
        const {container, app} = mount(topic_narrow);
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        add_scheduled_message(app, tomorrow_at_nine);
        expect(card_texts(container)).toBeDefined();
        // The focus stays where the user has gone on to work.
        const elsewhere = document.createElement("input");
        document.body.append(elsewhere);
        elsewhere.focus();
        app.update((draft) => {
            draft.scheduled_messages = {};
        });
        expect(card_texts(container)).toBeUndefined();
        expect(document.activeElement).toBe(elsewhere);

        type(textarea(container), "Again");
        schedule_tomorrow(container);
        await settle();
        click(container, ".waiting-message-dismiss");
        expect(card_texts(container)).toBeUndefined();
        expect(document.activeElement).toBe(textarea(container));
    });

    it("clears its banner when the message is sent or the box closes", async () => {
        const {container} = mount(topic_narrow);
        type(textarea(container), "Lunch tomorrow?");
        schedule_tomorrow(container);
        await settle();
        type(textarea(container), "Now");
        click(container, ".compose-send-button");
        expect(container.querySelector(".waiting-message")).toBeNull();

        type(textarea(container), "Later");
        schedule_tomorrow(container);
        await settle();
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(container.querySelector(".waiting-message")).toBeNull();
    });
});

describe("editing a scheduled message", () => {
    beforeEach(() => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(new Date(2026, 11, 1, 8));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const tomorrow_at_four = new Date(2026, 11, 2, 16).getTime() / 1000;
    const channel_message = make_scheduled_message({
        scheduled_message_id: 70,
        stream_id: 9,
        topic: "lunch",
        content: "Pizza?",
        scheduled_delivery_timestamp: tomorrow_at_four,
    });
    const direct_message = make_scheduled_message({
        scheduled_message_id: 71,
        type: "private",
        user_ids: [8],
        content: "Psst",
        scheduled_delivery_timestamp: tomorrow_at_four,
    });

    function edit(app: RenderedApp, scheduled_message: ScheduledMessage): void {
        scheduled_message_editing(app.state).request_edit(scheduled_message);
        flush();
    }

    function banner_text(container: HTMLElement): string | undefined {
        return container.querySelector(".compose-schedule-banner-text")?.textContent;
    }

    it("makes room for the message's files, whose lines are higher", () => {
        const {container, app} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        // jsdom does not lay out.
        Object.defineProperty(textarea(container), "scrollHeight", {
            get: () => (chip_texts(container).length > 0 ? 76 : 64),
        });
        type(textarea(container), "Hi");
        expect(textarea(container).style.height).toBe("64px");
        edit(app, {...channel_message, content: "See [menu.pdf](/user_uploads/2/ab/menu.pdf)"});
        expect(chip_texts(container)).toEqual(["menu.pdf"]);
        expect(textarea(container).style.height).toBe("76px");
    });

    it("opens the message in the box, and offers its earlier time", async () => {
        const {container, calls, app} = mount(
            {kind: "topic", channel_id: 9, topic: "lunch"},
            {state: dm_state(), open: false},
        );
        edit(app, channel_message);
        expect(is_open(container)).toBe(true);
        expect(textarea(container).value).toBe("Pizza?");
        expect(topic_input(container).value).toBe("lunch");
        expect(banner_text(container)).toBe("This message is no longer scheduled to be sent.");
        type(textarea(container), "Pizza at noon?");
        const button = container.querySelector(":scope .compose-schedule-banner .action-button");
        expect(button?.textContent).toBe("Schedule for Dec 2, 2026 at 4:00 PM");
        click(container, ".compose-schedule-banner .action-button");
        expect(calls).toContainEqual([
            "schedule_message",
            {kind: "channel", channel_id: 9, topic: "lunch"},
            "Pizza at noon?",
            tomorrow_at_four,
        ]);
        await settle();
        expect(textarea(container).value).toBe("");
        expect(container.querySelector(".waiting-message-title")?.textContent).toBe(
            "Goes out at 4:00 PM",
        );
    });

    it("offers the earlier time for an edit asked for before the box shows", () => {
        const [visible, set_visible] = createSignal(false);
        const app = render_with_app(
            () => (
                <Show when={visible()}>
                    <ComposeBox narrow={{kind: "topic", channel_id: 9, topic: "lunch"}} />
                </Show>
            ),
            {state: dm_state()},
        );
        cleanup = app.dispose;
        edit(app, channel_message);
        set_visible(true);
        flush();
        expect(textarea(app.container).value).toBe("Pizza?");
        expect(banner_text(app.container)).toBe("This message is no longer scheduled to be sent.");
    });

    it("offers the earlier time in the send menu, also without the banner", () => {
        const {container, app} = mount({kind: "dm", user_ids: [8]}, {state: dm_state()});
        edit(app, direct_message);
        expect(textarea(container).value).toBe("Psst");
        click(container, ".compose-schedule-banner-dismiss");
        expect(container.querySelector(".waiting-message")).toBeNull();
        click(container, ".compose-send-options");
        const labels = [...document.querySelectorAll('[role="menuitem"]')].map(
            (item) => item.textContent,
        );
        expect(labels).toContain("Schedule for Dec 2, 2026 at 4:00 PM");
    });

    it("sends the message as a new one", async () => {
        const {container, calls, app} = mount(
            {kind: "topic", channel_id: 9, topic: "lunch"},
            {state: dm_state()},
        );
        edit(app, channel_message);
        click(container, ".compose-send-button");
        await settle();
        expect(calls).toContainEqual([
            "send_message",
            {kind: "channel", channel_id: 9, topic: "lunch"},
            "Pizza?",
        ]);
        expect(container.querySelector(".waiting-message")).toBeNull();
    });

    it("forgets the earlier time when the box closes", () => {
        const {container, app} = mount(
            {kind: "topic", channel_id: 9, topic: "lunch"},
            {state: dm_state()},
        );
        edit(app, channel_message);
        click(container, ".compose-close-button");
        click(container, ".compose-reply-button");
        expect(container.querySelector(".waiting-message")).toBeNull();
    });
});
