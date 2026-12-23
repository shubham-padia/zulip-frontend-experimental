import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {TopicInput} from "../../src/compose/topic_input.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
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
    people: () => number[];
    set_channel_id: (id: number | undefined) => void;
};

function setup(options: {
    channel_id: number | undefined;
    error_id?: string;
    participant_ids?: number[];
    new_topic_button?: boolean;
    names_empty_topic?: boolean;
}): Setup {
    const {channel_id, error_id} = options;
    const base = make_app_state();
    const everyone = {direct_members: [8, 11, 12], direct_subgroups: []};
    const state = make_app_state({
        realm: {
            ...base.realm,
            realm_direct_message_permission_group: everyone,
            realm_direct_message_initiator_group: everyone,
        },
        recent_dm_conversations: {"12": 40},
        channels: {
            ...base.channels,
            9: make_channel({stream_id: 9, name: "Denmark", can_create_topic_group: everyone}),
            31: make_channel({
                stream_id: 31,
                name: "fixed",
                can_create_topic_group: {direct_members: [], direct_subgroups: []},
            }),
            30: make_channel({stream_id: 30, name: "chat", topics_policy: "empty_topic_only"}),
        },
        topics: {
            9: [
                {topic: "lunch plans", max_message_id: 9},
                {topic: "release", max_message_id: 8},
                {topic: "", max_message_id: 7},
                {topic: "othello lines", max_message_id: 6},
            ],
        },
    });
    const [value, set_value] = createSignal("");
    const [current_channel_id, set_channel_id] = createSignal(channel_id);
    let enters = 0;
    const people: number[] = [];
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
                participant_ids={options.participant_ids ?? []}
                new_topic_button={options.new_topic_button === true}
                names_empty_topic={options.names_empty_topic === true}
                on_select_person={(user_id) => {
                    people.push(user_id);
                }}
                {...(error_id === undefined ? {} : {error_id})}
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
        people: () => people,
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
    it("cuts off what goes beyond the topic limit, and shakes", () => {
        const {app, input, value} = setup({channel_id: 9});
        const limit = app.state.realm.max_topic_length;
        type(input, "a".repeat(limit));
        expect(input.classList.contains("compose-shake")).toBe(false);
        type(input, "b".repeat(limit + 5));
        expect(value()).toBe("b".repeat(limit));
        expect(input.value).toBe("b".repeat(limit));
        expect(input.classList.contains("compose-shake")).toBe(true);
        input.dispatchEvent(new Event("animationend", {bubbles: true}));
        flush();
        expect(input.classList.contains("compose-shake")).toBe(false);
        app.dispose();
    });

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

    it("keeps the highlight on its topic when a message arrives", () => {
        const {app, input, value} = setup({channel_id: 9});
        type(input, "l");
        const shown = options(app);
        press(input, "ArrowDown");
        press(input, "ArrowDown");
        app.update((draft) => {
            draft.topics[9] = [{topic: "late lunch", max_message_id: 20}, ...draft.topics[9]!];
        });
        expect(options(app)).toEqual(shown);
        // The channel's list of topics, once it is fetched, adds to them.
        app.update((draft) => {
            draft.fetched_topics[9] = true;
        });
        expect(options(app)).toContain("late lunch");
        type(input, "lu");
        press(input, "ArrowDown");
        app.update((draft) => {
            draft.topics[9] = [{topic: "lullaby", max_message_id: 30}, ...draft.topics[9]!];
        });
        const picked = app.container.querySelector("[aria-selected=true]")!.textContent;
        press(input, "Enter");
        expect(value()).toBe(picked);
        expect(value()).not.toBe("lu");
        app.dispose();
    });

    it("empties the field with the New topic button, as the web app", () => {
        const {app, input, value} = setup({channel_id: 9, new_topic_button: true});
        const button = (): HTMLButtonElement | null =>
            app.container.querySelector(".topic-input-new-button");
        expect(button()).toBeNull();
        type(input, "lunch");
        expect(button()!.getAttribute("aria-label")).toBe("New topic");
        input.blur();
        button()!.click();
        flush();
        expect(value()).toBe("");
        expect(document.activeElement).toBe(input);
        expect(button()).toBeNull();
        app.dispose();
    });

    it("only clears the topic where the user may not start one", () => {
        const {app, input, value} = setup({channel_id: 31, new_topic_button: true});
        type(input, "lunch");
        const button = app.container.querySelector(".topic-input-new-button")!;
        expect(button.getAttribute("aria-label")).toBe("Clear topic");
        button.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        flush();
        expect(value()).toBe("");
        app.dispose();
    });

    it("lists the existing topics at once where the user may not start one", () => {
        const {app, input} = setup({channel_id: 31, participant_ids: [12]});
        app.update((draft) => {
            draft.topics[31] = [
                {topic: "lunch", max_message_id: 2},
                {topic: "othello", max_message_id: 1},
            ];
        });
        const footer = (): string => app.container.querySelector(".typeahead-footer")!.textContent;
        input.focus();
        flush();
        expect(options(app)).toEqual(["lunch", "othello"]);
        expect(footer()).toBe("Continue a conversation.");
        type(input, "lun");
        expect(options(app)).toEqual(["lunch"]);
        type(input, "othello");
        expect(options(app)).toEqual(["othello", "Othello, the Moor of VeniceDM"]);
        expect(footer()).toBe("Continue a conversation or switch to DM.");
        app.dispose();
    });

    it("has no New topic button unless asked", () => {
        const {app, input} = setup({channel_id: 9});
        type(input, "lunch");
        expect(app.container.querySelector(".topic-input-new-button")).toBeNull();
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
        const {app, input, set_channel_id} = setup({channel_id: undefined, error_id: "hint"});
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(input.getAttribute("aria-describedby")).toBe("hint");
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

    it("offers people of the view, then of direct messages, to switch to a DM", () => {
        const {app, input, people, enters} = setup({channel_id: 9, participant_ids: [8, 11]});
        // People come only for queries of more than 3 characters.
        type(input, "kin");
        expect(options(app)).toEqual([]);
        type(input, "king");
        expect(options(app)).toEqual(["King HamletDM"]);
        expect(app.container.querySelector(".typeahead-footer")!.textContent).toBe(
            "Start a new topic or switch to DM.",
        );
        press(input, "Enter");
        expect(people()).toEqual([8]);
        expect(enters()).toBe(0);

        // Othello is a recent direct message partner; the user is
        // never offered.
        type(input, "othe");
        expect(options(app)).toEqual(["otheNew", "othello lines", "Othello, the Moor of VeniceDM"]);
        type(input, "iago");
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("names the topic that an empty field stands for", () => {
        const {app, input, set_channel_id} = setup({channel_id: 9, names_empty_topic: true});
        const placeholder = (): string => input.placeholder;
        expect(placeholder()).toBe("general chat");
        expect(input.classList.contains("topic-input-empty-topic")).toBe(true);
        input.focus();
        flush();
        expect(placeholder()).toBe("Enter a topic (skip for general chat)");
        expect(input.classList.contains("topic-input-empty-topic")).toBe(false);
        input.blur();
        flush();
        expect(placeholder()).toBe("general chat");

        // Where topics are required, and before a channel is chosen.
        app.update((draft) => {
            draft.channels[9]!.topics_policy = "disable_empty_topic";
        });
        expect(placeholder()).toBe("Topic");
        set_channel_id(undefined);
        expect(placeholder()).toBe("Topic");
        app.dispose();
    });

    it("puts people after the topics", () => {
        const {app, input} = setup({channel_id: 9, participant_ids: [12]});
        type(input, "othello");
        expect(options(app)).toEqual([
            "othelloNew",
            "othello lines",
            "Othello, the Moor of VeniceDM",
        ]);
        expect(app.container.querySelector(".typeahead-footer")!.textContent).toBe(
            "Start or continue a topic, or switch to DM.",
        );
        app.dispose();
    });
});
