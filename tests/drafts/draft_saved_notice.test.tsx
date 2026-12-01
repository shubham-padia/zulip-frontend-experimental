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
function mount(options: {sidebar_shown: boolean}): RenderedApp {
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
    count.getBoundingClientRect = () =>
        options.sidebar_shown ? new DOMRect(200, 100, 20, 16) : new DOMRect(0, 0, 0, 0);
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
    const rendered = mount({sidebar_shown: true});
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

it("says nothing while the left sidebar is hidden", () => {
    const rendered = mount({sidebar_shown: false});
    save_draft(rendered);
    expect(rendered.container.querySelector(".draft-saved-notice")).toBeNull();
});
