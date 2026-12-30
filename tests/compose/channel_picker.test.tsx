import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {ChannelPickerOption} from "../../src/compose/channel_picker.tsx";
import {ChannelPicker, get_channel_picker_options} from "../../src/compose/channel_picker.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {drop_on_page} from "../fixtures/drop.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {system_group_ids} from "../fixtures/example_group.ts";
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
    const names = (options: ChannelPickerOption[]): string[] =>
        options.map((option) => (option.type === "dm" ? "DM" : option.channel.name));
    const channels = [
        make_channel({stream_id: 1, name: "design"}),
        make_channel({stream_id: 2, name: "Backend"}),
        make_channel({stream_id: 3, name: "api design"}),
        make_channel({stream_id: 4, name: "zebra", pin_to_top: true}),
    ];

    it("puts the chosen channel first, then pinned ones, then by name", () => {
        expect(
            names(get_channel_picker_options(channels, "", {selected_stream_id: 1, dm: undefined})),
        ).toEqual(["design", "zebra", "api design", "Backend"]);
    });

    it("filters anywhere in a name, best match first", () => {
        expect(
            names(
                get_channel_picker_options(channels, " SIGN ", {
                    selected_stream_id: undefined,
                    dm: undefined,
                }),
            ),
        ).toEqual(["api design", "design"]);
        expect(
            names(
                get_channel_picker_options(channels, "des", {
                    selected_stream_id: undefined,
                    dm: undefined,
                }),
            ),
        ).toEqual(["design", "api design"]);
    });

    it("offers direct messages first or last, also as DM", () => {
        const options = (query: string, dm: "first" | "last"): string[] =>
            names(get_channel_picker_options(channels, query, {selected_stream_id: undefined, dm}));
        expect(options("", "first")).toEqual(["DM", "zebra", "api design", "Backend", "design"]);
        expect(options("", "last").at(-1)).toBe("DM");
        expect(options("dm", "first")).toEqual(["DM"]);
        expect(options("direct", "first")).toEqual(["DM"]);
        expect(options("back", "first")).toEqual(["Backend"]);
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
        expect(chosen.button.style.getPropertyValue("--color-channel")).toBe("#42c071");
        chosen.app.dispose();
    });

    it("closes when the user goes elsewhere", () => {
        const setup_result = setup(9);
        open(setup_result);
        window.history.replaceState(null, "", "#recent");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        expect(is_popover_open(setup_result.popover)).toBe(false);
        setup_result.app.dispose();
    });

    it("filters with the search box and picks with the keyboard", () => {
        const setup_result = setup(9);
        const {app, button, popover, picked} = setup_result;
        open(setup_result);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        const search = app.container.querySelector<HTMLInputElement>("input")!;
        expect(document.activeElement).toBe(search);
        expect(options(app)).toEqual(["Denmark", "announce", "Backend", "design", "Verona"]);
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
        // Enter must not submit the compose form around the picker,
        // and Escape must clear the filter, then close only the picker.
        expect(key(search, "Enter").defaultPrevented).toBe(true);
        expect(picked).toEqual([1]);
        expect(key(search, "Escape").defaultPrevented).toBe(true);
        expect(search.value).toBe("");
        expect(is_popover_open(popover)).toBe(true);
        expect(key(search, "Escape").defaultPrevented).toBe(true);
        expect(is_popover_open(popover)).toBe(false);
        expect(document.activeElement).toBe(button);
        app.dispose();
    });

    it("closes on Escape where there is no channel to choose", () => {
        const setup_result = setup(undefined, make_app_state({channels: {}}));
        const {app, button, popover} = setup_result;
        open(setup_result);
        const list = app.container.querySelector(".channel-picker-options")!;
        expect(options(app)).toEqual([]);
        expect(key(list, "Escape").defaultPrevented).toBe(true);
        expect(is_popover_open(popover)).toBe(false);
        expect(document.activeElement).toBe(button);
        app.dispose();
    });

    it("closes as files are dropped on the page", () => {
        const setup_result = setup(9);
        open(setup_result);
        drop_on_page(["Files"]);
        expect(is_popover_open(setup_result.popover)).toBe(false);
        setup_result.app.dispose();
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

    it("offers direct messages, and shows DM while they are chosen", () => {
        let dm_picks = 0;
        const state = many_channels_state();
        // Where no one may send direct messages, the option comes
        // last.
        state.realm.realm_direct_message_permission_group = system_group_ids.nobody;
        const app = render_with_app(
            () => (
                <ChannelPicker
                    channel_id={9}
                    is_dm={true}
                    on_select={() => undefined}
                    on_select_dm={() => {
                        dm_picks += 1;
                    }}
                />
            ),
            {state},
        );
        const button = app.container.querySelector("button")!;
        expect(button.textContent).toBe("DM");
        expect(button.getAttribute("aria-label")).toBe("Direct message");
        app.container.querySelector<HTMLElement>("[popover]")!.showPopover();
        flush();
        expect(options(app).at(-1)).toBe("Direct message");
        expect(app.container.querySelector(".channel-picker-current")!.textContent).toBe(
            "Direct message",
        );
        app.container.querySelectorAll<HTMLElement>('[role="option"]').item(5).click();
        expect(dm_picks).toBe(1);
        app.dispose();
    });

    it("lists nothing while it is closed", () => {
        const setup_result = setup(9);
        const {app, popover} = setup_result;
        expect(options(app)).toEqual([]);
        expect(app.container.querySelector(".channel-picker-empty")).toBeNull();
        open(setup_result);
        expect(options(app).length).toBeGreaterThan(0);
        popover.hidePopover();
        flush();
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("shows its error and shakes", () => {
        let shakes_ended = 0;
        const app = render_with_app(
            () => (
                <ChannelPicker
                    channel_id={undefined}
                    on_select={() => undefined}
                    error_id="hint"
                    shaking={true}
                    on_shake_end={() => {
                        shakes_ended += 1;
                    }}
                />
            ),
            {state: many_channels_state()},
        );
        const button = app.container.querySelector("button")!;
        expect(button.getAttribute("aria-invalid")).toBe("true");
        expect(button.getAttribute("aria-describedby")).toBe("hint");
        expect(button.classList.contains("compose-shake")).toBe(true);
        button.dispatchEvent(new Event("animationend"));
        expect(shakes_ended).toBe(1);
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
        // The chosen channel comes first.
        key(list, "ArrowDown");
        key(list, "Enter");
        expect(picked).toEqual([9]);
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
        expect(popover.style.bottom).toBe(`${window.innerHeight - 500 + 6}px`);
        expect(popover.style.left).toBe("20px");
        popover.hidePopover();
        button.getBoundingClientRect = () => rect(10);
        open(setup_result);
        expect(popover.style.top).toBe("46px");
        expect(popover.style.bottom).toBe("auto");
        app.dispose();
    });
});
