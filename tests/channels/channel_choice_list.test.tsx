import {createSignal, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {ChannelChoiceList} from "../../src/channels/channel_choice_list.tsx";
import type {ChannelInfo} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

type Rendered = RenderedApp & {
    chosen: number[];
    filter: HTMLInputElement;
    options: () => HTMLElement[];
    // The name of the channel that Enter would choose.
    active: () => string | undefined;
    submitted: () => boolean;
};

function name_of(option: Element | null): string | undefined {
    return option?.querySelector(".channel-choice-name")?.textContent;
}

function render_list(more_channels = 0): Rendered {
    const state = make_app_state({
        channels: {
            1: make_channel({
                stream_id: 1,
                name: "design",
                rendered_description: '<p>See <a href="https://example.com">this</a></p>',
            }),
            2: make_channel({stream_id: 2, name: "frontend"}),
            3: make_channel({stream_id: 3, name: "mobile"}),
            ...Object.fromEntries(
                Array.from({length: more_channels}, (_, index) => {
                    const stream_id = 100 + index;
                    return [stream_id, make_channel({stream_id, name: `team ${stream_id}`})];
                }),
            ),
        },
        unsubscribed_channels: {20: make_channel_info({stream_id: 20, name: "Rome"})},
    });
    const channels: ChannelInfo[] = [
        ...Object.values(state.channels),
        state.unsubscribed_channels[20]!,
    ];
    const chosen: number[] = [];
    let submitted = false;
    const app = render_with_app(
        () => {
            const [selected_id, set_selected_id] = createSignal(2);
            return (
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        submitted = true;
                    }}
                >
                    <ChannelChoiceList
                        label="New channel"
                        channels={channels}
                        selected_id={selected_id()}
                        note={(channel) => (channel.stream_id === 2 ? "Here" : undefined)}
                        on_select={(id) => {
                            chosen.push(id);
                            set_selected_id(id);
                        }}
                        filter_ref={() => undefined}
                    />
                </form>
            );
        },
        {state},
    );
    flush();
    const filter = app.container.querySelector<HTMLInputElement>("[role=combobox]")!;
    return {
        ...app,
        chosen,
        filter,
        options: () => [...app.container.querySelectorAll<HTMLElement>("[role=option]")],
        active: () =>
            name_of(document.querySelector(`#${filter.getAttribute("aria-activedescendant")!}`)),
        submitted: () => submitted,
    };
}

function press(app: Rendered, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
    });
    app.filter.dispatchEvent(event);
    flush();
    return event;
}

function type(app: Rendered, value: string): void {
    app.filter.value = value;
    app.filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

const row_height = 40;
const list_height = 100;
const fade_height = 20;

// Rows below each other in a list with room for two and a half.
function mock_layout(): void {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
        this: Element,
    ) {
        const list = this.closest("[role=listbox]");
        if (list === null || list === this) {
            return new DOMRect(0, 0, 300, list_height);
        }
        const index = [...list.querySelectorAll("[role=option]")].indexOf(this);
        return new DOMRect(0, index * row_height - list.scrollTop, 300, row_height);
    });
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

it("shows the channels at once, with the chosen one marked", () => {
    const app = render_list();
    expect(app.options().map((option) => name_of(option))).toEqual([
        "design",
        "frontend",
        "mobile",
        "Rome",
    ]);
    expect(app.options().map((option) => option.getAttribute("aria-selected"))).toEqual([
        "false",
        "true",
        "false",
        "false",
    ]);
    expect(app.options()[1]!.textContent).toContain("Here");
    // A link in a description can't take the click or the focus.
    expect(app.container.querySelector("a")!.closest("[inert]")).not.toBeNull();
    const groups = [...app.container.querySelectorAll("[role=group]")].map(
        (group) =>
            document.querySelector(`#${group.getAttribute("aria-labelledby")!}`)!.textContent,
    );
    expect(groups).toEqual(["Channels", "Not subscribed"]);
    app.dispose();
});

it("chooses with a click", () => {
    const app = render_list();
    const press_down = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
    app.options()[3]!.dispatchEvent(press_down);
    // The focus stays where it is.
    expect(press_down.defaultPrevented).toBe(true);
    app.options()[3]!.click();
    flush();
    expect(app.chosen).toEqual([20]);
    expect(app.options()[3]!.getAttribute("aria-selected")).toBe("true");
    app.dispose();
});

it("moves the highlight with the arrow keys, starting at the chosen channel", () => {
    const app = render_list();
    expect(app.active()).toBe("frontend");
    // It shows only while the keys work.
    expect(app.container.querySelector(".channel-choice-active")).toBeNull();
    app.filter.focus();
    flush();
    expect(name_of(app.container.querySelector(".channel-choice-active"))).toBe("frontend");
    press(app, "ArrowDown");
    press(app, "ArrowDown");
    expect(app.active()).toBe("Rome");
    press(app, "ArrowDown");
    expect(app.active()).toBe("design");
    press(app, "ArrowUp");
    expect(app.active()).toBe("Rome");
    expect(app.chosen).toEqual([]);
    expect(press(app, "Enter").defaultPrevented).toBe(true);
    expect(app.chosen).toEqual([20]);
    app.dispose();
});

it("filters, and shows every channel again once one is chosen", () => {
    const app = render_list();
    type(app, "e");
    // The first match, although the chosen channel matches too.
    expect(app.active()).toBe("design");
    type(app, "mo");
    expect(app.options().map((option) => name_of(option))).toEqual(["mobile"]);
    expect(app.active()).toBe("mobile");
    press(app, "Enter");
    expect(app.chosen).toEqual([3]);
    expect(app.filter.value).toBe("");
    expect(app.options()).toHaveLength(4);
    app.dispose();
});

it("says so when nothing matches, and keeps Enter from the form", () => {
    const app = render_list();
    type(app, "paris");
    expect(app.options()).toEqual([]);
    expect(app.container.querySelector(".channel-choice-empty")!.textContent).toBe(
        "No matching results",
    );
    expect(app.filter.hasAttribute("aria-activedescendant")).toBe(false);
    press(app, "ArrowDown");
    expect(press(app, "Enter").defaultPrevented).toBe(true);
    expect(app.chosen).toEqual([]);
    expect(app.submitted()).toBe(false);
    app.dispose();
});

it("clears the filter with the first Escape, and leaves the next to the dialog", () => {
    const app = render_list();
    type(app, "mo");
    expect(press(app, "Escape").defaultPrevented).toBe(true);
    expect(app.options()).toHaveLength(4);
    expect(press(app, "Escape").defaultPrevented).toBe(false);
    app.dispose();
});

it("leaves the keys to an input method while it composes", () => {
    const app = render_list();
    expect(press(app, "Enter", {isComposing: true}).defaultPrevented).toBe(false);
    expect(app.chosen).toEqual([]);
    app.dispose();
});

it("scrolls to the chosen channel, and as far as the highlight needs", async () => {
    mock_layout();
    const app = render_list();
    const list = app.container.querySelector("[role=listbox]")!;
    await Promise.resolve();
    // The second row, with its middle in the middle of the list.
    expect(list.scrollTop).toBe(10);
    press(app, "ArrowDown");
    await Promise.resolve();
    expect(list.scrollTop).toBe(3 * row_height - list_height + fade_height);
    press(app, "ArrowUp");
    await Promise.resolve();
    expect(list.scrollTop).toBe(40);
    press(app, "ArrowUp");
    await Promise.resolve();
    expect(list.scrollTop).toBe(0);
    type(app, "Rome");
    press(app, "Enter");
    await Promise.resolve();
    expect(list.scrollTop).toBe(3.5 * row_height - list_height / 2);
    app.dispose();
});

it("scrolls up as far as a row above needs", async () => {
    mock_layout();
    const app = render_list();
    const list = app.container.querySelector("[role=listbox]")!;
    await Promise.resolve();
    // To the last row, and back to the one before it.
    press(app, "ArrowDown");
    await Promise.resolve();
    press(app, "ArrowDown");
    await Promise.resolve();
    list.scrollTop = 3 * row_height;
    press(app, "ArrowUp");
    await Promise.resolve();
    expect(list.scrollTop).toBe(2 * row_height);
    app.dispose();
});

it("goes back to the chosen channel when the filter is cleared", async () => {
    mock_layout();
    const app = render_list();
    const list = app.container.querySelector("[role=listbox]")!;
    app.options()[3]!.click();
    type(app, "e");
    await Promise.resolve();
    expect(list.scrollTop).toBe(0);
    press(app, "Escape");
    await Promise.resolve();
    expect(app.active()).toBe("Rome");
    expect(list.scrollTop).toBe(3.5 * row_height - list_height / 2);
    app.dispose();
});

it("moves the highlight to a channel that is clicked", () => {
    const app = render_list();
    press(app, "ArrowDown");
    expect(app.active()).toBe("mobile");
    app.options()[0]!.click();
    flush();
    expect(app.active()).toBe("design");
    app.dispose();
});

it("draws the chosen channel of a long list wherever the list is scrolled", () => {
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            observe = vi.fn();
            unobserve = vi.fn();
            disconnect = vi.fn();
        },
    );
    const app = render_list(60);
    const names = (): (string | undefined)[] => app.options().map((option) => name_of(option));
    expect(names()).not.toContain("team 155");
    type(app, "team 155");
    press(app, "Enter");
    expect(names()).toContain("team 155");
    expect(names()).not.toContain("team 154");
    app.dispose();
});
