// The first line for a day in a conversation, which also says that the
// conversation begins there. It takes the place of the date divider.

import "./conversation_start_line.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {channel_name_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {subscription_color} from "../state/channel_info.ts";

import type {ConversationStart} from "./conversation_start.ts";
import {NewMessagesLabel} from "./new_messages_tag.tsx";
import {ScrollToDateButton} from "./scroll_to_date_button.tsx";

function start_text(kind: ConversationStart["kind"]): string {
    if (kind === "first_visible") {
        return $t({defaultMessage: "First message you can see"});
    }
    return kind === "topic"
        ? $t({defaultMessage: "Start of topic"})
        : $t({defaultMessage: "Start of conversation"});
}

export function ConversationStartLine(props: {
    kind: ConversationStart["kind"];
    timestamp: number;
    now: Date;
    narrow: Narrow;
    // Set where the first message is also the first new one.
    new_message_count: number | undefined;
}): JSX.Element {
    const {state} = use_app();
    const color = (): string | undefined =>
        props.narrow.kind === "topic"
            ? subscription_color(state, props.narrow.channel_id)
            : undefined;
    return (
        <div
            class="conversation-start-line"
            role="listitem"
            style={{
                "--color-conversation-start-light": channel_name_color(color(), "light"),
                "--color-conversation-start-dark": channel_name_color(color(), "dark"),
            }}
        >
            <span class="conversation-start-label">{start_text(props.kind)}</span>{" "}
            <div class="conversation-start-details">
                <ScrollToDateButton
                    class="conversation-start-date"
                    timestamp={props.timestamp}
                    is_first={true}
                    now={props.now}
                    narrow={props.narrow}
                />
                <Show when={props.new_message_count}>
                    {(count) => <NewMessagesLabel count={count()} />}
                </Show>
            </div>
        </div>
    );
}
