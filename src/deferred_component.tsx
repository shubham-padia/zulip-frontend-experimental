// A component whose code loads apart from the rest of the app's, for
// parts that do not show on the first screen.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

const FIRST_RETRY_DELAY_MS = 1000;
const MAX_RETRY_DELAY_MS = 30_000;

// The code starts to load when the component is first shown, and the
// component draws nothing until it arrives. A failed load is tried
// again until it succeeds, so that a dropped connection does not
// leave the part missing. Every later use draws at once.
export function deferred_component<Props extends Record<string, unknown>>(
    load: () => Promise<(props: Props) => JSX.Element>,
): (props: Props) => JSX.Element {
    const [loaded, set_loaded] = createSignal<
        {component: (props: Props) => JSX.Element} | undefined
    >(undefined);
    let started = false;

    async function start(): Promise<void> {
        if (started) {
            return;
        }
        started = true;
        let delay = FIRST_RETRY_DELAY_MS;
        for (;;) {
            try {
                const component = await load();
                set_loaded({component});
                return;
            } catch {
                const wait = delay;
                await new Promise((resolve) => setTimeout(resolve, wait));
                delay = Math.min(delay * 2, MAX_RETRY_DELAY_MS);
            }
        }
    }

    return function Deferred(props: Props): JSX.Element {
        onSettled(() => {
            void start();
        });
        return (
            <Show when={loaded()} keyed>
                {({component: Component}) => <Component {...props} />}
            </Show>
        );
    };
}
