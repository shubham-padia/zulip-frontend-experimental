import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {DateTimePicker} from "../../src/controls/date_time_picker.tsx";
import {format_iso_date} from "../../src/dates.ts";
import {set_language} from "../../src/i18n.ts";
import {
    pick_day,
    picked_day,
    picker_foot,
    picker_submit,
    time_field,
    type_time,
} from "../fixtures/date_time_picker.ts";

// A Tuesday.
const now = new Date(2026, 5, 9, 10, 30);

let dispose: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(now);
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
});

function show_picker(
    options: {
        initial?: Date;
        after?: Date;
        twenty_four_hour_time?: boolean;
        submit_label_at?: (time: Date) => string;
    } = {},
): Date[] {
    const chosen: Date[] = [];
    dispose = render(
        () => (
            <DateTimePicker
                initial={new Date(2026, 5, 9, 11, 30)}
                twenty_four_hour_time={false}
                submit_label="Done"
                on_choose={(time) => {
                    chosen.push(time);
                }}
                {...options}
            />
        ),
        document.body,
    );
    flush();
    return chosen;
}

function click(label: string): void {
    document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label)}"]`)!.click();
    flush();
}

function press(key: string, modifiers: KeyboardEventInit = {}): void {
    document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {...modifiers, key, bubbles: true, cancelable: true}),
    );
    flush();
}

const focused_day = (): string | undefined =>
    document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset["day"]
        : undefined;

it("picks a day and a typed time in one window", () => {
    const chosen = show_picker();
    expect(picked_day()).toBe("2026-06-09");
    expect(picker_foot()).toBe("Tue, Jun 9, 11:30 AM");
    pick_day("2026-06-18");
    type_time("230");
    expect(picker_foot()).toBe("Thu, Jun 18, 2:30 PM");
    time_field().dispatchEvent(new Event("change", {bubbles: true}));
    flush();
    expect(time_field().value).toBe("2:30 PM");
    picker_submit().click();
    expect(chosen).toEqual([new Date(2026, 5, 18, 14, 30)]);
});

it("moves the time to full quarters of an hour, over midnight too", () => {
    const chosen = show_picker({twenty_four_hour_time: true});
    type_time("23:50");
    click("Quarter of an hour later");
    expect(time_field().value).toBe("00:00");
    expect(picked_day()).toBe("2026-06-10");
    time_field().focus();
    press("ArrowDown");
    expect(time_field().value).toBe("23:45");
    expect(picked_day()).toBe("2026-06-09");
    press("ArrowUp");
    expect(time_field().value).toBe("00:00");
    click("Quarter of an hour earlier");
    picker_submit().click();
    expect(chosen).toEqual([new Date(2026, 5, 9, 23, 45)]);
});

describe("in other languages", () => {
    afterEach(async () => {
        await set_language("en");
    });

    // "a. m." with spaces, "ч. am" with a word before it, and "오전"
    // in front of the time.
    it.each(["es", "ca", "bg", "ko"])(
        "reads the 12-hour time it opens with in %s",
        async (code) => {
            await set_language(code);
            const chosen = show_picker({initial: new Date(2026, 5, 9, 21, 45)});
            picker_submit().click();
            type_time("9:30 p.m.");
            picker_submit().click();
            expect(chosen).toEqual([new Date(2026, 5, 9, 21, 45), new Date(2026, 5, 9, 21, 30)]);
        },
    );
});

it("moves between days with the keyboard", async () => {
    show_picker();
    await Promise.resolve();
    expect(focused_day()).toBe("2026-06-09");
    const moves: [string, string][] = [
        ["ArrowRight", "2026-06-10"],
        ["ArrowDown", "2026-06-17"],
        ["End", "2026-06-21"],
        ["Home", "2026-06-15"],
        ["ArrowLeft", "2026-06-14"],
        ["ArrowUp", "2026-06-07"],
        ["PageDown", "2026-07-07"],
        ["PageUp", "2026-06-07"],
    ];
    for (const [key, day] of moves) {
        press(key);
        expect(focused_day()).toBe(day);
        expect(picked_day()).toBe(day);
    }
    // The last day of a shorter month.
    pick_day("2026-06-30");
    press("PageUp");
    expect(picked_day()).toBe("2026-05-30");
    press("a");
    // The browser's own shortcuts still work.
    press("ArrowLeft", {altKey: true});
    expect(picked_day()).toBe("2026-05-30");
});

it("keeps the chosen day in view above its foot, also in a window that shrinks", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(90);
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function (this: HTMLElement): void {
        shown.push(`${this.dataset["day"]} above ${this.style.scrollMarginBlockEnd}`);
    };
    show_picker();
    await Promise.resolve();
    expect(shown).toEqual(["2026-06-09 above 90px"]);
    window.dispatchEvent(new Event("resize"));
    expect(shown).toHaveLength(2);
    dispose?.();
    window.dispatchEvent(new Event("resize"));
    expect(shown).toHaveLength(2);
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    vi.restoreAllMocks();
});

it("turns the month without changing the day", () => {
    show_picker();
    click("Next month");
    expect(document.querySelector(".date-time-picker-month-name")!.textContent).toBe("July 2026");
    expect(picked_day()).toBeUndefined();
    expect(picker_foot()).toBe("Tue, Jun 9, 11:30 AM");
    // Tab still leads to a day.
    expect(document.querySelectorAll("[data-day][tabindex='0']")).toHaveLength(1);
    // July 2026 begins on a Wednesday, the third day of the week.
    expect(
        document.querySelector<HTMLElement>("[data-day='2026-07-01']")!.style.gridColumnStart,
    ).toBe("3");
    click("Previous month");
    expect(picked_day()).toBe("2026-06-09");
});

it("offers no moment that has passed, where only a later one can be chosen", async () => {
    const chosen = show_picker({after: now});
    const day = (date: string): HTMLButtonElement =>
        document.querySelector<HTMLButtonElement>(`[data-day="${CSS.escape(date)}"]`)!;
    expect(day("2026-06-08").disabled).toBe(true);
    expect(day("2026-06-09").disabled).toBe(false);
    expect(
        document.querySelector<HTMLButtonElement>("[aria-label='Previous month']")!.disabled,
    ).toBe(true);
    await Promise.resolve();
    press("ArrowUp");
    expect(picked_day()).toBe("2026-06-09");
    type_time("9 am");
    expect(picker_foot()).toBe("9:00 AM has passed");
    expect(picker_submit().disabled).toBe(true);
    expect(time_field().getAttribute("aria-invalid")).toBe("true");
    document.querySelector("form")!.requestSubmit();
    expect(chosen).toEqual([]);
    pick_day("2026-06-10");
    expect(picker_submit().disabled).toBe(false);
});

it("asks for a time that it can read", () => {
    const chosen = show_picker();
    type_time("soon");
    expect(picker_foot()).toBe("Enter a time, such as 14:30.");
    expect(picker_submit().disabled).toBe(true);
    time_field().dispatchEvent(new Event("change", {bubbles: true}));
    time_field().focus();
    press("ArrowUp");
    expect(time_field().value).toBe("soon");
    document.querySelector("form")!.requestSubmit();
    expect(chosen).toEqual([]);
});

it("can say the moment on its button, with what is wrong above it", () => {
    const chosen = show_picker({
        after: now,
        submit_label_at: (time) => `At ${format_iso_date(time)}`,
    });
    const status = (): Element | null => document.querySelector(".date-time-picker [role=status]");
    // The words are there for screen readers alone.
    expect(status()!.classList.contains("visually-hidden")).toBe(true);
    pick_day("2026-06-12");
    expect(status()!.textContent).toBe("Fri, Jun 12, 11:30 AM");
    expect(picker_submit().textContent).toBe("At 2026-06-12");
    // The field is beside the button, and keeps its name.
    expect(time_field().closest(".date-time-picker-foot")).not.toBeNull();
    expect(time_field().labels![0]!.textContent).toBe("Time");
    pick_day("2026-06-09");
    type_time("9 am");
    expect(status()!.textContent).toBe("9:00 AM has passed");
    expect(status()!.classList.contains("visually-hidden")).toBe(false);
    expect(picker_submit().textContent).toBe("Done");
    type_time("2:30 pm");
    expect(status()!.classList.contains("visually-hidden")).toBe(true);
    picker_submit().click();
    expect(chosen).toEqual([new Date(2026, 5, 9, 14, 30)]);
});
