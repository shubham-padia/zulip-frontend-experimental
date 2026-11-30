import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {ComposeBox, should_enter_send} from "../../src/compose/compose_box.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {AppContext} from "../../src/state/app_context.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state, make_channel, make_fake_actions} from "../fixtures/app_state.ts";

let cleanup: (() => void) | undefined;

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.replaceChildren();
});

function mount(
    narrow: Narrow,
    options: {state?: AppState; actions?: AppActions & {calls: unknown[][]}} = {},
): {
    container: HTMLElement;
    calls: unknown[][];
    set_narrow: (narrow: Narrow) => void;
} {
    const state = options.state ?? make_app_state();
    const actions = options.actions ?? make_fake_actions();
    const [current_narrow, set_current_narrow] = createSignal<Narrow>(narrow);
    const container = document.createElement("div");
    document.body.append(container);
    cleanup = render(
        () => (
            <AppContext value={{state, actions}}>
                <ComposeBox narrow={current_narrow()} />
            </AppContext>
        ),
        container,
    );
    flush();
    return {
        container,
        calls: actions.calls,
        set_narrow(next) {
            set_current_narrow(next);
            flush();
        },
    };
}

function textarea(container: HTMLElement): HTMLTextAreaElement {
    return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
}

function topic_input(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>(".compose-topic-input")!;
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

function hints(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".compose-field-hint")].map((hint) => hint.textContent);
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
        expect(container.querySelector(".compose-channel-name")!.textContent).toBe("Denmark");
        expect(topic_input(container).value).toBe("lunch");
        expect(textarea(container).placeholder).toBe("Message #Denmark > lunch");
    });

    it("leaves the topic empty in a channel narrow", () => {
        const {container} = mount({kind: "channel", channel_id: 10});
        expect(container.querySelector(".compose-channel-name")!.textContent).toBe("Verona");
        expect(topic_input(container).value).toBe("");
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
        expect(topic.classList.contains("compose-topic-input-empty-topic")).toBe(true);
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
        expect(container.querySelector(".compose-channel-icon")!.getAttribute("viewBox")).toBe(
            "0 0 1024 960",
        );
    });

    it("names a channel that is not in the state", () => {
        const {container} = mount({kind: "channel", channel_id: 99});
        expect(container.querySelector(".compose-channel-name")!.textContent).toBe(
            "Unknown channel",
        );
        expect(textarea(container).placeholder).toBe("Compose your message here");
    });

    it("lists the recipients of a DM narrow", () => {
        const {container} = mount({kind: "dm", user_ids: [8, 12, 99]});
        expect(container.querySelector(".compose-dm-recipient")!.textContent).toBe(
            "To: King Hamlet, Othello, the Moor of Venice, and Unknown user",
        );
        expect(container.querySelector(".compose-topic-input")).toBeNull();
    });

    it("offers a note to self in a DM with yourself", () => {
        const {container} = mount({kind: "dm", user_ids: [11]});
        expect(textarea(container).placeholder).toBe("Write yourself a note");
    });

    it("asks to pick a conversation in the combined feed", () => {
        const {container} = mount({kind: "combined_feed"});
        expect(container.querySelector(".compose-textarea")).toBeNull();
        expect(container.querySelector(".compose-pick-conversation")!.textContent).toBe(
            "Pick a channel, topic or direct message conversation to reply.",
        );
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

    it("sends to the topic the user typed in a channel narrow", () => {
        const {container, calls} = mount({kind: "channel", channel_id: 10});
        type(topic_input(container), " plans ");
        expect(textarea(container).placeholder).toBe("Message #Verona > plans");
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([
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

    it("leaves Enter and Shift+Enter to add a newline by default", () => {
        const {container, calls} = mount({kind: "dm", user_ids: [8]});
        type(textarea(container), "Hi");
        expect(press_enter(textarea(container)).defaultPrevented).toBe(false);
        expect(press_enter(textarea(container), {shiftKey: true}).defaultPrevented).toBe(false);
        expect(calls).toEqual([]);
        press_enter(textarea(container), {metaKey: true});
        expect(calls).toEqual([["send_message", {kind: "dm", user_ids: [8]}, "Hi"]]);
    });

    it("sends on Enter when the enter_sends setting is on", () => {
        const state = make_app_state();
        state.user_settings.enter_sends = true;
        const {container, calls} = mount({kind: "dm", user_ids: [8]}, {state});
        const field = textarea(container);
        type(field, "Hi");
        expect(press_enter(field, {shiftKey: true}).defaultPrevented).toBe(false);
        expect(calls).toEqual([]);

        // Ctrl+Enter adds a newline where the cursor is.
        field.setSelectionRange(1, 2);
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

    it("moves from the topic to the message on Enter", () => {
        const {container, calls} = mount({kind: "channel", channel_id: 9});
        topic_input(container).focus();
        press_enter(topic_input(container));
        expect(document.activeElement).toBe(textarea(container));
        expect(calls).toEqual([]);
    });

    it("keeps the text and shows the server's error when sending fails", async () => {
        const actions = make_fake_actions();
        actions.send_message = async () => {
            await Promise.resolve();
            throw new ApiError({msg: "Not allowed", code: "BAD_REQUEST", http_status: 400});
        };
        const {container} = mount({kind: "dm", user_ids: [8]}, {actions});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        await settle();
        expect(textarea(container).value).toBe("Hi");
        expect(hints(container)).toEqual(["Not allowed"]);
        expect(textarea(container).getAttribute("aria-invalid")).toBe("true");

        type(textarea(container), "Hi again");
        expect(hints(container)).toEqual([]);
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
        expect(textarea(container).value).toBe("First\n\nSecond");
        expect(hints(container)).toEqual([
            "Couldn't send the message. Check your connection and try again.",
        ]);
    });
});

describe("validation", () => {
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
        const state = make_app_state();
        state.realm.max_message_length = 5;
        const {container, calls} = mount({kind: "dm", user_ids: [8]}, {state});
        type(textarea(container), "Too long");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        expect(hints(container)).toEqual([
            "Message length shouldn't be greater than 5 characters.",
        ]);
    });

    it("shakes the topic field when the organization requires topics", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {container, calls} = mount({kind: "channel", channel_id: 9}, {state});
        type(textarea(container), "Hi");
        press_enter(textarea(container), {ctrlKey: true});
        expect(calls).toEqual([]);
        const topic = topic_input(container);
        expect(topic.classList.contains("compose-missing-field")).toBe(true);
        expect(topic.classList.contains("compose-shake")).toBe(true);
        expect(topic.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(topic);
        expect(hints(container)).toEqual([
            "Sending messages to the general chat topic is not allowed in this channel.",
        ]);
        expect(textarea(container).value).toBe("Hi");

        topic.dispatchEvent(new Event("animationend", {bubbles: true}));
        flush();
        expect(topic.classList.contains("compose-shake")).toBe(false);

        type(topic, "lunch");
        expect(topic.classList.contains("compose-missing-field")).toBe(false);
        expect(hints(container)).toEqual([]);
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

    it("shows an error only in the narrow it belongs to", () => {
        const {container, set_narrow} = mount({kind: "dm", user_ids: [8]});
        press_enter(textarea(container), {ctrlKey: true});
        expect(hints(container)).toEqual(["Compose a message."]);
        set_narrow({kind: "dm", user_ids: [12]});
        expect(hints(container)).toEqual([]);
        set_narrow({kind: "dm", user_ids: [8]});
        expect(hints(container)).toEqual(["Compose a message."]);
    });
});

describe("drafts", () => {
    it("keeps the text of each narrow while switching narrows", () => {
        const {container, set_narrow} = mount({kind: "topic", channel_id: 9, topic: "lunch"});
        type(textarea(container), "Lunch plans");
        set_narrow({kind: "dm", user_ids: [8]});
        expect(textarea(container).value).toBe("");
        type(textarea(container), "Hello Hamlet");
        set_narrow({kind: "combined_feed"});
        expect(container.querySelector(".compose-textarea")).toBeNull();
        set_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(textarea(container).value).toBe("Lunch plans");
        set_narrow({kind: "dm", user_ids: [8]});
        expect(textarea(container).value).toBe("Hello Hamlet");
    });

    it("keeps an edited topic for its narrow", () => {
        const {container, set_narrow} = mount({kind: "channel", channel_id: 9});
        type(topic_input(container), "dinner");
        set_narrow({kind: "channel", channel_id: 10});
        expect(topic_input(container).value).toBe("");
        set_narrow({kind: "channel", channel_id: 9});
        expect(topic_input(container).value).toBe("dinner");
    });
});
