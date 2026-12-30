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

function render_list({
    more_channels = 0,
    chosen_id,
}: {more_channels?: number; chosen_id?: number} = {}): Rendered {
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
            const [selected_id, set_selected_id] = createSignal(chosen_id);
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
                        present_id={2}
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
const list_height = 140;
const fade_height = 20;

// Rows below each other in a list with room for three and a half.
function mock_layout(): void {
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (
        this: HTMLElement,
    ) {
        const list = this.closest("[role=listbox]");
        if (list === null || list === this) {
            return 0;
        }
        const row = this.role === "group" ? this.querySelector("[role=option]")! : this;
        return [...list.querySelectorAll("[role=option]")].indexOf(row) * row_height;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
        this: HTMLElement,
    ) {
        return this.role === "listbox" ? list_height : row_height;
    });
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

it("shows the channels at once, with the present one named but not chosen", () => {
    const app = render_list();
    expect(app.options().map((option) => name_of(option))).toEqual([
        "design",
        "frontend",
        "mobile",
        "Rome",
    ]);
    expect(app.options().map((option) => option.getAttribute("aria-selected"))).toEqual([
        "false",
        "false",
        "false",
        "false",
    ]);
    expect(app.container.querySelector(".channel-choice-selected")).toBeNull();
    expect(app.options()[1]!.textContent).toContain("It is here now");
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

it("moves the highlight with the arrow keys, starting at the present channel", () => {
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
    // The first match, although the present channel matches too.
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

it("keeps the chosen channel in view above the matches", () => {
    const app = render_list({chosen_id: 3});
    const chosen = (): (string | undefined)[] =>
        app
            .options()
            .filter((option) => option.getAttribute("aria-selected") === "true")
            .map((option) => name_of(option));
    expect(chosen()).toEqual(["mobile"]);
    type(app, "rome");
    expect(app.options().map((option) => name_of(option))).toEqual(["mobile", "Rome"]);
    expect(chosen()).toEqual(["mobile"]);
    expect(app.container.querySelector("[role=group]")!.textContent).toMatch(/^New channel/);
    // Enter takes the match.
    expect(app.active()).toBe("Rome");
    type(app, "paris");
    expect(app.options().map((option) => name_of(option))).toEqual(["mobile"]);
    expect(app.container.textContent).toContain("No matching results");
    press(app, "Enter");
    expect(app.chosen).toEqual([]);
    // It is there only once if it matches.
    type(app, "o");
    expect(app.options().map((option) => name_of(option))).toEqual(["frontend", "mobile", "Rome"]);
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

it("starts with a whole row, near the present channel, and scrolls as the highlight needs", async () => {
    mock_layout();
    const app = render_list({more_channels: 6});
    const list = app.container.querySelector("[role=listbox]")!;
    const lowest = (index: number): number => (index + 1) * row_height + fade_height - list_height;
    await Promise.resolve();
    // One row above "frontend", which is the second.
    expect(list.scrollTop).toBe(0);
    press(app, "ArrowDown");
    press(app, "ArrowDown");
    await Promise.resolve();
    expect(list.scrollTop).toBe(lowest(3));
    list.scrollTop = 3 * row_height;
    press(app, "ArrowUp");
    await Promise.resolve();
    expect(list.scrollTop).toBe(2 * row_height);
    press(app, "ArrowUp");
    press(app, "ArrowUp");
    await Promise.resolve();
    expect(list.scrollTop).toBe(0);
    app.dispose();
});

it("goes back to the chosen channel when the filter is cleared", async () => {
    mock_layout();
    const app = render_list({more_channels: 6, chosen_id: 103});
    const list = app.container.querySelector("[role=listbox]")!;
    await Promise.resolve();
    // One row above it, which is the seventh.
    expect(list.scrollTop).toBe(5 * row_height);
    type(app, "e");
    await Promise.resolve();
    expect(list.scrollTop).toBe(0);
    press(app, "Escape");
    await Promise.resolve();
    expect(app.active()).toBe("team 103");
    expect(list.scrollTop).toBe(5 * row_height);
    app.dispose();
});

it("keeps the chosen channel in view when the list gets lower", async () => {
    mock_layout();
    const app = render_list({more_channels: 6, chosen_id: 103});
    const list = app.container.querySelector("[role=listbox]")!;
    await Promise.resolve();
    list.scrollTop = 0;
    window.dispatchEvent(new Event("resize"));
    expect(list.scrollTop).toBe(5 * row_height);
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
    const app = render_list({more_channels: 60});
    const names = (): (string | undefined)[] => app.options().map((option) => name_of(option));
    expect(names()).not.toContain("team 155");
    type(app, "team 155");
    press(app, "Enter");
    expect(names()).toContain("team 155");
    expect(names()).not.toContain("team 154");
    app.dispose();
});
