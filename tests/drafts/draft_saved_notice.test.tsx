import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {compose_controller} from "../../src/compose/compose_state.ts";
import {DraftSavedNotice, draft_saved_notice_ms} from "../../src/drafts/draft_saved_notice.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp | undefined;

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    app?.dispose();
    app = undefined;
    document.body.replaceChildren();
    localStorage.clear();
    vi.useRealTimers();
});

// The left sidebar's Drafts row, laid out as a browser would.
function mount(count_rect: DOMRect): RenderedApp {
    app = render_with_app(() => (
        <>
            <div class="left-sidebar">
                <ul>
                    <li data-view="drafts">
                        <a class="view-row">
                            <span class="unread-count">1</span>
                        </a>
                    </li>
                </ul>
            </div>
            <DraftSavedNotice />
        </>
    ));
    const count = app.container.querySelector(".unread-count")!;
    count.getBoundingClientRect = () => count_rect;
    return app;
}

function save_draft(rendered: RenderedApp): void {
    const compose = compose_controller(rendered.state);
    compose.start(
        {message_type: "channel", trigger: "reply_button"},
        {
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
        },
    );
    compose.set_content("Soup?");
    compose.cancel();
    vi.advanceTimersByTime(0);
    flush();
}

it("says Saved as draft beside the number of drafts, for a moment", () => {
    const rendered = mount(new DOMRect(200, 100, 20, 16));
    expect(rendered.container.querySelector(".draft-saved-notice")).toBeNull();
    save_draft(rendered);
    const notice = rendered.container.querySelector<HTMLElement>(".draft-saved-notice");
    expect(notice?.textContent).toBe("Saved as draft");
    expect(notice?.style.left).toBe("228px");
    expect(notice?.style.top).toBe("108px");
    vi.advanceTimersByTime(draft_saved_notice_ms);
    flush();
    expect(rendered.container.querySelector(".draft-saved-notice")).toBeNull();
});

it("goes away when the message box opens again", () => {
    const rendered = mount(new DOMRect(200, 100, 20, 16));
    save_draft(rendered);
    expect(rendered.container.querySelector(".draft-saved-notice")).not.toBeNull();
    compose_controller(rendered.state).start(
        {message_type: "channel", trigger: "reply_button"},
        {kind: "topic", channel_id: 9, topic: "lunch"},
    );
    flush();
    expect(rendered.container.querySelector(".draft-saved-notice")).toBeNull();
});

it("points at the row of the less used views while it hides the drafts", () => {
    const rendered = mount(new DOMRect(200, 100, 20, 16));
    const fold_toggle = document.createElement("button");
    fold_toggle.className = "views-fold-toggle";
    fold_toggle.setAttribute("aria-expanded", "false");
    fold_toggle.getBoundingClientRect = () => new DOMRect(10, 200, 240, 30);
    rendered.container.querySelector(":scope [data-view]")!.replaceWith(fold_toggle);
    save_draft(rendered);
    const notice = rendered.container.querySelector<HTMLElement>(".draft-saved-notice");
    expect(notice?.style.left).toBe("258px");
    expect(notice?.style.top).toBe("215px");
});

it("stays beside the list while the row is scrolled out of it", () => {
    const count_rect = new DOMRect(200, 100, 20, 16);
    const rendered = mount(count_rect);
    const list = rendered.container.querySelector<HTMLElement>(":scope .left-sidebar ul")!;
    list.className = "left-sidebar-scroll";
    list.style.scrollPaddingTop = "30px";
    list.getBoundingClientRect = () => new DOMRect(0, 71, 240, 600);
    const notice_top = (): string | undefined =>
        rendered.container.querySelector<HTMLElement>(":scope .draft-saved-notice")?.style.top;
    for (const [y, top] of [
        [-300, "119px"],
        [200, "208px"],
        [900, "653px"],
    ] as const) {
        count_rect.y = y;
        save_draft(rendered);
        expect(notice_top()).toBe(top);
    }
});

it("says nothing while the left sidebar is hidden", () => {
    const rendered = mount(new DOMRect(0, 0, 0, 0));
    save_draft(rendered);
    expect(rendered.container.querySelector(".draft-saved-notice")).toBeNull();
});

it("says nothing while the left sidebar waits past the edge of a phone's screen", () => {
    const rendered = mount(new DOMRect(-60, 100, 20, 16));
    save_draft(rendered);
    expect(rendered.container.querySelector(".draft-saved-notice")).toBeNull();
});
