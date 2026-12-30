import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {register_hotkeys} from "../../../src/hotkeys/hotkey_dispatcher.ts";
import type {SettingsDropdownOption} from "../../../src/settings/controls/settings_dropdown.tsx";
import {
    SettingsDropdown,
    filter_dropdown_options,
} from "../../../src/settings/controls/settings_dropdown.tsx";
import {place_dropdown_list} from "../../../src/settings/controls/settings_dropdown_placement.ts";
import {stub_close_watcher} from "../../fixtures/close_watcher.ts";
import {stub_media_queries} from "../../fixtures/media_query.ts";
import {is_popover_open, stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

const channels: SettingsDropdownOption<number>[] = [
    {value: -1, name: "Disabled", is_setting_disabled: true},
    {
        value: 1,
        name: "general",
        channel: {color: "hsl(0deg 0% 50%)", invite_only: false, is_web_public: false},
    },
    {
        value: 2,
        name: "core team",
        channel: {color: "hsl(0deg 0% 50%)", invite_only: true, is_web_public: false},
    },
    {
        value: 3,
        name: "Rome",
        channel: {color: "hsl(0deg 0% 50%)", invite_only: false, is_web_public: true},
        aliases: ["Roma"],
    },
];

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_dropdown(
    options: SettingsDropdownOption<number>[] = channels,
    initial = 1,
): {container: HTMLElement; on_change: ReturnType<typeof vi.fn>} {
    const on_change = vi.fn();
    rendered = render_with_app(() => {
        const [value, set_value] = createSignal(initial);
        return (
            <SettingsDropdown
                label="Channel"
                value={value()}
                options={options}
                text_if_value_not_in_options="Unknown channel"
                on_change={(next: number) => {
                    on_change(next);
                    set_value(next);
                }}
            />
        );
    });
    return {container: rendered.container, on_change};
}

function button(container: HTMLElement): HTMLButtonElement {
    return container.querySelector<HTMLButtonElement>(".settings-dropdown-button")!;
}

function popover(container: HTMLElement): HTMLElement {
    return container.querySelector<HTMLElement>(".settings-dropdown-popover")!;
}

function search(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>(".settings-dropdown-search")!;
}

function option_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".settings-dropdown-option")].map(
        (option) => option.textContent,
    );
}

function active_name(container: HTMLElement): string | undefined {
    return container.querySelector(".settings-dropdown-option-active")?.textContent ?? undefined;
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
        ...init,
    });
    target.dispatchEvent(event);
    flush();
    return event;
}

function type(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function open(container: HTMLElement): void {
    button(container).click();
    flush();
}

describe("filter_dropdown_options", () => {
    it("matches names and aliases anywhere, ignoring case", () => {
        expect(filter_dropdown_options(channels, "").map((option) => option.value)).toEqual([
            -1, 1, 2, 3,
        ]);
        expect(filter_dropdown_options(channels, " TEAM ").map((option) => option.value)).toEqual([
            2,
        ]);
        expect(filter_dropdown_options(channels, "roma").map((option) => option.value)).toEqual([
            3,
        ]);
        expect(filter_dropdown_options(channels, "zz")).toEqual([]);
    });
});

describe("place_dropdown_list", () => {
    it("opens over the button, downwards, when the list fits below", () => {
        expect(place_dropdown_list({left: 10, top: 100, bottom: 134}, 900, true)).toEqual({
            top: 100,
            bottom: undefined,
            list_height: 210,
        });
    });

    it("opens above the button when there is more room there", () => {
        expect(place_dropdown_list({left: 10, top: 800, bottom: 834}, 900, true)).toEqual({
            top: undefined,
            bottom: 100,
            list_height: 210,
        });
        expect(place_dropdown_list({left: 10, top: 200, bottom: 234}, 380, false)).toEqual({
            top: undefined,
            bottom: 180,
            list_height: 192,
        });
    });

    it("stays below, shorter, when there is more room below", () => {
        expect(place_dropdown_list({left: 10, top: 150, bottom: 184}, 400, true)).toEqual({
            top: 150,
            bottom: undefined,
            list_height: 192,
        });
    });
});

describe("SettingsDropdown", () => {
    it("closes on a phone's Back button, and not what is around it", () => {
        stub_media_queries(480);
        const watchers = stub_close_watcher();
        const {container} = render_dropdown();
        button(container).click();
        flush();
        expect(is_popover_open(popover(container))).toBe(true);
        watchers[0]!.dispatchEvent(new Event("close"));
        flush();
        expect(is_popover_open(popover(container))).toBe(false);
        expect(watchers[0]!.destroyed).toBe(true);
        Reflect.deleteProperty(globalThis, "CloseWatcher");
        stub_media_queries(1024);
    });

    it("is a sheet on a phone, which opens no keyboard", () => {
        stub_media_queries(480);
        const {container} = render_dropdown();
        open(container);
        expect(popover(container).classList.contains("popover-sheet")).toBe(true);
        expect(popover(container).style.top).toBe("");
        expect(document.activeElement).toBe(container.querySelector("[role='listbox']"));
        // A tap beside it only closes it.
        document.body.dispatchEvent(new Event("pointerdown", {bubbles: true}));
        flush();
        expect(is_popover_open(popover(container))).toBe(false);
        expect(popover(container).classList.contains("popover-sheet")).toBe(false);
        const tap = new MouseEvent("click", {bubbles: true, cancelable: true});
        document.body.dispatchEvent(tap);
        expect(tap.defaultPrevented).toBe(true);
        stub_media_queries(1024);
    });

    it("names its list by the label of the field", () => {
        rendered = render_with_app(() => (
            <>
                <label for="channel-field">Channel</label>
                <SettingsDropdown
                    id="channel-field"
                    value={1}
                    options={channels}
                    text_if_value_not_in_options="Unknown channel"
                    on_change={vi.fn()}
                />
            </>
        ));
        const list = rendered.container.querySelector("[role='listbox']")!;
        expect(list.getAttribute("aria-labelledby")).toBe("channel-field");
    });

    it("shows the current value, in italics for the disabled option", () => {
        const {container} = render_dropdown(channels, -1);
        const value = button(container).querySelector(".settings-dropdown-label")!;
        expect(value.textContent).toBe("Disabled");
        expect(value.classList.contains("settings-dropdown-quiet")).toBe(true);
        expect(button(container).getAttribute("aria-haspopup")).toBe("listbox");
        expect(button(container).getAttribute("aria-expanded")).toBe("false");
    });

    it("shows a channel's privacy icon", () => {
        const {container} = render_dropdown(channels, 2);
        expect(button(container).querySelector(".zulip-icon-lock")).not.toBeNull();
        open(container);
        const icons = [...container.querySelectorAll(".settings-dropdown-option")].map(
            (option) =>
                /zulip-icon-\w+/.exec(
                    option.querySelector("svg")?.getAttribute("class") ?? "",
                )?.[0],
        );
        expect(icons).toEqual([
            undefined,
            "zulip-icon-hashtag",
            "zulip-icon-lock",
            "zulip-icon-globe",
        ]);
    });

    it("shows text for a value that is not an option", () => {
        const {container} = render_dropdown(channels, 99);
        expect(button(container).textContent).toBe("Unknown channel");
    });

    it("opens a list with a filter, which has the focus", () => {
        const {container} = render_dropdown();
        open(container);
        expect(is_popover_open(popover(container))).toBe(true);
        expect(button(container).getAttribute("aria-expanded")).toBe("true");
        expect(document.activeElement).toBe(search(container));
        expect(search(container).getAttribute("role")).toBe("combobox");
        expect(option_names(container)).toEqual(["Disable", "general", "core team", "Rome"]);
        const listbox = container.querySelector("[role='listbox']")!;
        expect(search(container).getAttribute("aria-controls")).toBe(listbox.id);
        // The first option is active, and the current one selected.
        expect(active_name(container)).toBe("Disable");
        const active = container.querySelector(".settings-dropdown-option-active")!;
        expect(search(container).getAttribute("aria-activedescendant")).toBe(active.id);
        expect(
            container.querySelector(".settings-dropdown-option[aria-selected='true']")?.textContent,
        ).toBe("general");
    });

    it("moves through the options with the arrow keys and Tab, wrapping", () => {
        const {container} = render_dropdown();
        open(container);
        const input = search(container);
        key(input, "ArrowDown");
        expect(active_name(container)).toBe("general");
        key(input, "Tab");
        expect(active_name(container)).toBe("core team");
        key(input, "Tab", {shiftKey: true});
        key(input, "ArrowUp");
        key(input, "ArrowUp");
        expect(active_name(container)).toBe("Rome");
        key(input, "ArrowDown");
        expect(active_name(container)).toBe("Disable");
        const active = container.querySelector(".settings-dropdown-option-active")!;
        expect(input.getAttribute("aria-activedescendant")).toBe(active.id);
    });

    it("filters as the user types, and picks the active option with Enter", () => {
        const {container, on_change} = render_dropdown();
        open(container);
        type(search(container), "o");
        expect(option_names(container)).toEqual(["core team", "Rome"]);
        key(search(container), "ArrowDown");
        type(search(container), "ro");
        // A new filter starts again at the first option.
        expect(active_name(container)).toBe("Rome");
        const enter = key(search(container), "Enter");
        expect(enter.defaultPrevented).toBe(true);
        expect(on_change).toHaveBeenCalledWith(3);
        expect(is_popover_open(popover(container))).toBe(false);
        expect(document.activeElement).toBe(button(container));
        expect(button(container).textContent).toBe("Rome");
    });

    it("says when nothing matches, where Enter picks nothing", () => {
        const {container, on_change} = render_dropdown();
        open(container);
        type(search(container), "zz");
        expect(option_names(container)).toEqual([]);
        expect(container.querySelector(".settings-dropdown-empty")?.textContent).toBe(
            "No matching results",
        );
        expect(search(container).getAttribute("aria-activedescendant")).toBeNull();
        key(search(container), "ArrowDown");
        key(search(container), "Enter");
        expect(on_change).not.toHaveBeenCalled();
        expect(is_popover_open(popover(container))).toBe(true);
    });

    it("picks a clicked option, and does not report the current one", () => {
        const {container, on_change} = render_dropdown();
        open(container);
        const options = container.querySelectorAll<HTMLElement>(".settings-dropdown-option");
        const press = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
        options[1]!.dispatchEvent(press);
        // The filter keeps the focus.
        expect(press.defaultPrevented).toBe(true);
        options[1]!.click();
        flush();
        expect(on_change).not.toHaveBeenCalled();
        expect(is_popover_open(popover(container))).toBe(false);
        open(container);
        container.querySelectorAll<HTMLElement>(".settings-dropdown-option")[2]!.click();
        flush();
        expect(on_change).toHaveBeenCalledWith(2);
    });

    it("closes only itself on Esc, and returns the focus to the button", () => {
        const {container} = render_dropdown();
        const overlay_escape = vi.fn(() => true);
        const unregister = register_hotkeys({
            keys: ["Escape"],
            priority: 400,
            while_typing: true,
            run: overlay_escape,
        });
        const on_window_key = vi.fn();
        window.addEventListener("keydown", on_window_key);
        open(container);
        const escape = key(search(container), "Escape");
        window.removeEventListener("keydown", on_window_key);
        unregister();
        expect(escape.defaultPrevented).toBe(true);
        expect(on_window_key).not.toHaveBeenCalled();
        expect(overlay_escape).not.toHaveBeenCalled();
        expect(is_popover_open(popover(container))).toBe(false);
        expect(button(container).getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(button(container));
    });

    it("opens from the keyboard, and with what is typed on the button", () => {
        const {container} = render_dropdown();
        button(container).focus();
        key(button(container), "Enter");
        expect(is_popover_open(popover(container))).toBe(true);
        key(search(container), "Escape");
        key(button(container), "ArrowDown");
        expect(is_popover_open(popover(container))).toBe(true);
        key(search(container), "Escape");
        key(button(container), "r");
        expect(is_popover_open(popover(container))).toBe(true);
        expect(search(container).value).toBe("r");
        expect(option_names(container)).toEqual(["general", "core team", "Rome"]);
        // Esc clears the filter first.
        key(search(container), "Escape");
        expect(search(container).value).toBe("");
        expect(is_popover_open(popover(container))).toBe(true);
        key(search(container), "Escape");
        // Not with a modifier, which may be a shortcut.
        key(button(container), "r", {ctrlKey: true});
        expect(is_popover_open(popover(container))).toBe(false);
    });

    it("closes on a press outside or when the focus leaves, and toggles on the button", () => {
        const {container} = render_dropdown();
        open(container);
        document.body.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
        flush();
        expect(is_popover_open(popover(container))).toBe(false);
        open(container);
        search(container).dispatchEvent(
            new FocusEvent("focusout", {bubbles: true, relatedTarget: document.body}),
        );
        flush();
        expect(is_popover_open(popover(container))).toBe(false);
        open(container);
        button(container).dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
        const press = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
        button(container).dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
        open(container);
        expect(is_popover_open(popover(container))).toBe(false);
    });

    it("lists a few options without a filter, with the current one active", () => {
        const {container, on_change} = render_dropdown(channels.slice(0, 3), 2);
        open(container);
        expect(search(container)).toBeNull();
        const listbox = container.querySelector<HTMLElement>("[role='listbox']")!;
        expect(document.activeElement).toBe(listbox);
        expect(active_name(container)).toBe("core team");
        expect(listbox.getAttribute("aria-activedescendant")).toBe(
            container.querySelector(".settings-dropdown-option-active")!.id,
        );
        key(listbox, "ArrowUp");
        key(listbox, "Enter");
        expect(on_change).toHaveBeenCalledWith(1);
    });

    it("renders long lists in batches, and the rest as needed", () => {
        const many = Array.from({length: 600}, (_, index) => ({
            value: index,
            name: `Option ${index}`,
        }));
        const {container} = render_dropdown(many, 0);
        open(container);
        expect(option_names(container)).toHaveLength(100);
        const viewport = container.querySelector<HTMLElement>(".settings-dropdown-viewport")!;
        viewport.dispatchEvent(new Event("scroll"));
        flush();
        expect(option_names(container)).toHaveLength(200);
        // Up from the first option wraps to the last one.
        key(search(container), "ArrowUp");
        expect(option_names(container)).toHaveLength(600);
        expect(active_name(container)).toBe("Option 599");
        type(search(container), "Option 59");
        expect(option_names(container)).toHaveLength(11);
    });

    it("shows a second line, and text for a list with no options", () => {
        rendered = render_with_app(() => (
            <SettingsDropdown
                value={undefined}
                options={[]}
                no_options_text="No users"
                on_change={() => undefined}
            />
        ));
        open(rendered.container);
        expect(rendered.container.querySelector(".settings-dropdown-empty")?.textContent).toBe(
            "No users",
        );
        rendered.dispose();
        rendered = render_with_app(() => (
            <SettingsDropdown
                value={1}
                options={[{value: 1, name: "Iago", description: "iago@zulip.com"}]}
                on_change={() => undefined}
            />
        ));
        open(rendered.container);
        expect(
            rendered.container.querySelector(".settings-dropdown-description")?.textContent,
        ).toBe("iago@zulip.com");
    });

    it("closes for an option's own button, without choosing the option", () => {
        const remove = vi.fn();
        const {container, on_change} = render_dropdown([
            {value: 1, name: "Countries"},
            {
                value: 2,
                name: "Plays",
                actions: [{label: "Delete folder", icon: () => <svg />, on_click: remove}],
            },
        ]);
        open(container);
        const action = container.querySelector<HTMLButtonElement>(
            ":scope .settings-dropdown-option-actions button",
        )!;
        expect(action.getAttribute("aria-label")).toBe("Delete folder");
        // Tab moves through the options.
        expect(action.tabIndex).toBe(-1);
        action.click();
        flush();
        expect(remove).toHaveBeenCalledOnce();
        expect(on_change).not.toHaveBeenCalled();
        expect(is_popover_open(popover(container))).toBe(false);
        expect(document.activeElement).toBe(button(container));
    });

    it("does not open while disabled", () => {
        rendered = render_with_app(() => (
            <SettingsDropdown value={1} options={channels} disabled on_change={() => undefined} />
        ));
        const element = button(rendered.container);
        expect(element.disabled).toBe(true);
        key(element, "Enter");
        expect(is_popover_open(popover(rendered.container))).toBe(false);
    });
});
