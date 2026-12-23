import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {set_visibility} from "../fixtures/fake_intersection.ts";
import {install_fake_layout} from "../fixtures/fake_layout.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    install_fake_layout();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
    window.location.hash = "";
});

const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

// Messages 5 to 7 are loaded, and the last two known to be unread.
async function open(options: {
    // Undefined where there is none, or null where the request fails.
    first_unread_id: number | undefined | null;
    narrow?: Narrow;
    anchor_message_id?: number;
    old_unreads_missing?: boolean;
}): Promise<RenderedApp> {
    const narrow = options.narrow ?? topic;
    const state = make_feed_state(
        narrow,
        [5, 6, 7].map((id) => make_channel_message({id})),
        {
            state: make_app_state({
                channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
                old_unreads_missing: options.old_unreads_missing ?? true,
            }),
            fields: {found_oldest: false},
        },
    );
    state.unread_message_ids = {6: true, 7: true};
    state.unread_channel_messages = {
        6: {stream_id: 9, topic: "lunch"},
        7: {stream_id: 9, topic: "lunch"},
    };
    const app = render_with_app(
        () => <MessageFeed narrow={narrow} anchor_message_id={options.anchor_message_id} />,
        {
            state,
            actions: {
                async find_message_id() {
                    await Promise.resolve();
                    if (options.first_unread_id === null) {
                        throw new Error("offline");
                    }
                    return options.first_unread_id;
                },
            },
        },
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
    return app;
}

function banner(app: RenderedApp): HTMLElement | null {
    return app.container.querySelector<HTMLElement>(".popup-banner");
}

async function see_all_rows(app: RenderedApp): Promise<void> {
    const rows = [...app.container.querySelectorAll<HTMLElement>(".message-row")];
    set_visibility(rows.map((row) => [row, 1]));
    await new Promise((resolve) => setTimeout(resolve, 250));
    flush();
}

const marked_as_read = (app: RenderedApp): boolean =>
    app.actions.calls.some(([name]) => name === "mark_as_read");

it("offers the older unread messages, and marks nothing as read before them", async () => {
    const app = await open({first_unread_id: 2});
    expect(banner(app)?.textContent).toContain(
        "This conversation also has older unread messages. Jump to first unread message?",
    );
    await see_all_rows(app);
    expect(marked_as_read(app)).toBe(false);
    banner(app)!.querySelector<HTMLButtonElement>(".popup-banner-button")!.click();
    expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch/near/2");

    banner(app)!.querySelector<HTMLButtonElement>(".popup-banner-close")!.click();
    flush();
    expect(banner(app)).toBeNull();
    await see_all_rows(app);
    expect(marked_as_read(app)).toBe(false);
    app.dispose();
});

it("offers nothing when the conversation opened at its first unread message, or offline", async () => {
    for (const first_unread_id of [6, undefined, null]) {
        const app = await open({first_unread_id});
        expect(banner(app)).toBeNull();
        await see_all_rows(app);
        expect(marked_as_read(app)).toBe(true);
        app.dispose();
    }
});

it("asks only about conversations, and only when unread data is missing", async () => {
    for (const options of [
        {old_unreads_missing: false},
        {anchor_message_id: 6},
        {narrow: {kind: "channel", channel_id: 9}} satisfies {narrow: Narrow},
    ]) {
        const app = await open({first_unread_id: 2, ...options});
        expect(banner(app)).toBeNull();
        app.dispose();
    }
});
