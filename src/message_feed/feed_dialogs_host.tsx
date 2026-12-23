// The dialogs of a feed's messages, such as the one that moves them.
// When another user moves the messages on screen, the view follows them
// with a new feed. As in Zulip, a dialog that is open then stays, with
// what the user typed in it.

import type {JSX} from "@solidjs/web";
import {For, createMemo, createSignal} from "solid-js";

import {deferred_component} from "../deferred_component.tsx";
import type {MessageActions} from "../message_actions/message_actions.ts";
import {MessageActionsContext, has_open_dialog} from "../message_actions/message_actions.ts";

const FeedDialogs = deferred_component(
    async () => (await import("./feed_dialogs.tsx")).FeedDialogs,
);

export type FeedDialogsHost = {
    // Shows the dialogs of a feed in place of the previous feed's.
    show: (message_actions: MessageActions) => void;
    // The next feed follows the messages of this one.
    keep_open_for_next_feed: () => void;
    view: () => JSX.Element;
};

export function create_feed_dialogs_host(): FeedDialogsHost {
    const [current, set_current] = createSignal<MessageActions | undefined>(undefined);
    // An earlier feed's, with a dialog that was open as the view moved.
    const [kept, set_kept] = createSignal<MessageActions | undefined>(undefined);
    let keep_open = false;
    const shown = createMemo(() =>
        [kept(), current()].filter((message_actions) => message_actions !== undefined),
    );
    return {
        show(message_actions) {
            set_kept(keep_open ? shown().find((earlier) => has_open_dialog(earlier)) : undefined);
            set_current(message_actions);
            keep_open = false;
        },
        keep_open_for_next_feed() {
            keep_open = true;
        },
        view: () => (
            <For each={shown()}>
                {(message_actions) => (
                    <MessageActionsContext value={message_actions}>
                        <FeedDialogs message_actions={message_actions} />
                    </MessageActionsContext>
                )}
            </For>
        ),
    };
}
