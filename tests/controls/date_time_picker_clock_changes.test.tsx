import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterAll, afterEach, beforeAll, expect, it, vi} from "vitest";

import {DateTimePicker} from "../../src/controls/date_time_picker.tsx";
import {time_field} from "../fixtures/date_time_picker.ts";

let dispose: (() => void) | undefined;

// In a file of its own, since formatters keep the time zone that they
// were made in.
beforeAll(() => {
    vi.stubEnv("TZ", "America/New_York");
});

afterAll(() => {
    vi.unstubAllEnvs();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

function show_picker(initial: Date): void {
    dispose = render(
        () => (
            <DateTimePicker
                initial={initial}
                twenty_four_hour_time={false}
                submit_label="Done"
                on_choose={vi.fn()}
            />
        ),
        document.body,
    );
    flush();
}

function click(label: string): void {
    document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label)}"]`)!.click();
    flush();
}

it("steps over the hour that is skipped in spring, both ways", () => {
    show_picker(new Date(2027, 2, 14, 1, 45));
    click("Quarter of an hour later");
    expect(time_field().value).toBe("3:00 AM");
    click("Quarter of an hour earlier");
    expect(time_field().value).toBe("1:45 AM");
});

it("steps through the hour that comes twice in autumn, both ways", () => {
    show_picker(new Date(2026, 10, 1, 1, 45));
    click("Quarter of an hour later");
    expect(time_field().value).toBe("2:00 AM");
    click("Quarter of an hour earlier");
    expect(time_field().value).toBe("1:45 AM");
});
