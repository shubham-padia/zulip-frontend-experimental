// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {watch_sheet_closing} from "../../src/popovers/sheet_gestures.ts";
import {stub_close_watcher} from "../fixtures/close_watcher.ts";
import {set_touch_screen, set_window_width, stub_media_queries} from "../fixtures/media_query.ts";

let sheet: HTMLElement;
let closes = 0;
let stop: (() => void) | undefined;

beforeEach(() => {
    stub_media_queries(480);
    closes = 0;
    sheet = document.createElement("div");
    sheet.innerHTML = "<button>Edit</button><textarea></textarea>";
    document.body.append(sheet);
});

afterEach(() => {
    stop?.();
    stop = undefined;
    sheet.remove();
});

function watch(): void {
    stop = watch_sheet_closing(sheet, () => {
        closes += 1;
    });
}

// jsdom has no Touch, so these are events with the parts that count.
function touch(
    type: string,
    time: number,
    points: {clientX: number; clientY: number}[],
    selector = "button",
): Event {
    const event = new Event(type, {bubbles: true, cancelable: true});
    Object.defineProperties(event, {
        touches: {value: points},
        timeStamp: {value: time},
    });
    sheet.querySelector(selector)!.dispatchEvent(event);
    return event;
}

// Moves a finger in ten steps, and lifts it. Returns the last move.
function swipe(to: {x?: number; y: number; ms: number}, selector = "button"): Event {
    touch("touchstart", 0, [{clientX: 100, clientY: 100}], selector);
    let last: Event | undefined;
    for (let step = 1; step <= 10; step += 1) {
        const part = step / 10;
        const point = {clientX: 100 + (to.x ?? 0) * part, clientY: 100 + to.y * part};
        last = touch("touchmove", to.ms * part, [point], selector);
    }
    touch("touchend", to.ms, [], selector);
    return last!;
}

describe("watch_sheet_closing", () => {
    it("closes on a swipe down, which the sheet follows", () => {
        watch();
        touch("touchstart", 0, [{clientX: 100, clientY: 100}]);
        expect(touch("touchmove", 100, [{clientX: 100, clientY: 104}]).defaultPrevented).toBe(
            false,
        );
        expect(touch("touchmove", 900, [{clientX: 100, clientY: 208}]).defaultPrevented).toBe(true);
        expect(sheet.style.getPropertyValue("translate")).toBe("0px 100px");
        expect(closes).toBe(0);
        touch("touchend", 1000, []);
        expect(closes).toBe(1);
        // A menu may open again with the same element.
        stop!();
        stop = undefined;
        expect(sheet.style.getPropertyValue("translate")).toBe("");
    });

    it("closes on a short swipe that is fast, not on a slow one", () => {
        watch();
        swipe({y: 50, ms: 1000});
        expect(closes).toBe(0);
        expect(sheet.style.getPropertyValue("translate")).toBe("");
        swipe({y: 50, ms: 60});
        expect(closes).toBe(1);
    });

    it("leaves scrolls, fields and swipes to the side alone", () => {
        watch();
        expect(swipe({y: -200, ms: 300}).defaultPrevented).toBe(false);
        expect(swipe({x: 200, y: 20, ms: 300}).defaultPrevented).toBe(false);
        expect(swipe({y: 200, ms: 300}, "textarea").defaultPrevented).toBe(false);
        sheet.scrollTop = 40;
        expect(swipe({y: 200, ms: 300}).defaultPrevented).toBe(false);
        expect(closes).toBe(0);
    });

    it("leaves a popover by its anchor alone", () => {
        watch();
        set_window_width(1024);
        swipe({y: 200, ms: 300});
        expect(closes).toBe(0);
    });

    it("closes on the Back button, where the browser tells", () => {
        const watchers = stub_close_watcher();
        watch();
        expect(watchers).toHaveLength(1);
        watchers[0]!.dispatchEvent(new Event("close"));
        expect(closes).toBe(1);
        stop!();
        expect(watchers[0]!.destroyed).toBe(true);
        stop = undefined;

        // A wide window has a menu by its anchor. A tablet or a phone
        // held sideways has Back all the same.
        set_window_width(1024);
        watch();
        expect(watchers).toHaveLength(1);
        stop!();
        set_touch_screen(true);
        watch();
        expect(watchers).toHaveLength(2);
        Reflect.deleteProperty(globalThis, "CloseWatcher");
    });

    it("leaves a touch alone that starts on no element", () => {
        watch();
        sheet.querySelector("button")!.firstChild!.dispatchEvent(
            Object.assign(new Event("touchstart", {bubbles: true}), {
                touches: [{clientX: 100, clientY: 100}],
            }),
        );
        touch("touchmove", 100, [{clientX: 100, clientY: 400}]);
        touch("touchend", 100, []);
        expect(closes).toBe(0);
        expect(sheet.style.getPropertyValue("translate")).toBe("");
    });
});
