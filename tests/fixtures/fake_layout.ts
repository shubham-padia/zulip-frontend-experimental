// jsdom does no layout. These fakes give the virtualized feed a
// viewport, so it renders items in tests.

import {vi} from "vitest";

import {install_fake_intersection_observer} from "./fake_intersection.ts";

export const VIEWPORT_HEIGHT = 600;

// The part of a ResizeObserverEntry that the virtualizer reads.
type FakeEntry = {target: Element; contentRect: {width: number; height: number}};

class FakeResizeObserver {
    readonly callback: (entries: FakeEntry[]) => void;

    constructor(callback: (entries: FakeEntry[]) => void) {
        this.callback = callback;
    }

    observe(target: Element): void {
        // Real observers report after the current task.
        queueMicrotask(() => {
            this.callback([{target, contentRect: {width: 800, height: VIEWPORT_HEIGHT}}]);
        });
    }

    unobserve(): void {
        // Nothing to stop.
    }

    disconnect(): void {
        // Nothing to stop.
    }
}

function fake_scroll_to(this: Element, options?: ScrollToOptions | number): void {
    if (typeof options === "object" && options.top !== undefined) {
        this.scrollTop = options.top;
    }
}

export function install_fake_layout(): void {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    install_fake_intersection_observer();
    // jsdom has no scrolling methods.
    Element.prototype.scrollTo = fake_scroll_to;
}
