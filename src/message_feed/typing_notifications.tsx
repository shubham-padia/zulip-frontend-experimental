import type {JSX} from "@solidjs/web";
import {Show, createMemo, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_typists} from "../state/typing.ts";
import "./typing_notifications.css";

// What the typing line says for these typists' names, as
// zulip-flutter's typing indicator: one or two names, else
// "Several people". Empty for nobody.
export function typing_notification_text(names: readonly string[]): string {
    const [first, second] = names;
    if (first === undefined) {
        return "";
    }
    if (second === undefined) {
        return $t({defaultMessage: "{full_name} is typing…"}, {full_name: first});
    }
    if (names.length === 2) {
        return $t(
            {defaultMessage: "{full_name} and {other_full_name} are typing…"},
            {full_name: first, other_full_name: second},
        );
    }
    return $t({defaultMessage: "Several people are typing…"});
}

// Who is typing in the narrow, below its messages, as Frosted's
// typing line. The region stays in the page, so that screen readers
// announce its changes.
export function TypingNotifications(props: {
    narrow: Narrow;
    // Makes the line as tall as the button that floats over the end of
    // the feed, so that it does not cover the last message.
    makes_room_for_button?: boolean;
    // Watches the line's size, until the returned function runs.
    observe_size?: (element: Element) => () => void;
}): JSX.Element {
    const {state} = use_app();
    let line: HTMLDivElement | undefined;
    onSettled(() =>
        line === undefined || props.observe_size === undefined
            ? undefined
            : props.observe_size(line),
    );
    const text = createMemo(() =>
        typing_notification_text(
            narrow_typists(state, props.narrow).map(
                (user_id) => state.users[user_id]?.full_name ?? "",
            ),
        ),
    );
    return (
        <div
            ref={(element) => {
                line = element;
            }}
            class={[
                "typing-notifications",
                {
                    "typing-notifications-shown": text() !== "",
                    "typing-notifications-button-room": props.makes_room_for_button === true,
                },
            ]}
            aria-live="polite"
        >
            <Show when={text() !== ""}>
                <span class="typing-notifications-dot" aria-hidden="true" />
                <span class="typing-notifications-dot" aria-hidden="true" />
                <span class="typing-notifications-dot" aria-hidden="true" />
                <span class="typing-notifications-text">{text()}</span>
            </Show>
        </div>
    );
}
