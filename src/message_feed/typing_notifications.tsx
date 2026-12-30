import type {JSX} from "@solidjs/web";
import {Show, createMemo, onSettled} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {create_media_query} from "../layout/media_query.ts";
import type {Narrow} from "../narrow_url.ts";
import {first_names} from "../pills/first_names.ts";
import {use_app} from "../state/app_context.ts";
import {get_users_typing_for_narrow} from "../state/typing.ts";
import "./typing_notifications.css";

// A phone has no room for several names.
const PHONE_QUERY = "(width < 768px)";
// As in Zulip, more people than this are not all named.
const MAX_NAMES = 3;

function typing_message(names: readonly string[], is_phone: boolean): string {
    const [first, second] = names;
    if (first === undefined) {
        return "";
    }
    if (second === undefined) {
        return $t({defaultMessage: "{full_name} is typing…"}, {full_name: first});
    }
    const [first_name, second_name] = first_names(names);
    if (names.length === 2) {
        return $t(
            {defaultMessage: "{full_name} and {other_full_name} are typing…"},
            is_phone
                ? {full_name: first_name, other_full_name: second_name}
                : {full_name: first, other_full_name: second},
        );
    }
    if (is_phone) {
        return $t(
            {
                defaultMessage:
                    "{count, plural, one {# person is typing…} other {# people are typing…}}",
            },
            {count: names.length},
        );
    }
    const listed_names =
        names.length <= MAX_NAMES
            ? first_names(names)
            : [
                  ...first_names(names).slice(0, 2),
                  $t(
                      {defaultMessage: "{count, plural, one {# other} other {# others}}"},
                      {count: names.length - 2},
                  ),
              ];
    return $t({defaultMessage: "{names} are typing…"}, {names: intl.formatList(listed_names)});
}

// What the typing line says for these typists' names. Empty for nobody.
export function typing_notification_text(names: readonly string[], is_phone: boolean): string {
    // The moving dots stand for the ones at the end of Zulip's texts.
    return typing_message(names, is_phone).replace(/[\s.…]+$/u, "");
}

// Who is typing in the narrow, below its messages. The region stays in the page, so that screen readers
// announce its changes.
export function TypingNotifications(props: {
    narrow: Narrow;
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
    const is_phone = create_media_query(() => PHONE_QUERY);
    const text = createMemo(() =>
        typing_notification_text(
            get_users_typing_for_narrow(state, props.narrow).map(
                (user_id) => state.users[user_id]?.full_name ?? "",
            ),
            is_phone(),
        ),
    );
    return (
        <div
            ref={(element) => {
                line = element;
            }}
            class={["typing-notifications", {"typing-notifications-shown": text() !== ""}]}
            aria-live="polite"
        >
            <Show when={text() !== ""}>
                <span class="typing-notifications-dots" aria-hidden="true">
                    <span class="typing-notifications-dot" />
                    <span class="typing-notifications-dot" />
                    <span class="typing-notifications-dot" />
                </span>
                <span class="typing-notifications-text">{text()}</span>
            </Show>
        </div>
    );
}
