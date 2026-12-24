import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    create_time_tool,
    format_iso_with_offset,
    global_time_syntax,
} from "../../src/compose/compose_time_picker.tsx";
import {time_zone_with_utc_offset} from "../../src/rendered_markdown/postprocess_content.ts";
import {AddMenuWith, add_button, add_menu_item, use_tool} from "../fixtures/compose_tools.tsx";
import {
    date_time_picker,
    pick_day,
    picker_foot,
    picker_submit,
    time_field,
    type_time,
} from "../fixtures/date_time_picker.ts";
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

describe("create_time_tool", () => {
    const now = new Date(2026, 11, 1, 19, 42, 13);

    function mount(options: {twenty_four_hour_time?: boolean} = {}): {
        inserted: string[];
    } {
        const container = document.createElement("div");
        document.body.append(container);
        const inserted: string[] = [];
        dispose = render(
            () => (
                <AddMenuWith
                    tools={() => [
                        create_time_tool({
                            twenty_four_hour_time: () => options.twenty_four_hour_time ?? false,
                            now: () => now,
                            insert_inline(syntax) {
                                inserted.push(syntax);
                            },
                        }),
                    ]}
                />
            ),
            container,
        );
        return {inserted};
    }

    it("opens at the current hour, and inserts the chosen time", () => {
        const {inserted} = mount();
        expect(add_menu_item("compose-time-item")?.textContent).toBe("Add global time");
        expect(date_time_picker()).toBeNull();
        use_tool("compose-time-item");
        expect(document.querySelector(".compose-add-menu")).toBeNull();
        expect(picker_foot()).toBe("Tue, Dec 1, 7:00 PM");
        expect(document.querySelector(".compose-time-picker-zone")!.textContent).toBe(
            time_zone_with_utc_offset(new Date(2026, 11, 1, 19, 0)),
        );
        // A time that has passed can be written about too.
        type_time("8:15 am");
        pick_day("2026-12-24");
        picker_submit().click();
        flush();
        expect(inserted).toEqual([global_time_syntax(new Date(2026, 11, 24, 8, 15))]);
        expect(date_time_picker()).toBeNull();
    });

    it("shows 24-hour time as the setting says", () => {
        mount({twenty_four_hour_time: true});
        use_tool("compose-time-item");
        expect(time_field().value).toBe("19:00");
    });

    it("closes on a press on the + button and on Escape, without inserting", () => {
        const {inserted} = mount();
        use_tool("compose-time-item");
        add_button().click();
        flush();
        expect(date_time_picker()).toBeNull();

        use_tool("compose-time-item");
        time_field().dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        flush();
        expect(date_time_picker()).toBeNull();
        expect(document.activeElement).toBe(add_button());
        expect(inserted).toEqual([]);
    });
});
