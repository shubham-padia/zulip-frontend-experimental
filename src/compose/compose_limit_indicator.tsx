// The characters left in the message, next to the Send button, as
// zulip/zulip's compose_limit_indicator.hbs (Apache-2.0). Once there are
// too many, MessageProblems says so.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";

import {message_length_status} from "./compose_limit.ts";
import "./compose_limit_indicator.css";

export function ComposeLimitIndicator(props: {
    content: string;
    max_message_length: number;
}): JSX.Element {
    const status = (): ReturnType<typeof message_length_status> =>
        message_length_status(props.content, props.max_message_length);
    return (
        <Show when={status().level === "approaching"}>
            <span
                class="compose-limit-indicator"
                data-tooltip={$t(
                    {defaultMessage: "Maximum message length: {max_length} characters"},
                    {max_length: props.max_message_length},
                )}
            >
                {$t(
                    {
                        defaultMessage:
                            "{count, plural, one {# character left} other {# characters left}}",
                    },
                    {count: status().remaining_characters},
                )}
            </span>
        </Show>
    );
}
