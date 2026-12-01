// Parts of the left sidebar's rows: unread counts and topic names.

import type {JSX} from "@solidjs/web";
import {Show, createEffect} from "solid-js";

import {use_app} from "../state/app_context.ts";

// Zulip marks a resolved topic by prefixing its name with this.
const RESOLVED_TOPIC_PREFIX = "✔ ";

// Plain-number counts; "quiet" ones, such as of starred messages and
// drafts, are not unread messages, and read in the muted color. A
// masked count shows as a dot, as the web app shows the counts that
// its web_stream_unreads_count_display_policy setting hides.
export function UnreadCount(props: {
    count: number;
    quiet?: boolean;
    masked?: boolean;
}): JSX.Element {
    let element: HTMLSpanElement | undefined;
    // A live change to a count pops the number, so that the change
    // catches the eye. The first render does not pop.
    createEffect(
        () => props.count,
        (count, previous) => {
            if (
                element === undefined ||
                previous === undefined ||
                count === previous ||
                count === 0
            ) {
                return;
            }
            element.classList.remove("unread-count-pop");
            // Reading the layout restarts the animation if the count
            // changes again while it plays.
            element.getBoundingClientRect();
            element.classList.add("unread-count-pop");
        },
    );
    return (
        <span
            ref={(el) => {
                element = el;
            }}
            class={[
                "unread-count",
                {
                    "unread-count-quiet": props.quiet === true,
                    "unread-count-masked": props.masked === true,
                },
            ]}
            onAnimationEnd={(event) => {
                event.currentTarget.classList.remove("unread-count-pop");
            }}
        >
            {props.count > 0 ? props.count : ""}
        </span>
    );
}

export function TopicName(props: {topic: string}): JSX.Element {
    const {state} = use_app();
    const is_resolved = (): boolean => props.topic.startsWith(RESOLVED_TOPIC_PREFIX);
    const bare_name = (): string =>
        is_resolved() ? props.topic.slice(RESOLVED_TOPIC_PREFIX.length) : props.topic;
    return (
        <span class="row-name topic-name">
            <Show when={is_resolved()}>
                <span class="topic-resolved-check" aria-hidden="true">
                    ✔{" "}
                </span>
            </Show>
            <Show
                when={bare_name() !== ""}
                fallback={
                    <span class="topic-name-empty">
                        {state.realm.realm_empty_topic_display_name}
                    </span>
                }
            >
                {bare_name()}
            </Show>
        </span>
    );
}
