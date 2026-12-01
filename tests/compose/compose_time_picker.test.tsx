import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    ComposeTimeButton,
    format_iso_with_offset,
    global_time_syntax,
    parse_fields,
} from "../../src/compose/compose_time_picker.tsx";
import {format_markdown_time} from "../../src/rendered_markdown/postprocess_content.ts";
import {stub_popover_api} from "../fixtures/popover.ts";

let dispose: (() => void) | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.restoreAllMocks();
});

describe("format_iso_with_offset", () => {
    const time = new Date(2026, 11, 1, 19, 5, 7);

    it("writes local time with its offset, as date-fns's formatISO", () => {
        vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-330);
        expect(format_iso_with_offset(time)).toBe("2026-12-01T19:05:07+05:30");
        vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(480);
        expect(format_iso_with_offset(time)).toBe("2026-12-01T19:05:07-08:00");
    });

    it("writes Z for UTC", () => {
        vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(0);
        expect(global_time_syntax(time)).toBe("<time:2026-12-01T19:05:07Z> ");
    });
});

describe("parse_fields", () => {
    it("reads the date field in local time", () => {
        expect(parse_fields("2026-12-01", 9, 30)).toEqual(new Date(2026, 11, 1, 9, 30));
    });

    it("rejects empty and impossible dates", () => {
        expect(parse_fields("", 9, 30)).toBeUndefined();
        expect(parse_fields("2026-02-30", 9, 30)).toBeUndefined();
    });
});

describe("ComposeTimeButton", () => {
    const now = new Date(2026, 11, 1, 19, 42, 13);

    function mount(options: {disabled?: boolean; twenty_four_hour_time?: boolean} = {}): {
        inserted: string[];
    } {
        const container = document.createElement("div");
        document.body.append(container);
        const inserted: string[] = [];
        dispose = render(
            () => (
                <ComposeTimeButton
                    disabled={options.disabled ?? false}
                    twenty_four_hour_time={options.twenty_four_hour_time ?? false}
                    now={() => now}
                    on_insert={(syntax) => {
                        inserted.push(syntax);
                    }}
                />
            ),
            container,
        );
        return {inserted};
    }

    function button(): HTMLButtonElement {
        return document.querySelector<HTMLButtonElement>(".compose-time-button")!;
    }

    function picker(): HTMLElement | null {
        return document.querySelector(".compose-time-picker");
    }

    function date_field(): HTMLInputElement {
        return document.querySelector<HTMLInputElement>(".compose-time-picker input[type=date]")!;
    }

    function select(name: "hour" | "minute" | "period"): HTMLSelectElement | null {
        const selectors = {
            hour: ".compose-time-picker-hour",
            minute: ".compose-time-picker-minute",
            period: ".compose-time-picker-period",
        };
        return document.querySelector<HTMLSelectElement>(selectors[name]);
    }

    function choose(name: "hour" | "minute" | "period", value: string): void {
        const element = select(name)!;
        element.value = value;
        element.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
    }

    function set_date(value: string): void {
        date_field().value = value;
        date_field().dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    }

    function preview(): string {
        return document.querySelector(".compose-time-picker-preview-time")?.textContent ?? "";
    }

    function confirm(): HTMLButtonElement {
        return document.querySelector<HTMLButtonElement>(".compose-time-picker-confirm")!;
    }

    it("opens at the current hour, in 12-hour time, and inserts the chosen time", async () => {
        const {inserted} = mount();
        expect(button().getAttribute("aria-label")).toBe("Add global time");
        expect(picker()).toBeNull();
        button().click();
        flush();
        expect(button().getAttribute("aria-expanded")).toBe("true");
        expect(date_field().value).toBe("2026-12-01");
        expect(select("hour")!.selectedOptions[0]?.textContent).toBe("7");
        expect(select("minute")!.value).toBe("0");
        expect(select("period")!.value).toBe("pm");
        expect(preview()).toBe(format_markdown_time(new Date(2026, 11, 1, 19, 0), false));
        await Promise.resolve();
        expect(document.activeElement).toBe(date_field());

        set_date("2026-12-24");
        choose("hour", "8");
        choose("minute", "15");
        choose("period", "am");
        expect(preview()).toBe(format_markdown_time(new Date(2026, 11, 24, 8, 15), false));
        // 12 AM is midnight.
        choose("hour", "12");
        expect(preview()).toBe(format_markdown_time(new Date(2026, 11, 24, 0, 15), false));
        choose("period", "pm");
        choose("hour", "8");
        confirm().click();
        flush();
        expect(inserted).toEqual([global_time_syntax(new Date(2026, 11, 24, 20, 15))]);
        expect(picker()).toBeNull();
        expect(button().getAttribute("aria-expanded")).toBe("false");
    });

    it("shows 24-hour time as the setting says", () => {
        const {inserted} = mount({twenty_four_hour_time: true});
        button().click();
        flush();
        expect(select("period")).toBeNull();
        expect(select("hour")!.options).toHaveLength(24);
        expect(select("hour")!.selectedOptions[0]?.textContent).toBe("19");
        expect(preview()).toBe(format_markdown_time(new Date(2026, 11, 1, 19, 0), true));
        choose("hour", "7");
        confirm().click();
        flush();
        expect(inserted).toEqual([global_time_syntax(new Date(2026, 11, 1, 7, 0))]);
    });

    it("cannot confirm without a date", () => {
        const {inserted} = mount();
        button().click();
        flush();
        set_date("");
        expect(confirm().disabled).toBe(true);
        expect(document.querySelector(".compose-time-picker-preview")).toBeNull();
        date_field().form!.requestSubmit();
        flush();
        expect(inserted).toEqual([]);
        expect(picker()).not.toBeNull();
    });

    it("closes on a second press and on Escape, without inserting", () => {
        const {inserted} = mount();
        button().click();
        flush();
        button().click();
        flush();
        expect(picker()).toBeNull();

        button().click();
        flush();
        date_field().dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        flush();
        expect(picker()).toBeNull();
        expect(document.activeElement).toBe(button());
        expect(inserted).toEqual([]);
    });

    it("is disabled in preview mode", () => {
        mount({disabled: true});
        expect(button().disabled).toBe(true);
    });
});
