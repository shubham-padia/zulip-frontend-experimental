import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {EnterSendsMenu} from "../../src/compose/compose_send_menu.tsx";
import type {ScheduleChoice} from "../../src/scheduled_messages/schedule_options.tsx";
import {stub_popover_api} from "../fixtures/popover.ts";

let cleanup: (() => void) | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.replaceChildren();
});

function mount(options: {enter_sends: boolean; is_mac?: boolean}): {
    container: HTMLElement;
    changes: boolean[];
    button: HTMLButtonElement;
    items: () => HTMLElement[];
} {
    const [enter_sends, set_enter_sends] = createSignal(options.enter_sends);
    const changes: boolean[] = [];
    const container = document.createElement("div");
    document.body.append(container);
    cleanup = render(
        () => (
            <EnterSendsMenu
                enter_sends={enter_sends()}
                is_mac={options.is_mac ?? false}
                on_change={(value) => {
                    changes.push(value);
                    set_enter_sends(value);
                }}
            />
        ),
        container,
    );
    flush();
    return {
        container,
        changes,
        button: container.querySelector<HTMLButtonElement>(".compose-send-options")!,
        items: () => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')],
    };
}

function press_key(target: EventTarget, key: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    flush();
    return event;
}

function click(element: HTMLElement): void {
    element.click();
    flush();
}

function hint(): string | null | undefined {
    return document.querySelector(".compose-send-hint")?.textContent;
}

describe("EnterSendsMenu", () => {
    it("names the key that sends", () => {
        mount({enter_sends: true});
        expect(hint()).toBe("Press Enter to send");
        cleanup?.();
        mount({enter_sends: false});
        expect(hint()).toBe("Press Ctrl+Enter to send");
        cleanup?.();
        mount({enter_sends: false, is_mac: true});
        expect(hint()).toBe("Press Cmd+Enter to send");
    });

    it("switches the setting from its menu", () => {
        const {button, items, changes} = mount({enter_sends: false});
        click(button);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(items().map((item) => item.textContent)).toEqual([
            "Press Enter to sendPress Ctrl+Enter to add a new line",
            "Press Ctrl+Enter to sendPress Enter to add a new line",
        ]);
        expect(items().map((item) => item.getAttribute("aria-checked"))).toEqual(["false", "true"]);
        expect(document.activeElement).toBe(items()[1]);
        click(items()[0]!);
        expect(changes).toEqual([true]);
        expect(items()).toEqual([]);
        expect(hint()).toBe("Press Enter to send");
    });

    it("works from the keyboard", () => {
        const {button, items, changes} = mount({enter_sends: true});
        click(button);
        expect(document.activeElement).toBe(items()[0]);
        press_key(items()[0]!, "ArrowDown");
        expect(document.activeElement).toBe(items()[1]);
        press_key(items()[1]!, "ArrowDown");
        expect(document.activeElement).toBe(items()[0]);
        press_key(items()[0]!, "ArrowUp");
        expect(document.activeElement).toBe(items()[1]);
        press_key(items()[1]!, "k");
        expect(document.activeElement).toBe(items()[0]);
        press_key(items()[0]!, "j");
        expect(document.activeElement).toBe(items()[1]);
        press_key(items()[1]!, "Home");
        expect(document.activeElement).toBe(items()[0]);
        press_key(items()[0]!, "End");
        expect(document.activeElement).toBe(items()[1]);
        expect(press_key(items()[1]!, "a").defaultPrevented).toBe(false);
        click(items()[1]!);
        expect(changes).toEqual([false]);
    });

    it("does not report choosing the current setting", () => {
        const {button, items, changes} = mount({enter_sends: true});
        click(button);
        click(items()[0]!);
        expect(changes).toEqual([]);
        expect(items()).toEqual([]);
    });

    it("closes on Esc without letting the key through", () => {
        const {button, items} = mount({enter_sends: true});
        let reached_window = false;
        const on_keydown = (): void => {
            reached_window = true;
        };
        window.addEventListener("keydown", on_keydown);
        click(button);
        press_key(items()[0]!, "Escape");
        window.removeEventListener("keydown", on_keydown);
        expect(reached_window).toBe(false);
        expect(items()).toEqual([]);
        expect(document.activeElement).toBe(button);
    });

    it("closes on a second click, or a click outside", () => {
        const {button, items} = mount({enter_sends: true});
        click(button);
        click(button);
        expect(items()).toEqual([]);
        click(button);
        items()[0]!.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(items()).toHaveLength(2);
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(items()).toEqual([]);
    });
});

describe("EnterSendsMenu's schedule items", () => {
    beforeEach(() => {
        // Tuesday, Dec 1, 2026, 8:00 AM.
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(new Date(2026, 11, 1, 8));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function seconds(year: number, month: number, day: number, hour: number): number {
        return new Date(year, month - 1, day, hour).getTime() / 1000;
    }

    function mount_with_schedule(
        schedule_for?: number,
        can_schedule = true,
    ): {
        container: HTMLElement;
        button: HTMLButtonElement;
        choices: ScheduleChoice[];
        menu_items: () => HTMLElement[];
    } {
        const choices: ScheduleChoice[] = [];
        const container = document.createElement("div");
        document.body.append(container);
        cleanup = render(
            () => (
                <EnterSendsMenu
                    enter_sends={true}
                    is_mac={false}
                    on_change={(value) => {
                        expect(value).toBe(false);
                    }}
                    schedule={{
                        twenty_four_hour_time: false,
                        schedule_for,
                        can_schedule: () => can_schedule,
                        on_schedule(choice) {
                            choices.push(choice);
                        },
                    }}
                />
            ),
            container,
        );
        flush();
        return {
            container,
            button: container.querySelector<HTMLButtonElement>(".compose-send-options")!,
            choices,
            menu_items: () => [
                ...document.querySelectorAll<HTMLElement>(
                    '[role="menuitem"], [role="menuitemradio"]',
                ),
            ],
        };
    }

    it("offers no times for a message that may not be scheduled", () => {
        const {button, menu_items} = mount_with_schedule(undefined, false);
        button.click();
        flush();
        menu_items()
            .find((item) => item.textContent === "Schedule message")!
            .click();
        flush();
        expect(document.querySelector('[role="menu"]')).toBeNull();
    });

    function labels(items: HTMLElement[]): string[] {
        return items.map((item) => item.textContent);
    }

    it("offers to schedule the message and to view scheduled messages", () => {
        const {button, menu_items} = mount_with_schedule();
        click(button);
        expect(labels(menu_items()).slice(2)).toEqual([
            "Schedule message",
            "View scheduled messages",
        ]);
        expect(menu_items()[3]?.getAttribute("href")).toBe("#scheduled");
        // The arrow keys go through every item.
        press_key(menu_items()[0]!, "ArrowUp");
        expect(document.activeElement).toBe(menu_items()[3]);
    });

    it("schedules for the time of a message that is no longer scheduled", () => {
        const {button, menu_items, choices} = mount_with_schedule(seconds(2026, 12, 2, 16));
        click(button);
        const item = menu_items()[3]!;
        expect(item.textContent).toBe("Schedule for Dec 2, 2026 at 4:00 PM");
        click(item);
        expect(choices).toEqual([{timestamp: seconds(2026, 12, 2, 16), below_minimum: false}]);
        expect(menu_items()).toEqual([]);
    });

    it("schedules at a preset time", async () => {
        const {button, menu_items, choices} = mount_with_schedule();
        click(button);
        click(menu_items()[2]!);
        expect(document.querySelector(".compose-send-menu-header")?.textContent).toBe(
            "Schedule message",
        );
        expect(labels(menu_items())).toEqual([
            "Today at 9:00 AM",
            "Today at 4:00 PM",
            "Tomorrow at 9:00 AM",
            "Tomorrow at 4:00 PM",
            "Custom time",
        ]);
        await Promise.resolve();
        expect(document.activeElement).toBe(menu_items()[0]);
        press_key(menu_items()[0]!, "ArrowDown");
        press_key(menu_items()[1]!, "ArrowDown");
        click(menu_items()[2]!);
        expect(choices).toEqual([{timestamp: seconds(2026, 12, 2, 9), below_minimum: false}]);
        expect(menu_items()).toEqual([]);
    });

    it("stops offering a time that comes too near while it is open", async () => {
        vi.useFakeTimers({toFake: ["Date", "setInterval", "clearInterval"]});
        vi.setSystemTime(new Date(2026, 11, 1, 8, 53));
        const {button, menu_items} = mount_with_schedule();
        click(button);
        click(menu_items()[2]!);
        await Promise.resolve();
        const [first_item] = menu_items();
        expect(first_item!.textContent).toBe("Today at 9:00 AM");
        vi.advanceTimersByTime(60 * 1000);
        expect(document.activeElement).toBe(first_item);
        // The server wants five minutes.
        vi.advanceTimersByTime(60 * 1000);
        flush();
        await Promise.resolve();
        expect(labels(menu_items())[0]).toBe("Today at 4:00 PM");
        expect(document.activeElement).toBe(menu_items()[0]);
    });

    it("schedules at a custom time, no sooner than the server allows", () => {
        const {button, menu_items, choices} = mount_with_schedule();
        click(button);
        click(menu_items()[2]!);
        click(menu_items().at(-1)!);
        const input = document.querySelector<HTMLInputElement>("input[type='datetime-local']")!;
        expect(document.activeElement).toBe(input);
        expect(input.value).toBe("2026-12-01T09:00");
        expect(input.min).toBe("2026-12-01T08:05");
        const step = (label: string): void => {
            click(
                document.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(label)}"]`)!,
            );
        };
        step("Half an hour later");
        expect(input.value).toBe("2026-12-01T09:30");
        step("Half an hour earlier");
        expect(input.value).toBe("2026-12-01T09:00");
        const submit = document.querySelector<HTMLButtonElement>(
            ".compose-send-menu-schedule-button",
        )!;
        click(submit);
        expect(choices).toEqual([{timestamp: seconds(2026, 12, 1, 9), below_minimum: false}]);

        click(button);
        click(menu_items()[2]!);
        click(menu_items().at(-1)!);
        const earlier = document.querySelector<HTMLInputElement>("input[type='datetime-local']")!;
        // Time passes while the menu is open, so the earliest time
        // it allows is too soon.
        vi.setSystemTime(new Date(2026, 11, 1, 8, 3));
        earlier.value = "2026-12-01T08:05";
        earlier.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(document.querySelector(".compose-send-menu-custom-time p")?.textContent).toBe(
            "Messages must be scheduled at least 5 minutes in the future.",
        );
        earlier.value = "";
        earlier.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        const schedule_button = document.querySelector<HTMLButtonElement>(
            ".compose-send-menu-schedule-button",
        )!;
        expect(schedule_button.disabled).toBe(true);
        earlier.value = "2026-12-01T08:05";
        earlier.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        click(schedule_button);
        expect(choices).toEqual([
            choices[0],
            {timestamp: seconds(2026, 12, 1, 8) + 8 * 60, below_minimum: true},
        ]);
    });

    it("closes the custom time on Esc", () => {
        const {button, menu_items} = mount_with_schedule();
        click(button);
        click(menu_items()[2]!);
        click(menu_items().at(-1)!);
        const input = document.querySelector<HTMLInputElement>("input[type='datetime-local']")!;
        expect(press_key(input, "ArrowDown").defaultPrevented).toBe(false);
        press_key(input, "Escape");
        expect(document.querySelector(".compose-send-menu-list")).toBeNull();
        expect(document.activeElement).toBe(button);
    });
});

it("leads to the drafts when the compose box has no room for the link", () => {
    const [draft_count, set_draft_count] = createSignal<number | undefined>(undefined);
    const container = document.createElement("div");
    document.body.append(container);
    cleanup = render(
        () => (
            <EnterSendsMenu
                enter_sends
                is_mac={false}
                on_change={() => undefined}
                draft_count={draft_count()}
            />
        ),
        container,
    );
    flush();
    const button = container.querySelector<HTMLButtonElement>(".compose-send-options")!;
    const link = (): HTMLAnchorElement | null => document.querySelector('a[href="#drafts"]');
    click(button);
    expect(link()).toBeNull();
    set_draft_count(0);
    flush();
    expect(link()!.textContent).toBe("View drafts");
    set_draft_count(100);
    flush();
    expect(link()!.textContent).toBe("View drafts99+");

    press_key(document.activeElement!, "ArrowUp");
    expect(document.activeElement).toBe(link());
    click(link()!);
    expect(document.querySelector('[role="menu"]')).toBeNull();
});
