import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    ChannelPicker,
    filter_channel_options,
    sorted_channel_options,
} from "../../src/compose/channel_picker.tsx";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
});

afterEach(() => {
    document.body.replaceChildren();
});

function many_channels_state(): ReturnType<typeof make_app_state> {
    const base = make_app_state();
    return make_app_state({
        channels: {
            ...base.channels,
            1: make_channel({stream_id: 1, name: "design"}),
            2: make_channel({stream_id: 2, name: "announce", invite_only: true}),
            3: make_channel({stream_id: 3, name: "Backend"}),
        },
    });
}

type Setup = {app: RenderedApp; picked: number[]; button: HTMLButtonElement; popover: HTMLElement};

function setup(channel_id: number | undefined, state = many_channels_state()): Setup {
    const picked: number[] = [];
    const app = render_with_app(
        () => (
            <ChannelPicker
                channel_id={channel_id}
                on_select={(id) => {
                    picked.push(id);
                }}
            />
        ),
        {state},
    );
    return {
        app,
        picked,
        button: app.container.querySelector("button")!,
        popover: app.container.querySelector<HTMLElement>("[popover]")!,
    };
}

function open({popover}: Setup): void {
    popover.showPopover();
    flush();
}

function options(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll('[role="option"]')].map(
        (option) => option.textContent ?? "",
    );
}

function key(target: Element, name: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    flush();
    return event;
}

describe("channel options", () => {
    it("sorts by name without case, and filters anywhere in a name", () => {
        const channels = [
            make_channel({stream_id: 1, name: "design"}),
            make_channel({stream_id: 2, name: "Backend"}),
            make_channel({stream_id: 3, name: "api design"}),
        ];
        expect(sorted_channel_options(channels).map((c) => c.name)).toEqual([
            "api design",
            "Backend",
            "design",
        ]);
        expect(filter_channel_options(channels, " SIGN ").map((c) => c.name)).toEqual([
            "design",
            "api design",
        ]);
    });
});

describe("ChannelPicker", () => {
    it("shows the chosen channel or a placeholder", () => {
        const empty = setup(undefined);
        expect(empty.button.textContent).toBe("Select a channel");
        expect(empty.button.getAttribute("aria-label")).toBe("Select a channel");
        expect(empty.button.getAttribute("popovertarget")).toBe(empty.popover.id);
        empty.app.dispose();

        const chosen = setup(9);
        expect(chosen.button.textContent).toBe("Denmark");
        expect(chosen.button.getAttribute("aria-label")).toBe("Channel: Denmark");
        expect(chosen.button.style.getPropertyValue("--channel-picker-color")).toBe("#76ce90");
        chosen.app.dispose();
    });

    it("filters with the search box and picks with the keyboard", () => {
        const setup_result = setup(9);
        const {app, button, popover, picked} = setup_result;
        open(setup_result);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        const search = app.container.querySelector<HTMLInputElement>("input")!;
        expect(document.activeElement).toBe(search);
        expect(options(app)).toEqual(["announce", "Backend", "Denmark", "design", "Verona"]);
        expect(app.container.querySelector(".channel-picker-current")!.textContent).toBe("Denmark");

        search.value = "de";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(options(app)).toEqual(["Denmark", "design"]);
        expect(search.getAttribute("aria-activedescendant")).toBe(
            app.container.querySelector('[role="option"]')!.id,
        );
        expect(key(search, "ArrowDown").defaultPrevented).toBe(true);
        expect(key(search, "a").defaultPrevented).toBe(false);
        key(search, "Enter");
        expect(picked).toEqual([1]);
        expect(is_popover_open(popover)).toBe(false);
        expect(button.getAttribute("aria-expanded")).toBe("false");

        open(setup_result);
        expect(search.value).toBe("");
        search.value = "zzz";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(options(app)).toEqual([]);
        expect(search.hasAttribute("aria-activedescendant")).toBe(false);
        expect(app.container.querySelector(".channel-picker-empty")!.textContent).toBe(
            "No matching results",
        );
        key(search, "Enter");
        expect(picked).toEqual([1]);
        app.dispose();
    });

    it("closes on Escape back to the button, and on Tab", () => {
        const setup_result = setup(9);
        const {app, button, popover} = setup_result;
        open(setup_result);
        const search = app.container.querySelector("input")!;
        key(search, "Escape");
        expect(is_popover_open(popover)).toBe(false);
        expect(document.activeElement).toBe(button);
        open(setup_result);
        key(search, "Tab");
        expect(is_popover_open(popover)).toBe(false);
        app.dispose();
    });

    it("picks with the mouse", () => {
        const setup_result = setup(undefined);
        const {app, picked} = setup_result;
        open(setup_result);
        app.container.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
        expect(picked).toEqual([3]);
        app.dispose();
    });

    it("lets the list take the keys when there are few channels", () => {
        const setup_result = setup(10, make_app_state());
        const {app, picked} = setup_result;
        open(setup_result);
        expect(app.container.querySelector("input")).toBeNull();
        const list = app.container.querySelector(".channel-picker-options")!;
        expect(document.activeElement).toBe(list);
        expect(list.getAttribute("aria-activedescendant")).toBe(
            app.container.querySelector('[role="option"]')!.id,
        );
        key(list, "ArrowDown");
        key(list, "Enter");
        expect(picked).toEqual([10]);
        app.dispose();
    });

    it("says when there are no channels", () => {
        const setup_result = setup(undefined, make_app_state({channels: {}}));
        const {app} = setup_result;
        open(setup_result);
        expect(app.container.querySelector(".channel-picker-empty")!.textContent).toBe(
            "There are no channels you can post in.",
        );
        expect(
            app.container
                .querySelector(".channel-picker-options")!
                .hasAttribute("aria-activedescendant"),
        ).toBe(false);
        app.dispose();
    });

    it("opens above the button when there is room, else below", () => {
        const setup_result = setup(9);
        const {button, popover, app} = setup_result;
        const rect = (top: number): DOMRect => new DOMRect(20, top, 100, 30);
        button.getBoundingClientRect = () => rect(500);
        open(setup_result);
        expect(popover.style.bottom).toBe(`${window.innerHeight - 500 + 4}px`);
        expect(popover.style.left).toBe("20px");
        popover.hidePopover();
        button.getBoundingClientRect = () => rect(10);
        open(setup_result);
        expect(popover.style.top).toBe("44px");
        expect(popover.style.bottom).toBe("auto");
        app.dispose();
    });
});
