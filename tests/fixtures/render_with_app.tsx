// Renders a component inside an AppContext with a Solid store of
// fixture state and fake actions.

import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {createStore, flush} from "solid-js";

import {AppContext} from "../../src/state/app_context.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";

import {make_app_state} from "./app_state.ts";
import type {FakeConnection} from "./connection.ts";
import {make_fake_connection} from "./connection.ts";
import {make_fake_actions} from "./fake_actions.ts";

export type RenderedApp = {
    container: HTMLElement;
    state: AppState;
    // Changes the state, as the data layer would, and flushes the
    // update to the DOM.
    update: (change: (draft: AppState) => void) => void;
    // Tells the listeners that these messages came.
    receive: (message_ids: number[]) => void;
    actions: ReturnType<typeof make_fake_actions>;
    connection: FakeConnection;
    dispose: () => void;
};

// An account for the requests a test's fetch stub answers.
export const test_account = {csrf_token: "test-csrf-token"};

export function render_with_app(
    ui: () => JSX.Element,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): RenderedApp {
    const [state, set_state] = createStore(options.state ?? make_app_state());
    const actions = {...make_fake_actions(), ...options.actions};
    const connection = make_fake_connection();
    const received_messages_listeners = new Set<(message_ids: number[]) => void>();
    const container = document.createElement("div");
    document.body.append(container);
    const dispose_render = render(
        () => (
            <AppContext
                value={{
                    state,
                    actions,
                    account: test_account,
                    on_received_messages(listener) {
                        received_messages_listeners.add(listener);
                        return () => {
                            received_messages_listeners.delete(listener);
                        };
                    },
                    connection,
                }}
            >
                {ui()}
            </AppContext>
        ),
        container,
    );
    flush();
    return {
        container,
        state,
        update(change) {
            set_state((draft) => {
                change(draft);
            });
            flush();
        },
        receive(message_ids) {
            for (const listener of received_messages_listeners) {
                listener(message_ids);
            }
            flush();
        },
        actions,
        connection,
        dispose() {
            dispose_render();
            container.remove();
        },
    };
}
