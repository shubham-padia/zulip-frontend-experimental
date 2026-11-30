// jsdom has no IntersectionObserver. This fake lets a test say which
// elements are on screen.

import {vi} from "vitest";

// The part of an IntersectionObserverEntry that the read tracker reads.
type FakeEntry = {
    target: Element;
    isIntersecting: boolean;
    intersectionRatio: number;
    intersectionRect: {height: number};
};

const observers = new Set<FakeIntersectionObserver>();

class FakeIntersectionObserver {
    readonly callback: (entries: FakeEntry[]) => void;
    readonly targets = new Set<Element>();

    constructor(callback: (entries: FakeEntry[]) => void) {
        this.callback = callback;
        observers.add(this);
    }

    observe(target: Element): void {
        this.targets.add(target);
    }

    unobserve(target: Element): void {
        this.targets.delete(target);
    }

    disconnect(): void {
        this.targets.clear();
        observers.delete(this);
    }
}

export function install_fake_intersection_observer(): void {
    observers.clear();
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
}

// Reports how much of each element is on screen, as a fraction of its
// height, to the observers watching it.
export function set_visibility(changes: readonly (readonly [Element, number, number?])[]): void {
    for (const observer of observers) {
        const entries = changes
            .filter(([target]) => observer.targets.has(target))
            .map(([target, ratio, height = 40]) => ({
                target,
                isIntersecting: ratio > 0,
                intersectionRatio: ratio,
                intersectionRect: {height: ratio * height},
            }));
        if (entries.length > 0) {
            observer.callback(entries);
        }
    }
}

// Reports an element to every observer, as a real observer can for
// an entry queued just before the element was unobserved.
export function report_late_entry(target: Element): void {
    for (const observer of observers) {
        observer.callback([
            {target, isIntersecting: true, intersectionRatio: 1, intersectionRect: {height: 40}},
        ]);
    }
}

export function observed_count(): number {
    let count = 0;
    for (const observer of observers) {
        count += observer.targets.size;
    }
    return count;
}
