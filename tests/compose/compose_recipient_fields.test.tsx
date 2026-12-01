import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {
    ChannelSelect,
    DmRecipientInput,
    matching_users,
} from "../../src/compose/compose_recipient_fields.tsx";
import {make_app_state, make_channel, make_user} from "../fixtures/app_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let cleanup: (() => void) | undefined;

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.replaceChildren();
});

function press_key(target: EventTarget, key: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    flush();
    return event;
}

function type(field: HTMLInputElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

describe("ChannelSelect", () => {
    function mount(channel_id: number | undefined): {
        container: HTMLElement;
        selected: number[];
        button: HTMLButtonElement;
        options: () => string[];
        active: () => string | undefined;
        filter: () => HTMLInputElement;
    } {
        const state = make_app_state();
        state.channels[3] = make_channel({stream_id: 3, name: "Pinned", pin_to_top: true});
        const selected: number[] = [];
        const app = render_with_app(
            () => (
                <ChannelSelect
                    channel_id={channel_id}
                    on_select={(id) => {
                        selected.push(id);
                    }}
                    error_id={undefined}
                    shaking={false}
                    on_shake_end={() => undefined}
                />
            ),
            {state},
        );
        cleanup = app.dispose;
        const container = app.container;
        return {
            container,
            selected,
            button: container.querySelector<HTMLButtonElement>(".compose-channel-button")!,
            options: () =>
                [...container.querySelectorAll(".compose-recipient-menu-option")].map(
                    (option) => option.textContent,
                ),
            active: () =>
                container.querySelector(".compose-recipient-menu-option-active")?.textContent,
            filter: () =>
                container.querySelector<HTMLInputElement>(".compose-recipient-menu-filter")!,
        };
    }

    it("lists channels in the sidebar's order, starting at the current one", () => {
        const {button, options, active} = mount(10);
        expect(button.getAttribute("aria-label")).toBe("Channel: Verona");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        button.click();
        flush();
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(options()).toEqual(["Pinned", "Denmark", "Verona"]);
        expect(active()).toBe("Verona");
    });

    it("moves through the options with the keyboard", () => {
        const {button, selected, active, filter} = mount(undefined);
        expect(button.getAttribute("aria-label")).toBe("Select a channel");
        button.click();
        flush();
        expect(active()).toBe("Pinned");
        press_key(filter(), "ArrowDown");
        expect(active()).toBe("Denmark");
        press_key(filter(), "ArrowUp");
        press_key(filter(), "ArrowUp");
        expect(active()).toBe("Verona");
        press_key(filter(), "Home");
        expect(active()).toBe("Pinned");
        press_key(filter(), "End");
        expect(active()).toBe("Verona");
        expect(press_key(filter(), "a").defaultPrevented).toBe(false);
        press_key(filter(), "Enter");
        expect(selected).toEqual([10]);
        expect(document.activeElement).toBe(button);
    });

    it("says when no channel matches", () => {
        const {container, button, selected, filter} = mount(9);
        button.click();
        flush();
        type(filter(), "zzz");
        expect(container.querySelector(".compose-recipient-menu-empty")!.textContent).toBe(
            "No matching channels",
        );
        press_key(filter(), "Enter");
        expect(press_key(filter(), "ArrowDown").defaultPrevented).toBe(false);
        expect(selected).toEqual([]);
    });

    it("closes on Esc, Tab, a click outside, or the button", () => {
        const {container, button, selected, filter} = mount(9);
        button.click();
        flush();
        const escape = press_key(filter(), "Escape");
        expect(escape.defaultPrevented).toBe(true);
        expect(container.querySelector(".compose-recipient-menu")).toBeNull();
        expect(document.activeElement).toBe(button);

        button.click();
        flush();
        press_key(filter(), "Tab");
        expect(container.querySelector(".compose-recipient-menu")).toBeNull();

        button.click();
        flush();
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(container.querySelector(".compose-recipient-menu")).toBeNull();

        button.click();
        flush();
        button.click();
        flush();
        expect(container.querySelector(".compose-recipient-menu")).toBeNull();

        button.click();
        flush();
        const option = container.querySelectorAll<HTMLElement>(
            ".compose-recipient-menu-option",
        )[2]!;
        const press = new PointerEvent("pointerdown", {bubbles: true, cancelable: true});
        option.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
        option.click();
        flush();
        expect(selected).toEqual([10]);
    });
});

describe("DmRecipientInput", () => {
    function mount(initial: number[]): {
        container: HTMLElement;
        input: HTMLInputElement;
        pills: () => string[];
        options: () => string[];
        entered: () => number;
    } {
        const state = make_app_state();
        state.users[13] = make_user({user_id: 13, full_name: "Old Othello", is_active: false});
        const [user_ids, set_user_ids] = createSignal(initial);
        let entered = 0;
        const app = render_with_app(
            () => (
                <DmRecipientInput
                    user_ids={user_ids()}
                    on_change={set_user_ids}
                    on_enter={() => {
                        entered += 1;
                    }}
                    error_id={undefined}
                    shaking={false}
                    on_shake_end={() => undefined}
                />
            ),
            {state},
        );
        cleanup = app.dispose;
        const container = app.container;
        return {
            container,
            input: container.querySelector<HTMLInputElement>(".compose-dm-input")!,
            pills: () =>
                [...container.querySelectorAll(".compose-user-pill-name")].map(
                    (pill) => pill.textContent,
                ),
            options: () =>
                [...container.querySelectorAll(".compose-user-option-name")].map(
                    (option) => option.textContent,
                ),
            entered: () => entered,
        };
    }

    it("matches names and emails of active users not yet added", () => {
        const {input, options, pills} = mount([8, 99]);
        expect(pills()).toEqual(["King Hamlet", "Unknown user"]);
        expect(input.getAttribute("aria-label")).toBe(
            "Add recipients to King Hamlet and Unknown user",
        );
        type(input, "o");
        expect(options()).toEqual(["Iago", "Othello, the Moor of Venice"]);
        expect(input.getAttribute("aria-expanded")).toBe("true");
        type(input, "iago@");
        expect(options()).toEqual(["Iago"]);
    });

    it("adds the active match with Enter or Tab", () => {
        const {input, pills, container} = mount([]);
        expect(input.placeholder).toBe("Type a name or email");
        type(input, "o");
        press_key(input, "ArrowDown");
        press_key(input, "ArrowDown");
        expect(
            container.querySelector(".compose-recipient-menu-option-active")!.textContent,
        ).toContain("Othello");
        press_key(input, "Enter");
        expect(pills()).toEqual(["Othello, the Moor of Venice"]);
        expect(input.value).toBe("");
        expect(input.placeholder).toBe("Add another user…");
        type(input, "iago");
        press_key(input, "Tab");
        expect(pills()).toEqual(["Othello, the Moor of Venice", "Iago"]);
    });

    it("adds a clicked match", () => {
        const {input, pills, container} = mount([]);
        type(input, "hamlet");
        const option = container.querySelector<HTMLElement>(".compose-recipient-menu-option")!;
        const press = new PointerEvent("pointerdown", {bubbles: true, cancelable: true});
        option.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
        option.click();
        flush();
        expect(pills()).toEqual(["King Hamlet"]);
    });

    it("removes users with their button or Backspace", () => {
        const {input, pills, container} = mount([8, 12]);
        container.querySelector<HTMLButtonElement>(".compose-user-pill-remove")!.click();
        flush();
        expect(pills()).toEqual(["Othello, the Moor of Venice"]);
        expect(document.activeElement).toBe(input);
        type(input, "x");
        expect(press_key(input, "Backspace").defaultPrevented).toBe(false);
        type(input, "");
        press_key(input, "Backspace");
        expect(pills()).toEqual([]);
        expect(press_key(input, "Backspace").defaultPrevented).toBe(false);
    });

    it("moves on with Enter when empty, and clears the query with Esc", () => {
        const {input, entered, options} = mount([8]);
        press_key(input, "Enter");
        expect(entered()).toBe(1);
        type(input, "zzz");
        press_key(input, "Enter");
        expect(entered()).toBe(1);
        type(input, "oth");
        expect(options()).toHaveLength(1);
        expect(press_key(input, "Escape").defaultPrevented).toBe(true);
        expect(input.value).toBe("");
        expect(press_key(input, "Escape").defaultPrevented).toBe(false);
        expect(press_key(input, "ArrowDown").defaultPrevented).toBe(false);
    });

    it("closes the matches on a click outside", () => {
        const {input, options} = mount([]);
        type(input, "o");
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(options()).toEqual([]);
    });

    it("ignores keys while an input method composes", () => {
        const {input, entered} = mount([]);
        input.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", bubbles: true, isComposing: true}),
        );
        expect(entered()).toBe(0);
    });
});

describe("matching_users", () => {
    it("matches nothing for an empty query", () => {
        expect(matching_users(make_app_state().users, " ", [])).toEqual([]);
    });
});
