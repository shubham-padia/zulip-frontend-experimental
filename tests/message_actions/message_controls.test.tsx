import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {create_message_actions} from "../../src/message_actions/message_actions.ts";
import {MessageControls} from "../../src/message_actions/message_controls.tsx";
import {use_app} from "../../src/state/app_context.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_direct_message} from "../fixtures/example_message.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    dispose?.();
    vi.useRealTimers();
});

it("stops offering to edit once the time for it is up", () => {
    const app_state = make_app_state({});
    app_state.realm.realm_message_content_edit_limit_seconds = 600;
    const message = make_direct_message({
        id: 5,
        sender_id: app_state.current_user_id,
        timestamp: Math.floor(Date.now() / 1000) - 60,
    });
    const app = render_with_app(
        () => {
            const {state, actions} = use_app();
            const message_actions = create_message_actions({
                narrow: {kind: "combined_feed"},
                state,
                actions,
                selection: {
                    selected_id: () => undefined,
                    set_selected_id: vi.fn(),
                    read: () => undefined,
                },
                revealed_messages: {is_revealed: () => false},
            });
            return <MessageControls message={message} message_actions={message_actions} was_used />;
        },
        {state: app_state},
    );
    dispose = app.dispose;
    const offers_edit = (): boolean =>
        app.container.querySelector(".message-control-edit") !== null;
    vi.advanceTimersByTime(530_000);
    flush();
    expect(offers_edit()).toBe(true);

    vi.advanceTimersByTime(11_000);
    flush();
    expect(offers_edit()).toBe(false);

    // Nothing is left to wait for.
    dispose();
    dispose = undefined;
    expect(vi.getTimerCount()).toBe(0);
});
