// jsdom has no CloseWatcher, by which a browser tells of Android's Back
// button. This stands in for it. Unstub the globals afterwards.

import {vi} from "vitest";

export type FakeWatcher = EventTarget & {destroyed: boolean};

// Returns the watchers made from now on. A "close" event at one stands
// for the button.
export function stub_close_watcher(): FakeWatcher[] {
    const watchers: FakeWatcher[] = [];
    class FakeCloseWatcher extends EventTarget {
        destroyed = false;
        constructor() {
            super();
            watchers.push(this);
        }
        destroy(): void {
            this.destroyed = true;
        }
    }
    vi.stubGlobal("CloseWatcher", FakeCloseWatcher);
    return watchers;
}
