import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {EmojiPicker} from "../../src/emoji/emoji_picker.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {drop_on_page} from "../fixtures/drop.ts";
import {make_realm_emoji, server_emoji_data} from "../fixtures/emoji_data.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

type Setup = {
    app: RenderedApp;
    filter: HTMLInputElement;
    picked: string[];
    closes: () => number;
};

async function setup(): Promise<Setup> {
    stub_fetch_sequence([[200, server_emoji_data]]);
    const base = make_app_state();
    const picked: string[] = [];
    let closes = 0;
    const app = render_with_app(
        () => (
            <EmojiPicker
                on_select={(name) => {
                    picked.push(name);
                }}
                on_close={() => {
                    closes += 1;
                }}
            />
        ),
        {
            state: make_app_state({
                realm: {...base.realm, server_emoji_data_url: `/emoji-${Math.random()}.json`},
                realm_emoji: {1: make_realm_emoji({id: "1", name: "party_parrot"})},
                // The user reacted with the guitar often enough for it
                // to be frequently used.
                messages: Object.fromEntries(
                    [1, 2, 3].map((id) => [
                        id,
                        make_channel_message({
                            id,
                            reactions: [
                                {
                                    emoji_name: "guitar",
                                    emoji_code: "1f3b8",
                                    reaction_type: "unicode_emoji",
                                    user_id: 11,
                                },
                            ],
                        }),
                    ]),
                ),
            }),
        },
    );
    await settle();
    return {
        app,
        filter: app.container.querySelector("input")!,
        picked,
        closes: () => closes,
    };
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    target.dispatchEvent(event);
    flush();
    return event.defaultPrevented;
}

function type(filter: HTMLInputElement, text: string): void {
    filter.value = text;
    filter.setSelectionRange(text.length, text.length);
    filter.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function focused_name(): string | null {
    return document.activeElement?.getAttribute("aria-label") ?? null;
}

function headings(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll(".emoji-picker-heading")].map(
        (heading) => heading.textContent ?? "",
    );
}

function emoji(app: RenderedApp, section: number, index: number): HTMLElement {
    return app.container.querySelector<HTMLElement>(
        `[data-section="${CSS.escape(String(section))}"][data-index="${CSS.escape(String(index))}"]`,
    )!;
}

describe("EmojiPicker", () => {
    it("takes the focus itself on a touch screen", async () => {
        vi.stubGlobal("matchMedia", (query: string) => ({matches: query.includes("hover: none")}));
        const {app, closes} = await setup();
        const picker = app.container.querySelector(".emoji-picker")!;
        expect(document.activeElement).toBe(picker);
        press(picker, "ArrowDown");
        expect(document.activeElement!.closest(".emoji-picker-map")).not.toBeNull();
        press(document.activeElement!, "Escape");
        expect(closes()).toBe(1);
        app.dispose();
    });

    it("shows the catalog by category, with frequently used emoji first", async () => {
        const {app, filter} = await setup();
        expect(document.activeElement).toBe(filter);
        expect(headings(app)).toEqual([
            "Frequently used",
            "Smileys & Emotion",
            "People & Body",
            "Animals & Nature",
            "Activities",
            "Travel & Places",
            "Objects",
            "Flags",
            "Custom",
        ]);
        expect(
            [...app.container.querySelectorAll(".emoji-picker-tab")].map((tab) =>
                tab.getAttribute("aria-label"),
            ),
        ).toEqual(headings(app));
        expect(
            [...app.container.querySelectorAll('[data-section="8"]')].map((button) =>
                button.getAttribute("aria-label"),
            ),
        ).toEqual(["party parrot", "zulip"]);
        expect(
            app.container.querySelector('[aria-current="true"]')!.getAttribute("aria-label"),
        ).toBe("Frequently used");
        app.dispose();
    });

    it("searches, and picks the first result with Enter", async () => {
        const {app, filter, picked} = await setup();
        type(filter, "smile");
        expect(headings(app)).toEqual(["Search results"]);
        expect(app.container.querySelector('[aria-current="true"]')).toBeNull();
        expect(
            [...app.container.querySelectorAll(".emoji-picker-emoji")].map((button) =>
                button.getAttribute("aria-label"),
            ),
        ).toEqual(["smile", "slight smile"]);
        press(filter, "Enter", {isComposing: true});
        expect(picked).toEqual([]);
        press(filter, "Enter");
        expect(picked).toEqual(["smile"]);

        expect(app.container.querySelector(".emoji-picker-no-results")).toBeNull();
        type(filter, "zzz");
        expect(app.container.querySelector(".emoji-picker-no-results")!.textContent).toBe(
            "No matching results",
        );
        press(filter, "Enter");
        expect(press(filter, "ArrowDown")).toBe(false);
        expect(picked).toEqual(["smile"]);
        app.dispose();
    });

    it("moves through the grid with the arrow keys", async () => {
        const {app, filter} = await setup();
        const key = (name: string): void => {
            press(document.activeElement!, name);
        };
        expect(press(filter, "ArrowLeft")).toBe(false);
        press(filter, "ArrowDown");
        expect(focused_name()).toBe("guitar");
        expect(app.container.querySelector(".emoji-picker-showcase-name")!.textContent).toBe(
            "guitar",
        );
        expect(emoji(app, 0, 0).getAttribute("tabindex")).toBe("0");
        expect(emoji(app, 1, 0).getAttribute("tabindex")).toBe("-1");
        key("ArrowRight");
        expect(focused_name()).toBe("grinning");
        key("ArrowRight");
        expect(focused_name()).toBe("smile");
        // Past the section's last row, the next section's row.
        key("ArrowDown");
        expect(focused_name()).toBe("+1");
        key("ArrowUp");
        expect(focused_name()).toBe("grinning");
        key("ArrowLeft");
        expect(focused_name()).toBe("guitar");
        key("ArrowUp");
        expect(document.activeElement).toBe(filter);
        // The one that Enter picks.
        expect(app.container.querySelector(".emoji-picker-showcase-name")!.textContent).toBe(
            "guitar",
        );

        press(filter, "Tab");
        key("ArrowLeft");
        expect(document.activeElement).toBe(filter);
        expect(press(filter, "Tab", {shiftKey: true})).toBe(false);
        press(filter, "ArrowRight");
        expect(focused_name()).toBe("guitar");

        key("PageDown");
        expect(focused_name()).toBe("grinning");
        key("PageUp");
        expect(focused_name()).toBe("guitar");
        key("PageUp");
        expect(focused_name()).toBe("guitar");
        emoji(app, 8, 1).focus();
        flush();
        key("PageDown");
        key("ArrowRight");
        expect(focused_name()).toBe("zulip");
        key("Enter");
        app.dispose();
    });

    it("sends typing in the grid to the filter", async () => {
        const {app, filter} = await setup();
        press(filter, "ArrowDown");
        press(document.activeElement!, "o");
        expect(document.activeElement).toBe(filter);
        expect(filter.value).toBe("o");
        expect(headings(app)).toEqual(["Search results"]);
        press(filter, "ArrowDown");
        press(document.activeElement!, "Backspace");
        expect(filter.value).toBe("");
        press(filter, "ArrowDown");
        expect(press(document.activeElement!, "a", {ctrlKey: true})).toBe(false);
        expect(press(document.activeElement!, " ")).toBe(false);
        expect(press(document.activeElement!, "Shift")).toBe(false);
        app.dispose();
    });

    it("picks with the mouse, and focuses what it moves over", async () => {
        const {app, picked} = await setup();
        const octopus = app.container.querySelector<HTMLElement>('[aria-label="octopus"]')!;
        octopus.dispatchEvent(new MouseEvent("mousemove", {bubbles: true}));
        expect(document.activeElement).toBe(octopus);
        octopus.dispatchEvent(new MouseEvent("mousemove", {bubbles: true}));
        octopus.click();
        expect(picked).toEqual(["octopus"]);
        app.dispose();
    });

    it("scrolls to a category from its tab, leaving a search", async () => {
        const {app, filter} = await setup();
        const map = app.container.querySelector<HTMLElement>(".emoji-picker-map")!;
        const custom = app.container.querySelector<HTMLElement>('[data-heading="8"]')!;
        Object.defineProperty(custom, "offsetTop", {value: 500});
        const tabs = app.container.querySelectorAll<HTMLElement>(".emoji-picker-tab");
        tabs[8]!.click();
        expect(map.scrollTop).toBe(500);
        type(filter, "octo");
        tabs[0]!.click();
        expect(filter.value).toBe("");
        expect(headings(app)).toHaveLength(9);

        Object.defineProperties(map, {
            clientHeight: {value: 200, configurable: true},
            scrollHeight: {value: 2000, configurable: true},
        });
        map.scrollTop = 550;
        map.dispatchEvent(new Event("scroll"));
        flush();
        expect(
            app.container.querySelector('[aria-current="true"]')!.getAttribute("aria-label"),
        ).toBe("Custom");
        app.dispose();
    });

    it("closes on a colon, but not in a search", async () => {
        const {app, filter, closes} = await setup();
        type(filter, "smile");
        press(filter, ":");
        expect(closes()).toBe(0);
        type(filter, "");
        press(filter, ":");
        expect(closes()).toBe(1);
        press(filter, "ArrowDown");
        press(document.activeElement!, ":");
        expect(closes()).toBe(2);
        app.dispose();
    });

    it("closes on Escape and on a press outside", async () => {
        const {app, filter, closes} = await setup();
        expect(press(filter, "Escape")).toBe(true);
        expect(closes()).toBe(1);
        expect(press(filter, "[", {ctrlKey: true})).toBe(true);
        expect(closes()).toBe(2);
        filter.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(closes()).toBe(2);
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(closes()).toBe(3);
        // No press comes before files dropped on the page.
        drop_on_page(["Files"]);
        expect(closes()).toBe(4);
        app.dispose();
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(closes()).toBe(4);
    });

    it("fills sections as they scroll near or the keyboard reaches them", async () => {
        type Entry = {target: Element; isIntersecting: boolean};
        const observers: {
            callback: (entries: Entry[]) => void;
            observed: Set<Element>;
            disconnected: boolean;
        }[] = [];
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                record: (typeof observers)[number];
                constructor(callback: (entries: Entry[]) => void) {
                    this.record = {callback, observed: new Set(), disconnected: false};
                    observers.push(this.record);
                }
                observe(element: Element): void {
                    this.record.observed.add(element);
                }
                disconnect(): void {
                    this.record.observed.clear();
                    this.record.disconnected = true;
                }
            },
        );
        const {app, filter} = await setup();
        const filled = (): string[] =>
            [...app.container.querySelectorAll(".emoji-picker-section")]
                .filter((section) => section.querySelector(".emoji-picker-emoji") !== null)
                .map((section) => section.querySelector(".emoji-picker-heading")!.textContent);
        expect(filled()).toEqual(["Frequently used", "Smileys & Emotion"]);
        const objects = app.container
            .querySelector('[data-section-index="6"]')!
            .querySelector<HTMLElement>(".emoji-picker-grid")!;
        expect(objects.style.minHeight).toBe("calc(var(--scaled-px) * 38 + 6px)");

        const [observer] = observers;
        expect(observer!.observed.size).toBe(9);
        const intersect = (target: Element, isIntersecting: boolean): void => {
            observer!.callback([{target, isIntersecting}]);
            flush();
        };
        intersect(objects.parentElement!, false);
        expect(filled()).not.toContain("Objects");
        intersect(objects.parentElement!, true);
        expect(filled()).toContain("Objects");
        expect(objects.style.minHeight).toBe("");

        press(filter, "ArrowDown");
        press(document.activeElement!, "PageDown");
        press(document.activeElement!, "PageDown");
        expect(focused_name()).toBe("+1");
        expect(filled()).toContain("People & Body");

        // A search shows its one section, and starts over after it.
        type(filter, "smile");
        expect(filled()).toEqual(["Search results"]);
        type(filter, "");
        expect(filled()).toEqual(["Frequently used", "Smileys & Emotion"]);
        expect(observer!.observed.size).toBe(9);
        app.dispose();
        expect(observer!.disconnected).toBe(true);
    });
    it("follows custom emoji changes while open", async () => {
        const {app, filter} = await setup();
        const custom = (): string[] =>
            [...app.container.querySelectorAll('[data-section="8"]')].map(
                (button) => button.getAttribute("aria-label") ?? "",
            );
        app.update((draft) => {
            draft.realm_emoji["2"] = make_realm_emoji({id: "2", name: "big_smile"});
        });
        flush();
        expect(custom()).toEqual(["party parrot", "big smile", "zulip"]);
        type(filter, "big");
        expect(
            [...app.container.querySelectorAll(".emoji-picker-emoji")].map((button) =>
                button.getAttribute("aria-label"),
            ),
        ).toEqual(["big smile"]);
        type(filter, "");
        app.update((draft) => {
            draft.realm_emoji["1"]!.deactivated = true;
        });
        flush();
        expect(custom()).toEqual(["big smile", "zulip"]);
        app.dispose();
    });
});
