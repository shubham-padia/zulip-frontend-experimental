import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {TopicInput} from "../../src/compose/topic_input.tsx";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    document.body.replaceChildren();
});

type Setup = {
    app: RenderedApp;
    input: HTMLInputElement;
    value: () => string;
    enters: () => number;
    set_channel_id: (id: number | undefined) => void;
};

function setup(options: {channel_id: number | undefined; invalid?: boolean}): Setup {
    const {channel_id, invalid} = options;
    const base = make_app_state();
    const state = make_app_state({
        channels: {
            ...base.channels,
            30: make_channel({stream_id: 30, name: "chat", topics_policy: "empty_topic_only"}),
        },
        topics: {
            9: [
                {topic: "lunch plans", max_message_id: 9},
                {topic: "release", max_message_id: 8},
                {topic: "", max_message_id: 7},
            ],
        },
    });
    const [value, set_value] = createSignal("");
    const [current_channel_id, set_channel_id] = createSignal(channel_id);
    let enters = 0;
    let ref: HTMLInputElement | undefined;
    const app = render_with_app(
        () => (
            <TopicInput
                channel_id={current_channel_id()}
                value={value()}
                on_input={set_value}
                on_enter={() => {
                    enters += 1;
                }}
                ref={(element) => {
                    ref = element;
                }}
                {...(invalid === undefined ? {} : {invalid})}
            />
        ),
        {state},
    );
    expect(ref).toBe(app.container.querySelector("input"));
    return {
        app,
        input: ref!,
        value,
        enters: () => enters,
        set_channel_id(id) {
            set_channel_id(id);
            flush();
        },
    };
}

function type(input: HTMLInputElement, text: string): void {
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function press(input: HTMLInputElement, key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    input.dispatchEvent(event);
    flush();
    return event.defaultPrevented;
}

function options(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll('[role="option"]')].map(
        (option) => option.textContent ?? "",
    );
}

describe("TopicInput", () => {
    it("suggests the channel's topics as the user types", () => {
        const {app, input, value, enters} = setup({channel_id: 9});
        expect(input.getAttribute("placeholder")).toBe("Topic");
        expect(input.getAttribute("aria-expanded")).toBe("false");
        expect(options(app)).toEqual([]);

        type(input, "lun");
        expect(value()).toBe("lun");
        expect(options(app)).toEqual(["lunNew", "lunch plans"]);
        expect(app.actions.calls).toContainEqual(["load_channel_topics", 9]);
        expect(input.getAttribute("aria-expanded")).toBe("true");
        expect(input.getAttribute("aria-activedescendant")).toBe(
            app.container.querySelector('[role="option"]')!.id,
        );
        expect(app.container.querySelector(".typeahead-footer")!.textContent).toBe(
            "Start a new topic or continue a conversation.",
        );
        expect(press(input, "ArrowDown")).toBe(true);
        expect(press(input, "x")).toBe(false);
        press(input, "Enter");
        expect(value()).toBe("lunch plans");
        expect(enters()).toBe(1);
        expect(options(app)).toEqual([]);
        expect(input.hasAttribute("aria-activedescendant")).toBe(false);
        app.dispose();
    });

    it("shows the empty topic under its name", () => {
        const {app, input, value} = setup({channel_id: 9});
        type(input, "gen");
        expect(options(app)).toEqual(["genNew", "general chat"]);
        expect(app.container.querySelector(".typeahead-empty-topic")!.textContent).toBe(
            "general chat",
        );
        app.container.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
        flush();
        expect(value()).toBe("");
        app.dispose();
    });

    it("hides the list for a typed topic, on Escape and on blur", () => {
        const {app, input, enters} = setup({channel_id: 9});
        type(input, "release");
        expect(options(app)).toEqual([]);
        press(input, "Enter", {isComposing: true});
        expect(enters()).toBe(0);
        press(input, "Enter");
        expect(enters()).toBe(1);

        type(input, "lun");
        expect(press(input, "Escape")).toBe(true);
        expect(options(app)).toEqual([]);
        type(input, "lun");
        input.dispatchEvent(new FocusEvent("blur"));
        flush();
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("has no topics without a channel", () => {
        const {app, input, set_channel_id} = setup({channel_id: undefined, invalid: true});
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(input.classList.contains("topic-input-invalid")).toBe(true);
        type(input, "lun");
        expect(options(app)).toEqual([]);
        set_channel_id(42);
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("is disabled in a channel of the empty topic only", () => {
        const {app, input, set_channel_id} = setup({channel_id: 9});
        type(input, "lun");
        set_channel_id(30);
        expect(input.disabled).toBe(true);
        expect(input.value).toBe("");
        expect(input.getAttribute("placeholder")).toBe("general chat");
        expect(input.hasAttribute("aria-invalid")).toBe(false);
        expect(options(app)).toEqual([]);
        app.dispose();
    });
});
