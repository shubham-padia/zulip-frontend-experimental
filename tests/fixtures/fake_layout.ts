// jsdom does no layout. These fakes give the virtualized feed a
// viewport, so it renders items in tests.

import {vi} from "vitest";

import {install_fake_intersection_observer} from "./fake_intersection.ts";

export const VIEWPORT_HEIGHT = 600;
// The height of a message's content, which is short unless a test
// reports a new size for it.
export const CONTENT_HEIGHT = 20;

// The part of a ResizeObserverEntry that the virtualizer reads.
type FakeEntry = {target: Element; contentRect: {width: number; height: number}};

const resize_observers = new Set<FakeResizeObserver>();

class FakeResizeObserver {
    readonly callback: (entries: FakeEntry[]) => void;
    readonly targets = new Set<Element>();

    constructor(callback: (entries: FakeEntry[]) => void) {
        this.callback = callback;
        resize_observers.add(this);
    }

    observe(target: Element): void {
        this.targets.add(target);
        // Real observers report after the current task, unless they
        // stopped watching the element by then.
        const height = target.classList.contains("message-length-inner")
            ? CONTENT_HEIGHT
            : VIEWPORT_HEIGHT;
        queueMicrotask(() => {
            if (this.targets.has(target)) {
                this.callback([{target, contentRect: {width: 800, height}}]);
            }
        });
    }

    unobserve(target: Element): void {
        this.targets.delete(target);
    }

    disconnect(): void {
        this.targets.clear();
        resize_observers.delete(this);
    }
}

// Reports a new size for an element to the observers watching it.
export function report_resize(target: Element, height: number): void {
    for (const observer of resize_observers) {
        if (observer.targets.has(target)) {
            observer.callback([{target, contentRect: {width: 800, height}}]);
        }
    }
}

function fake_scroll_to(this: Element, options?: ScrollToOptions | number): void {
    if (typeof options === "object" && options.top !== undefined) {
        this.scrollTop = options.top;
    }
}

export function install_fake_layout(): void {
    resize_observers.clear();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    install_fake_intersection_observer();
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
        return this.classList.contains("message-feed-list") ? VIEWPORT_HEIGHT : 0;
    });
    // jsdom has no scrolling methods.
    Element.prototype.scrollTo = fake_scroll_to;
}
