// Parts of the left sidebar's rows: unread counts and topic names.

import type {JSX} from "@solidjs/web";
import {Show, createEffect} from "solid-js";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {CountDisplay} from "../state/unread_counts.ts";
import {TopicLabel} from "../topic_label.tsx";
import {get_final_topic_display_name} from "../topics.ts";

// Plain-number counts; "quiet" ones, such as of starred messages and
// drafts, or of muted unread messages, read in the muted color. A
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

export function MentionMark(props: {display: CountDisplay}): JSX.Element {
    return (
        <Show when={props.display.mention !== "none"}>
            <UnreadMentionMarker muted={props.display.mention === "muted"} />
        </Show>
    );
}

// The "@" and unread count of a row that stands for channels.
export function CountMarks(props: {display: CountDisplay}): JSX.Element {
    return (
        <>
            <MentionMark display={props.display} />
            <UnreadCount
                count={props.display.count}
                quiet={props.display.is_muted}
                masked={props.display.is_masked}
            />
        </>
    );
}

export function TopicName(props: {topic: string}): JSX.Element {
    const {state} = use_app();
    return (
        <span dir="auto" class="row-name topic-name">
            <Show
                when={props.topic !== ""}
                fallback={
                    <span class="topic-name-empty">
                        {get_final_topic_display_name("", state.realm)}
                    </span>
                }
            >
                <TopicLabel topic={props.topic} />
            </Show>
        </span>
    );
}

// The "@" that marks unread messages that mention the user.
export function UnreadMentionMarker(props: {muted?: boolean}): JSX.Element {
    return (
        <span
            class={["unread-mention-marker", {"unread-mention-marker-muted": props.muted === true}]}
            data-tooltip={$t({defaultMessage: "You have unread mentions"})}
            aria-label={$t({defaultMessage: "You have unread mentions"})}
            role="img"
        >
            @
        </span>
    );
}
