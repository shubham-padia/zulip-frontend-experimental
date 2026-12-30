import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {MarkReadBanner, MarkedAsReadBanner} from "../../src/message_feed/mark_read_banner.tsx";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    stub_popover_api();
    vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
});

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

it("says how many messages are unread, where the client can tell", () => {
    const nothing = vi.fn();
    for (const [unread_count, text] of [
        [12, "12 unread. They stay unread until you mark them."],
        [1, "1 unread. It stays unread until you mark it."],
        [undefined, "Messages here stay unread until you mark them."],
    ] as const) {
        const app = render_with_app(() => (
            <MarkReadBanner
                reason="view"
                unread_count={unread_count}
                on_mark_as_read={nothing}
                on_dismiss={nothing}
            />
        ));
        expect(app.container.querySelector(".mark-read-banner-text")!.textContent).toBe(text);
        app.dispose();
    }
});

it("closes the reason after a click elsewhere", () => {
    const app = render_with_app(() => (
        <MarkReadBanner
            reason="view"
            unread_count={1}
            on_mark_as_read={vi.fn()}
            on_dismiss={vi.fn()}
        />
    ));
    const button = app.container.querySelector<HTMLElement>(".mark-read-banner-details-button")!;
    const reason = (): Element | null => document.querySelector(".mark-read-banner-reason");
    button.click();
    flush();
    expect(reason()).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
    flush();
    expect(reason()).toBeNull();
    app.dispose();
});

function render_marked(ids: number[] | undefined): {
    container: HTMLElement;
    on_done: () => void;
    on_undo: () => void;
} {
    const on_done = vi.fn();
    const on_undo = vi.fn();
    const messages = ids?.map((id) => ({id, entry: {place: undefined, is_mentioned: false}}));
    const {container} = render_with_app(() => (
        <MarkedAsReadBanner
            marked={{messages, done: Promise.resolve(true)}}
            on_undo={on_undo}
            on_done={on_done}
        />
    ));
    flush();
    return {container, on_done, on_undo};
}

it("offers to undo it for some seconds, and longer for the keyboard", () => {
    const {container, on_done, on_undo} = render_marked([1]);
    expect(container.querySelector(".mark-read-banner-text")!.textContent).toBe(
        "1 message marked as read",
    );
    const undo = container.querySelector<HTMLElement>(".mark-read-banner-undo")!;
    undo.focus();
    vi.advanceTimersByTime(10_000);
    expect(on_done).not.toHaveBeenCalled();
    undo.blur();
    vi.advanceTimersByTime(10_000);
    expect(on_done).toHaveBeenCalled();
    undo.click();
    expect(on_undo).toHaveBeenCalledTimes(1);
});

it("offers no undo where the client can't tell which messages it was", () => {
    const {container} = render_marked(undefined);
    expect(container.querySelector(".mark-read-banner-text")!.textContent).toBe(
        "All marked as read",
    );
    expect(container.querySelector(".mark-read-banner-undo")).toBeNull();
});
