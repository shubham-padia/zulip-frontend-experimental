import type {JSX} from "@solidjs/web";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {use_long_press_menus} from "../../src/left_sidebar/long_press_menus.ts";
import {LONG_PRESS_MS} from "../../src/long_press.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp;
const open_menu = vi.fn();

function Rows(): JSX.Element {
    let root: HTMLElement | undefined;
    use_long_press_menus(() => root);
    return (
        <div
            ref={(element) => {
                root = element;
            }}
        >
            <div>
                <a class="topic-row" href="#topic">
                    lunch
                </a>
                <button type="button" class="sidebar-popover-trigger" onClick={open_menu} />
            </div>
            <p class="text">Topics</p>
        </div>
    );
}

beforeEach(() => {
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    app = render_with_app(() => <Rows />);
});

afterEach(() => {
    app.dispose();
    vi.useRealTimers();
    vi.clearAllMocks();
});

function pointer(type: string, selector: string, pointerType: string): PointerEvent {
    const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerType,
    });
    app.container.querySelector(selector)!.dispatchEvent(event);
    return event;
}

it("opens the row's menu after a long press with a finger", () => {
    pointer("pointerdown", ".topic-row", "touch");
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(open_menu).toHaveBeenCalledTimes(1);
    pointer("pointerdown", ".topic-row", "mouse");
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(open_menu).toHaveBeenCalledTimes(1);
});

it("keeps only the browser's own menu of a long press from a row", () => {
    expect(pointer("contextmenu", ".topic-row", "touch").defaultPrevented).toBe(true);
    expect(pointer("contextmenu", ".topic-row", "mouse").defaultPrevented).toBe(false);
    expect(pointer("contextmenu", ".text", "touch").defaultPrevented).toBe(false);
});
