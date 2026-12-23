import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {LiveAnnouncer} from "../../src/a11y/live_announcer.tsx";
import {create_selection_announcer} from "../../src/a11y/selection_announcer.ts";
import {use_app} from "../../src/state/app_context.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

it("reads the message that the keys stop at, once", () => {
    let selected_id = 1;
    let announce_selection = (): void => undefined;
    const app = render_with_app(
        () => {
            announce_selection = create_selection_announcer(use_app().state, () => selected_id);
            return <LiveAnnouncer />;
        },
        {
            state: make_app_state({
                messages: Object.fromEntries(
                    [1, 2, 3].map((id) => [
                        id,
                        make_channel_message({
                            id,
                            sender_full_name: "Iago",
                            content: `<p>Message <b>${id}</b></p>`,
                        }),
                    ]),
                ),
            }),
        },
    );
    const announced = (): (string | null)[] =>
        [...app.container.querySelectorAll(".live-announcer-text")].map(
            (element) => element.textContent,
        );
    for (const id of [2, 3]) {
        selected_id = id;
        announce_selection();
        vi.advanceTimersByTime(100);
    }
    expect(announced()).toEqual([]);
    vi.advanceTimersByTime(300);
    app.update(() => undefined);
    expect(announced()).toEqual(["Iago: Message 3"]);
    // Scrolling through a long message keeps it selected.
    announce_selection();
    vi.advanceTimersByTime(300);
    app.update(() => undefined);
    expect(announced()).toEqual(["Iago: Message 3"]);
    app.dispose();
});
