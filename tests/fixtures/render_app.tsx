// Renders a component inside AppContext, with a fixture state that
// tests can change and fake actions that record their calls.

import {type JSX, render} from "@solidjs/web";
import {createStore, flush} from "solid-js";

import {AppContext} from "../../src/state/app_context.ts";
import type {AppState} from "../../src/state/types.ts";

import {make_app_state, make_fake_actions} from "./app_state.ts";

export type RenderedApp = {
    container: HTMLElement;
    actions: ReturnType<typeof make_fake_actions>;
    set_state: (update: (draft: AppState) => void) => void;
    dispose: () => void;
};

export function render_with_app(ui: () => JSX.Element, state = make_app_state()): RenderedApp {
    const container = document.createElement("div");
    document.body.append(container);
    const [store, set_store] = createStore(state);
    const actions = make_fake_actions();
    const dispose_render = render(
        () => <AppContext value={{state: store, actions}}>{ui()}</AppContext>,
        container,
    );
    flush();
    return {
        container,
        actions,
        set_state(update) {
            set_store(update);
            flush();
        },
        dispose() {
            dispose_render();
            container.remove();
        },
    };
}
