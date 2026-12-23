// Opens and closes the search window: "/" and Ctrl+K open it empty,
// and the search bar with the search of the current view. It is apart
// from the search bar, since a wide window has another one than a
// phone: a user who turns the phone while searching keeps what they
// typed.

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import type {Narrow} from "../narrow_url.ts";

import {empty_contents} from "./search_contents.ts";
import type {SearchContents} from "./search_contents.ts";
import {SearchWindow} from "./search_window.tsx";

export function create_search_window(narrow: () => Narrow | undefined): {
    open: (start: SearchContents) => void;
    view: () => JSX.Element;
} {
    // What the window starts with, while it is open.
    const [opened_with, set_opened_with] = createSignal<SearchContents>();
    // What had the focus before the window took it.
    let opener: Element | null = null;

    function open(start: SearchContents): void {
        opener = document.activeElement;
        set_opened_with(start);
    }

    function close(reason: "narrowed" | "cancelled"): void {
        set_opened_with(undefined);
        const focused_before = opener;
        opener = null;
        if (reason === "cancelled") {
            // Once the window is gone, as it keeps the focus in it.
            queueMicrotask(() => {
                if (focused_before instanceof HTMLElement && focused_before.isConnected) {
                    focused_before.focus({preventScroll: true});
                }
            });
        }
    }

    // As the web app's hotkey.ts, "/" opens the search, except while
    // typing, and Ctrl+K (Cmd+K on a Mac) even then.
    use_hotkeys({
        keys: ["/"],
        priority: hotkey_priority.app,
        run() {
            open(empty_contents);
            return true;
        },
    });
    use_hotkeys({
        keys: ["Ctrl+K", "Cmd+K"],
        priority: hotkey_priority.app,
        while_typing: true,
        run() {
            open(empty_contents);
            return true;
        },
    });
    return {
        open,
        view: () => (
            <Show when={opened_with()}>
                {(initial_contents) => (
                    <SearchWindow
                        narrow={narrow()}
                        initial_contents={initial_contents()}
                        on_close={close}
                    />
                )}
            </Show>
        ),
    };
}
